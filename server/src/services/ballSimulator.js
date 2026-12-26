import crypto from 'node:crypto';
import { env } from '../config/env.js';
import { Ball, InningsSummary, Match, Prediction } from '../db/models.js';
import { isMongoReady } from '../db/mongo.js';
import {
  generateBallCommentary,
  generateInningsSummary
} from './aiService.js';
import {
  calculateRunRate,
  computeMatchSnapshot,
  formatOvers,
  getBowlerForOver,
  getCreaseState,
  getInningsTeams
} from './cricketEngine.js';
import { getLeaderboard, scoreCompletedOver } from './predictionService.js';
import { publishMatchEvent } from './pubsub.js';
import { sendWicketPush } from './pushService.js';
import { getWsStats } from '../ws/wsHub.js';

const matchLocks = new Map();
const lastTickAt = new Map();
const DISTRIBUTED_LOCK_TTL_MS = 10_000;
let loopTimer = null;
let loopRunning = false;
let tickInProgress = false;

async function acquireDistributedMatchLock(matchId, { skipIfLocked = false, maxWaitMs = 2500 } = {}) {
  const leaseToken = `${env.instanceId}:${crypto.randomUUID()}`;
  const deadline = Date.now() + Math.max(100, maxWaitMs);

  while (true) {
    const now = new Date();
    const expiresAt = new Date(now.getTime() + DISTRIBUTED_LOCK_TTL_MS);
    const lockedMatch = await Match.findOneAndUpdate(
      {
        matchId,
        $or: [
          { simLockUntil: null },
          { simLockUntil: { $exists: false } },
          { simLockUntil: { $lte: now } },
          { simLockOwner: leaseToken }
        ]
      },
      {
        $set: {
          simLockOwner: leaseToken,
          simLockUntil: expiresAt
        }
      },
      { new: true }
    );

    if (lockedMatch) {
      return { match: lockedMatch, leaseToken };
    }

    const exists = await Match.exists({ matchId });
    if (!exists) {
      const err = new Error(`Match not found: ${matchId}`);
      err.statusCode = 404;
      throw err;
    }

    if (skipIfLocked || Date.now() >= deadline) {
      return { match: null, leaseToken: null };
    }

    await new Promise((resolve) => setTimeout(resolve, 40));
  }
}

async function releaseDistributedMatchLock(matchId, leaseToken) {
  if (!leaseToken) return;
  try {
    await Match.updateOne(
      { matchId, simLockOwner: leaseToken },
      { $set: { simLockOwner: null, simLockUntil: null } }
    );
  } catch {
    // Lease expires automatically via simLockUntil TTL
  }
}

const WEIGHTED_OUTCOMES = [
  { key: 'dot', weight: 240 },
  { key: 'single', weight: 280 },
  { key: 'two', weight: 120 },
  { key: 'three', weight: 20 },
  { key: 'four', weight: 130 },
  { key: 'six', weight: 80 },
  { key: 'wicket', weight: 60 },
  { key: 'wide', weight: 40 },
  { key: 'noball', weight: 20 },
  { key: 'bye', weight: 5 },
  { key: 'legbye', weight: 5 }
];

const WICKET_TYPES = ['caught', 'caught', 'bowled', 'bowled', 'lbw', 'runout', 'stumped'];

export function withMatchLock(matchId, task) {
  const key = String(matchId).toLowerCase();
  const previous = matchLocks.get(key) || Promise.resolve();
  const current = previous.catch(() => {}).then(task);
  // Swallow rejection on the internal queue tail so callers handle errors without crashing Node
  const tail = current
    .catch(() => {})
    .finally(() => {
      if (matchLocks.get(key) === tail) {
        matchLocks.delete(key);
      }
    });
  matchLocks.set(key, tail);
  return current;
}

function pickRandomOutcome() {
  const total = WEIGHTED_OUTCOMES.reduce((sum, item) => sum + item.weight, 0);
  let r = Math.random() * total;
  for (const item of WEIGHTED_OUTCOMES) {
    r -= item.weight;
    if (r <= 0) return item.key;
  }
  return 'single';
}

function pickFielder(bowlingTeam, bowlerName) {
  const pool = (bowlingTeam?.players || []).filter((p) => p !== bowlerName);
  if (pool.length === 0) return bowlerName;
  return pool[Math.floor(Math.random() * pool.length)];
}

function buildDelivery(outcomeKey, { striker, nonStriker, bowler, bowlingTeam }) {
  const key = String(outcomeKey || pickRandomOutcome()).toLowerCase();

  switch (key) {
    case 'dot':
      return {
        runsBat: 0,
        extras: 0,
        extraType: null,
        totalRuns: 0,
        isLegal: true,
        isWicket: false,
        wicketType: null,
        dismissedPlayer: null,
        fielder: null,
        label: '0',
        baseTag: 'DOT'
      };
    case 'single':
      return {
        runsBat: 1,
        extras: 0,
        extraType: null,
        totalRuns: 1,
        isLegal: true,
        isWicket: false,
        wicketType: null,
        dismissedPlayer: null,
        fielder: null,
        label: '1',
        baseTag: null
      };
    case 'two':
      return {
        runsBat: 2,
        extras: 0,
        extraType: null,
        totalRuns: 2,
        isLegal: true,
        isWicket: false,
        wicketType: null,
        dismissedPlayer: null,
        fielder: null,
        label: '2',
        baseTag: null
      };
    case 'three':
      return {
        runsBat: 3,
        extras: 0,
        extraType: null,
        totalRuns: 3,
        isLegal: true,
        isWicket: false,
        wicketType: null,
        dismissedPlayer: null,
        fielder: null,
        label: '3',
        baseTag: null
      };
    case 'four':
      return {
        runsBat: 4,
        extras: 0,
        extraType: null,
        totalRuns: 4,
        isLegal: true,
        isWicket: false,
        wicketType: null,
        dismissedPlayer: null,
        fielder: null,
        label: '4',
        baseTag: 'FOUR'
      };
    case 'six':
      return {
        runsBat: 6,
        extras: 0,
        extraType: null,
        totalRuns: 6,
        isLegal: true,
        isWicket: false,
        wicketType: null,
        dismissedPlayer: null,
        fielder: null,
        label: '6',
        baseTag: 'SIX'
      };
    case 'wide':
      return {
        runsBat: 0,
        extras: 1,
        extraType: 'wide',
        totalRuns: 1,
        isLegal: false,
        isWicket: false,
        wicketType: null,
        dismissedPlayer: null,
        fielder: null,
        label: 'WD',
        baseTag: 'EXTRA'
      };
    case 'noball':
      return {
        runsBat: 0,
        extras: 1,
        extraType: 'noball',
        totalRuns: 1,
        isLegal: false,
        isWicket: false,
        wicketType: null,
        dismissedPlayer: null,
        fielder: null,
        label: 'NB',
        baseTag: 'EXTRA'
      };
    case 'bye':
      return {
        runsBat: 0,
        extras: 1,
        extraType: 'bye',
        totalRuns: 1,
        isLegal: true,
        isWicket: false,
        wicketType: null,
        dismissedPlayer: null,
        fielder: null,
        label: '1B',
        baseTag: 'EXTRA'
      };
    case 'legbye':
      return {
        runsBat: 0,
        extras: 1,
        extraType: 'legbye',
        totalRuns: 1,
        isLegal: true,
        isWicket: false,
        wicketType: null,
        dismissedPlayer: null,
        fielder: null,
        label: '1LB',
        baseTag: 'EXTRA'
      };
    case 'wicket': {
      const wicketType = WICKET_TYPES[Math.floor(Math.random() * WICKET_TYPES.length)];
      const fielder =
        wicketType === 'caught' || wicketType === 'runout' || wicketType === 'stumped'
          ? pickFielder(bowlingTeam, bowler)
          : null;
      const dismissedPlayer =
        wicketType === 'runout' && Math.random() < 0.25 ? nonStriker : striker;
      return {
        runsBat: 0,
        extras: 0,
        extraType: null,
        totalRuns: 0,
        isLegal: true,
        isWicket: true,
        wicketType,
        dismissedPlayer,
        fielder,
        label: 'W',
        baseTag: 'WICKET'
      };
    }
    default:
      return buildDelivery('single', { striker, nonStriker, bowler, bowlingTeam });
  }
}

export function buildCompactScorecard(snapshot, { compactCompletedInnings1 = false } = {}) {
  const cur = snapshot.current;
  const omitInn1Tables = compactCompletedInnings1 && cur.innings === 2 && snapshot.innings1?.isComplete;
  return {
    matchId: snapshot.matchId,
    status: snapshot.status,
    currentCycle: snapshot.currentCycle,
    currentInnings: cur.innings,
    battingTeam: cur.battingTeam.code,
    bowlingTeam: cur.bowlingTeam.code,
    runs: cur.runs,
    wickets: cur.wickets,
    legalBalls: cur.legalBalls,
    overs: cur.overs,
    runRate: cur.runRate,
    currentOver: cur.currentOver,
    target: cur.target,
    requiredRuns: cur.requiredRuns,
    remainingBalls: cur.remainingBalls,
    requiredRunRate: cur.requiredRunRate,
    striker: cur.striker,
    nonStriker: cur.nonStriker,
    bowler: cur.bowler,
    currentOverBalls: (cur.currentOverBalls || []).map((b) => ({
      seq: b.seq,
      innings: b.innings,
      over: b.over,
      ballInOver: b.ballInOver,
      oversText: b.oversText,
      runsBat: b.runsBat,
      extras: b.extras,
      extraType: b.extraType,
      totalRuns: b.totalRuns,
      isWicket: b.isWicket,
      eventTag: b.eventTag,
      label: b.label
    })),
    startedOvers: snapshot.startedOvers,
    nextPredictableOver: snapshot.nextPredictableOver,
    winner: snapshot.winner,
    resultText: snapshot.resultText,
    innings1: snapshot.innings1
      ? omitInn1Tables
        ? {
            innings: 1,
            battingTeam: snapshot.innings1.battingTeam.code,
            bowlingTeam: snapshot.innings1.bowlingTeam.code,
            runs: snapshot.innings1.runs,
            wickets: snapshot.innings1.wickets,
            legalBalls: snapshot.innings1.legalBalls,
            overs: snapshot.innings1.overs,
            runRate: snapshot.innings1.runRate,
            extras: snapshot.innings1.extras,
            isComplete: snapshot.innings1.isComplete
          }
        : {
            innings: 1,
            battingTeam: snapshot.innings1.battingTeam.code,
            bowlingTeam: snapshot.innings1.bowlingTeam.code,
            runs: snapshot.innings1.runs,
            wickets: snapshot.innings1.wickets,
            legalBalls: snapshot.innings1.legalBalls,
            overs: snapshot.innings1.overs,
            runRate: snapshot.innings1.runRate,
            extras: snapshot.innings1.extras,
            extrasBreakdown: snapshot.innings1.extrasBreakdown,
            batting: snapshot.innings1.batting,
            bowling: snapshot.innings1.bowling,
            fallOfWickets: snapshot.innings1.fallOfWickets,
            isComplete: snapshot.innings1.isComplete
          }
      : null,
    innings2: snapshot.innings2
      ? {
          innings: 2,
          battingTeam: snapshot.innings2.battingTeam.code,
          bowlingTeam: snapshot.innings2.bowlingTeam.code,
          runs: snapshot.innings2.runs,
          wickets: snapshot.innings2.wickets,
          legalBalls: snapshot.innings2.legalBalls,
          overs: snapshot.innings2.overs,
          runRate: snapshot.innings2.runRate,
          extras: snapshot.innings2.extras,
          extrasBreakdown: snapshot.innings2.extrasBreakdown,
          batting: snapshot.innings2.batting,
          bowling: snapshot.innings2.bowling,
          fallOfWickets: snapshot.innings2.fallOfWickets,
          isComplete: snapshot.innings2.isComplete
        }
      : null
  };
}

async function pruneOldCycles(matchId, currentCycle) {
  const oldestKeptCycle = currentCycle - env.retainCycles + 1;
  if (oldestKeptCycle <= 1) return;

  const filter = { matchId, cycle: { $lt: oldestKeptCycle } };
  await Promise.all([
    Ball.deleteMany(filter),
    Prediction.deleteMany(filter),
    InningsSummary.deleteMany(filter)
  ]);
}

async function loadSnapshotForMatch(matchDoc) {
  const matchObj = matchDoc.toObject ? matchDoc.toObject() : matchDoc;
  const [cycleBalls, summaries] = await Promise.all([
    Ball.find({ matchId: matchObj.matchId, cycle: matchObj.currentCycle })
      .sort({ seq: 1 })
      .lean(),
    InningsSummary.find({ matchId: matchObj.matchId, cycle: matchObj.currentCycle })
      .sort({ innings: 1 })
      .lean()
  ]);
  return { snapshot: computeMatchSnapshot(matchObj, cycleBalls, summaries), cycleBalls, summaries };
}

export async function generateAndBroadcastBall({
  matchId,
  forcedOutcome = null,
  autoDeliverAfterTransition = false,
  skipIfLocked = false,
  bypassLocalLock = false,
  minIntervalMs = 0
} = {}) {
  const normalizedMatchId = String(matchId || 'demo').toLowerCase();

  const execute = async () => {
    const acquired = await acquireDistributedMatchLock(normalizedMatchId, { skipIfLocked });
    if (!acquired.match) {
      return { skipped: true, reason: 'locked_by_peer' };
    }

    let match = acquired.match;
    const { leaseToken } = acquired;

    try {
      // Prevent back-to-back double deliveries when two instances overlap during a rolling deploy
      if (minIntervalMs > 0 && match.status === 'live' && match.lastBallAt) {
        const elapsed = Date.now() - new Date(match.lastBallAt).getTime();
        if (elapsed < minIntervalMs) {
          return { skipped: true, reason: 'interval_not_elapsed' };
        }
      }

      let transition = null;
      let preloadedCycleData = null;

      // Handle innings break transition to innings 2
      if (match.status === 'innings_break') {
        if (skipIfLocked && autoDeliverAfterTransition && match.nextTransitionAt) {
          if (Date.now() < new Date(match.nextTransitionAt).getTime()) {
            return { skipped: true, reason: 'transition_not_due' };
          }
        }
        match = await Match.findOneAndUpdate(
          { matchId: normalizedMatchId, simLockOwner: leaseToken },
          { $set: { status: 'live', currentInnings: 2, nextTransitionAt: null } },
          { new: true }
        );
        if (!match) {
          return { skipped: true, reason: 'stale_state_conflict' };
        }
        preloadedCycleData = await loadSnapshotForMatch(match);
        const transitionScorecard = buildCompactScorecard(preloadedCycleData.snapshot);
        await publishMatchEvent(normalizedMatchId, {
          type: 'match_state',
          status: match.status,
          currentCycle: match.currentCycle,
          currentInnings: match.currentInnings,
          simulatorPaused: match.simulatorPaused,
          scorecard: transitionScorecard
        });

        transition = 'innings_start';
        if (!forcedOutcome && !autoDeliverAfterTransition) {
          return { transition, innings: 2, scorecard: transitionScorecard };
        }
      }

      // Handle completed match reset for looping demo matches
      if (match.status === 'completed') {
        if (!match.isLooping) {
          return { skipped: true, reason: 'completed', matchStatus: 'completed' };
        }
        if (skipIfLocked && autoDeliverAfterTransition && match.nextTransitionAt) {
          if (Date.now() < new Date(match.nextTransitionAt).getTime()) {
            return { skipped: true, reason: 'transition_not_due' };
          }
        }

        const newCycle = match.currentCycle + 1;
        match = await Match.findOneAndUpdate(
          { matchId: normalizedMatchId, simLockOwner: leaseToken },
          {
            $set: {
              currentCycle: newCycle,
              currentInnings: 1,
              status: 'live',
              winner: null,
              resultText: null,
              nextTransitionAt: null
            }
          },
          { new: true }
        );
        if (!match) {
          return { skipped: true, reason: 'stale_state_conflict' };
        }
        await pruneOldCycles(normalizedMatchId, newCycle);

        preloadedCycleData = await loadSnapshotForMatch(match);
        const transitionScorecard = buildCompactScorecard(preloadedCycleData.snapshot);
        await publishMatchEvent(normalizedMatchId, {
          type: 'cycle_reset',
          currentCycle: newCycle,
          lastSeq: match.lastSeq,
          scorecard: transitionScorecard
        });

        transition = 'cycle_reset';
        if (!forcedOutcome && !autoDeliverAfterTransition) {
          return { transition, currentCycle: newCycle, scorecard: transitionScorecard };
        }
      }

      const matchObj = match.toObject();
      const [existingCycleBalls, existingSummaries] = preloadedCycleData
        ? [preloadedCycleData.cycleBalls, preloadedCycleData.summaries]
        : await Promise.all([
            Ball.find({ matchId: normalizedMatchId, cycle: matchObj.currentCycle })
              .sort({ seq: 1 })
              .lean(),
            InningsSummary.find({ matchId: normalizedMatchId, cycle: matchObj.currentCycle })
              .sort({ innings: 1 })
              .lean()
          ]);

      const innings = Number(matchObj.currentInnings) === 2 ? 2 : 1;
      const { battingTeam, bowlingTeam } = getInningsTeams(matchObj, innings);
      const preSnapshot = computeMatchSnapshot(matchObj, existingCycleBalls, existingSummaries);
      const target = innings === 2 ? preSnapshot.innings1.runs + 1 : null;
      const crease = getCreaseState(matchObj, existingCycleBalls, innings);

      const over = Math.floor(crease.legalBalls / 6) + 1;
      const bowler = crease.bowler || getBowlerForOver(bowlingTeam, over);
      const striker = crease.striker || battingTeam.players[0] || 'Batter 1';
      const nonStriker = crease.nonStriker || battingTeam.players[1] || 'Batter 2';

      const delivery = buildDelivery(forcedOutcome, { striker, nonStriker, bowler, bowlingTeam });
      const newTeamRuns = crease.runs + delivery.totalRuns;
      const newTeamWickets = crease.wickets + (delivery.isWicket ? 1 : 0);
      const newLegalBalls = crease.legalBalls + (delivery.isLegal ? 1 : 0);
      const ballInOver = delivery.isLegal ? ((newLegalBalls - 1) % 6) + 1 : crease.legalBalls % 6;
      const oversText = formatOvers(newLegalBalls);
      const runRate = calculateRunRate(newTeamRuns, newLegalBalls);

      const isOverEnd = delivery.isLegal && newLegalBalls % 6 === 0;
      const isTargetChased = innings === 2 && target !== null && newTeamRuns >= target;
      const isAllOut = newTeamWickets >= matchObj.maxWickets;
      const isOversComplete = newLegalBalls >= matchObj.oversLimit * 6;
      const isInningsEnd = isAllOut || isOversComplete || isTargetChased;
      const isMatchEnd = innings === 2 && isInningsEnd;

      let eventTag = delivery.baseTag;
      if (!eventTag) {
        if (isMatchEnd) eventTag = 'MATCH_END';
        else if (isInningsEnd) eventTag = 'INNINGS_END';
        else if (isOverEnd) eventTag = 'OVER_END';
      }

      // Reserve strictly increasing seq with optimistic CAS on lastSeq + distributed lease owner
      const expectedLastSeq = Number(matchObj.lastSeq) || 0;
      const ballTimestamp = new Date();
      const seqDoc = await Match.findOneAndUpdate(
        {
          matchId: normalizedMatchId,
          lastSeq: expectedLastSeq,
          simLockOwner: leaseToken
        },
        {
          $inc: { lastSeq: 1 },
          $set: { lastBallAt: ballTimestamp }
        },
        { new: true }
      );
      if (!seqDoc) {
        return { skipped: true, reason: 'stale_state_conflict' };
      }
      const seq = seqDoc.lastSeq;
      lastTickAt.set(normalizedMatchId, ballTimestamp.getTime());

      const ballDoc = await Ball.create({
        matchId: normalizedMatchId,
        seq,
        cycle: matchObj.currentCycle,
        innings,
        over,
        ballInOver,
        battingTeam: battingTeam.code,
        bowlingTeam: bowlingTeam.code,
        striker,
        nonStriker,
        bowler,
        runsBat: delivery.runsBat,
        extras: delivery.extras,
        extraType: delivery.extraType,
        totalRuns: delivery.totalRuns,
        isLegal: delivery.isLegal,
        isWicket: delivery.isWicket,
        wicketType: delivery.wicketType,
        dismissedPlayer: delivery.dismissedPlayer,
        fielder: delivery.fielder,
        label: delivery.label,
        eventTag,
        teamRuns: newTeamRuns,
        teamWickets: newTeamWickets,
        legalBalls: newLegalBalls,
        oversText,
        runRate,
        commentary: null,
        commentaryProvider: null,
        commentaryStatus: 'pending',
        timestamp: ballTimestamp
      });

      const ballJson = ballDoc.toJSON();
      const updatedBalls = [...existingCycleBalls, ballJson];
      let updatedMatch = seqDoc;

      if (isMatchEnd) {
        const midSnapshot = computeMatchSnapshot(seqDoc.toObject(), updatedBalls, existingSummaries);
        const t1 = midSnapshot.innings1.battingTeam.code;
        const t2 = midSnapshot.innings2.battingTeam.code;
        const r1 = midSnapshot.innings1.runs;
        const r2 = midSnapshot.innings2.runs;
        const w2 = midSnapshot.innings2.wickets;

        let winner = 'TIE';
        let resultText = 'Match Tied';
        if (r2 > r1) {
          winner = t2;
          const wicketsLeft = Math.max(0, matchObj.maxWickets - w2);
          resultText = `${t2} won by ${wicketsLeft} wicket${wicketsLeft === 1 ? '' : 's'}`;
        } else if (r1 > r2) {
          winner = t1;
          const margin = r1 - r2;
          resultText = `${t1} won by ${margin} run${margin === 1 ? '' : 's'}`;
        }

        updatedMatch = await Match.findOneAndUpdate(
          { matchId: normalizedMatchId, simLockOwner: leaseToken },
          {
            $set: {
              status: 'completed',
              winner,
              resultText,
              nextTransitionAt: matchObj.isLooping
                ? new Date(Date.now() + env.demoCycleResetMs)
                : null
            }
          },
          { new: true }
        );
      } else if (isInningsEnd) {
        updatedMatch = await Match.findOneAndUpdate(
          { matchId: normalizedMatchId, simLockOwner: leaseToken },
          {
            $set: {
              status: 'innings_break',
              nextTransitionAt: new Date(Date.now() + env.demoInningsBreakMs)
            }
          },
          { new: true }
        );
      } else if (matchObj.status === 'scheduled') {
        updatedMatch = await Match.findOneAndUpdate(
          { matchId: normalizedMatchId, simLockOwner: leaseToken },
          { $set: { status: 'live' } },
          { new: true }
        );
      }

      if (!updatedMatch) {
        const err = new Error(`Match not found: ${normalizedMatchId}`);
        err.statusCode = 404;
        throw err;
      }

      const postSnapshot = computeMatchSnapshot(
        updatedMatch.toObject(),
        updatedBalls,
        existingSummaries
      );
      const scorecard = buildCompactScorecard(postSnapshot, { compactCompletedInnings1: true });

      // Broadcast the ball immediately without awaiting any LLM call
      await publishMatchEvent(normalizedMatchId, {
        type: 'ball',
        seq,
        ...ballJson,
        scorecard
      });

      let overScored = null;
      if (isOverEnd || isInningsEnd) {
        overScored = await scoreCompletedOver(
          normalizedMatchId,
          matchObj.currentCycle,
          innings,
          over,
          updatedBalls
        );
        await publishMatchEvent(normalizedMatchId, {
          type: 'over_scored',
          cycle: matchObj.currentCycle,
          innings,
          over,
          ...overScored
        });
        const leaderboard = await getLeaderboard(normalizedMatchId);
        await publishMatchEvent(normalizedMatchId, {
          type: 'leaderboard',
          leaderboard
        });
      }

      if (isInningsEnd) {
        await publishMatchEvent(normalizedMatchId, {
          type: 'match_state',
          status: updatedMatch.status,
          currentCycle: updatedMatch.currentCycle,
          currentInnings: updatedMatch.currentInnings,
          simulatorPaused: updatedMatch.simulatorPaused,
          winner: updatedMatch.winner,
          resultText: updatedMatch.resultText,
          nextTransitionAt: updatedMatch.nextTransitionAt,
          scorecard
        });

        // Async innings summary generation & broadcast (fire-and-forget)
        const inningsSnapshotForSummary = postSnapshot;
        const summaryCycle = matchObj.currentCycle;
        const targetInningsData =
          innings === 2 ? inningsSnapshotForSummary.innings2 : inningsSnapshotForSummary.innings1;
        void (async () => {
          try {
            const generated = await generateInningsSummary(inningsSnapshotForSummary, innings);
            const savedSummary = await InningsSummary.findOneAndUpdate(
              { matchId: normalizedMatchId, cycle: summaryCycle, innings },
              {
                $set: {
                  battingTeam: targetInningsData.battingTeam.code,
                  runs: targetInningsData.runs,
                  wickets: targetInningsData.wickets,
                  overs: targetInningsData.overs,
                  runRate: targetInningsData.runRate,
                  headline: generated.headline,
                  highlights: generated.highlights,
                  provider: generated.provider
                }
              },
              { upsert: true, new: true, setDefaultsOnInsert: true }
            );
            await publishMatchEvent(normalizedMatchId, {
              type: 'innings_summary',
              summary: savedSummary.toJSON()
            });
          } catch (err) {
            console.error('[simulator] Failed to generate innings summary:', err?.message || err);
          }
        })();
      }

      // Async wicket push alert (fire-and-forget)
      if (ballJson.isWicket) {
        void sendWicketPush(updatedMatch, ballJson).catch(() => {});
      }

      // Async ball commentary enrichment & broadcast (fire-and-forget)
      const commentaryContext = {
        requiredRuns: postSnapshot.current.requiredRuns,
        remainingBalls: postSnapshot.current.remainingBalls
      };
      void (async () => {
        try {
          const activeViewers = getWsStats().rooms[normalizedMatchId] || 0;
          // Skip LLM commentary calls for empty rooms to preserve free-tier quota for live viewers & /ask
          const result = await generateBallCommentary(ballJson, commentaryContext, {
            skipLlm: activeViewers === 0
          });
          await Ball.updateOne(
            { matchId: normalizedMatchId, seq },
            {
              $set: {
                commentary: result.commentary,
                commentaryProvider: result.provider,
                commentaryStatus: result.status
              }
            }
          );
          await publishMatchEvent(normalizedMatchId, {
            type: 'commentary',
            seq,
            commentary: result.commentary,
            provider: result.provider,
            status: result.status
          });
        } catch (err) {
          console.error('[simulator] Failed to generate commentary:', err?.message || err);
        }
      })();

      return {
        ...(transition ? { transition } : {}),
        ball: ballJson,
        scorecard,
        overScored,
        matchStatus: updatedMatch.status
      };
    } finally {
      await releaseDistributedMatchLock(normalizedMatchId, leaseToken);
    }
  };

  return bypassLocalLock ? execute() : withMatchLock(normalizedMatchId, execute);
}

export async function controlMatchSimulator(matchId, action) {
  const normalizedMatchId = String(matchId || 'demo').toLowerCase();
  const act = String(action || '').toLowerCase();

  return withMatchLock(normalizedMatchId, async () => {
    const match = await Match.findOne({ matchId: normalizedMatchId });
    if (!match) {
      const err = new Error(`Match not found: ${normalizedMatchId}`);
      err.statusCode = 404;
      throw err;
    }

    if (act === 'pause') {
      const updated = await Match.findOneAndUpdate(
        { matchId: normalizedMatchId },
        { $set: { simulatorPaused: true } },
        { new: true }
      );
      await publishMatchEvent(normalizedMatchId, {
        type: 'match_state',
        status: updated.status,
        currentCycle: updated.currentCycle,
        currentInnings: updated.currentInnings,
        simulatorPaused: true
      });
      return updated.toJSON();
    }

    if (act === 'resume') {
      const updated = await Match.findOneAndUpdate(
        { matchId: normalizedMatchId },
        { $set: { simulatorPaused: false } },
        { new: true }
      );
      await publishMatchEvent(normalizedMatchId, {
        type: 'match_state',
        status: updated.status,
        currentCycle: updated.currentCycle,
        currentInnings: updated.currentInnings,
        simulatorPaused: false
      });
      return updated.toJSON();
    }

    if (act === 'reset') {
      const acquired = await acquireDistributedMatchLock(normalizedMatchId, { skipIfLocked: false });
      if (!acquired.match) {
        const err = new Error('Match is currently busy; please retry reset');
        err.statusCode = 409;
        throw err;
      }
      try {
        const newCycle = acquired.match.currentCycle + 1;
        const updated = await Match.findOneAndUpdate(
          { matchId: normalizedMatchId, simLockOwner: acquired.leaseToken },
          {
            $set: {
              currentCycle: newCycle,
              currentInnings: 1,
              status: 'live',
              winner: null,
              resultText: null,
              nextTransitionAt: null,
              lastBallAt: null,
              simulatorPaused: false
            }
          },
          { new: true }
        );
        lastTickAt.delete(normalizedMatchId);
        await pruneOldCycles(normalizedMatchId, newCycle);

        const { snapshot } = await loadSnapshotForMatch(updated);
        await publishMatchEvent(normalizedMatchId, {
          type: 'cycle_reset',
          currentCycle: newCycle,
          lastSeq: updated.lastSeq,
          scorecard: buildCompactScorecard(snapshot)
        });
        return updated.toJSON();
      } finally {
        await releaseDistributedMatchLock(normalizedMatchId, acquired.leaseToken);
      }
    }

    const err = new Error(`Invalid simulator action: ${action}`);
    err.statusCode = 400;
    throw err;
  });
}

async function tickMatches() {
  if (tickInProgress || !isMongoReady()) return;
  tickInProgress = true;
  try {
    const matches = await Match.find({
      simulatorEnabled: true,
      simulatorPaused: false
    }).lean();

    const now = Date.now();
    await Promise.allSettled(
      matches.map(async (match) => {
        if (match.status === 'innings_break') {
          const transitionTs = match.nextTransitionAt ? new Date(match.nextTransitionAt).getTime() : 0;
          if (now >= transitionTs) {
            lastTickAt.set(match.matchId, now);
            await generateAndBroadcastBall({
              matchId: match.matchId,
              autoDeliverAfterTransition: true,
              skipIfLocked: true
            });
          }
          return;
        }

        if (match.status === 'completed') {
          if (!match.isLooping) return;
          const transitionTs = match.nextTransitionAt ? new Date(match.nextTransitionAt).getTime() : 0;
          if (now >= transitionTs) {
            lastTickAt.set(match.matchId, now);
            await generateAndBroadcastBall({
              matchId: match.matchId,
              autoDeliverAfterTransition: true,
              skipIfLocked: true
            });
          }
          return;
        }

        if (match.status === 'live') {
          const rawInterval = Number(match.ballIntervalMs) || env.demoBallIntervalMs;
          const intervalMs = Math.max(
            500,
            match.matchId === 'demo' ? Math.min(rawInterval, env.demoBallIntervalMs) : rawInterval
          );
          const localPrev = lastTickAt.get(match.matchId) || 0;
          const dbPrev = match.lastBallAt ? new Date(match.lastBallAt).getTime() : 0;
          const prev = Math.max(localPrev, dbPrev);
          if (now - prev >= intervalMs) {
            lastTickAt.set(match.matchId, now);
            await generateAndBroadcastBall({
              matchId: match.matchId,
              skipIfLocked: true,
              minIntervalMs: Math.max(250, intervalMs - 100)
            });
          }
        }
      })
    );
  } catch (err) {
    console.error('[simulator] Tick error:', err?.message || err);
  } finally {
    tickInProgress = false;
  }
}

export function startSimulatorLoop() {
  if (loopTimer) return true;
  if (!env.enableSimulator) {
    console.log('[simulator] Disabled via ENABLE_SIMULATOR=false');
    return false;
  }

  loopRunning = true;
  loopTimer = setInterval(() => {
    void tickMatches();
  }, 200);
  if (typeof loopTimer.unref === 'function') {
    loopTimer.unref();
  }
  console.log('[simulator] Background ball simulator loop started');
  return true;
}

export function stopSimulatorLoop() {
  if (loopTimer) {
    clearInterval(loopTimer);
    loopTimer = null;
  }
  loopRunning = false;
  lastTickAt.clear();
}

export function getSimulatorStatus() {
  return {
    enabled: env.enableSimulator,
    running: loopRunning,
    activeLocks: matchLocks.size
  };
}

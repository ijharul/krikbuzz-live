const BUCKETS = ['0-5', '6-10', '11+'];

const round2 = (value) => Math.round((Number(value) || 0) * 100) / 100;

export function formatOvers(legalBalls) {
  const safeBalls = Math.max(0, Math.floor(Number(legalBalls) || 0));
  return `${Math.floor(safeBalls / 6)}.${safeBalls % 6}`;
}

export function calculateRunRate(runs, legalBalls) {
  const safeBalls = Math.max(0, Number(legalBalls) || 0);
  if (safeBalls === 0) return 0;
  return round2(((Number(runs) || 0) * 6) / safeBalls);
}

export function getBucketForRuns(runs) {
  const safeRuns = Number(runs) || 0;
  if (safeRuns <= 5) return '0-5';
  if (safeRuns <= 10) return '6-10';
  return '11+';
}

export function scorePredictionBucket(predictedBucket, actualBucket) {
  const predIdx = BUCKETS.indexOf(predictedBucket);
  const actualIdx = BUCKETS.indexOf(actualBucket);
  if (predIdx === -1 || actualIdx === -1) return 0;
  if (predIdx === actualIdx) return 10;
  if (Math.abs(predIdx - actualIdx) === 1) return 3;
  return 0;
}

export function getTeamBySide(match, side) {
  return side === 'B' ? match.teamB : match.teamA;
}

export function getInningsTeams(match, innings) {
  const firstSide = match.battingFirst === 'B' ? 'B' : 'A';
  const secondSide = firstSide === 'A' ? 'B' : 'A';
  const battingTeam =
    Number(innings) === 2 ? getTeamBySide(match, secondSide) : getTeamBySide(match, firstSide);
  const bowlingTeam =
    Number(innings) === 2 ? getTeamBySide(match, firstSide) : getTeamBySide(match, secondSide);
  return { battingTeam, bowlingTeam };
}

export function getBowlerForOver(bowlingTeam, over) {
  const pool =
    bowlingTeam?.bowlers?.length > 0
      ? bowlingTeam.bowlers
      : bowlingTeam?.players?.length > 0
        ? bowlingTeam.players.slice(-Math.min(5, bowlingTeam.players.length))
        : ['Bowler'];
  const idx = Math.max(0, (Number(over) || 1) - 1) % pool.length;
  return pool[idx];
}

export function computeOverRuns(cycleBalls = [], innings, over) {
  let runs = 0;
  let wickets = 0;
  let legalBalls = 0;

  for (const ball of cycleBalls) {
    if (Number(ball.innings) !== Number(innings) || Number(ball.over) !== Number(over)) {
      continue;
    }
    runs += Number(ball.totalRuns) || 0;
    if (ball.isWicket) wickets += 1;
    if (ball.isLegal) legalBalls += 1;
  }

  return {
    runs,
    wickets,
    legalBalls,
    isComplete: legalBalls >= 6
  };
}

function teamMeta(team) {
  return {
    code: team?.code || 'TBD',
    name: team?.name || 'Unknown Team',
    color: team?.color || '#10B981'
  };
}

function formatDismissal(ball) {
  const bowler = ball.bowler || 'Bowler';
  const fielder = ball.fielder || null;
  switch (ball.wicketType) {
    case 'bowled':
      return `b ${bowler}`;
    case 'caught':
      return fielder ? `c ${fielder} b ${bowler}` : `c & b ${bowler}`;
    case 'lbw':
      return `lbw b ${bowler}`;
    case 'runout':
      return fielder ? `run out (${fielder})` : 'run out';
    case 'stumped':
      return fielder ? `st ${fielder} b ${bowler}` : `st b ${bowler}`;
    default:
      return `out b ${bowler}`;
  }
}

function getRunsThatRotateStrike(ball) {
  const runsBat = Number(ball.runsBat) || 0;
  const extras = Number(ball.extras) || 0;
  if (ball.extraType === 'wide' || ball.extraType === 'noball') {
    return runsBat + Math.max(0, extras - 1);
  }
  return Number(ball.totalRuns) || 0;
}

function pickNextBatter(players, dismissedSet, survivingBatter) {
  for (const name of players) {
    if (!dismissedSet.has(name) && name !== survivingBatter) {
      return name;
    }
  }
  return null;
}

function compactBall(ball) {
  return {
    seq: ball.seq,
    innings: ball.innings,
    over: ball.over,
    ballInOver: ball.ballInOver,
    label: ball.label,
    eventTag: ball.eventTag || null,
    runsBat: ball.runsBat,
    extras: ball.extras,
    extraType: ball.extraType || null,
    totalRuns: ball.totalRuns,
    isLegal: ball.isLegal,
    isWicket: ball.isWicket,
    wicketType: ball.wicketType || null,
    dismissedPlayer: ball.dismissedPlayer || null,
    striker: ball.striker,
    nonStriker: ball.nonStriker,
    bowler: ball.bowler,
    teamRuns: ball.teamRuns,
    teamWickets: ball.teamWickets,
    oversText: ball.oversText,
    commentary: ball.commentary || null,
    commentaryProvider: ball.commentaryProvider || null,
    commentaryStatus: ball.commentaryStatus || 'pending'
  };
}

function computeInningsState(match, sortedCycleBalls, innings, target = null, summaryDoc = null) {
  const { battingTeam, bowlingTeam } = getInningsTeams(match, innings);
  const players = Array.isArray(battingTeam?.players) ? battingTeam.players : [];
  const inningsBalls = sortedCycleBalls.filter((b) => Number(b.innings) === Number(innings));

  const battingMap = new Map();
  const bowlingMap = new Map();
  const overMap = new Map();
  const bowlerOverRuns = new Map();
  const dismissedSet = new Set();
  const fallOfWickets = [];
  const extrasBreakdown = { wide: 0, noball: 0, bye: 0, legbye: 0, total: 0 };

  const ensureBatter = (name) => {
    if (!name) return null;
    if (!battingMap.has(name)) {
      battingMap.set(name, {
        name,
        runs: 0,
        balls: 0,
        fours: 0,
        sixes: 0,
        strikeRate: 0,
        out: false,
        dismissalText: 'not out',
        status: 'batting'
      });
    }
    return battingMap.get(name);
  };

  const ensureBowler = (name) => {
    if (!name) return null;
    if (!bowlingMap.has(name)) {
      bowlingMap.set(name, {
        name,
        legalBalls: 0,
        overs: '0.0',
        maidens: 0,
        runsConceded: 0,
        wickets: 0,
        economy: 0,
        wides: 0,
        noBalls: 0,
        dots: 0
      });
    }
    return bowlingMap.get(name);
  };

  let striker = players[0] || 'Batter 1';
  let nonStriker = players[1] || 'Batter 2';
  let bowler = getBowlerForOver(bowlingTeam, 1);

  let runs = 0;
  let wickets = 0;
  let legalBalls = 0;
  let startedOver = 0;
  let lastOverComplete = false;

  for (const ball of inningsBalls) {
    // Sync crease to the recorded pre-ball batters so replay always matches persisted balls
    striker = ball.striker || striker;
    nonStriker = ball.nonStriker || nonStriker;
    bowler = ball.bowler || bowler;

    const batterEntry = ensureBatter(striker);
    ensureBatter(nonStriker);
    const bowlerEntry = ensureBowler(bowler);

    const totalRuns = Number(ball.totalRuns) || 0;
    const runsBat = Number(ball.runsBat) || 0;
    const extras = Number(ball.extras) || 0;
    const isLegal = Boolean(ball.isLegal);
    const overNum = Number(ball.over) || 1;

    startedOver = Math.max(startedOver, overNum);
    runs += totalRuns;
    if (isLegal) legalBalls += 1;

    if (ball.extraType && extras > 0) {
      if (Object.prototype.hasOwnProperty.call(extrasBreakdown, ball.extraType)) {
        extrasBreakdown[ball.extraType] += extras;
      }
      extrasBreakdown.total += extras;
    }

    if (batterEntry) {
      if (ball.extraType !== 'wide') batterEntry.balls += 1;
      batterEntry.runs += runsBat;
      if (runsBat === 4) batterEntry.fours += 1;
      if (runsBat === 6) batterEntry.sixes += 1;
    }

    if (bowlerEntry) {
      if (isLegal) bowlerEntry.legalBalls += 1;
      const chargedToBowler = ball.extraType !== 'bye' && ball.extraType !== 'legbye';
      if (chargedToBowler) bowlerEntry.runsConceded += totalRuns;
      if (ball.isWicket && ball.wicketType !== 'runout') bowlerEntry.wickets += 1;
      if (ball.extraType === 'wide') bowlerEntry.wides += 1;
      if (ball.extraType === 'noball') bowlerEntry.noBalls += 1;
      if (isLegal && totalRuns === 0) bowlerEntry.dots += 1;

      const overKey = `${bowler}::${overNum}`;
      const tracker = bowlerOverRuns.get(overKey) || { bowler, legalBalls: 0, runsConceded: 0 };
      if (isLegal) tracker.legalBalls += 1;
      if (chargedToBowler) tracker.runsConceded += totalRuns;
      bowlerOverRuns.set(overKey, tracker);
    }

    if (!overMap.has(overNum)) {
      overMap.set(overNum, {
        over: overNum,
        runs: 0,
        wickets: 0,
        legalBalls: 0,
        isComplete: false,
        bowler,
        cumulativeRuns: runs,
        cumulativeWickets: wickets,
        balls: []
      });
    }
    const overEntry = overMap.get(overNum);
    overEntry.runs += totalRuns;
    if (ball.isWicket) overEntry.wickets += 1;
    if (isLegal) overEntry.legalBalls += 1;
    overEntry.isComplete = overEntry.legalBalls >= 6;
    overEntry.bowler = bowler;
    overEntry.cumulativeRuns = runs;
    overEntry.cumulativeWickets = wickets;
    overEntry.balls.push(compactBall(ball));

    // Rotate strike for runs completed on this delivery
    if (getRunsThatRotateStrike(ball) % 2 === 1) {
      const temp = striker;
      striker = nonStriker;
      nonStriker = temp;
    }

    // Handle wicket dismissal and bring in next unused batter
    if (ball.isWicket) {
      wickets += 1;
      const outName = ball.dismissedPlayer || ball.striker;
      dismissedSet.add(outName);
      const outEntry = ensureBatter(outName);
      if (outEntry) {
        outEntry.out = true;
        outEntry.status = 'out';
        outEntry.dismissalText = formatDismissal(ball);
      }

      fallOfWickets.push({
        wicketNumber: wickets,
        player: outName,
        runs,
        overs: formatOvers(legalBalls),
        over: overNum,
        ballInOver: ball.ballInOver,
        wicketType: ball.wicketType || 'bowled'
      });

      const survivor = striker === outName ? nonStriker : striker;
      const nextBatter =
        wickets >= match.maxWickets ? null : pickNextBatter(players, dismissedSet, survivor);
      if (striker === outName) {
        striker = nextBatter;
      } else if (nonStriker === outName) {
        nonStriker = nextBatter;
      }
      if (nextBatter) ensureBatter(nextBatter);
    }

    // Rotate strike and select next bowler at the end of a completed over
    const isOverEnd = isLegal && legalBalls % 6 === 0;
    lastOverComplete = isOverEnd;
    if (isOverEnd) {
      const temp = striker;
      striker = nonStriker;
      nonStriker = temp;
      const nextOver = Math.floor(legalBalls / 6) + 1;
      if (nextOver <= match.oversLimit) {
        bowler = getBowlerForOver(bowlingTeam, nextOver);
      }
    }
  }

  for (const tracker of bowlerOverRuns.values()) {
    if (tracker.legalBalls === 6 && tracker.runsConceded === 0) {
      const bEntry = bowlingMap.get(tracker.bowler);
      if (bEntry) bEntry.maidens += 1;
    }
  }

  const batting = Array.from(battingMap.values()).map((entry) => ({
    ...entry,
    strikeRate: entry.balls > 0 ? round2((entry.runs / entry.balls) * 100) : 0
  }));

  const bowling = Array.from(bowlingMap.values()).map((entry) => ({
    ...entry,
    overs: formatOvers(entry.legalBalls),
    economy: calculateRunRate(entry.runsConceded, entry.legalBalls)
  }));

  const battingByName = new Map(batting.map((b) => [b.name, b]));
  const bowlingByName = new Map(bowling.map((b) => [b.name, b]));

  const currentOver =
    inningsBalls.length === 0
      ? 1
      : lastOverComplete
        ? Math.min(match.oversLimit, startedOver + 1)
        : startedOver || 1;

  const displayOverNumber = startedOver || 1;
  const currentOverEntry = overMap.get(displayOverNumber);
  const currentOverBalls = currentOverEntry ? currentOverEntry.balls : [];

  const isAllOut = wickets >= match.maxWickets;
  const isOversDone = legalBalls >= match.oversLimit * 6;
  const isTargetChased = target !== null && runs >= target;
  const isComplete = isAllOut || isOversDone || isTargetChased;

  const strikerStats = striker
    ? battingByName.get(striker) || {
        name: striker,
        runs: 0,
        balls: 0,
        fours: 0,
        sixes: 0,
        strikeRate: 0,
        out: false,
        dismissalText: 'not out',
        status: 'batting'
      }
    : null;

  const nonStrikerStats = nonStriker
    ? battingByName.get(nonStriker) || {
        name: nonStriker,
        runs: 0,
        balls: 0,
        fours: 0,
        sixes: 0,
        strikeRate: 0,
        out: false,
        dismissalText: 'not out',
        status: 'batting'
      }
    : null;

  const bowlerStats = bowler
    ? bowlingByName.get(bowler) || {
        name: bowler,
        legalBalls: 0,
        overs: '0.0',
        maidens: 0,
        runsConceded: 0,
        wickets: 0,
        economy: 0,
        wides: 0,
        noBalls: 0,
        dots: 0
      }
    : null;

  const overByOver = Array.from(overMap.values()).sort((a, b) => a.over - b.over);

  return {
    innings,
    battingTeam: teamMeta(battingTeam),
    bowlingTeam: teamMeta(bowlingTeam),
    runs,
    wickets,
    legalBalls,
    overs: formatOvers(legalBalls),
    runRate: calculateRunRate(runs, legalBalls),
    target,
    extras: extrasBreakdown.total,
    extrasBreakdown,
    batting,
    bowling,
    fallOfWickets,
    overByOver,
    startedOver,
    currentOver,
    lastOverComplete,
    isComplete,
    striker: strikerStats,
    nonStriker: nonStrikerStats,
    bowler: bowlerStats,
    currentOverBalls,
    recentBalls: inningsBalls.slice(-12).map(compactBall),
    summary: summaryDoc || null
  };
}

export function getCreaseState(match, cycleBalls = [], innings = 1) {
  const sorted = [...cycleBalls].sort((a, b) => (a.seq || 0) - (b.seq || 0));
  const state = computeInningsState(match, sorted, innings);
  return {
    striker: state.striker?.name || null,
    nonStriker: state.nonStriker?.name || null,
    bowler: state.bowler?.name || getBowlerForOver(getInningsTeams(match, innings).bowlingTeam, 1),
    legalBalls: state.legalBalls,
    runs: state.runs,
    wickets: state.wickets,
    startedOver: state.startedOver,
    currentOver: state.currentOver
  };
}

function computeLeaders(innings1, innings2) {
  const battingEntries = [];
  const bowlingEntries = [];

  for (const inn of [innings1, innings2]) {
    if (!inn) continue;
    for (const b of inn.batting) {
      battingEntries.push({ ...b, team: inn.battingTeam.code, innings: inn.innings });
    }
    for (const bw of inn.bowling) {
      bowlingEntries.push({ ...bw, team: inn.bowlingTeam.code, innings: inn.innings });
    }
  }

  const topScorer =
    battingEntries.length > 0
      ? [...battingEntries].sort(
          (a, b) => b.runs - a.runs || b.strikeRate - a.strikeRate || a.balls - b.balls
        )[0]
      : null;

  const wicketBowlers = bowlingEntries.filter((bw) => bw.wickets > 0);
  const topWicketTaker =
    wicketBowlers.length > 0
      ? [...wicketBowlers].sort(
          (a, b) => b.wickets - a.wickets || a.economy - b.economy || a.runsConceded - b.runsConceded
        )[0]
      : bowlingEntries.length > 0
        ? [...bowlingEntries].sort((a, b) => a.economy - b.economy)[0]
        : null;

  const sixHitters = battingEntries.filter((b) => b.sixes > 0);
  const mostSixes =
    sixHitters.length > 0
      ? [...sixHitters].sort((a, b) => b.sixes - a.sixes || b.runs - a.runs)[0]
      : null;

  const fourHitters = battingEntries.filter((b) => b.fours > 0);
  const mostFours =
    fourHitters.length > 0
      ? [...fourHitters].sort((a, b) => b.fours - a.fours || b.runs - a.runs)[0]
      : null;

  const srPool = battingEntries.filter((b) => b.balls >= 3 && b.runs > 0);
  const srFallback = battingEntries.filter((b) => b.balls >= 1 && b.runs > 0);
  const bestStrikeRate = (srPool.length > 0 ? srPool : srFallback).sort(
    (a, b) => b.strikeRate - a.strikeRate || b.runs - a.runs
  )[0] || null;

  const econPool = bowlingEntries.filter((bw) => bw.legalBalls >= 6);
  const econFallback = bowlingEntries.filter((bw) => bw.legalBalls >= 1);
  const bestEconomy = (econPool.length > 0 ? econPool : econFallback).sort(
    (a, b) => a.economy - b.economy || b.wickets - a.wickets
  )[0] || null;

  return {
    topScorer: topScorer
      ? {
          name: topScorer.name,
          team: topScorer.team,
          innings: topScorer.innings,
          runs: topScorer.runs,
          balls: topScorer.balls,
          fours: topScorer.fours,
          sixes: topScorer.sixes,
          strikeRate: topScorer.strikeRate
        }
      : null,
    topWicketTaker: topWicketTaker
      ? {
          name: topWicketTaker.name,
          team: topWicketTaker.team,
          innings: topWicketTaker.innings,
          wickets: topWicketTaker.wickets,
          runsConceded: topWicketTaker.runsConceded,
          overs: topWicketTaker.overs,
          economy: topWicketTaker.economy
        }
      : null,
    mostSixes: mostSixes
      ? {
          name: mostSixes.name,
          team: mostSixes.team,
          innings: mostSixes.innings,
          sixes: mostSixes.sixes,
          runs: mostSixes.runs
        }
      : null,
    mostFours: mostFours
      ? {
          name: mostFours.name,
          team: mostFours.team,
          innings: mostFours.innings,
          fours: mostFours.fours,
          runs: mostFours.runs
        }
      : null,
    bestStrikeRate: bestStrikeRate
      ? {
          name: bestStrikeRate.name,
          team: bestStrikeRate.team,
          innings: bestStrikeRate.innings,
          strikeRate: bestStrikeRate.strikeRate,
          runs: bestStrikeRate.runs,
          balls: bestStrikeRate.balls
        }
      : null,
    bestEconomy: bestEconomy
      ? {
          name: bestEconomy.name,
          team: bestEconomy.team,
          innings: bestEconomy.innings,
          economy: bestEconomy.economy,
          overs: bestEconomy.overs,
          wickets: bestEconomy.wickets,
          runsConceded: bestEconomy.runsConceded
        }
      : null
  };
}

export function computeMatchSnapshot(match, cycleBalls = [], inningsSummaries = []) {
  const currentCycle = Number(match.currentCycle) || 1;
  const relevantBalls = cycleBalls
    .filter((b) => b.cycle === undefined || Number(b.cycle) === currentCycle)
    .sort((a, b) => (a.seq || 0) - (b.seq || 0));

  const summaryMap = new Map();
  for (const s of inningsSummaries || []) {
    if (s.cycle === undefined || Number(s.cycle) === currentCycle) {
      summaryMap.set(Number(s.innings), s);
    }
  }

  const innings1 = computeInningsState(match, relevantBalls, 1, null, summaryMap.get(1) || null);
  const hasInnings2 =
    Number(match.currentInnings) === 2 || relevantBalls.some((b) => Number(b.innings) === 2);
  const target = innings1.runs + 1;
  const innings2 = hasInnings2
    ? computeInningsState(match, relevantBalls, 2, target, summaryMap.get(2) || null)
    : null;

  const startedOvers = {
    1: innings1.startedOver,
    2: innings2 ? innings2.startedOver : 0
  };

  const completedOvers = [];
  for (const inn of [innings1, innings2]) {
    if (!inn) continue;
    for (const ov of inn.overByOver) {
      const endedEarly = inn.isComplete && ov.over === inn.startedOver && ov.legalBalls > 0;
      if (ov.isComplete || endedEarly) {
        completedOvers.push({
          innings: inn.innings,
          over: ov.over,
          runs: ov.runs,
          wickets: ov.wickets,
          legalBalls: ov.legalBalls,
          actualBucket: getBucketForRuns(ov.runs)
        });
      }
    }
  }

  let nextPredictableOver = null;
  if (match.status === 'completed') {
    nextPredictableOver = null;
  } else if (match.status === 'innings_break') {
    nextPredictableOver = { innings: 2, over: 1 };
  } else {
    const activeInningsNum = Number(match.currentInnings) === 2 ? 2 : 1;
    const candidateOver = startedOvers[activeInningsNum] + 1;
    if (candidateOver <= match.oversLimit) {
      nextPredictableOver = { innings: activeInningsNum, over: candidateOver };
    } else if (activeInningsNum === 1) {
      nextPredictableOver = { innings: 2, over: 1 };
    } else {
      nextPredictableOver = null;
    }
  }

  const active = Number(match.currentInnings) === 2 && innings2 ? innings2 : innings1;
  const activeTarget = active.innings === 2 ? target : null;
  const requiredRuns = activeTarget !== null ? Math.max(0, activeTarget - active.runs) : null;
  const remainingBalls =
    activeTarget !== null ? Math.max(0, match.oversLimit * 6 - active.legalBalls) : null;
  const requiredRunRate =
    activeTarget !== null && requiredRuns > 0 && remainingBalls > 0
      ? calculateRunRate(requiredRuns, remainingBalls)
      : 0;

  return {
    matchId: match.matchId,
    title: match.title,
    shortTitle: match.shortTitle,
    format: match.format,
    venue: match.venue,
    oversLimit: match.oversLimit,
    maxWickets: match.maxWickets,
    teamA: match.teamA,
    teamB: match.teamB,
    battingFirst: match.battingFirst,
    status: match.status,
    currentCycle,
    currentInnings: active.innings,
    lastSeq: match.lastSeq || 0,
    simulatorEnabled: Boolean(match.simulatorEnabled),
    simulatorPaused: Boolean(match.simulatorPaused),
    ballIntervalMs: match.ballIntervalMs,
    isLooping: Boolean(match.isLooping),
    nextTransitionAt: match.nextTransitionAt || null,
    winner: match.winner || null,
    resultText: match.resultText || null,
    innings1,
    innings2,
    current: {
      innings: active.innings,
      battingTeam: active.battingTeam,
      bowlingTeam: active.bowlingTeam,
      runs: active.runs,
      wickets: active.wickets,
      legalBalls: active.legalBalls,
      overs: active.overs,
      runRate: active.runRate,
      currentOver: active.currentOver,
      target: activeTarget,
      requiredRuns,
      remainingBalls,
      requiredRunRate,
      striker: active.striker,
      nonStriker: active.nonStriker,
      bowler: active.bowler,
      currentOverBalls: active.currentOverBalls,
      recentBalls: active.recentBalls
    },
    leaders: computeLeaders(innings1, innings2),
    startedOvers,
    completedOvers,
    nextPredictableOver,
    inningsSummaries: (inningsSummaries || []).filter(
      (s) => s.cycle === undefined || Number(s.cycle) === currentCycle
    )
  };
}

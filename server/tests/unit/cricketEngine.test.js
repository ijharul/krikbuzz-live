import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateRunRate,
  computeMatchSnapshot,
  formatOvers,
  getBucketForRuns,
  scorePredictionBucket
} from '../../src/services/cricketEngine.js';

function createBaseMatch(overrides = {}) {
  return {
    matchId: 'unit-test',
    title: 'IND vs AUS · Test',
    shortTitle: 'IND vs AUS',
    format: 'T2',
    venue: 'Test Stadium',
    oversLimit: 2,
    maxWickets: 10,
    battingFirst: 'A',
    status: 'live',
    currentCycle: 1,
    currentInnings: 1,
    lastSeq: 0,
    simulatorEnabled: false,
    simulatorPaused: false,
    ballIntervalMs: 2500,
    isLooping: false,
    teamA: {
      code: 'IND',
      name: 'India',
      color: '#1D4ED8',
      players: ['Rohit', 'Jaiswal', 'Kohli', 'Surya', 'Pant'],
      bowlers: ['Bumrah', 'Siraj']
    },
    teamB: {
      code: 'AUS',
      name: 'Australia',
      color: '#D97706',
      players: ['Head', 'Marsh', 'Smith', 'Maxwell', 'Inglis'],
      bowlers: ['Starc', 'Hazlewood']
    },
    ...overrides
  };
}

function makeBall(overrides) {
  return {
    cycle: 1,
    innings: 1,
    over: 1,
    ballInOver: 1,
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
    eventTag: null,
    teamRuns: 0,
    teamWickets: 0,
    oversText: '0.1',
    ...overrides
  };
}

describe('cricketEngine unit tests', () => {
  describe('formatOvers', () => {
    it('formats legal ball counts as overs.balls', () => {
      assert.equal(formatOvers(0), '0.0');
      assert.equal(formatOvers(1), '0.1');
      assert.equal(formatOvers(5), '0.5');
      assert.equal(formatOvers(6), '1.0');
      assert.equal(formatOvers(11), '1.5');
      assert.equal(formatOvers(12), '2.0');
    });

    it('guards negative and fractional inputs', () => {
      assert.equal(formatOvers(-3), '0.0');
      assert.equal(formatOvers(7.9), '1.1');
    });
  });

  describe('calculateRunRate', () => {
    it('returns 0 when legalBalls is 0', () => {
      assert.equal(calculateRunRate(0, 0), 0);
      assert.equal(calculateRunRate(12, 0), 0);
    });

    it('calculates run rate with 2-decimal rounding', () => {
      assert.equal(calculateRunRate(15, 6), 15);
      assert.equal(calculateRunRate(10, 4), 15);
      assert.equal(calculateRunRate(13, 7), 11.14);
      assert.equal(calculateRunRate(7, 3), 14);
    });
  });

  describe('getBucketForRuns', () => {
    it('maps run totals into exact prediction buckets', () => {
      assert.equal(getBucketForRuns(0), '0-5');
      assert.equal(getBucketForRuns(5), '0-5');
      assert.equal(getBucketForRuns(6), '6-10');
      assert.equal(getBucketForRuns(10), '6-10');
      assert.equal(getBucketForRuns(11), '11+');
      assert.equal(getBucketForRuns(24), '11+');
    });
  });

  describe('scorePredictionBucket', () => {
    it('scores exact=10, adjacent=3, opposite=0, invalid=0', () => {
      // Exact hits
      assert.equal(scorePredictionBucket('0-5', '0-5'), 10);
      assert.equal(scorePredictionBucket('6-10', '6-10'), 10);
      assert.equal(scorePredictionBucket('11+', '11+'), 10);

      // Adjacent hits
      assert.equal(scorePredictionBucket('0-5', '6-10'), 3);
      assert.equal(scorePredictionBucket('6-10', '0-5'), 3);
      assert.equal(scorePredictionBucket('6-10', '11+'), 3);
      assert.equal(scorePredictionBucket('11+', '6-10'), 3);

      // Opposite misses
      assert.equal(scorePredictionBucket('0-5', '11+'), 0);
      assert.equal(scorePredictionBucket('11+', '0-5'), 0);

      // Unknown bucket values
      assert.equal(scorePredictionBucket('invalid', '0-5'), 0);
      assert.equal(scorePredictionBucket('0-5', 'invalid'), 0);
    });
  });

  describe('computeMatchSnapshot', () => {
    it('handles wides, noballs, byes, legbyes, strike rotation, wickets, FoW, and over transitions accurately', () => {
      const match = createBaseMatch({ oversLimit: 2 });

      // Over 1 (Starc bowling to Rohit & Jaiswal):
      // seq 1: wide (1 extra, illegal -> legalBalls=0, overs='0.0', strike stays Rohit, Starc charged 1)
      // seq 2: noball (1 extra, illegal -> legalBalls=0, overs='0.0', strike stays Rohit, batter faces 1, Starc charged 1)
      // seq 3: bye 1 (1 extra, legal -> legalBalls=1, overs='0.1', strike rotates to Jaiswal, NOT charged to Starc)
      // seq 4: legbye 1 (1 extra, legal -> legalBalls=2, overs='0.2', strike rotates to Rohit, NOT charged to Starc)
      // seq 5: single off bat (legalBalls=3, overs='0.3', Rohit 1, rotates to Jaiswal)
      // seq 6: FOUR off bat (legalBalls=4, overs='0.4', Jaiswal 4, stays Jaiswal)
      // seq 7: WICKET caught Jaiswal (legalBalls=5, overs='0.5', Kohli enters at striker)
      // seq 8: single off bat by Kohli (legalBalls=6, overs='1.0', rotates to Rohit, then over-end rotates back to Kohli!)
      // Over 2 (Hazlewood bowling to Kohli & Rohit):
      // seq 9: SIX by Kohli (legalBalls=7, overs='1.1')
      // seq 10: runout of non-striker Rohit (legalBalls=8, overs='1.2', Surya replaces Rohit at nonStriker)
      const balls = [
        makeBall({ seq: 1, over: 1, ballInOver: 0, striker: 'Rohit', nonStriker: 'Jaiswal', bowler: 'Starc', extras: 1, extraType: 'wide', totalRuns: 1, isLegal: false, label: 'WD' }),
        makeBall({ seq: 2, over: 1, ballInOver: 0, striker: 'Rohit', nonStriker: 'Jaiswal', bowler: 'Starc', extras: 1, extraType: 'noball', totalRuns: 1, isLegal: false, label: 'NB' }),
        makeBall({ seq: 3, over: 1, ballInOver: 1, striker: 'Rohit', nonStriker: 'Jaiswal', bowler: 'Starc', extras: 1, extraType: 'bye', totalRuns: 1, isLegal: true, label: '1B' }),
        makeBall({ seq: 4, over: 1, ballInOver: 2, striker: 'Jaiswal', nonStriker: 'Rohit', bowler: 'Starc', extras: 1, extraType: 'legbye', totalRuns: 1, isLegal: true, label: '1LB' }),
        makeBall({ seq: 5, over: 1, ballInOver: 3, striker: 'Rohit', nonStriker: 'Jaiswal', bowler: 'Starc', runsBat: 1, totalRuns: 1, isLegal: true, label: '1' }),
        makeBall({ seq: 6, over: 1, ballInOver: 4, striker: 'Jaiswal', nonStriker: 'Rohit', bowler: 'Starc', runsBat: 4, totalRuns: 4, isLegal: true, label: '4' }),
        makeBall({ seq: 7, over: 1, ballInOver: 5, striker: 'Jaiswal', nonStriker: 'Rohit', bowler: 'Starc', isLegal: true, isWicket: true, wicketType: 'caught', dismissedPlayer: 'Jaiswal', fielder: 'Smith', label: 'W' }),
        makeBall({ seq: 8, over: 1, ballInOver: 6, striker: 'Kohli', nonStriker: 'Rohit', bowler: 'Starc', runsBat: 1, totalRuns: 1, isLegal: true, label: '1' }),
        makeBall({ seq: 9, over: 2, ballInOver: 1, striker: 'Kohli', nonStriker: 'Rohit', bowler: 'Hazlewood', runsBat: 6, totalRuns: 6, isLegal: true, label: '6' }),
        makeBall({ seq: 10, over: 2, ballInOver: 2, striker: 'Kohli', nonStriker: 'Rohit', bowler: 'Hazlewood', isLegal: true, isWicket: true, wicketType: 'runout', dismissedPlayer: 'Rohit', fielder: 'Head', label: 'W' })
      ];

      // First verify after only wide + noball: legalBalls and overs stay at 0
      const afterIllegals = computeMatchSnapshot(match, balls.slice(0, 2));
      assert.equal(afterIllegals.innings1.legalBalls, 0);
      assert.equal(afterIllegals.innings1.overs, '0.0');
      assert.equal(afterIllegals.innings1.runs, 2);
      assert.equal(afterIllegals.innings1.striker.name, 'Rohit');
      assert.equal(afterIllegals.innings1.striker.balls, 1); // noball counts as faced, wide does not

      // After bye + legbye: legalBalls increments by 2, striker is back to Rohit
      const afterByes = computeMatchSnapshot(match, balls.slice(0, 4));
      assert.equal(afterByes.innings1.legalBalls, 2);
      assert.equal(afterByes.innings1.overs, '0.2');
      assert.equal(afterByes.innings1.striker.name, 'Rohit');
      assert.equal(afterByes.innings1.nonStriker.name, 'Jaiswal');

      // After over 1 completes (seq 8: single on final ball rotates twice -> Kohli stays striker, bowler switches to Hazlewood)
      const afterOver1 = computeMatchSnapshot(match, balls.slice(0, 8));
      assert.equal(afterOver1.innings1.legalBalls, 6);
      assert.equal(afterOver1.innings1.overs, '1.0');
      assert.equal(afterOver1.innings1.striker.name, 'Kohli');
      assert.equal(afterOver1.innings1.nonStriker.name, 'Rohit');
      assert.equal(afterOver1.innings1.bowler.name, 'Hazlewood');

      // Full snapshot after seq 10
      const snap = computeMatchSnapshot(match, balls);
      const inn1 = snap.innings1;

      assert.equal(inn1.runs, 16); // 4 extras + 1 + 4 + 1 + 6
      assert.equal(inn1.wickets, 2);
      assert.equal(inn1.legalBalls, 8);
      assert.equal(inn1.overs, '1.2');
      assert.equal(inn1.runRate, 12);

      // Extras breakdown
      assert.deepEqual(inn1.extrasBreakdown, {
        wide: 1,
        noball: 1,
        bye: 1,
        legbye: 1,
        total: 4
      });
      assert.equal(inn1.extras, 4);

      // Wicket replacement: non-striker Rohit runout replaced by Surya
      assert.equal(inn1.striker.name, 'Kohli');
      assert.equal(inn1.nonStriker.name, 'Surya');

      // Fall of wickets
      assert.equal(inn1.fallOfWickets.length, 2);
      assert.deepEqual(inn1.fallOfWickets[0], {
        wicketNumber: 1,
        player: 'Jaiswal',
        runs: 9,
        overs: '0.5',
        over: 1,
        ballInOver: 5,
        wicketType: 'caught'
      });
      assert.deepEqual(inn1.fallOfWickets[1], {
        wicketNumber: 2,
        player: 'Rohit',
        runs: 16,
        overs: '1.2',
        over: 2,
        ballInOver: 2,
        wicketType: 'runout'
      });

      // Bowler charges: Starc gets wide + noball + 1 + 4 + 1 = 8 (NOT bye/legbye), 1 wicket
      const starc = inn1.bowling.find((b) => b.name === 'Starc');
      assert.equal(starc.legalBalls, 6);
      assert.equal(starc.runsConceded, 8);
      assert.equal(starc.wickets, 1);
      assert.equal(starc.wides, 1);
      assert.equal(starc.noBalls, 1);

      // Runout is NOT credited to Hazlewood
      const hazlewood = inn1.bowling.find((b) => b.name === 'Hazlewood');
      assert.equal(hazlewood.wickets, 0);
      assert.equal(hazlewood.runsConceded, 6);

      // Leaders
      assert.equal(snap.leaders.topScorer.name, 'Kohli');
      assert.equal(snap.leaders.topScorer.runs, 7);
      assert.equal(snap.leaders.topWicketTaker.name, 'Starc');
      assert.equal(snap.leaders.topWicketTaker.wickets, 1);
      assert.equal(snap.leaders.mostSixes.name, 'Kohli');
      assert.equal(snap.leaders.mostFours.name, 'Jaiswal');
    });

    it('tracks startedOvers and nextPredictableOver across innings 1 -> innings_break -> innings 2 -> completed', () => {
      const matchPre = createBaseMatch({ oversLimit: 2, status: 'live', currentInnings: 1 });
      const snapPre = computeMatchSnapshot(matchPre, []);
      assert.deepEqual(snapPre.startedOvers, { 1: 0, 2: 0 });
      assert.deepEqual(snapPre.nextPredictableOver, { innings: 1, over: 1 });

      const inn1Over1 = Array.from({ length: 6 }, (_, i) =>
        makeBall({
          seq: i + 1,
          innings: 1,
          over: 1,
          ballInOver: i + 1,
          striker: 'Rohit',
          nonStriker: 'Jaiswal',
          bowler: 'Starc',
          runsBat: 1,
          totalRuns: 1,
          isLegal: true,
          label: '1'
        })
      );

      // During innings 1 over 1 (after 1 ball)
      const snapInn1O1 = computeMatchSnapshot(matchPre, inn1Over1.slice(0, 1));
      assert.deepEqual(snapInn1O1.startedOvers, { 1: 1, 2: 0 });
      assert.deepEqual(snapInn1O1.nextPredictableOver, { innings: 1, over: 2 });

      // Innings 1 over 2 completes -> innings_break
      const inn1Over2 = Array.from({ length: 6 }, (_, i) =>
        makeBall({
          seq: i + 7,
          innings: 1,
          over: 2,
          ballInOver: i + 1,
          striker: 'Rohit',
          nonStriker: 'Jaiswal',
          bowler: 'Hazlewood',
          runsBat: 2,
          totalRuns: 2,
          isLegal: true,
          label: '2'
        })
      );
      const allInn1 = [...inn1Over1, ...inn1Over2];
      const matchBreak = createBaseMatch({ oversLimit: 2, status: 'innings_break', currentInnings: 1 });
      const snapBreak = computeMatchSnapshot(matchBreak, allInn1);
      assert.deepEqual(snapBreak.startedOvers, { 1: 2, 2: 0 });
      assert.deepEqual(snapBreak.nextPredictableOver, { innings: 2, over: 1 });

      // Innings 2 live, over 1 started
      const inn2Over1 = [
        makeBall({
          seq: 13,
          innings: 2,
          over: 1,
          ballInOver: 1,
          striker: 'Head',
          nonStriker: 'Marsh',
          bowler: 'Bumrah',
          runsBat: 4,
          totalRuns: 4,
          isLegal: true,
          label: '4'
        })
      ];
      const matchInn2 = createBaseMatch({ oversLimit: 2, status: 'live', currentInnings: 2 });
      const snapInn2 = computeMatchSnapshot(matchInn2, [...allInn1, ...inn2Over1]);
      assert.deepEqual(snapInn2.startedOvers, { 1: 2, 2: 1 });
      assert.deepEqual(snapInn2.nextPredictableOver, { innings: 2, over: 2 });
      assert.equal(snapInn2.current.target, 19); // 6*1 + 6*2 + 1
      assert.equal(snapInn2.current.requiredRuns, 15);
      assert.equal(snapInn2.current.remainingBalls, 11);

      // Innings 2 over 2 started -> no more unstarted overs left
      const inn2Over2Ball1 = makeBall({
        seq: 14,
        innings: 2,
        over: 2,
        ballInOver: 1,
        striker: 'Head',
        nonStriker: 'Marsh',
        bowler: 'Siraj',
        runsBat: 0,
        totalRuns: 0,
        isLegal: true,
        label: '0'
      });
      const snapInn2O2 = computeMatchSnapshot(matchInn2, [...allInn1, ...inn2Over1, inn2Over2Ball1]);
      assert.deepEqual(snapInn2O2.startedOvers, { 1: 2, 2: 2 });
      assert.equal(snapInn2O2.nextPredictableOver, null);

      // Completed match -> nextPredictableOver is null
      const matchDone = createBaseMatch({ oversLimit: 2, status: 'completed', currentInnings: 2 });
      const snapDone = computeMatchSnapshot(matchDone, [...allInn1, ...inn2Over1]);
      assert.equal(snapDone.nextPredictableOver, null);
    });
  });
});

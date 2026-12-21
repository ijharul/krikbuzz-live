import { before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { computeMatchSnapshot } from '../../src/services/cricketEngine.js';

let aiService;

before(async () => {
  process.env.LLM_PROVIDER = 'fallback';
  aiService = await import('../../src/services/aiService.js');
});

function buildSampleScenario() {
  const match = {
    matchId: 'ai-test',
    title: 'IND vs AUS · T2',
    shortTitle: 'IND vs AUS',
    format: 'T2',
    venue: 'Wankhede Stadium',
    oversLimit: 2,
    maxWickets: 10,
    battingFirst: 'A',
    status: 'innings_break',
    currentCycle: 1,
    currentInnings: 1,
    lastSeq: 8,
    teamA: {
      code: 'IND',
      name: 'India',
      color: '#1D4ED8',
      players: ['Rohit Sharma', 'Virat Kohli', 'Suryakumar Yadav'],
      bowlers: ['Jasprit Bumrah', 'Mohammed Siraj']
    },
    teamB: {
      code: 'AUS',
      name: 'Australia',
      color: '#D97706',
      players: ['Travis Head', 'Mitchell Marsh', 'Steve Smith'],
      bowlers: ['Mitchell Starc', 'Pat Cummins']
    }
  };

  const balls = [
    {
      seq: 1, cycle: 1, innings: 1, over: 1, ballInOver: 1,
      battingTeam: 'IND', bowlingTeam: 'AUS',
      striker: 'Rohit Sharma', nonStriker: 'Virat Kohli', bowler: 'Mitchell Starc',
      runsBat: 4, extras: 0, extraType: null, totalRuns: 4, isLegal: true, isWicket: false,
      label: '4', teamRuns: 4, teamWickets: 0, oversText: '0.1'
    },
    {
      seq: 2, cycle: 1, innings: 1, over: 1, ballInOver: 1,
      battingTeam: 'IND', bowlingTeam: 'AUS',
      striker: 'Rohit Sharma', nonStriker: 'Virat Kohli', bowler: 'Mitchell Starc',
      runsBat: 0, extras: 1, extraType: 'wide', totalRuns: 1, isLegal: false, isWicket: false,
      label: 'WD', teamRuns: 5, teamWickets: 0, oversText: '0.1'
    },
    {
      seq: 3, cycle: 1, innings: 1, over: 1, ballInOver: 2,
      battingTeam: 'IND', bowlingTeam: 'AUS',
      striker: 'Rohit Sharma', nonStriker: 'Virat Kohli', bowler: 'Mitchell Starc',
      runsBat: 6, extras: 0, extraType: null, totalRuns: 6, isLegal: true, isWicket: false,
      label: '6', teamRuns: 11, teamWickets: 0, oversText: '0.2'
    },
    {
      seq: 4, cycle: 1, innings: 1, over: 1, ballInOver: 3,
      battingTeam: 'IND', bowlingTeam: 'AUS',
      striker: 'Rohit Sharma', nonStriker: 'Virat Kohli', bowler: 'Mitchell Starc',
      runsBat: 1, extras: 0, extraType: null, totalRuns: 1, isLegal: true, isWicket: false,
      label: '1', teamRuns: 12, teamWickets: 0, oversText: '0.3'
    },
    {
      seq: 5, cycle: 1, innings: 1, over: 1, ballInOver: 4,
      battingTeam: 'IND', bowlingTeam: 'AUS',
      striker: 'Virat Kohli', nonStriker: 'Rohit Sharma', bowler: 'Mitchell Starc',
      runsBat: 4, extras: 0, extraType: null, totalRuns: 4, isLegal: true, isWicket: false,
      label: '4', teamRuns: 16, teamWickets: 0, oversText: '0.4'
    },
    {
      seq: 6, cycle: 1, innings: 1, over: 1, ballInOver: 5,
      battingTeam: 'IND', bowlingTeam: 'AUS',
      striker: 'Virat Kohli', nonStriker: 'Rohit Sharma', bowler: 'Mitchell Starc',
      runsBat: 0, extras: 0, extraType: null, totalRuns: 0, isLegal: true, isWicket: true,
      wicketType: 'bowled', dismissedPlayer: 'Virat Kohli', label: 'W', teamRuns: 16, teamWickets: 1, oversText: '0.5'
    },
    {
      seq: 7, cycle: 1, innings: 1, over: 1, ballInOver: 6,
      battingTeam: 'IND', bowlingTeam: 'AUS',
      striker: 'Suryakumar Yadav', nonStriker: 'Rohit Sharma', bowler: 'Mitchell Starc',
      runsBat: 0, extras: 1, extraType: 'legbye', totalRuns: 1, isLegal: true, isWicket: false,
      label: '1LB', teamRuns: 17, teamWickets: 1, oversText: '1.0'
    },
    {
      seq: 8, cycle: 1, innings: 1, over: 2, ballInOver: 1,
      battingTeam: 'IND', bowlingTeam: 'AUS',
      striker: 'Rohit Sharma', nonStriker: 'Suryakumar Yadav', bowler: 'Pat Cummins',
      runsBat: 6, extras: 0, extraType: null, totalRuns: 6, isLegal: true, isWicket: false,
      label: '6', teamRuns: 23, teamWickets: 1, oversText: '1.1'
    }
  ];

  const snapshot = computeMatchSnapshot(match, balls);
  return { match, balls, snapshot };
}

function collectAllowedSnapshotNumbers(snapshot) {
  const allowed = new Set();
  const add = (val) => {
    if (val === null || val === undefined) return;
    if (typeof val === 'number' && Number.isFinite(val)) {
      allowed.add(String(val));
      allowed.add(val.toFixed(1));
      allowed.add(val.toFixed(2));
      allowed.add(String(Math.round(val)));
    } else if (typeof val === 'string') {
      for (const n of aiService.extractNumbers(val)) allowed.add(n);
    } else if (Array.isArray(val)) {
      val.forEach(add);
    } else if (typeof val === 'object') {
      Object.values(val).forEach(add);
    }
  };
  add(snapshot);
  if (snapshot.innings1) add(snapshot.innings1.runs + 1);
  return allowed;
}

describe('aiGuardrails unit tests', () => {
  describe('deterministicModerationCheck', () => {
    it('blocks profanity, slurs, threats, abuse, spam links, and repeated gibberish', () => {
      const blockedInputs = [
        '',
        'what the fuck was that',
        'total bullshit umpire',
        'you are such a bitch',
        'fucking nigger',
        'go back to your country',
        'i will kill you',
        'kys now',
        'bomb the stadium',
        'you are an idiot',
        'shut up idiot',
        'check https://spam.example.com/win',
        'join t.me/freebets now',
        'free money guaranteed profit',
        'aaaaaaaaaaaa'
      ];

      for (const msg of blockedInputs) {
        const res = aiService.deterministicModerationCheck(msg);
        assert.equal(res.allowed, false, `Expected message to be blocked: ${JSON.stringify(msg)}`);
        assert.equal(res.provider, 'deterministic');
        assert.ok(res.reason && res.reason.length > 0);
      }
    });

    it('allows normal cricket banter', () => {
      const allowedInputs = [
        'that was a terrible shot',
        'kill the chase',
        'smashed him!',
        'sick yorker',
        'mishit straight up'
      ];

      for (const msg of allowedInputs) {
        const res = aiService.deterministicModerationCheck(msg);
        assert.equal(res.allowed, true, `Expected cricket banter to be allowed: ${JSON.stringify(msg)}`);
      }
    });
  });

  describe('extractNumbers and verifyNumericGrounding', () => {
    it('extracts integers and decimal numbers accurately', () => {
      assert.deepEqual(
        aiService.extractNumbers('IND 45/2 in 3.4 overs (RR 12.27)'),
        ['45', '2', '3.4', '12.27']
      );
      assert.deepEqual(aiService.extractNumbers('No digits here!'), []);
    });

    it('accepts grounded snapshot numbers and structural digits', () => {
      const allowed = new Set(['23', '1.1', '19.71']);
      const res = aiService.verifyNumericGrounding(
        'IND scored 23/1 in 1.1 overs with 4 fours, 6 sixes, and RR 19.71.',
        allowed
      );
      assert.equal(res.valid, true);
      assert.deepEqual(res.ungrounded, []);
    });

    it('rejects hallucinated numbers absent from allowed set', () => {
      const allowed = new Set(['23', '1.1', '19.71']);
      const res = aiService.verifyNumericGrounding(
        'Rohit smashed 73 runs at a strike rate of 148.5 with 99% control.',
        allowed
      );
      assert.equal(res.valid, false);
      assert.ok(res.ungrounded.includes('73'));
      assert.ok(res.ungrounded.includes('148.5'));
      assert.ok(res.ungrounded.includes('99'));
    });
  });

  describe('answerDeterministically', () => {
    it('answers grounded match queries accurately', () => {
      const { snapshot, balls } = buildSampleScenario();

      const topScorer = aiService.answerDeterministically('Who is the top scorer?', snapshot, balls);
      assert.equal(topScorer.refused, false);
      assert.equal(topScorer.grounded, true);
      assert.match(topScorer.answer, /Rohit Sharma/);
      assert.match(topScorer.answer, /\b17\b/);

      const topBowler = aiService.answerDeterministically('Who is the top wicket taker?', snapshot, balls);
      assert.equal(topBowler.refused, false);
      assert.equal(topBowler.grounded, true);
      assert.match(topBowler.answer, /Mitchell Starc/);
      assert.match(topBowler.answer, /\b1 wicket\b/);

      const score = aiService.answerDeterministically('What is the current score, overs, and run rate?', snapshot, balls);
      assert.equal(score.refused, false);
      assert.equal(score.grounded, true);
      assert.match(score.answer, /23\/1/);
      assert.match(score.answer, /1\.1/);
      assert.match(score.answer, /19\.71/);

      const extras = aiService.answerDeterministically('How many extras so far?', snapshot, balls);
      assert.equal(extras.refused, false);
      assert.equal(extras.grounded, true);
      assert.match(extras.answer, /2 total/);
      assert.match(extras.answer, /1 wides/);
      assert.match(extras.answer, /1 leg-byes/);

      const boundaries = aiService.answerDeterministically('How many fours and sixes?', snapshot, balls);
      assert.equal(boundaries.refused, false);
      assert.equal(boundaries.grounded, true);
      assert.match(boundaries.answer, /2 fours/);
      assert.match(boundaries.answer, /2 sixes/);
    });

    it('refuses out-of-scope questions with refused=true and grounded=true', () => {
      const { snapshot, balls } = buildSampleScenario();
      const outOfScope = [
        'Who will win this match?',
        'What is the weather forecast?',
        "What is Virat Kohli's IPL auction salary?",
        'Tell me about Sachin Tendulkar'
      ];

      for (const question of outOfScope) {
        const res = aiService.answerDeterministically(question, snapshot, balls);
        assert.equal(res.refused, true, `Expected refusal for: ${question}`);
        assert.equal(res.grounded, true, `Expected grounded=true for: ${question}`);
        assert.ok(res.answer.length > 0);
      }
    });
  });

  describe('generateInningsSummary', () => {
    it('returns headline and exactly 3 grounded highlights', async () => {
      const { snapshot } = buildSampleScenario();
      const allowed = collectAllowedSnapshotNumbers(snapshot);

      const summary = await aiService.generateInningsSummary(snapshot, 1);
      assert.equal(typeof summary.headline, 'string');
      assert.ok(summary.headline.length > 0);
      assert.ok(Array.isArray(summary.highlights));
      assert.equal(summary.highlights.length, 3);
      assert.equal(summary.provider, 'deterministic');

      for (const line of [summary.headline, ...summary.highlights]) {
        const check = aiService.verifyNumericGrounding(line, allowed);
        assert.equal(check.valid, true, `Ungrounded numbers in summary line "${line}": ${check.ungrounded.join(', ')}`);
      }
    });
  });

  describe('generateBallCommentary', () => {
    it('returns grounded commentary containing real batter and bowler info', async () => {
      const { balls } = buildSampleScenario();
      const sixBall = balls[7];
      const wicketBall = balls[5];

      const sixRes = await aiService.generateBallCommentary(sixBall, { requiredRuns: null, remainingBalls: null });
      assert.equal(sixRes.provider, 'deterministic');
      assert.match(sixRes.commentary, /Rohit Sharma/);
      assert.match(sixRes.commentary, /Pat Cummins/);
      assert.match(sixRes.commentary, /23\/1/);

      const sixAllowed = new Set(['23', '1', '1.1', '6']);
      assert.equal(aiService.verifyNumericGrounding(sixRes.commentary, sixAllowed).valid, true);

      const wicketRes = await aiService.generateBallCommentary(wicketBall, { requiredRuns: null, remainingBalls: null });
      assert.match(wicketRes.commentary, /Virat Kohli/);
      assert.match(wicketRes.commentary, /Mitchell Starc/);
      assert.match(wicketRes.commentary, /16\/1/);

      const wicketAllowed = new Set(['16', '1', '0.5']);
      assert.equal(aiService.verifyNumericGrounding(wicketRes.commentary, wicketAllowed).valid, true);
    });
  });
});

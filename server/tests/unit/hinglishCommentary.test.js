import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { formatBallCommentary } from '../../../client/src/lib/hinglishCommentary.js';

function makeBall(overrides = {}) {
  return {
    seq: 1,
    battingTeam: 'IND',
    striker: 'Kohli',
    bowler: 'Starc',
    fielder: null,
    runsBat: 0,
    extras: 0,
    extraType: null,
    totalRuns: 0,
    isWicket: false,
    wicketType: null,
    dismissedPlayer: null,
    teamRuns: 45,
    teamWickets: 1,
    oversText: '4.2',
    commentary: 'Full and straight, solidly defended back to the bowler.',
    ...overrides
  };
}

function extractNumbers(text) {
  return String(text || '').match(/\d+(?:\.\d+)?/g) || [];
}

function collectAllowedNumbers(ball) {
  const allowed = new Set();
  const fields = [
    ball.runsBat,
    ball.extras,
    ball.totalRuns,
    ball.teamRuns,
    ball.teamWickets,
    ball.oversText
  ];
  for (const field of fields) {
    if (field === null || field === undefined) continue;
    for (const token of extractNumbers(String(field))) {
      allowed.add(token);
    }
  }
  return allowed;
}

describe('formatBallCommentary', () => {
  it('returns empty string for null or undefined ball', () => {
    assert.equal(formatBallCommentary(null), '');
    assert.equal(formatBallCommentary(undefined, 'hinglish'), '');
  });

  it('returns ball.commentary verbatim (trimmed) for English mode', () => {
    const ball = makeBall({ commentary: '  Crisp drive through extra cover.  ' });
    assert.equal(formatBallCommentary(ball, 'en'), 'Crisp drive through extra cover.');
    assert.equal(formatBallCommentary(ball), 'Crisp drive through extra cover.');
    assert.equal(formatBallCommentary(makeBall({ commentary: null }), 'en'), '');
  });

  it('produces grounded Hinglish for six, four, dot, single, two, three', () => {
    const six = formatBallCommentary(
      makeBall({ seq: 3, runsBat: 6, totalRuns: 6, teamRuns: 51, oversText: '4.3' }),
      'hinglish'
    );
    assert.match(six, /chakka|maximum/i);
    assert.match(six, /Kohli/);
    assert.match(six, /Starc/);
    assert.match(six, /IND 51\/1 \(4\.3\)\./);

    const four = formatBallCommentary(
      makeBall({ seq: 4, runsBat: 4, totalRuns: 4, teamRuns: 55, oversText: '4.4' }),
      'hinglish'
    );
    assert.match(four, /chauka|boundary/i);
    assert.match(four, /IND 55\/1 \(4\.4\)\./);

    const dot = formatBallCommentary(makeBall({ seq: 5, runsBat: 0, totalRuns: 0 }), 'hinglish');
    assert.match(dot, /koi run nahi|dot ball/i);
    assert.match(dot, /IND 45\/1 \(4\.2\)\./);

    const single = formatBallCommentary(
      makeBall({ seq: 6, runsBat: 1, totalRuns: 1, teamRuns: 46 }),
      'hinglish'
    );
    assert.match(single, /single/i);
    assert.match(single, /IND 46\/1 \(4\.2\)\./);

    const two = formatBallCommentary(
      makeBall({ seq: 7, runsBat: 2, totalRuns: 2, teamRuns: 47 }),
      'hinglish'
    );
    assert.match(two, /double/i);
    assert.match(two, /IND 47\/1 \(4\.2\)\./);

    const three = formatBallCommentary(
      makeBall({ seq: 8, runsBat: 3, totalRuns: 3, teamRuns: 48 }),
      'hinglish'
    );
    assert.match(three, /triple/i);
    assert.match(three, /IND 48\/1 \(4\.2\)\./);
  });

  it('produces grounded Hinglish for wicket types (bowled, caught, lbw, runout, stumped)', () => {
    const bowled = formatBallCommentary(
      makeBall({
        seq: 10,
        isWicket: true,
        wicketType: 'bowled',
        dismissedPlayer: 'Kohli',
        teamWickets: 2
      }),
      'hinglish'
    );
    assert.match(bowled, /bowled/i);
    assert.match(bowled, /Kohli/);
    assert.match(bowled, /Starc/);
    assert.match(bowled, /IND 45\/2 \(4\.2\)\./);

    const caught = formatBallCommentary(
      makeBall({
        seq: 11,
        isWicket: true,
        wicketType: 'caught',
        dismissedPlayer: 'Rohit',
        fielder: 'Maxwell',
        teamWickets: 2
      }),
      'hinglish'
    );
    assert.match(caught, /catch|caught/i);
    assert.match(caught, /Rohit/);
    assert.match(caught, /Maxwell/);
    assert.match(caught, /IND 45\/2 \(4\.2\)\./);

    const lbw = formatBallCommentary(
      makeBall({
        seq: 12,
        isWicket: true,
        wicketType: 'lbw',
        dismissedPlayer: 'Gill',
        teamWickets: 2
      }),
      'hinglish'
    );
    assert.match(lbw, /LBW/);
    assert.match(lbw, /Gill/);

    const runout = formatBallCommentary(
      makeBall({
        seq: 13,
        isWicket: true,
        wicketType: 'runout',
        dismissedPlayer: 'Surya',
        fielder: 'Smith',
        teamWickets: 2
      }),
      'hinglish'
    );
    assert.match(runout, /run out/i);
    assert.match(runout, /Surya/);
    assert.match(runout, /Smith/);

    const stumped = formatBallCommentary(
      makeBall({
        seq: 14,
        isWicket: true,
        wicketType: 'stumped',
        dismissedPlayer: 'Pant',
        fielder: 'Inglis',
        teamWickets: 2
      }),
      'hinglish'
    );
    assert.match(stumped, /stump/i);
    assert.match(stumped, /Pant/);
    assert.match(stumped, /Inglis/);
  });

  it('produces grounded Hinglish for wide, noball, bye, and legbye', () => {
    const wide = formatBallCommentary(
      makeBall({ seq: 20, extraType: 'wide', extras: 1, totalRuns: 1, teamRuns: 46 }),
      'hinglish'
    );
    assert.match(wide, /wide/i);
    assert.match(wide, /Starc/);
    assert.match(wide, /IND 46\/1 \(4\.2\)\./);

    const wideFive = formatBallCommentary(
      makeBall({ seq: 21, extraType: 'wide', extras: 5, totalRuns: 5, teamRuns: 50 }),
      'hinglish'
    );
    assert.match(wideFive, /wide/i);
    assert.match(wideFive, /5 extra run/i);

    const noball = formatBallCommentary(
      makeBall({ seq: 22, extraType: 'noball', extras: 1, runsBat: 0, totalRuns: 1, teamRuns: 46 }),
      'hinglish'
    );
    assert.match(noball, /no ball/i);
    assert.match(noball, /IND 46\/1 \(4\.2\)\./);

    const noballFour = formatBallCommentary(
      makeBall({ seq: 23, extraType: 'noball', extras: 1, runsBat: 4, totalRuns: 5, teamRuns: 50 }),
      'hinglish'
    );
    assert.match(noballFour, /no ball/i);
    assert.match(noballFour, /4 run/i);

    const bye = formatBallCommentary(
      makeBall({ seq: 24, extraType: 'bye', extras: 1, totalRuns: 1, teamRuns: 46 }),
      'hinglish'
    );
    assert.match(bye, /bye/i);

    const legbye = formatBallCommentary(
      makeBall({ seq: 25, extraType: 'legbye', extras: 2, totalRuns: 2, teamRuns: 47 }),
      'hinglish'
    );
    assert.match(legbye, /leg bye/i);
    assert.match(legbye, /2 leg bye run/i);
  });

  it('is deterministic for the same seq and varies across different seq values', () => {
    const ballA = makeBall({ seq: 42, runsBat: 6, totalRuns: 6, teamRuns: 51 });
    assert.equal(formatBallCommentary(ballA, 'hinglish'), formatBallCommentary({ ...ballA }, 'hinglish'));

    const variants = new Set([0, 1, 2].map((seq) => formatBallCommentary({ ...ballA, seq }, 'hinglish')));
    assert.equal(variants.size, 3);
  });

  it('never invents numbers outside the ball fields', () => {
    const cases = [
      makeBall({ seq: 0, runsBat: 0, extras: 0, totalRuns: 0, teamRuns: 12, teamWickets: 0, oversText: '1.1' }),
      makeBall({ seq: 1, runsBat: 1, extras: 0, totalRuns: 1, teamRuns: 13, teamWickets: 0, oversText: '1.2' }),
      makeBall({ seq: 2, runsBat: 2, extras: 0, totalRuns: 2, teamRuns: 15, teamWickets: 0, oversText: '1.3' }),
      makeBall({ seq: 3, runsBat: 3, extras: 0, totalRuns: 3, teamRuns: 18, teamWickets: 0, oversText: '1.4' }),
      makeBall({ seq: 4, runsBat: 4, extras: 0, totalRuns: 4, teamRuns: 22, teamWickets: 0, oversText: '1.5' }),
      makeBall({ seq: 5, runsBat: 6, extras: 0, totalRuns: 6, teamRuns: 28, teamWickets: 0, oversText: '2.0' }),
      makeBall({ seq: 6, extraType: 'wide', extras: 1, totalRuns: 1, teamRuns: 29, teamWickets: 0, oversText: '2.0' }),
      makeBall({ seq: 7, extraType: 'noball', extras: 1, runsBat: 4, totalRuns: 5, teamRuns: 34, teamWickets: 0, oversText: '2.0' }),
      makeBall({ seq: 8, extraType: 'bye', extras: 2, totalRuns: 2, teamRuns: 36, teamWickets: 0, oversText: '2.1' }),
      makeBall({ seq: 9, extraType: 'legbye', extras: 1, totalRuns: 1, teamRuns: 37, teamWickets: 0, oversText: '2.2' }),
      makeBall({ seq: 10, isWicket: true, wicketType: 'bowled', dismissedPlayer: 'Kohli', teamRuns: 37, teamWickets: 1, oversText: '2.3' }),
      makeBall({ seq: 11, isWicket: true, wicketType: 'caught', dismissedPlayer: 'Gill', fielder: 'Head', teamRuns: 37, teamWickets: 2, oversText: '2.4' }),
      makeBall({ seq: 12, isWicket: true, wicketType: 'runout', dismissedPlayer: 'Surya', fielder: 'Smith', teamRuns: 37, teamWickets: 3, oversText: '2.5' }),
      makeBall({ seq: 13, isWicket: true, wicketType: 'stumped', dismissedPlayer: 'Pant', fielder: 'Inglis', teamRuns: 37, teamWickets: 4, oversText: '3.0' }),
      makeBall({ seq: 14, isWicket: true, wicketType: 'lbw', dismissedPlayer: 'Jadeja', teamRuns: 37, teamWickets: 5, oversText: '3.1' }),
      makeBall({ seq: 15, runsBat: 5, totalRuns: 5, teamRuns: 42, teamWickets: 5, oversText: '3.2' }),
      makeBall({ seq: 16, runsBat: 0, totalRuns: 0, teamRuns: null, teamWickets: null, oversText: null })
    ];

    for (const ball of cases) {
      const output = formatBallCommentary(ball, 'hinglish');
      assert.ok(output.length > 0);
      const allowed = collectAllowedNumbers(ball);
      const emitted = extractNumbers(output);
      for (const token of emitted) {
        assert.ok(
          allowed.has(token),
          `Unexpected number "${token}" in "${output}" for ball seq=${ball.seq}; allowed=${[...allowed].join(',')}`
        );
      }
    }
  });
});

// Pure deterministic cricket helper calculations for UI charts, win probability,
// partnerships, and over-by-over summaries. Strictly derived from recorded balls.

export function getCycleBalls(balls = [], match = null) {
  if (!Array.isArray(balls) || balls.length === 0) return [];
  const activeCycle = Number(match?.currentCycle || 0);
  const filtered =
    activeCycle > 0
      ? balls.filter((b) => !b.cycle || Number(b.cycle) === activeCycle)
      : balls;
  return [...filtered].sort((a, b) => Number(a.seq || 0) - Number(b.seq || 0));
}

export function getTeamColor(teamCode, match, fallback = '#2563EB') {
  const code = String(teamCode || '').toUpperCase();
  if (match?.teamA?.code?.toUpperCase() === code && match.teamA.color) {
    return match.teamA.color;
  }
  if (match?.teamB?.code?.toUpperCase() === code && match.teamB.color) {
    return match.teamB.color;
  }
  const presets = {
    IND: '#1D4ED8',
    AUS: '#D97706',
    MI: '#0284C7',
    CSK: '#CA8A04',
    RCB: '#DC2626',
    ENG: '#1E40AF',
    PAK: '#15803D',
    SA: '#059669',
    NZ: '#374151'
  };
  return presets[code] || fallback;
}

export function getBallBadgeStyle(ball) {
  if (!ball) {
    return {
      text: '·',
      cls: 'bg-[#E9EDF3] text-[#475569] dark:bg-[#1E2B42] dark:text-[#94A3B8]'
    };
  }
  if (ball.isWicket || ball.eventTag === 'WICKET') {
    return {
      text: 'W',
      cls: 'bg-[#DC2626] text-white dark:bg-[#E14A4A] dark:text-white'
    };
  }
  if (ball.extraType === 'wide') {
    return {
      text: ball.extras > 1 ? `Wd+${ball.extras - 1}` : 'Wd',
      cls: 'bg-[#FEF3C7] text-[#92400E] border border-[#F5D08A] dark:bg-[#2A261B] dark:text-[#E9C46A] dark:border-[#4A3F25]'
    };
  }
  if (ball.extraType === 'noball') {
    return {
      text: ball.runsBat > 0 ? `Nb+${ball.runsBat}` : 'Nb',
      cls: 'bg-[#FEF3C7] text-[#92400E] border border-[#F5D08A] dark:bg-[#2A261B] dark:text-[#E9C46A] dark:border-[#4A3F25]'
    };
  }
  if (ball.extraType === 'bye') {
    return {
      text: `${ball.totalRuns || ball.extras || 0}B`,
      cls: 'bg-[#FEF3C7] text-[#92400E] border border-[#F5D08A] dark:bg-[#2A261B] dark:text-[#E9C46A] dark:border-[#4A3F25]'
    };
  }
  if (ball.extraType === 'legbye') {
    return {
      text: `${ball.totalRuns || ball.extras || 0}Lb`,
      cls: 'bg-[#FEF3C7] text-[#92400E] border border-[#F5D08A] dark:bg-[#2A261B] dark:text-[#E9C46A] dark:border-[#4A3F25]'
    };
  }
  const batRuns = Number(ball.runsBat ?? ball.totalRuns ?? 0);
  if (ball.eventTag === 'SIX' || batRuns === 6) {
    return {
      text: '6',
      cls: 'bg-[#5B4BC4] text-white dark:bg-[#6E60D3] dark:text-white'
    };
  }
  if (ball.eventTag === 'FOUR' || batRuns === 4) {
    return {
      text: '4',
      cls: 'bg-[#0052CC] text-white dark:bg-[#2F72E8] dark:text-white'
    };
  }
  const total = Number(ball.totalRuns ?? batRuns);
  if (total === 0) {
    return {
      text: '0',
      cls: 'bg-[#E9EDF3] text-[#475569] dark:bg-[#1E2B42] dark:text-[#94A3B8]'
    };
  }
  return {
    text: String(total),
    cls: 'bg-[#E1F4EC] text-[#0F6E4A] dark:bg-[#17302C] dark:text-[#5FD3A8]'
  };
}

export function computeCurrentPartnership(balls = [], innings = 1, match = null) {
  const sorted = getCycleBalls(balls, match).filter(
    (b) => Number(b.innings || 1) === Number(innings)
  );
  if (sorted.length === 0) return { runs: 0, balls: 0 };

  let lastWicketIdx = -1;
  for (let i = sorted.length - 1; i >= 0; i -= 1) {
    if (sorted[i].isWicket) {
      lastWicketIdx = i;
      break;
    }
  }
  const segment = sorted.slice(lastWicketIdx + 1);
  let runs = 0;
  let legalCount = 0;
  for (const b of segment) {
    runs += Number(b.totalRuns || 0);
    if (b.isLegal !== false) legalCount += 1;
  }
  return { runs, balls: legalCount };
}

export function computeWinProbability({
  status,
  winner,
  currentInnings,
  battingTeamCode,
  bowlingTeamCode,
  runs,
  wickets,
  legalBalls,
  oversLimit,
  maxWickets = 10,
  target
}) {
  if (!battingTeamCode || !bowlingTeamCode) return null;

  if (status === 'completed') {
    if (!winner || winner === 'TIE') {
      return {
        battingPct: 50,
        bowlingPct: 50,
        battingTeam: battingTeamCode,
        bowlingTeam: bowlingTeamCode,
        label: 'Match tied'
      };
    }
    const batWon = String(winner).toUpperCase() === String(battingTeamCode).toUpperCase();
    return {
      battingPct: batWon ? 100 : 0,
      bowlingPct: batWon ? 0 : 100,
      battingTeam: battingTeamCode,
      bowlingTeam: bowlingTeamCode,
      label: 'Final result'
    };
  }

  const totalBalls = Math.max(6, Number(oversLimit || 6) * 6);
  const wicketsInHand = Math.max(0, Number(maxWickets || 10) - Number(wickets || 0));

  if (Number(currentInnings) === 2 && target !== null && target !== undefined) {
    const runsNeeded = Math.max(0, Number(target) - Number(runs || 0));
    const ballsLeft = Math.max(0, totalBalls - Number(legalBalls || 0));
    if (runsNeeded <= 0) {
      return {
        battingPct: 100,
        bowlingPct: 0,
        battingTeam: battingTeamCode,
        bowlingTeam: bowlingTeamCode,
        label: 'Chase complete'
      };
    }
    if (ballsLeft <= 0 || wicketsInHand <= 0) {
      return {
        battingPct: 0,
        bowlingPct: 100,
        battingTeam: battingTeamCode,
        bowlingTeam: bowlingTeamCode,
        label: 'Defended'
      };
    }
    const rrr = (runsNeeded * 6) / ballsLeft;
    const parRrr = Math.max(6, (Number(target) * 6) / totalBalls);
    const wicketFactor = (wicketsInHand / Math.max(1, maxWickets)) * 1.15 - 0.55;
    const rateEdge = (parRrr - rrr) / 4.2;
    const score = rateEdge + wicketFactor * 1.4;
    const rawPct = 100 / (1 + Math.exp(-score));
    const clamped = Math.max(4, Math.min(96, Math.round(rawPct)));
    return {
      battingPct: clamped,
      bowlingPct: 100 - clamped,
      battingTeam: battingTeamCode,
      bowlingTeam: bowlingTeamCode,
      label: 'Live probability model'
    };
  }

  // First innings estimate relative to par ~9.0 RPO in short-format T6
  const parRate = Number(oversLimit || 6) <= 10 ? 9.2 : 8.0;
  const crr = legalBalls > 0 ? (Number(runs || 0) * 6) / legalBalls : parRate;
  const progress = Math.min(1, Number(legalBalls || 0) / totalBalls);
  const wicketPenalty = (Number(wickets || 0) / Math.max(1, maxWickets)) * 1.45;
  const rateBonus = ((crr - parRate) / 5.5) * (0.4 + progress * 0.8);
  const score = rateBonus - wicketPenalty * 0.55 + (Number(wickets || 0) === 0 && legalBalls >= 6 ? 0.25 : 0);
  const clamped = Math.max(15, Math.min(85, Math.round(100 / (1 + Math.exp(-score)))));
  return {
    battingPct: clamped,
    bowlingPct: 100 - clamped,
    battingTeam: battingTeamCode,
    bowlingTeam: bowlingTeamCode,
    label: 'Live probability model'
  };
}

export function computeOverSummaries(balls = [], match = null) {
  const sorted = getCycleBalls(balls, match);
  const map = new Map();

  for (const ball of sorted) {
    const inn = Number(ball.innings || 1);
    const over = Number(ball.over || 1);
    const key = `${inn}-${over}`;
    if (!map.has(key)) {
      map.set(key, {
        key,
        innings: inn,
        over,
        battingTeam: ball.battingTeam,
        bowlingTeam: ball.bowlingTeam,
        bowler: ball.bowler,
        runs: 0,
        wickets: 0,
        legalBalls: 0,
        totalTeamRuns: 0,
        totalTeamWickets: 0,
        runRate: 0,
        striker: ball.striker,
        nonStriker: ball.nonStriker,
        balls: [],
        complete: false
      });
    }
    const entry = map.get(key);
    entry.runs += Number(ball.totalRuns || 0);
    if (ball.isWicket) entry.wickets += 1;
    if (ball.isLegal !== false) entry.legalBalls += 1;
    entry.totalTeamRuns = Number(ball.teamRuns ?? entry.totalTeamRuns);
    entry.totalTeamWickets = Number(ball.teamWickets ?? entry.totalTeamWickets);
    entry.runRate = Number(ball.runRate ?? entry.runRate);
    entry.bowler = ball.bowler || entry.bowler;
    entry.striker = ball.striker || entry.striker;
    entry.nonStriker = ball.nonStriker || entry.nonStriker;
    entry.balls.push(ball);
    if (
      entry.legalBalls >= 6 ||
      ball.eventTag === 'OVER_END' ||
      ball.eventTag === 'INNINGS_END' ||
      ball.eventTag === 'MATCH_END'
    ) {
      entry.complete = true;
    }
  }

  return map;
}

export function computeGraphData(balls = [], match = null) {
  const sorted = getCycleBalls(balls, match);
  const oversLimit = Number(match?.oversLimit || 6);

  const buildSeries = (innNum) => {
    const innBalls = sorted.filter((b) => Number(b.innings || 1) === innNum);
    if (innBalls.length === 0) return null;

    const perOverMap = new Map();
    for (const ball of innBalls) {
      const ov = Number(ball.over || 1);
      if (!perOverMap.has(ov)) {
        perOverMap.set(ov, {
          over: ov,
          runs: 0,
          wickets: 0,
          cumulative: 0,
          teamWickets: 0,
          legalBalls: 0
        });
      }
      const o = perOverMap.get(ov);
      o.runs += Number(ball.totalRuns || 0);
      if (ball.isWicket) o.wickets += 1;
      if (ball.isLegal !== false) o.legalBalls += 1;
      o.cumulative = Number(ball.teamRuns ?? o.cumulative);
      o.teamWickets = Number(ball.teamWickets ?? o.teamWickets);
    }

    const overs = [];
    for (let i = 1; i <= oversLimit; i += 1) {
      if (perOverMap.has(i)) {
        overs.push(perOverMap.get(i));
      }
    }
    const maxBall = innBalls[innBalls.length - 1];
    return {
      innings: innNum,
      teamCode: maxBall.battingTeam,
      totalRuns: Number(maxBall.teamRuns || 0),
      totalWickets: Number(maxBall.teamWickets || 0),
      overs
    };
  };

  const inn1 = buildSeries(1);
  const inn2 = buildSeries(2);

  // Scoring breakdown across current cycle
  const breakdown = { dots: 0, singles: 0, twos: 0, threes: 0, fours: 0, sixes: 0, wickets: 0, extras: 0, totalBalls: sorted.length };
  for (const b of sorted) {
    if (b.isWicket) breakdown.wickets += 1;
    if (b.extraType === 'wide' || b.extraType === 'noball' || b.extraType === 'bye' || b.extraType === 'legbye') {
      breakdown.extras += Number(b.extras || 0);
    }
    if (b.extraType !== 'wide' && b.extraType !== 'noball') {
      const bat = Number(b.runsBat || 0);
      if (bat === 6) breakdown.sixes += 1;
      else if (bat === 4) breakdown.fours += 1;
      else if (bat === 3) breakdown.threes += 1;
      else if (bat === 2) breakdown.twos += 1;
      else if (bat === 1) breakdown.singles += 1;
      else if (!b.isWicket) breakdown.dots += 1;
    }
  }

  return { inn1, inn2, oversLimit, breakdown };
}

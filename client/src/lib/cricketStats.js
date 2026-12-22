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
      cls: 'bg-[#E9EDF3] text-[#475569] dark:bg-[#2A2A2A] dark:text-[#A3A3A3]'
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
      cls: 'bg-[#FEF3C7] text-[#92400E] border border-[#F5D08A] dark:bg-[#262626] dark:text-[#E9C46A] dark:border-[#3A3A3A]'
    };
  }
  if (ball.extraType === 'noball') {
    return {
      text: ball.runsBat > 0 ? `Nb+${ball.runsBat}` : 'Nb',
      cls: 'bg-[#FEF3C7] text-[#92400E] border border-[#F5D08A] dark:bg-[#262626] dark:text-[#E9C46A] dark:border-[#3A3A3A]'
    };
  }
  if (ball.extraType === 'bye') {
    return {
      text: `${ball.totalRuns || ball.extras || 0}B`,
      cls: 'bg-[#FEF3C7] text-[#92400E] border border-[#F5D08A] dark:bg-[#262626] dark:text-[#E9C46A] dark:border-[#3A3A3A]'
    };
  }
  if (ball.extraType === 'legbye') {
    return {
      text: `${ball.totalRuns || ball.extras || 0}Lb`,
      cls: 'bg-[#FEF3C7] text-[#92400E] border border-[#F5D08A] dark:bg-[#262626] dark:text-[#E9C46A] dark:border-[#3A3A3A]'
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
      cls: 'bg-[#0052CC] text-white dark:bg-[#F5F5F5] dark:text-[#111111]'
    };
  }
  const total = Number(ball.totalRuns ?? batRuns);
  if (total === 0) {
    return {
      text: '0',
      cls: 'bg-[#E9EDF3] text-[#475569] dark:bg-[#2A2A2A] dark:text-[#A3A3A3]'
    };
  }
  return {
    text: String(total),
    cls: 'bg-[#E1F4EC] text-[#0F6E4A] dark:bg-[#1E2623] dark:text-[#5FD3A8]'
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

export function getTeamCelebrationColors(teamCode) {
  const code = String(teamCode || '').toUpperCase();
  const palettes = {
    IND: ['#0052CC', '#FF9933', '#138808', '#FFFFFF'],
    AUS: ['#F59E0B', '#00843D', '#012169', '#FDE047'],
    ENG: ['#CE1124', '#00247D', '#FFFFFF', '#60A5FA'],
    PAK: ['#01411C', '#10B981', '#FFFFFF', '#A7F3D0'],
    SA: ['#007749', '#FFB81C', '#E03C31', '#001489'],
    NZ: ['#111827', '#00247D', '#FFFFFF', '#94A3B8'],
    MI: ['#004BA0', '#D1AB3E', '#60A5FA', '#FFFFFF'],
    CSK: ['#F9CD05', '#0052CC', '#FDE047', '#FFFFFF'],
    RCB: ['#B91C1C', '#D4AF37', '#111827', '#FFFFFF'],
    KKR: ['#3B235D', '#D4AF37', '#A78BFA', '#FFFFFF']
  };
  return palettes[code] || ['#0052CC', '#F59E0B', '#10B981', '#FFFFFF'];
}

// Deterministic Player of the Match calculation strictly from scorecard stats.
export function computePlayerOfTheMatch(scorecard, snapshot = null) {
  const inn1 = scorecard?.innings1 || snapshot?.innings1 || null;
  const inn2 = scorecard?.innings2 || snapshot?.innings2 || null;
  const players = new Map();

  const ensure = (name, teamCode) => {
    if (!name) return null;
    if (!players.has(name)) {
      players.set(name, {
        name,
        team: teamCode || '',
        runs: 0,
        balls: 0,
        fours: 0,
        sixes: 0,
        wickets: 0,
        runsConceded: 0,
        overs: '0.0',
        hasBowled: false,
        hasBatted: false,
        impact: 0
      });
    }
    const p = players.get(name);
    if (!p.team && teamCode) p.team = teamCode;
    return p;
  };

  for (const inn of [inn1, inn2]) {
    if (!inn) continue;
    const batTeam = typeof inn.battingTeam === 'object' ? inn.battingTeam?.code : inn.battingTeam;
    const bowlTeam = typeof inn.bowlingTeam === 'object' ? inn.bowlingTeam?.code : inn.bowlingTeam;
    if (Array.isArray(inn.batting)) {
      for (const b of inn.batting) {
        const p = ensure(b.name, batTeam);
        if (!p) continue;
        p.hasBatted = true;
        p.runs += Number(b.runs || 0);
        p.balls += Number(b.balls || 0);
        p.fours += Number(b.fours || 0);
        p.sixes += Number(b.sixes || 0);
        p.impact += Number(b.runs || 0) + Number(b.fours || 0) + Number(b.sixes || 0) * 2;
      }
    }
    if (Array.isArray(inn.bowling)) {
      for (const bw of inn.bowling) {
        const p = ensure(bw.name, bowlTeam);
        if (!p) continue;
        p.hasBowled = true;
        p.wickets += Number(bw.wickets || 0);
        p.runsConceded += Number(bw.runsConceded || 0);
        p.overs = bw.overs || p.overs;
        const econ = Number(bw.economy || 0);
        p.impact += Number(bw.wickets || 0) * 25;
        if (Number(bw.legalBalls || 0) >= 6 && econ > 0 && econ <= 6) {
          p.impact += 8;
        }
      }
    }
  }

  let best = null;
  for (const p of players.values()) {
    if (!best || p.impact > best.impact || (p.impact === best.impact && p.runs > best.runs)) {
      best = p;
    }
  }
  if (!best || best.impact <= 0) return null;

  const parts = [];
  if (best.hasBatted && best.runs > 0) parts.push(`${best.runs}(${best.balls})`);
  if (best.hasBowled && best.wickets > 0) parts.push(`${best.wickets}/${best.runsConceded}`);
  return { ...best, summary: parts.join(' & ') || `${best.runs} runs` };
}

export function isOnHatTrick(balls = [], match = null) {
  const sorted = getCycleBalls(balls, match);
  if (sorted.length < 2) return null;
  const last = sorted[sorted.length - 1];
  const prev = sorted[sorted.length - 2];
  if (
    last?.isWicket &&
    prev?.isWicket &&
    last.innings === prev.innings &&
    last.bowler === prev.bowler &&
    last.wicketType !== 'runout' &&
    prev.wicketType !== 'runout'
  ) {
    return last.bowler;
  }
  return null;
}

// Head-to-head matchup stats strictly from recorded deliveries in this match cycle.
export function computeBatterVsBowler(balls = [], strikerName, bowlerName, match = null) {
  if (!strikerName || !bowlerName) return null;
  const sorted = getCycleBalls(balls, match);
  let runs = 0;
  let ballsFaced = 0;
  let fours = 0;
  let sixes = 0;
  let dots = 0;
  let dismissals = 0;

  for (const b of sorted) {
    if (b.striker !== strikerName || b.bowler !== bowlerName) continue;
    if (b.extraType === 'wide') continue;
    ballsFaced += 1;
    const bat = Number(b.runsBat || 0);
    runs += bat;
    if (bat === 4) fours += 1;
    else if (bat === 6) sixes += 1;
    else if (bat === 0 && !b.isWicket) dots += 1;
    if (b.isWicket && b.dismissedPlayer === strikerName && b.wicketType !== 'runout') {
      dismissals += 1;
    }
  }

  if (ballsFaced === 0) return null;
  return {
    striker: strikerName,
    bowler: bowlerName,
    runs,
    balls: ballsFaced,
    fours,
    sixes,
    dots,
    dismissals,
    strikeRate: ballsFaced > 0 ? Math.round((runs * 10000) / ballsFaced) / 100 : 0
  };
}

// Key moments summary strictly from recorded deliveries & scorecard.
export function computeKeyMoments(balls = [], match = null, scorecard = null) {
  const sorted = getCycleBalls(balls, match);
  if (sorted.length === 0) return null;

  const overMap = computeOverSummaries(sorted, match);
  let biggestOver = null;
  for (const ov of overMap.values()) {
    if (!biggestOver || ov.runs > biggestOver.runs) {
      biggestOver = ov;
    }
  }

  const wickets = sorted
    .filter((b) => b.isWicket)
    .map((b) => ({
      seq: b.seq,
      innings: b.innings,
      overLabel: `${Math.max(0, Number(b.over || 1) - 1)}.${Number(b.ballInOver || 0)}`,
      batter: b.dismissedPlayer || b.striker,
      bowler: b.bowler,
      wicketType: b.wicketType || 'out',
      team: b.battingTeam,
      score: `${b.teamRuns ?? 0}/${b.teamWickets ?? 0}`
    }));

  const boundaries = sorted.filter((b) => Number(b.runsBat) === 4 || Number(b.runsBat) === 6);
  const sixCount = sorted.filter((b) => Number(b.runsBat) === 6).length;
  const fourCount = sorted.filter((b) => Number(b.runsBat) === 4).length;

  let topBatter = null;
  let topBowler = null;
  for (const inn of [scorecard?.innings1, scorecard?.innings2]) {
    if (!inn) continue;
    const batTeam = typeof inn.battingTeam === 'object' ? inn.battingTeam?.code : inn.battingTeam;
    const bowlTeam = typeof inn.bowlingTeam === 'object' ? inn.bowlingTeam?.code : inn.bowlingTeam;
    if (Array.isArray(inn.batting)) {
      for (const p of inn.batting) {
        if (!topBatter || Number(p.runs || 0) > Number(topBatter.runs || 0)) {
          topBatter = { ...p, team: batTeam };
        }
      }
    }
    if (Array.isArray(inn.bowling)) {
      for (const bw of inn.bowling) {
        const w = Number(bw.wickets || 0);
        const r = Number(bw.runsConceded || 0);
        const bestW = Number(topBowler?.wickets || 0);
        const bestR = Number(topBowler?.runsConceded ?? Infinity);
        if (!topBowler || w > bestW || (w === bestW && r < bestR)) {
          topBowler = { ...bw, team: bowlTeam };
        }
      }
    }
  }

  return {
    biggestOver,
    wickets: wickets.slice(-6).reverse(),
    totalWickets: wickets.length,
    totalBoundaries: boundaries.length,
    sixCount,
    fourCount,
    topBatter,
    topBowler
  };
}



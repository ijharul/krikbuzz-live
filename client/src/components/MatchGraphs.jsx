import React, { useId, useMemo, useState } from 'react';
import { Award, BarChart3, Flame, Target, Zap } from 'lucide-react';
import {
  computeGraphData,
  computeKeyMoments,
  getCycleBalls,
  getTeamColor
} from '../lib/cricketStats.js';
import TeamFlag from './TeamFlag.jsx';

function shortPlayerName(name) {
  const clean = String(name || '').trim();
  if (!clean) return '—';
  if (clean.length <= 16) return clean;
  const parts = clean.split(/\s+/);
  if (parts.length >= 2) {
    return `${parts[0][0]}. ${parts[parts.length - 1]}`;
  }
  return clean;
}

function formatWicketLabel(wicketType, bowler) {
  const raw = String(wicketType || 'out').trim().toLowerCase().replace(/_/g, ' ');
  const typeText =
    raw === 'runout' ? 'run out' : raw === 'hitwicket' ? 'hit wicket' : raw;
  if (!bowler) return typeText;
  if (typeText === 'bowled') return `b ${bowler}`;
  if (typeText === 'run out') return `run out · ${bowler}`;
  return `${typeText} · b ${bowler}`;
}

function getNiceYMax(value, step = 4, floor = 12) {
  if (value <= floor) return floor;
  return Math.ceil(value / step) * step;
}

function getTicks(maxVal, targetCount = 4) {
  const step = Math.max(1, Math.ceil(maxVal / targetCount));
  const ticks = [];
  for (let v = 0; v <= maxVal; v += step) {
    ticks.push(v);
  }
  if (ticks[ticks.length - 1] !== maxVal) {
    ticks.push(maxVal);
  }
  return ticks;
}

function findOverEntry(series, overNum) {
  if (!series?.overs) return null;
  return series.overs.find((o) => Number(o.over) === Number(overNum)) || null;
}

function roundedTopBarPath(x, y, w, h, radius = 4) {
  if (h <= 0 || w <= 0) return '';
  const r = Math.min(radius, w / 2, h);
  const bottom = y + h;
  return [
    `M ${x.toFixed(1)} ${bottom.toFixed(1)}`,
    `L ${x.toFixed(1)} ${(y + r).toFixed(1)}`,
    `Q ${x.toFixed(1)} ${y.toFixed(1)} ${(x + r).toFixed(1)} ${y.toFixed(1)}`,
    `L ${(x + w - r).toFixed(1)} ${y.toFixed(1)}`,
    `Q ${(x + w).toFixed(1)} ${y.toFixed(1)} ${(x + w).toFixed(1)} ${(y + r).toFixed(1)}`,
    `L ${(x + w).toFixed(1)} ${bottom.toFixed(1)}`,
    'Z'
  ].join(' ');
}

// Monotone cubic Hermite spline (Fritsch-Carlson) so cumulative run curves
// look smooth like financial charts without ever overshooting data points.
function buildSmoothPoints(rawPoints) {
  const n = rawPoints.length;
  if (n <= 1) return { path: '', lastPt: rawPoints[0] || null };
  if (n === 2) {
    const [p0, p1] = rawPoints;
    return {
      path: `M ${p0.x.toFixed(1)} ${p0.y.toFixed(1)} L ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`,
      lastPt: p1
    };
  }

  const dx = [];
  const dy = [];
  const slopes = [];
  for (let i = 0; i < n - 1; i += 1) {
    const dxi = rawPoints[i + 1].x - rawPoints[i].x;
    const dyi = rawPoints[i + 1].y - rawPoints[i].y;
    dx.push(dxi);
    dy.push(dyi);
    slopes.push(dxi === 0 ? 0 : dyi / dxi);
  }

  const tangents = [slopes[0]];
  for (let i = 1; i < n - 1; i += 1) {
    if (slopes[i - 1] * slopes[i] <= 0) {
      tangents.push(0);
    } else {
      tangents.push((slopes[i - 1] + slopes[i]) / 2);
    }
  }
  tangents.push(slopes[n - 2]);

  for (let i = 0; i < n - 1; i += 1) {
    if (slopes[i] === 0) {
      tangents[i] = 0;
      tangents[i + 1] = 0;
    } else {
      const a = tangents[i] / slopes[i];
      const b = tangents[i + 1] / slopes[i];
      const s = a * a + b * b;
      if (s > 9) {
        const t = 3 / Math.sqrt(s);
        tangents[i] = t * a * slopes[i];
        tangents[i + 1] = t * b * slopes[i];
      }
    }
  }

  const cmds = [`M ${rawPoints[0].x.toFixed(1)} ${rawPoints[0].y.toFixed(1)}`];
  for (let i = 0; i < n - 1; i += 1) {
    const p0 = rawPoints[i];
    const p1 = rawPoints[i + 1];
    const h = dx[i];
    const cp1x = p0.x + h / 3;
    const cp1y = p0.y + (tangents[i] * h) / 3;
    const cp2x = p1.x - h / 3;
    const cp2y = p1.y - (tangents[i + 1] * h) / 3;
    cmds.push(
      `C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`
    );
  }

  return { path: cmds.join(' '), lastPt: rawPoints[n - 1] };
}

function hashString(input) {
  const str = String(input || '');
  let hash = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function hashToUnit(input) {
  return hashString(input) / 4294967296;
}

function computeMomentumTimeline(balls = [], match = null, scorecard = null) {
  const sorted = getCycleBalls(balls, match);
  const oversLimit = Math.max(1, Number(match?.oversLimit || 6));
  if (sorted.length === 0) {
    return {
      points: [],
      team1Code: '',
      team2Code: '',
      latest: null,
      inn2StartIdx: -1,
      oversLimit
    };
  }

  const totalBalls = Math.max(6, oversLimit * 6);
  const maxWickets = Math.max(1, Number(match?.maxWickets || 10));
  const parRate = oversLimit <= 10 ? 9.5 : 8.5;

  const firstBall = sorted[0];
  let team1Code = '';
  let team2Code = '';
  if (match?.teamA?.code && match?.teamB?.code) {
    if (String(match.battingFirst || 'A').toUpperCase() === 'B') {
      team1Code = match.teamB.code;
      team2Code = match.teamA.code;
    } else {
      team1Code = match.teamA.code;
      team2Code = match.teamB.code;
    }
  } else {
    team1Code = firstBall?.battingTeam || 'BAT';
    team2Code = firstBall?.bowlingTeam || 'BOWL';
  }
  if (!team2Code || team2Code.toUpperCase() === team1Code.toUpperCase()) {
    const altBall = sorted.find(
      (b) => b.battingTeam && b.battingTeam.toUpperCase() !== team1Code.toUpperCase()
    );
    team2Code = altBall?.battingTeam || firstBall?.bowlingTeam || 'BOWL';
  }

  let inn1Runs = 0;
  let sawInn1 = false;
  for (const b of sorted) {
    if (Number(b.innings || 1) === 1) {
      sawInn1 = true;
      inn1Runs = Math.max(inn1Runs, Number(b.teamRuns ?? 0));
    }
  }
  if (!sawInn1 && scorecard?.innings1?.runs !== undefined && scorecard?.innings1?.runs !== null) {
    inn1Runs = Math.max(0, Number(scorecard.innings1.runs || 0));
  }

  const inn1RunRate = Math.max(4, (inn1Runs * 6) / totalBalls);
  const target = inn1Runs + 1;

  let runningLegal1 = 0;
  let runningLegal2 = 0;
  let inn2StartIdx = -1;
  const points = [];

  for (let i = 0; i < sorted.length; i += 1) {
    const b = sorted[i];
    const inn = Number(b.innings || 1);
    const isLegal = b.isLegal !== false;
    if (inn === 2) {
      if (inn2StartIdx === -1) inn2StartIdx = i;
      if (isLegal) runningLegal2 += 1;
    } else if (isLegal) {
      runningLegal1 += 1;
    }

    const fallbackLegal = inn === 2 ? runningLegal2 : runningLegal1;
    const legalBalls =
      b.legalBalls !== undefined && b.legalBalls !== null
        ? Math.max(0, Number(b.legalBalls))
        : fallbackLegal;
    const teamRuns = Math.max(0, Number(b.teamRuns ?? 0));
    const teamWickets = Math.max(0, Number(b.teamWickets ?? 0));

    let team1Pct = 50;
    if (inn === 2) {
      const runsNeeded = Math.max(0, target - teamRuns);
      const ballsLeft = Math.max(0, totalBalls - legalBalls);
      const wicketsInHand = Math.max(0, maxWickets - teamWickets);
      if (runsNeeded <= 0) {
        team1Pct = 0;
      } else if (ballsLeft <= 0 || wicketsInHand <= 0) {
        team1Pct = teamRuns === inn1Runs ? 50 : 100;
      } else {
        const requiredRunRate = (runsNeeded * 6) / ballsLeft;
        const referenceRate = inn1RunRate * 0.55 + parRate * 0.45;
        const progress = Math.min(1, legalBalls / totalBalls);
        const rateEdge = (referenceRate - requiredRunRate) / 3.9;
        const expectedWicketsRatio = 1 - progress * 0.45;
        const wicketFactor = (wicketsInHand / maxWickets - expectedWicketsRatio) * 2.2;
        const urgency = 0.75 + progress * 0.55;
        const score = rateEdge * urgency + wicketFactor;
        const batPct = Math.max(5, Math.min(95, Math.round(100 / (1 + Math.exp(-score)))));
        team1Pct = 100 - batPct;
      }
    } else {
      const progress = Math.min(1, legalBalls / totalBalls);
      const crr = legalBalls > 0 ? (teamRuns * 6) / legalBalls : parRate;
      const runMomentum = ((crr - parRate) / 5.0) * (0.35 + progress * 0.85);
      const wicketPenalty = Math.min(1, teamWickets / maxWickets) * 1.55;
      const intactBonus = teamWickets === 0 && legalBalls >= 6 ? 0.2 : 0;
      const score = runMomentum - wicketPenalty * 0.72 + intactBonus;
      team1Pct = Math.max(5, Math.min(95, Math.round(100 / (1 + Math.exp(-score)))));
    }

    if (i === sorted.length - 1 && match?.status === 'completed') {
      const winnerCode = String(match.winner || '').toUpperCase();
      if (!winnerCode || winnerCode === 'TIE') {
        team1Pct = 50;
      } else if (winnerCode === String(team1Code).toUpperCase()) {
        team1Pct = 100;
      } else {
        team1Pct = 0;
      }
    }

    const overLabel = `${Math.max(0, Number(b.over || 1) - 1)}.${Math.max(0, Number(b.ballInOver || 0))}`;
    points.push({
      idx: i,
      seq: b.seq ?? i,
      innings: inn,
      overLabel,
      battingTeam: b.battingTeam || (inn === 2 ? team2Code : team1Code),
      teamRuns,
      teamWickets,
      isWicket: Boolean(b.isWicket),
      team1Pct,
      team2Pct: 100 - team1Pct
    });
  }

  return {
    points,
    team1Code,
    team2Code,
    latest: points[points.length - 1] || null,
    inn2StartIdx,
    oversLimit
  };
}

function computeShotWheelData(balls = [], match = null) {
  const sorted = getCycleBalls(balls, match);
  const cx = 140;
  const cy = 140;

  let sixes = 0;
  let fours = 0;
  let running = 0;
  let dots = 0;
  let totalRuns = 0;
  const rays = [];

  for (let i = 0; i < sorted.length; i += 1) {
    const b = sorted[i];
    const batRuns = Number(b.runsBat || 0);
    totalRuns += Number(b.totalRuns || 0);

    if (
      b.extraType !== 'wide' &&
      b.extraType !== 'noball' &&
      batRuns === 0 &&
      !b.isWicket
    ) {
      dots += 1;
    }

    if (batRuns <= 0) continue;

    const seed = `${b.seq ?? i}|${b.over ?? 0}|${b.ballInOver ?? 0}|${String(b.striker || '').trim()}`;
    const angle = hashToUnit(seed) * Math.PI * 2;
    const rUnit = hashToUnit(`${seed}|r`);

    let category = 'running';
    let radius = 34;
    if (batRuns >= 6) {
      sixes += 1;
      category = 'six';
      radius = 114 + rUnit * 6;
    } else if (batRuns >= 4) {
      fours += 1;
      category = 'four';
      radius = 104;
    } else {
      running += 1;
      if (batRuns === 1) radius = 33 + rUnit * 11;
      else if (batRuns === 2) radius = 44 + rUnit * 11;
      else radius = 55 + rUnit * 12;
    }

    const overLabel = `${Math.max(0, Number(b.over || 1) - 1)}.${Math.max(0, Number(b.ballInOver || 0))}`;
    rays.push({
      key: `${b.seq ?? i}-${b.innings ?? 1}-${i}`,
      runsBat: batRuns,
      category,
      batter: b.striker || 'Batter',
      bowler: b.bowler || '',
      overLabel,
      x2: cx + Math.cos(angle) * radius,
      y2: cy + Math.sin(angle) * radius
    });
  }

  const order = { running: 0, four: 1, six: 2 };
  rays.sort((a, b) => order[a.category] - order[b.category]);

  const boundaryRuns = fours * 4 + sixes * 6;
  const boundaryPct = totalRuns > 0 ? Math.round((boundaryRuns / totalRuns) * 100) : 0;

  return {
    rays,
    sixes,
    fours,
    running,
    dots,
    totalScoring: rays.length,
    totalDeliveries: sorted.length,
    boundaryRuns,
    boundaryPct
  };
}

export default function MatchGraphs({ balls = [], match = null, scorecard = null }) {
  const uid = useId().replace(/:/g, '');
  const [hoveredManhattanOver, setHoveredManhattanOver] = useState(null);
  const [hoveredWormOver, setHoveredWormOver] = useState(null);
  const [hoveredMomentumIdx, setHoveredMomentumIdx] = useState(null);
  const [shotFilter, setShotFilter] = useState('all');

  const { inn1, inn2, oversLimit, breakdown } = useMemo(
    () => computeGraphData(balls, match),
    [balls, match]
  );

  const moments = useMemo(
    () => computeKeyMoments(balls, match, scorecard),
    [balls, match, scorecard]
  );

  const momentum = useMemo(
    () => computeMomentumTimeline(balls, match, scorecard),
    [balls, match, scorecard]
  );

  const shotWheel = useMemo(
    () => computeShotWheelData(balls, match),
    [balls, match]
  );

  const hasData = Boolean(inn1 || inn2);

  if (!hasData) {
    return (
      <section aria-label="Match graphs" className="kb-panel px-5 py-14 text-center">
        <div className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-[#F1F5F9] dark:bg-[#262626] kb-muted">
          <BarChart3 className="h-5 w-5" aria-hidden="true" />
        </div>
        <h3 className="text-sm font-semibold text-[#0F172A] dark:text-[#F5F5F5]">
          No match graphs yet
        </h3>
        <p className="mt-1 text-[13px] kb-muted max-w-xs mx-auto leading-relaxed">
          Manhattan bars, cumulative worm comparison, and scoring breakdown appear once play begins.
        </p>
      </section>
    );
  }

  const inn1Color = inn1 ? getTeamColor(inn1.teamCode, match, '#0052CC') : '#0052CC';
  let inn2Color = inn2 ? getTeamColor(inn2.teamCode, match, '#D97706') : '#D97706';
  if (inn1 && inn2 && inn1Color.toLowerCase() === inn2Color.toLowerCase()) {
    inn2Color = '#D97706';
  }

  // Chart dimensions
  const width = 640;
  const height = 248;
  const pad = { top: 30, right: 20, bottom: 34, left: 40 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const overNums = Array.from({ length: oversLimit }, (_, idx) => idx + 1);

  // Manhattan scale
  const maxOverRuns = Math.max(
    ...(inn1?.overs?.map((o) => o.runs) || [0]),
    ...(inn2?.overs?.map((o) => o.runs) || [0]),
    0
  );
  const manhattanMax = getNiceYMax(maxOverRuns, maxOverRuns > 20 ? 6 : 4, 12);
  const manhattanTicks = getTicks(manhattanMax, 4);
  const groupW = plotW / Math.max(1, oversLimit);

  // Worm scale
  const maxCumulative = Math.max(inn1?.totalRuns || 0, inn2?.totalRuns || 0, 0);
  const wormStep = maxCumulative > 80 ? 20 : maxCumulative > 40 ? 15 : 10;
  const wormMax = getNiceYMax(maxCumulative, wormStep, 20);
  const wormTicks = getTicks(wormMax, 4);

  const wormX = (over) => pad.left + (over / Math.max(1, oversLimit)) * plotW;
  const wormY = (runs) => pad.top + plotH - (runs / Math.max(1, wormMax)) * plotH;
  const baselineY = pad.top + plotH;

  const buildWormGeometry = (series) => {
    if (!series?.overs?.length) return { linePath: '', areaPath: '' };
    const rawPoints = [
      { x: wormX(0), y: wormY(0) },
      ...series.overs.map((pt) => ({ x: wormX(pt.over), y: wormY(pt.cumulative) }))
    ];
    const { path: linePath, lastPt } = buildSmoothPoints(rawPoints);
    const areaPath =
      linePath && lastPt
        ? `${linePath} L ${lastPt.x.toFixed(1)} ${baselineY.toFixed(1)} L ${rawPoints[0].x.toFixed(1)} ${baselineY.toFixed(1)} Z`
        : '';
    return { linePath, areaPath };
  };

  const inn1Worm = buildWormGeometry(inn1);
  const inn2Worm = buildWormGeometry(inn2);

  // Scoring breakdown (runs-based for horizontal stacked distribution bar)
  const totalRunsScored = (inn1?.totalRuns || 0) + (inn2?.totalRuns || 0);
  const fourRuns = breakdown.fours * 4;
  const sixRuns = breakdown.sixes * 6;
  const extraRuns = breakdown.extras;
  const runningRuns = Math.max(0, totalRunsScored - fourRuns - sixRuns - extraRuns);
  const boundaryRuns = fourRuns + sixRuns;
  const boundaryPct = totalRunsScored > 0 ? Math.round((boundaryRuns / totalRunsScored) * 100) : 0;

  const fourPct = totalRunsScored > 0 ? (fourRuns / totalRunsScored) * 100 : 0;
  const sixPct = totalRunsScored > 0 ? (sixRuns / totalRunsScored) * 100 : 0;
  const runPct = totalRunsScored > 0 ? (runningRuns / totalRunsScored) * 100 : 0;
  const extPct = totalRunsScored > 0 ? (extraRuns / totalRunsScored) * 100 : 0;

  const hoveredManhattan1 = hoveredManhattanOver ? findOverEntry(inn1, hoveredManhattanOver) : null;
  const hoveredManhattan2 = hoveredManhattanOver ? findOverEntry(inn2, hoveredManhattanOver) : null;

  const hoveredWorm1 = hoveredWormOver ? findOverEntry(inn1, hoveredWormOver) : null;
  const hoveredWorm2 = hoveredWormOver ? findOverEntry(inn2, hoveredWormOver) : null;

  const breakdownItems = [
    { label: 'Dots', value: breakdown.dots, cls: 'text-[#475569] dark:text-[#D4D4D4]' },
    { label: '1s', value: breakdown.singles, cls: 'text-[#0F6E4A] dark:text-[#5FD3A8]' },
    {
      label: '2s/3s',
      value: breakdown.twos + breakdown.threes,
      cls: 'text-[#0F6E4A] dark:text-[#5FD3A8]'
    },
    { label: '4s', value: breakdown.fours, cls: 'text-[#0052CC] dark:text-[#F5F5F5]' },
    { label: '6s', value: breakdown.sixes, cls: 'text-[#5B4BC4] dark:text-[#A598F2]' },
    { label: 'Extras', value: breakdown.extras, cls: 'text-[#92400E] dark:text-[#E9C46A]' }
  ];

  const grad1Id = `worm-grad-1-${uid}`;
  const grad2Id = `worm-grad-2-${uid}`;
  const momTopGradId = `mom-top-grad-${uid}`;
  const momBotGradId = `mom-bot-grad-${uid}`;
  const momTopClipId = `mom-top-clip-${uid}`;
  const momBotClipId = `mom-bot-clip-${uid}`;

  // Momentum timeline geometry (viewBox 600x180)
  const momW = 600;
  const momH = 180;
  const momPad = { top: 22, right: 38, bottom: 26, left: 46 };
  const momPlotW = momW - momPad.left - momPad.right;
  const momPlotH = momH - momPad.top - momPad.bottom;
  const momMidY = momPad.top + momPlotH / 2;
  const momY = (pct) => momPad.top + ((100 - pct) / 100) * momPlotH;

  const momTeam1Color = momentum.team1Code
    ? getTeamColor(momentum.team1Code, match, '#0052CC')
    : '#0052CC';
  let momTeam2Color = momentum.team2Code
    ? getTeamColor(momentum.team2Code, match, '#D97706')
    : '#D97706';
  if (momTeam1Color.toLowerCase() === momTeam2Color.toLowerCase()) {
    momTeam2Color = momTeam1Color.toLowerCase() === '#d97706' ? '#0052CC' : '#D97706';
  }

  const momCount = momentum.points.length;
  const momPlotPoints = momentum.points.map((pt, idx) => ({
    ...pt,
    x: momPad.left + ((idx + 1) / Math.max(1, momCount)) * momPlotW,
    y: momY(pt.team1Pct)
  }));
  const momAllCoords = [{ x: momPad.left, y: momMidY }, ...momPlotPoints];
  const momSmooth = buildSmoothPoints(momAllCoords);
  const momAreaPath =
    momSmooth.path && momSmooth.lastPt
      ? `${momSmooth.path} L ${momSmooth.lastPt.x.toFixed(1)} ${momMidY.toFixed(1)} L ${momPad.left.toFixed(1)} ${momMidY.toFixed(1)} Z`
      : '';
  const momInn2X =
    momentum.inn2StartIdx > 0 && momPlotPoints[momentum.inn2StartIdx]
      ? (momAllCoords[momentum.inn2StartIdx].x + momPlotPoints[momentum.inn2StartIdx].x) / 2
      : null;
  const momLatest = momPlotPoints.length > 0 ? momPlotPoints[momPlotPoints.length - 1] : null;
  const momHovered =
    hoveredMomentumIdx !== null && momPlotPoints[hoveredMomentumIdx]
      ? momPlotPoints[hoveredMomentumIdx]
      : null;
  const momLeadIsTeam1 = momLatest ? momLatest.team1Pct >= 50 : true;
  const momLeadColor = momLeadIsTeam1 ? momTeam1Color : momTeam2Color;

  const handleMomentumPointerMove = (e) => {
    if (momPlotPoints.length === 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (!rect.width) return;
    const relX = ((e.clientX - rect.left) / rect.width) * momW;
    const clampedX = Math.max(momPad.left, Math.min(momW - momPad.right, relX));
    const rawIdx = Math.round(((clampedX - momPad.left) / Math.max(1, momPlotW)) * momCount) - 1;
    const idx = Math.max(0, Math.min(momPlotPoints.length - 1, rawIdx));
    setHoveredMomentumIdx(idx);
  };

  // Shot wheel filtered rays
  const visibleShotRays =
    shotFilter === 'boundaries'
      ? shotWheel.rays.filter((r) => r.category === 'four' || r.category === 'six')
      : shotWheel.rays;
  const shotStats = [
    {
      label: '6s',
      value: shotWheel.sixes,
      cls: 'text-[#5B4BC4] dark:text-[#A598F2]',
      dotCls: 'bg-[#5B4BC4] dark:bg-[#A598F2]'
    },
    {
      label: '4s',
      value: shotWheel.fours,
      cls: 'text-[#0052CC] dark:text-[#3B82F6]',
      dotCls: 'bg-[#0052CC] dark:bg-[#3B82F6]'
    },
    {
      label: '1s–3s',
      value: shotWheel.running,
      cls: 'text-[#0F6E4A] dark:text-[#5FD3A8]',
      dotCls: 'bg-[#0F6E4A] dark:bg-[#5FD3A8]'
    },
    {
      label: 'Dots',
      value: shotWheel.dots,
      cls: 'text-[#475569] dark:text-[#D4D4D4]',
      dotCls: 'bg-[#94A3B8] dark:bg-[#64748B]'
    }
  ];

  return (
    <div className="space-y-4">
      {/* 1. Manhattan Chart */}
      <section aria-label="Manhattan chart: runs per over" className="kb-panel p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b kb-divider">
          <h2 className="text-[14px] font-semibold tracking-tight text-[#0F172A] dark:text-[#F5F5F5]">
            Manhattan · Runs per Over
          </h2>

          <div className="flex flex-wrap items-center gap-3.5 text-xs kb-secondary">
            {inn1 && (
              <span className="inline-flex items-center gap-1.5 font-medium tabular">
                <span
                  className="h-2.5 w-2.5 rounded-[3px] shrink-0"
                  style={{ backgroundColor: inn1Color }}
                  aria-hidden="true"
                />
                <TeamFlag code={inn1.teamCode} size="xs" />
                <span>{inn1.teamCode}</span>
              </span>
            )}
            {inn2 && (
              <span className="inline-flex items-center gap-1.5 font-medium tabular">
                <span
                  className="h-2.5 w-2.5 rounded-[3px] shrink-0"
                  style={{ backgroundColor: inn2Color }}
                  aria-hidden="true"
                />
                <TeamFlag code={inn2.teamCode} size="xs" />
                <span>{inn2.teamCode}</span>
              </span>
            )}
            <span className="inline-flex items-center gap-1.5 kb-muted">
              <span
                className="h-2 w-2 rounded-full bg-[#DC2626] dark:bg-[#F87171]"
                aria-hidden="true"
              />
              Wicket
            </span>
          </div>
        </div>

        {/* Interactive Tooltip Readout */}
        <div className="flex items-center min-h-[28px] text-xs kb-muted">
          {hoveredManhattanOver ? (
            <div className="inline-flex flex-wrap items-center gap-2 rounded-lg border border-[#E2E8F0] dark:border-[#363636] bg-[#F8FAFC] dark:bg-[#262626] px-3 py-1 tabular">
              <span className="font-semibold text-[#0F172A] dark:text-[#F5F5F5]">
                Over {hoveredManhattanOver}
              </span>
              {hoveredManhattan1 && (
                <span className="kb-secondary">
                  <span
                    className="inline-block h-2 w-2 rounded-[2px] mr-1 align-middle"
                    style={{ backgroundColor: inn1Color }}
                    aria-hidden="true"
                  />
                  <span className="font-semibold text-[#0F172A] dark:text-[#F5F5F5]">
                    {inn1.teamCode}
                  </span>{' '}
                  {hoveredManhattan1.runs} runs
                  {hoveredManhattan1.wickets > 0
                    ? ` (${hoveredManhattan1.wickets} wkt)`
                    : ''}
                </span>
              )}
              {hoveredManhattan2 && (
                <span className="kb-secondary">
                  <span className="kb-muted mr-2" aria-hidden="true">
                    ·
                  </span>
                  <span
                    className="inline-block h-2 w-2 rounded-[2px] mr-1 align-middle"
                    style={{ backgroundColor: inn2Color }}
                    aria-hidden="true"
                  />
                  <span className="font-semibold text-[#0F172A] dark:text-[#F5F5F5]">
                    {inn2.teamCode}
                  </span>{' '}
                  {hoveredManhattan2.runs} runs
                  {hoveredManhattan2.wickets > 0
                    ? ` (${hoveredManhattan2.wickets} wkt)`
                    : ''}
                </span>
              )}
              {!hoveredManhattan1 && !hoveredManhattan2 && <span>Not bowled yet</span>}
            </div>
          ) : (
            <span className="text-[12px] kb-muted">
              Hover or focus any over for delivery breakdown
            </span>
          )}
        </div>

        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-auto block select-none"
          role="img"
          aria-label={`Manhattan bar chart showing runs per over for ${inn1?.teamCode || ''}${inn2 ? ` and ${inn2.teamCode}` : ''}`}
          onMouseLeave={() => setHoveredManhattanOver(null)}
        >
          {/* Horizontal Gridlines & Y-axis labels */}
          {manhattanTicks.map((tick) => {
            const y = pad.top + plotH - (tick / Math.max(1, manhattanMax)) * plotH;
            return (
              <g key={tick}>
                <line
                  x1={pad.left}
                  x2={width - pad.right}
                  y1={y}
                  y2={y}
                  className={
                    tick === 0
                      ? 'stroke-[#CBD5E1] dark:stroke-[#334155]'
                      : 'stroke-[#E2E8F0] dark:stroke-[#2E2E2E]'
                  }
                  strokeWidth={1}
                  strokeDasharray={tick === 0 ? undefined : '2 3'}
                />
                <text
                  x={pad.left - 10}
                  y={y + 4}
                  textAnchor="end"
                  className="fill-[#475569] dark:fill-[#94A3B8] text-[11px] tabular"
                >
                  {tick}
                </text>
              </g>
            );
          })}

          {/* Bars per Over */}
          {overNums.map((ov, idx) => {
            const d1 = findOverEntry(inn1, ov);
            const d2 = findOverEntry(inn2, ov);
            const gx = pad.left + idx * groupW;
            const isHovered = hoveredManhattanOver === ov;

            const twoInnings = Boolean(inn2);
            const barW = twoInnings
              ? Math.min(28, Math.max(9, (groupW - 18) / 2))
              : Math.min(44, Math.max(14, groupW * 0.52));
            const gap = twoInnings ? 5 : 0;
            const totalBarsW = twoInnings ? barW * 2 + gap : barW;
            const startX = gx + (groupW - totalBarsW) / 2;

            const renderBar = (entry, x, color, teamCode) => {
              if (!entry) return null;
              const barH = Math.max(
                entry.runs > 0 ? 4 : 2,
                (entry.runs / Math.max(1, manhattanMax)) * plotH
              );
              const y = baselineY - barH;
              const centerX = x + barW / 2;
              const wicketCount = Math.min(3, Number(entry.wickets || 0));
              return (
                <g key={teamCode}>
                  <path
                    d={roundedTopBarPath(x, y, barW, barH, 4)}
                    fill={color}
                    opacity={hoveredManhattanOver && !isHovered ? 0.45 : 0.94}
                    className="transition-opacity duration-150"
                  />
                  <text
                    x={centerX}
                    y={y - 6}
                    textAnchor="middle"
                    className="fill-[#334155] dark:fill-[#CBD5E1] text-[10.5px] font-semibold tabular"
                  >
                    {entry.runs}
                  </text>
                  {wicketCount > 0 &&
                    Array.from({ length: wicketCount }).map((_, wIdx) => {
                      const offset = (wIdx - (wicketCount - 1) / 2) * 8;
                      return (
                        <circle
                          key={wIdx}
                          cx={centerX + offset}
                          cy={Math.max(8, y - 20)}
                          r={3.5}
                          fill="#DC2626"
                          className="stroke-white dark:stroke-[#1A1A1A]"
                          strokeWidth={1.25}
                        />
                      );
                    })}
                </g>
              );
            };

            const tooltipParts = [`Over ${ov}`];
            if (d1)
              tooltipParts.push(
                `${inn1.teamCode}: ${d1.runs} runs${d1.wickets ? `, ${d1.wickets} wkt` : ''}`
              );
            if (d2)
              tooltipParts.push(
                `${inn2.teamCode}: ${d2.runs} runs${d2.wickets ? `, ${d2.wickets} wkt` : ''}`
              );

            return (
              <g
                key={ov}
                tabIndex={0}
                role="group"
                aria-label={tooltipParts.join(', ')}
                className="cursor-pointer outline-none"
                onMouseEnter={() => setHoveredManhattanOver(ov)}
                onFocus={() => setHoveredManhattanOver(ov)}
                onBlur={() => setHoveredManhattanOver(null)}
              >
                <title>{tooltipParts.join(' · ')}</title>
                <rect
                  x={gx + 2}
                  y={pad.top - 18}
                  width={Math.max(0, groupW - 4)}
                  height={plotH + 22}
                  rx={6}
                  fill={isHovered ? 'currentColor' : 'transparent'}
                  className="text-[#0F172A]/[0.04] dark:text-[#F5F5F5]/[0.045]"
                />
                {d1 && renderBar(d1, startX, inn1Color, inn1.teamCode)}
                {twoInnings && d2 && renderBar(d2, startX + barW + gap, inn2Color, inn2.teamCode)}
                <text
                  x={gx + groupW / 2}
                  y={height - 12}
                  textAnchor="middle"
                  className={`text-[11px] tabular ${
                    isHovered
                      ? 'fill-[#0F172A] dark:fill-[#F5F5F5] font-bold'
                      : 'fill-[#475569] dark:fill-[#94A3B8]'
                  }`}
                >
                  {oversLimit <= 10 ? `Ov ${ov}` : ov}
                </text>
              </g>
            );
          })}
        </svg>
      </section>

      {/* 2. The Worm Chart */}
      <section aria-label="The Worm chart: cumulative runs comparison" className="kb-panel p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b kb-divider">
          <h2 className="text-[14px] font-semibold tracking-tight text-[#0F172A] dark:text-[#F5F5F5]">
            The Worm · Cumulative Runs
          </h2>

          <div className="flex flex-wrap items-center gap-3.5 text-xs kb-secondary tabular">
            {inn1 && (
              <span className="inline-flex items-center gap-1.5 font-medium">
                <span
                  className="h-0.5 w-3.5 rounded-full shrink-0"
                  style={{ backgroundColor: inn1Color }}
                  aria-hidden="true"
                />
                <TeamFlag code={inn1.teamCode} size="xs" />
                <span>
                  {inn1.teamCode} {inn1.totalRuns}/{inn1.totalWickets}
                </span>
              </span>
            )}
            {inn2 && (
              <span className="inline-flex items-center gap-1.5 font-medium">
                <span
                  className="h-0.5 w-3.5 rounded-full shrink-0"
                  style={{ backgroundColor: inn2Color }}
                  aria-hidden="true"
                />
                <TeamFlag code={inn2.teamCode} size="xs" />
                <span>
                  {inn2.teamCode} {inn2.totalRuns}/{inn2.totalWickets}
                </span>
              </span>
            )}
          </div>
        </div>

        {/* Interactive Tooltip Readout */}
        <div className="flex items-center min-h-[28px] text-xs kb-muted">
          {hoveredWormOver ? (
            <div className="inline-flex flex-wrap items-center gap-2 rounded-lg border border-[#E2E8F0] dark:border-[#363636] bg-[#F8FAFC] dark:bg-[#262626] px-3 py-1 tabular">
              <span className="font-semibold text-[#0F172A] dark:text-[#F5F5F5]">
                After Over {hoveredWormOver}
              </span>
              {hoveredWorm1 && (
                <span className="kb-secondary">
                  <span
                    className="inline-block h-2 w-2 rounded-full mr-1 align-middle"
                    style={{ backgroundColor: inn1Color }}
                    aria-hidden="true"
                  />
                  <span className="font-semibold text-[#0F172A] dark:text-[#F5F5F5]">
                    {inn1.teamCode}
                  </span>{' '}
                  {hoveredWorm1.cumulative}/{hoveredWorm1.teamWickets}
                  <span className="kb-muted ml-1">
                    (RR {(hoveredWorm1.cumulative / Math.max(1, hoveredWormOver)).toFixed(1)})
                  </span>
                </span>
              )}
              {hoveredWorm2 && (
                <span className="kb-secondary">
                  <span className="kb-muted mr-2" aria-hidden="true">
                    ·
                  </span>
                  <span
                    className="inline-block h-2 w-2 rounded-full mr-1 align-middle"
                    style={{ backgroundColor: inn2Color }}
                    aria-hidden="true"
                  />
                  <span className="font-semibold text-[#0F172A] dark:text-[#F5F5F5]">
                    {inn2.teamCode}
                  </span>{' '}
                  {hoveredWorm2.cumulative}/{hoveredWorm2.teamWickets}
                  <span className="kb-muted ml-1">
                    (RR {(hoveredWorm2.cumulative / Math.max(1, hoveredWormOver)).toFixed(1)})
                  </span>
                </span>
              )}
              {!hoveredWorm1 && !hoveredWorm2 && <span>Not reached yet</span>}
            </div>
          ) : (
            <span className="text-[12px] kb-muted">
              Crimson circles indicate wickets fallen during that over
            </span>
          )}
        </div>

        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-auto block select-none"
          role="img"
          aria-label={`Worm line chart comparing cumulative runs for ${inn1?.teamCode || ''}${inn2 ? ` and ${inn2.teamCode}` : ''}`}
          onMouseLeave={() => setHoveredWormOver(null)}
        >
          <defs>
            <linearGradient id={grad1Id} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={inn1Color} stopOpacity="0.16" />
              <stop offset="100%" stopColor={inn1Color} stopOpacity="0" />
            </linearGradient>
            <linearGradient id={grad2Id} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={inn2Color} stopOpacity="0.16" />
              <stop offset="100%" stopColor={inn2Color} stopOpacity="0" />
            </linearGradient>
          </defs>

          {/* Horizontal Gridlines & Y-axis labels */}
          {wormTicks.map((tick) => {
            const y = wormY(tick);
            return (
              <g key={tick}>
                <line
                  x1={pad.left}
                  x2={width - pad.right}
                  y1={y}
                  y2={y}
                  className={
                    tick === 0
                      ? 'stroke-[#CBD5E1] dark:stroke-[#334155]'
                      : 'stroke-[#E2E8F0] dark:stroke-[#2E2E2E]'
                  }
                  strokeWidth={1}
                  strokeDasharray={tick === 0 ? undefined : '2 3'}
                />
                <text
                  x={pad.left - 10}
                  y={y + 4}
                  textAnchor="end"
                  className="fill-[#475569] dark:fill-[#94A3B8] text-[11px] tabular"
                >
                  {tick}
                </text>
              </g>
            );
          })}

          {/* X-axis tick labels */}
          <text
            x={wormX(0)}
            y={height - 12}
            textAnchor="middle"
            className="fill-[#475569] dark:fill-[#94A3B8] text-[11px] tabular"
          >
            0
          </text>
          {overNums.map((ov) => (
            <text
              key={ov}
              x={wormX(ov)}
              y={height - 12}
              textAnchor="middle"
              className={`text-[11px] tabular ${
                hoveredWormOver === ov
                  ? 'fill-[#0F172A] dark:fill-[#F5F5F5] font-bold'
                  : 'fill-[#475569] dark:fill-[#94A3B8]'
              }`}
            >
              {oversLimit <= 10 ? `Ov ${ov}` : ov}
            </text>
          ))}

          {/* Hover vertical crosshair */}
          {hoveredWormOver && (
            <line
              x1={wormX(hoveredWormOver)}
              x2={wormX(hoveredWormOver)}
              y1={pad.top}
              y2={baselineY}
              className="stroke-[#94A3B8] dark:stroke-[#475569]"
              strokeDasharray="3 3"
              strokeWidth={1}
            />
          )}

          {/* Area fill gradients under worm lines */}
          {inn1Worm.areaPath && <path d={inn1Worm.areaPath} fill={`url(#${grad1Id})`} />}
          {inn2Worm.areaPath && <path d={inn2Worm.areaPath} fill={`url(#${grad2Id})`} />}

          {/* Smooth curve strokes */}
          {inn1Worm.linePath && (
            <path
              d={inn1Worm.linePath}
              fill="none"
              stroke={inn1Color}
              strokeWidth={2.25}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}
          {inn2Worm.linePath && (
            <path
              d={inn2Worm.linePath}
              fill="none"
              stroke={inn2Color}
              strokeWidth={2.25}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}

          {/* Data point nodes & crimson wicket circles */}
          {[
            { series: inn1, color: inn1Color },
            { series: inn2, color: inn2Color }
          ].map(({ series, color }) => {
            if (!series) return null;
            return series.overs.map((pt) => {
              const cx = wormX(pt.over);
              const cy = wormY(pt.cumulative);
              const hasWicket = Number(pt.wickets || 0) > 0;
              const isActive = hoveredWormOver === pt.over;
              return (
                <g key={`${series.teamCode}-${pt.over}`}>
                  {hasWicket ? (
                    <circle
                      cx={cx}
                      cy={cy}
                      r={isActive ? 6 : 4.5}
                      fill="#DC2626"
                      className="stroke-white dark:stroke-[#1A1A1A]"
                      strokeWidth={1.75}
                    />
                  ) : (
                    <circle
                      cx={cx}
                      cy={cy}
                      r={isActive ? 5 : 3}
                      fill={color}
                      className="stroke-white dark:stroke-[#1A1A1A]"
                      strokeWidth={isActive ? 2 : 1.5}
                    />
                  )}
                </g>
              );
            });
          })}

          {/* Interactive hit columns */}
          {overNums.map((ov) => {
            const cx = wormX(ov);
            const colW = plotW / Math.max(1, oversLimit);
            const d1 = findOverEntry(inn1, ov);
            const d2 = findOverEntry(inn2, ov);
            const parts = [`After Over ${ov}`];
            if (d1) parts.push(`${inn1.teamCode}: ${d1.cumulative}/${d1.teamWickets}`);
            if (d2) parts.push(`${inn2.teamCode}: ${d2.cumulative}/${d2.teamWickets}`);
            return (
              <rect
                key={ov}
                x={cx - colW / 2}
                y={pad.top}
                width={colW}
                height={plotH + 10}
                fill="transparent"
                tabIndex={0}
                role="group"
                aria-label={parts.join(', ')}
                className="cursor-pointer outline-none"
                onMouseEnter={() => setHoveredWormOver(ov)}
                onFocus={() => setHoveredWormOver(ov)}
                onBlur={() => setHoveredWormOver(null)}
              >
                <title>{parts.join(' · ')}</title>
              </rect>
            );
          })}
        </svg>
      </section>

      {/* 3. Key Moments & Match Leaders */}
      {moments && (
        <section
          aria-label="Key moments and match leaders"
          className="kb-panel overflow-hidden"
        >
          <div className="kb-header-row px-5 py-3.5 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-[14px] font-semibold tracking-tight text-[#0F172A] dark:text-[#F5F5F5]">
              Key Moments &amp; Match Leaders
            </h2>
            <span className="text-xs kb-muted tabular">
              {moments.totalWickets} {moments.totalWickets === 1 ? 'wicket' : 'wickets'} ·{' '}
              {moments.totalBoundaries}{' '}
              {moments.totalBoundaries === 1 ? 'boundary' : 'boundaries'}
            </span>
          </div>

          <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-3">
            {/* Biggest Over */}
            <div
              className="rounded-lg border border-[#E2E8F0] dark:border-[#2E2E2E] bg-[#F8FAFC] dark:bg-[#262626] px-3.5 py-3 min-w-0"
              title={
                moments.biggestOver?.bowler
                  ? `${moments.biggestOver.battingTeam || ''} Over ${moments.biggestOver.over} vs ${moments.biggestOver.bowler}`.trim()
                  : undefined
              }
            >
              <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.05em] kb-muted">
                <Flame
                  className="h-3.5 w-3.5 shrink-0 text-[#D97706] dark:text-[#E9C46A]"
                  aria-hidden="true"
                />
                <span className="truncate">Biggest Over</span>
              </div>
              {moments.biggestOver ? (
                <>
                  <div className="mt-1.5 text-[18px] font-bold tracking-tight text-[#0F172A] dark:text-[#F5F5F5] tabular leading-tight">
                    {moments.biggestOver.runs} runs
                    {moments.biggestOver.wickets > 0 && (
                      <span className="ml-1.5 text-xs font-semibold text-[#DC2626] dark:text-[#F87171]">
                        · {moments.biggestOver.wickets}W
                      </span>
                    )}
                  </div>
                  <div className="mt-1.5 flex items-center gap-1.5 text-[11.5px] kb-secondary tabular min-w-0">
                    {moments.biggestOver.battingTeam && (
                      <TeamFlag
                        code={moments.biggestOver.battingTeam}
                        color={getTeamColor(moments.biggestOver.battingTeam, match)}
                        size="xs"
                      />
                    )}
                    <span className="truncate">
                      {moments.biggestOver.battingTeam
                        ? `${moments.biggestOver.battingTeam} · `
                        : ''}
                      Ov {moments.biggestOver.over}
                      {moments.biggestOver.bowler
                        ? ` (${shortPlayerName(moments.biggestOver.bowler)})`
                        : ''}
                    </span>
                  </div>
                </>
              ) : (
                <>
                  <div className="mt-1.5 text-[18px] font-bold kb-muted tabular leading-tight">
                    —
                  </div>
                  <div className="mt-1.5 text-[11.5px] kb-muted">No overs yet</div>
                </>
              )}
            </div>

            {/* Top Batter */}
            <div className="rounded-lg border border-[#E2E8F0] dark:border-[#2E2E2E] bg-[#F8FAFC] dark:bg-[#262626] px-3.5 py-3 min-w-0">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.05em] kb-muted">
                <Award
                  className="h-3.5 w-3.5 shrink-0 text-[#0052CC] dark:text-[#F5F5F5]"
                  aria-hidden="true"
                />
                <span className="truncate">Top Batter</span>
              </div>
              {moments.topBatter ? (
                <>
                  <div className="mt-1.5 text-[18px] font-bold tracking-tight text-[#0052CC] dark:text-[#F5F5F5] tabular leading-tight">
                    {moments.topBatter.runs ?? 0}({moments.topBatter.balls ?? 0})
                  </div>
                  <div className="mt-1.5 flex items-center gap-1.5 text-[11.5px] min-w-0">
                    {moments.topBatter.team && (
                      <TeamFlag
                        code={moments.topBatter.team}
                        color={getTeamColor(moments.topBatter.team, match)}
                        size="xs"
                      />
                    )}
                    <span
                      className="truncate font-medium text-[#0F172A] dark:text-[#F5F5F5]"
                      title={moments.topBatter.name}
                    >
                      {shortPlayerName(moments.topBatter.name)}
                    </span>
                  </div>
                </>
              ) : (
                <>
                  <div className="mt-1.5 text-[18px] font-bold kb-muted tabular leading-tight">
                    —
                  </div>
                  <div className="mt-1.5 text-[11.5px] kb-muted">Awaiting scorecard</div>
                </>
              )}
            </div>

            {/* Best Bowler */}
            <div className="rounded-lg border border-[#E2E8F0] dark:border-[#2E2E2E] bg-[#F8FAFC] dark:bg-[#262626] px-3.5 py-3 min-w-0">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.05em] kb-muted">
                <Target
                  className="h-3.5 w-3.5 shrink-0 text-[#0F6E4A] dark:text-[#5FD3A8]"
                  aria-hidden="true"
                />
                <span className="truncate">Best Bowler</span>
              </div>
              {moments.topBowler ? (
                <>
                  <div className="mt-1.5 text-[18px] font-bold tracking-tight text-[#0F6E4A] dark:text-[#5FD3A8] tabular leading-tight">
                    {moments.topBowler.wickets ?? 0}/{moments.topBowler.runsConceded ?? 0}
                  </div>
                  <div className="mt-1.5 flex items-center gap-1.5 text-[11.5px] min-w-0">
                    {moments.topBowler.team && (
                      <TeamFlag
                        code={moments.topBowler.team}
                        color={getTeamColor(moments.topBowler.team, match)}
                        size="xs"
                      />
                    )}
                    <span
                      className="truncate font-medium text-[#0F172A] dark:text-[#F5F5F5]"
                      title={moments.topBowler.name}
                    >
                      {shortPlayerName(moments.topBowler.name)}
                    </span>
                    <span className="kb-muted tabular shrink-0">
                      ({moments.topBowler.overs || '0.0'})
                    </span>
                  </div>
                </>
              ) : (
                <>
                  <div className="mt-1.5 text-[18px] font-bold kb-muted tabular leading-tight">
                    —
                  </div>
                  <div className="mt-1.5 text-[11.5px] kb-muted">Awaiting scorecard</div>
                </>
              )}
            </div>

            {/* Boundaries */}
            <div className="rounded-lg border border-[#E2E8F0] dark:border-[#2E2E2E] bg-[#F8FAFC] dark:bg-[#262626] px-3.5 py-3 min-w-0">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.05em] kb-muted">
                <Zap
                  className="h-3.5 w-3.5 shrink-0 text-[#5B4BC4] dark:text-[#A598F2]"
                  aria-hidden="true"
                />
                <span className="truncate">Boundaries</span>
              </div>
              <div className="mt-1.5 text-[18px] font-bold tracking-tight text-[#0F172A] dark:text-[#F5F5F5] tabular leading-tight">
                {moments.totalBoundaries}
              </div>
              <div className="mt-1.5 flex items-center gap-1.5 text-[11.5px] tabular">
                <span className="font-semibold text-[#0052CC] dark:text-[#F5F5F5]">
                  {moments.fourCount}×4
                </span>
                <span className="kb-muted" aria-hidden="true">
                  /
                </span>
                <span className="font-semibold text-[#5B4BC4] dark:text-[#A598F2]">
                  {moments.sixCount}×6
                </span>
              </div>
            </div>
          </div>

          {moments.wickets.length > 0 && (
            <div className="border-t kb-divider">
              <div className="px-5 py-2.5 bg-[#F8FAFC]/70 dark:bg-[#1F1F1F]/60 border-b kb-divider flex items-center justify-between gap-2">
                <h3 className="text-[11px] font-semibold uppercase tracking-[0.06em] kb-muted">
                  Wickets Timeline
                </h3>
                <span className="text-[11px] kb-muted tabular">
                  {moments.totalWickets > moments.wickets.length
                    ? `Latest ${moments.wickets.length} of ${moments.totalWickets}`
                    : `${moments.totalWickets} fallen`}
                </span>
              </div>
              <ul
                aria-label="Wickets timeline"
                className="divide-y divide-[#EEF1F5] dark:divide-[#2A2A2A]"
              >
                {moments.wickets.map((w, idx) => (
                  <li
                    key={w.seq ?? `${w.innings}-${w.overLabel}-${idx}`}
                    className="px-5 py-2.5 flex items-center gap-3 hover:bg-[#F8FAFC] dark:hover:bg-[#172136]/50 transition-colors"
                  >
                    <span className="w-8 shrink-0 text-[12px] font-semibold kb-muted tabular">
                      {w.overLabel}
                    </span>
                    <span
                      className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#DC2626] dark:bg-[#E14A4A] text-white text-[10px] font-bold leading-none"
                      aria-hidden="true"
                    >
                      W
                    </span>
                    <div className="min-w-0 flex-1 flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5 text-[12.5px] leading-snug">
                      <span className="sr-only">Wicket:</span>
                      <span className="font-semibold text-[#0F172A] dark:text-[#F5F5F5]">
                        {w.batter || 'Batter'}
                      </span>
                      <span className="text-[12px] kb-muted">
                        {formatWicketLabel(w.wicketType, w.bowler)}
                      </span>
                    </div>
                    <div className="shrink-0 flex items-center gap-1.5 text-[12px] font-semibold tabular text-[#0F172A] dark:text-[#F5F5F5]">
                      {w.team && (
                        <TeamFlag
                          code={w.team}
                          color={getTeamColor(w.team, match)}
                          size="xs"
                        />
                      )}
                      <span>{w.score}</span>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}

      {/* 4. Scoring Breakdown */}
      <section aria-label="Scoring breakdown" className="kb-panel p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b kb-divider">
          <h2 className="text-[14px] font-semibold tracking-tight text-[#0F172A] dark:text-[#F5F5F5]">
            Scoring Breakdown
          </h2>
          <span className="text-xs kb-muted tabular">
            {breakdown.totalBalls} deliveries · {boundaryPct}% runs in boundaries
          </span>
        </div>

        <div className="grid grid-cols-3 sm:grid-cols-6 gap-3">
          {breakdownItems.map((item) => (
            <div
              key={item.label}
              className="rounded-lg border border-[#E2E8F0] dark:border-[#2E2E2E] bg-[#F8FAFC] dark:bg-[#262626] px-3 py-3 text-center"
            >
              <div className={`text-xl font-bold tabular leading-tight ${item.cls}`}>
                {item.value}
              </div>
              <div className="mt-1 text-[11px] font-medium kb-muted">
                {item.label}
              </div>
            </div>
          ))}
        </div>

        {/* Runs Distribution Bar */}
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs tabular">
            <span className="font-semibold text-[#0F172A] dark:text-[#F5F5F5]">
              Runs Distribution ({totalRunsScored} total)
            </span>
            <span className="font-semibold kb-secondary">
              {boundaryRuns} boundary runs ({boundaryPct}%)
            </span>
          </div>
          <div
            className="h-2.5 w-full rounded-full overflow-hidden flex bg-[#EEF2F6] dark:bg-[#262626]"
            role="img"
            aria-label={`Runs distribution: ${Math.round(fourPct)}% fours, ${Math.round(sixPct)}% sixes, ${Math.round(runPct)}% running, ${Math.round(extPct)}% extras`}
          >
            {fourPct > 0 && (
              <div
                className="h-full bg-[#0052CC] dark:bg-[#3B82F6]"
                style={{ width: `${fourPct}%` }}
                title={`4s: ${fourRuns} runs`}
              />
            )}
            {sixPct > 0 && (
              <div
                className="h-full bg-[#5B4BC4] dark:bg-[#7C6EE6]"
                style={{ width: `${sixPct}%` }}
                title={`6s: ${sixRuns} runs`}
              />
            )}
            {runPct > 0 && (
              <div
                className="h-full bg-[#0F766E] dark:bg-[#34A88F]"
                style={{ width: `${runPct}%` }}
                title={`Running: ${runningRuns} runs`}
              />
            )}
            {extPct > 0 && (
              <div
                className="h-full bg-[#D97706] dark:bg-[#D9A441]"
                style={{ width: `${extPct}%` }}
                title={`Extras: ${extraRuns} runs`}
              />
            )}
          </div>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-[11.5px] kb-muted tabular pt-0.5">
            <span className="inline-flex items-center gap-1.5">
              <span
                className="h-2 w-2 rounded-full bg-[#0052CC] dark:bg-[#3B82F6]"
                aria-hidden="true"
              />
              4s ({fourRuns})
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span
                className="h-2 w-2 rounded-full bg-[#5B4BC4] dark:bg-[#7C6EE6]"
                aria-hidden="true"
              />
              6s ({sixRuns})
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span
                className="h-2 w-2 rounded-full bg-[#0F766E] dark:bg-[#34A88F]"
                aria-hidden="true"
              />
              Running ({runningRuns})
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span
                className="h-2 w-2 rounded-full bg-[#D97706] dark:bg-[#D9A441]"
                aria-hidden="true"
              />
              Extras ({extraRuns})
            </span>
          </div>
        </div>
      </section>

      {/* 5. Win Probability Momentum Timeline */}
      <section
        aria-label="Momentum: win probability timeline"
        className="kb-panel overflow-hidden"
      >
        <div className="kb-header-row px-5 py-3.5 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-[14px] font-semibold tracking-tight text-[#0F172A] dark:text-[#F5F5F5]">
            Momentum · Win Probability
          </h2>

          {momLatest ? (
            <div className="flex flex-wrap items-center gap-2 text-xs tabular">
              {match?.status === 'completed' && momLatest.team1Pct === 50 ? (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[#E2E8F0] dark:border-[#363636] bg-white dark:bg-[#262626] px-2.5 py-0.5 font-semibold text-[#0F172A] dark:text-[#F5F5F5]">
                  Tied 50% – 50%
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[#E2E8F0] dark:border-[#363636] bg-white dark:bg-[#262626] px-2.5 py-0.5 font-semibold text-[#0F172A] dark:text-[#F5F5F5]">
                  <span
                    className="h-2 w-2 rounded-full shrink-0"
                    style={{ backgroundColor: momLeadColor }}
                    aria-hidden="true"
                  />
                  <TeamFlag
                    code={momLeadIsTeam1 ? momentum.team1Code : momentum.team2Code}
                    size="xs"
                  />
                  <span>
                    {momLeadIsTeam1 ? momentum.team1Code : momentum.team2Code}{' '}
                    {momLeadIsTeam1 ? momLatest.team1Pct : momLatest.team2Pct}%
                  </span>
                </span>
              )}
              <span className="kb-muted">
                {match?.status === 'completed'
                  ? 'Final'
                  : `${momLeadIsTeam1 ? momentum.team2Code : momentum.team1Code} ${
                      momLeadIsTeam1 ? momLatest.team2Pct : momLatest.team1Pct
                    }%`}
              </span>
            </div>
          ) : (
            <span className="text-xs kb-muted">Awaiting deliveries</span>
          )}
        </div>

        <div className="p-5 space-y-3">
          {momLatest ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 min-h-[26px] text-xs kb-muted">
                {momHovered ? (
                  <div className="inline-flex flex-wrap items-center gap-2 rounded-lg border border-[#E2E8F0] dark:border-[#363636] bg-[#F8FAFC] dark:bg-[#262626] px-3 py-1 tabular">
                    <span className="font-semibold text-[#0F172A] dark:text-[#F5F5F5]">
                      Inn {momHovered.innings} · {momHovered.overLabel}
                    </span>
                    <span className="kb-secondary">
                      {momHovered.battingTeam} {momHovered.teamRuns}/{momHovered.teamWickets}
                      {momHovered.isWicket ? (
                        <span className="ml-1.5 font-semibold text-[#DC2626] dark:text-[#F87171]">
                          W
                        </span>
                      ) : null}
                    </span>
                    <span className="kb-muted" aria-hidden="true">
                      ·
                    </span>
                    <span className="font-semibold text-[#0F172A] dark:text-[#F5F5F5]">
                      {momentum.team1Code} {momHovered.team1Pct}%
                    </span>
                    <span className="kb-muted">
                      / {momentum.team2Code} {momHovered.team2Pct}%
                    </span>
                  </div>
                ) : (
                  <span className="text-[12px] kb-muted">
                    Move across chart to inspect ball-by-ball win swings
                  </span>
                )}

                <span className="inline-flex items-center gap-1.5 text-[11.5px] kb-muted">
                  <span
                    className="h-2 w-2 rounded-full bg-[#DC2626] dark:bg-[#F87171]"
                    aria-hidden="true"
                  />
                  Wicket
                </span>
              </div>

              <svg
                viewBox={`0 0 ${momW} ${momH}`}
                className="w-full h-auto block select-none cursor-crosshair"
                role="img"
                aria-label={`Win probability momentum timeline: ${momentum.team1Code} ${momLatest.team1Pct}% and ${momentum.team2Code} ${momLatest.team2Pct}% after ${momLatest.overLabel} overs`}
                onMouseMove={handleMomentumPointerMove}
                onMouseLeave={() => setHoveredMomentumIdx(null)}
              >
                <defs>
                  <linearGradient
                    id={momTopGradId}
                    x1="0"
                    y1={momPad.top}
                    x2="0"
                    y2={momMidY}
                    gradientUnits="userSpaceOnUse"
                  >
                    <stop offset="0%" stopColor={momTeam1Color} stopOpacity="0.28" />
                    <stop offset="100%" stopColor={momTeam1Color} stopOpacity="0.03" />
                  </linearGradient>
                  <linearGradient
                    id={momBotGradId}
                    x1="0"
                    y1={momMidY}
                    x2="0"
                    y2={momPad.top + momPlotH}
                    gradientUnits="userSpaceOnUse"
                  >
                    <stop offset="0%" stopColor={momTeam2Color} stopOpacity="0.03" />
                    <stop offset="100%" stopColor={momTeam2Color} stopOpacity="0.28" />
                  </linearGradient>
                  <clipPath id={momTopClipId}>
                    <rect x={0} y={0} width={momW} height={momMidY} />
                  </clipPath>
                  <clipPath id={momBotClipId}>
                    <rect x={0} y={momMidY} width={momW} height={momH - momMidY} />
                  </clipPath>
                </defs>

                {/* Subtle 25% / 75% guide lines & bounds */}
                {[100, 75, 25, 0].map((pct) => {
                  const y = momY(pct);
                  return (
                    <line
                      key={pct}
                      x1={momPad.left}
                      x2={momW - momPad.right}
                      y1={y}
                      y2={y}
                      className="stroke-[#E2E8F0] dark:stroke-[#2E2E2E]"
                      strokeWidth={1}
                      strokeOpacity={pct === 75 || pct === 25 ? 0.65 : 0.9}
                    />
                  );
                })}

                {/* 50% dashed equilibrium baseline */}
                <line
                  x1={momPad.left}
                  x2={momW - momPad.right}
                  y1={momMidY}
                  y2={momMidY}
                  className="stroke-[#94A3B8] dark:stroke-[#525252]"
                  strokeWidth={1.1}
                  strokeDasharray="4 4"
                />

                {/* Left axis team & 50% labels */}
                <text
                  x={momPad.left - 8}
                  y={momPad.top + 4}
                  textAnchor="end"
                  className="text-[11px] font-bold tabular"
                  fill={momTeam1Color}
                >
                  {momentum.team1Code}
                </text>
                <text
                  x={momPad.left - 8}
                  y={momMidY + 4}
                  textAnchor="end"
                  className="fill-[#64748B] dark:fill-[#9E9E9E] text-[10.5px] font-medium tabular"
                >
                  50%
                </text>
                <text
                  x={momPad.left - 8}
                  y={momPad.top + momPlotH + 4}
                  textAnchor="end"
                  className="text-[11px] font-bold tabular"
                  fill={momTeam2Color}
                >
                  {momentum.team2Code}
                </text>

                {/* Right axis edge percentage ticks */}
                <text
                  x={momW - momPad.right + 6}
                  y={momPad.top + 4}
                  textAnchor="start"
                  className="fill-[#64748B] dark:fill-[#9E9E9E] text-[10px] tabular"
                >
                  100%
                </text>
                <text
                  x={momW - momPad.right + 6}
                  y={momMidY + 3.5}
                  textAnchor="start"
                  className="fill-[#64748B] dark:fill-[#9E9E9E] text-[10px] tabular"
                >
                  50%
                </text>
                <text
                  x={momW - momPad.right + 6}
                  y={momPad.top + momPlotH + 3.5}
                  textAnchor="start"
                  className="fill-[#64748B] dark:fill-[#9E9E9E] text-[10px] tabular"
                >
                  100%
                </text>

                {/* Innings break divider */}
                {momInn2X !== null && (
                  <g>
                    <line
                      x1={momInn2X}
                      x2={momInn2X}
                      y1={momPad.top}
                      y2={momPad.top + momPlotH}
                      className="stroke-[#CBD5E1] dark:stroke-[#3F3F46]"
                      strokeWidth={1}
                      strokeDasharray="3 3"
                    />
                    <text
                      x={momInn2X}
                      y={momPad.top - 7}
                      textAnchor="middle"
                      className="fill-[#64748B] dark:fill-[#9E9E9E] text-[10px] font-semibold uppercase tracking-wide"
                    >
                      Inn 2
                    </text>
                  </g>
                )}

                {/* Dual-colored area fills split cleanly at 50% */}
                {momAreaPath && (
                  <>
                    <path
                      d={momAreaPath}
                      fill={`url(#${momTopGradId})`}
                      clipPath={`url(#${momTopClipId})`}
                    />
                    <path
                      d={momAreaPath}
                      fill={`url(#${momBotGradId})`}
                      clipPath={`url(#${momBotClipId})`}
                    />
                  </>
                )}

                {/* Dual-colored momentum curve split cleanly at 50% */}
                {momSmooth.path && (
                  <>
                    <path
                      d={momSmooth.path}
                      fill="none"
                      stroke={momTeam1Color}
                      strokeWidth={2.25}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      clipPath={`url(#${momTopClipId})`}
                    />
                    <path
                      d={momSmooth.path}
                      fill="none"
                      stroke={momTeam2Color}
                      strokeWidth={2.25}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      clipPath={`url(#${momBotClipId})`}
                    />
                  </>
                )}

                {/* Hover vertical crosshair */}
                {momHovered && (
                  <line
                    x1={momHovered.x}
                    x2={momHovered.x}
                    y1={momPad.top}
                    y2={momPad.top + momPlotH}
                    className="stroke-[#94A3B8] dark:stroke-[#525252]"
                    strokeWidth={1}
                    strokeDasharray="2 3"
                  />
                )}

                {/* Wicket markers */}
                {momPlotPoints
                  .filter((pt) => pt.isWicket)
                  .map((pt) => (
                    <circle
                      key={`mom-w-${pt.seq}-${pt.idx}`}
                      cx={pt.x}
                      cy={pt.y}
                      r={momHovered?.idx === pt.idx ? 5 : 3.5}
                      fill="#DC2626"
                      className="stroke-white dark:stroke-[#1A1A1A]"
                      strokeWidth={1.5}
                    >
                      <title>{`Wicket · Inn ${pt.innings} ${pt.overLabel} · ${pt.battingTeam} ${pt.teamRuns}/${pt.teamWickets}`}</title>
                    </circle>
                  ))}

                {/* Active hover point ring */}
                {momHovered && !momHovered.isWicket && (
                  <circle
                    cx={momHovered.x}
                    cy={momHovered.y}
                    r={4.5}
                    fill={momHovered.team1Pct >= 50 ? momTeam1Color : momTeam2Color}
                    className="stroke-white dark:stroke-[#1A1A1A]"
                    strokeWidth={1.75}
                  />
                )}

                {/* Latest point anchor dot */}
                {!momLatest.isWicket && (
                  <circle
                    cx={momLatest.x}
                    cy={momLatest.y}
                    r={4}
                    fill={momLeadColor}
                    className="stroke-white dark:stroke-[#1A1A1A]"
                    strokeWidth={1.75}
                  />
                )}

                {/* Bottom X-axis labels */}
                <text
                  x={momPad.left}
                  y={momH - 8}
                  textAnchor="start"
                  className="fill-[#64748B] dark:fill-[#9E9E9E] text-[10.5px] tabular"
                >
                  Start
                </text>
                {momInn2X !== null && momInn2X > momPad.left + 64 && momInn2X < momW - momPad.right - 112 && (
                  <text
                    x={momInn2X}
                    y={momH - 8}
                    textAnchor="middle"
                    className="fill-[#64748B] dark:fill-[#9E9E9E] text-[10.5px] tabular"
                  >
                    Chase
                  </text>
                )}
                <text
                  x={momW - momPad.right}
                  y={momH - 8}
                  textAnchor="end"
                  className="fill-[#64748B] dark:fill-[#9E9E9E] text-[10.5px] tabular"
                >
                  Inn {momLatest.innings} · {momLatest.overLabel}
                </text>
              </svg>
            </>
          ) : (
            <div className="py-8 text-center text-[13px] kb-muted">
              Win probability momentum appears once the first delivery is bowled.
            </div>
          )}
        </div>
      </section>

      {/* 6. Shot Wheel · Scoring Rays */}
      <section aria-label="Shot wheel: scoring rays" className="kb-panel overflow-hidden">
        <div className="kb-header-row px-5 py-3.5 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-[14px] font-semibold tracking-tight text-[#0F172A] dark:text-[#F5F5F5]">
            Shot Wheel · Scoring Rays
          </h2>

          <div
            role="group"
            aria-label="Filter shot wheel deliveries"
            className="inline-flex items-center rounded-lg border border-[#E2E8F0] dark:border-[#363636] bg-white dark:bg-[#171717] p-0.5"
          >
            <button
              type="button"
              aria-pressed={shotFilter === 'all'}
              onClick={() => setShotFilter('all')}
              className={`px-2.5 py-1 rounded-md text-[11.5px] font-semibold transition-colors ${
                shotFilter === 'all'
                  ? 'bg-[#0052CC] text-white dark:bg-[#F5F5F5] dark:text-[#111111]'
                  : 'text-[#475569] hover:text-[#0F172A] dark:text-[#A3A3A3] dark:hover:text-[#F5F5F5]'
              }`}
            >
              All
            </button>
            <button
              type="button"
              aria-pressed={shotFilter === 'boundaries'}
              onClick={() => setShotFilter('boundaries')}
              className={`px-2.5 py-1 rounded-md text-[11.5px] font-semibold transition-colors ${
                shotFilter === 'boundaries'
                  ? 'bg-[#0052CC] text-white dark:bg-[#F5F5F5] dark:text-[#111111]'
                  : 'text-[#475569] hover:text-[#0F172A] dark:text-[#A3A3A3] dark:hover:text-[#F5F5F5]'
              }`}
            >
              4s &amp; 6s
            </button>
          </div>
        </div>

        <div className="p-5 grid grid-cols-1 sm:grid-cols-[240px_1fr] gap-5 items-center">
          {/* Cricket Oval SVG */}
          <div className="w-full max-w-[240px] mx-auto">
            <svg
              viewBox="0 0 280 280"
              className="w-full h-auto block select-none"
              role="img"
              aria-label={`Shot wheel plotting ${visibleShotRays.length} scoring deliveries: ${shotWheel.sixes} sixes, ${shotWheel.fours} fours, ${shotWheel.running} singles to triples`}
            >
              {/* Outer stadium turf */}
              <circle
                cx={140}
                cy={140}
                r={126}
                className="fill-[#F0F7F4] dark:fill-[#14201C] stroke-[#CBD5E1] dark:stroke-[#2E3A35]"
                strokeWidth={1.5}
              />
              {/* Subtle outfield band */}
              <circle
                cx={140}
                cy={140}
                r={82}
                className="fill-[#E4F2EC]/70 dark:fill-[#182722]/70"
              />
              {/* Boundary rope */}
              <circle
                cx={140}
                cy={140}
                r={104}
                className="fill-none stroke-[#94A3B8]/70 dark:stroke-[#475569]"
                strokeWidth={1.4}
              />
              {/* Subtle quadrant hairlines */}
              <line
                x1={140}
                y1={36}
                x2={140}
                y2={244}
                className="stroke-[#0F6E4A]/10 dark:stroke-[#5FD3A8]/10"
                strokeWidth={1}
              />
              <line
                x1={36}
                y1={140}
                x2={244}
                y2={140}
                className="stroke-[#0F6E4A]/10 dark:stroke-[#5FD3A8]/10"
                strokeWidth={1}
              />
              {/* Inner 30-yard dashed circle */}
              <circle
                cx={140}
                cy={140}
                r={56}
                className="fill-[#D7EBE2]/55 dark:fill-[#1E312A]/60 stroke-[#0F6E4A]/40 dark:stroke-[#5FD3A8]/35"
                strokeWidth={1.1}
                strokeDasharray="4 4"
              />

              {/* Center pitch strip */}
              <rect
                x={134}
                y={122}
                width={12}
                height={36}
                rx={2.5}
                className="fill-[#E9D8B8] dark:fill-[#3B3529] stroke-[#C7B087] dark:stroke-[#574C38]"
                strokeWidth={1}
              />
              <line
                x1={134.5}
                y1={126.5}
                x2={145.5}
                y2={126.5}
                className="stroke-white/85 dark:stroke-[#D6D3CD]/50"
                strokeWidth={1}
              />
              <line
                x1={134.5}
                y1={153.5}
                x2={145.5}
                y2={153.5}
                className="stroke-white/85 dark:stroke-[#D6D3CD]/50"
                strokeWidth={1}
              />

              {/* Scoring rays */}
              {visibleShotRays.map((ray) => {
                if (ray.category === 'six') {
                  return (
                    <g key={ray.key}>
                      <title>{`${ray.overLabel} · ${ray.batter} · 6 runs${ray.bowler ? ` vs ${ray.bowler}` : ''}`}</title>
                      <line
                        x1={140}
                        y1={140}
                        x2={ray.x2}
                        y2={ray.y2}
                        className="stroke-[#5B4BC4] dark:stroke-[#A598F2]"
                        strokeWidth={2}
                        strokeLinecap="round"
                        strokeOpacity={0.95}
                      />
                      <circle
                        cx={ray.x2}
                        cy={ray.y2}
                        r={3.5}
                        className="fill-[#5B4BC4] dark:fill-[#A598F2] stroke-white dark:stroke-[#1A1A1A]"
                        strokeWidth={1.25}
                      />
                    </g>
                  );
                }
                if (ray.category === 'four') {
                  return (
                    <g key={ray.key}>
                      <title>{`${ray.overLabel} · ${ray.batter} · 4 runs${ray.bowler ? ` vs ${ray.bowler}` : ''}`}</title>
                      <line
                        x1={140}
                        y1={140}
                        x2={ray.x2}
                        y2={ray.y2}
                        className="stroke-[#0052CC] dark:stroke-[#3B82F6]"
                        strokeWidth={1.75}
                        strokeLinecap="round"
                        strokeOpacity={0.9}
                      />
                      <circle
                        cx={ray.x2}
                        cy={ray.y2}
                        r={2.4}
                        className="fill-[#0052CC] dark:fill-[#3B82F6]"
                      />
                    </g>
                  );
                }
                return (
                  <g key={ray.key}>
                    <title>{`${ray.overLabel} · ${ray.batter} · ${ray.runsBat} ${ray.runsBat === 1 ? 'run' : 'runs'}${ray.bowler ? ` vs ${ray.bowler}` : ''}`}</title>
                    <line
                      x1={140}
                      y1={140}
                      x2={ray.x2}
                      y2={ray.y2}
                      className="stroke-[#0F6E4A] dark:stroke-[#5FD3A8]"
                      strokeWidth={1.3}
                      strokeLinecap="round"
                      strokeOpacity={0.72}
                    />
                  </g>
                );
              })}

              {/* Origin crease dot */}
              <circle
                cx={140}
                cy={140}
                r={2.75}
                className="fill-[#0F172A] dark:fill-[#F5F5F5] stroke-white dark:stroke-[#1A1A1A]"
                strokeWidth={1}
              />
            </svg>
          </div>

          {/* Right-side summary metrics */}
          <div className="space-y-4 min-w-0">
            <div className="grid grid-cols-2 gap-3">
              {shotStats.map((stat) => (
                <div
                  key={stat.label}
                  className="rounded-lg border border-[#E2E8F0] dark:border-[#2E2E2E] bg-[#F8FAFC] dark:bg-[#262626] px-3.5 py-3"
                >
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.04em] kb-muted">
                    <span
                      className={`h-2 w-2 rounded-full shrink-0 ${stat.dotCls}`}
                      aria-hidden="true"
                    />
                    <span>{stat.label}</span>
                  </div>
                  <div className={`mt-1 text-xl font-bold tabular leading-tight ${stat.cls}`}>
                    {stat.value}
                  </div>
                </div>
              ))}
            </div>

            <div className="rounded-lg border border-[#E2E8F0] dark:border-[#2E2E2E] bg-[#F8FAFC] dark:bg-[#262626] px-3.5 py-3 flex flex-wrap items-center justify-between gap-2 tabular">
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-[0.04em] kb-muted">
                  Boundary %
                </div>
                <div className="mt-0.5 text-[11.5px] kb-muted">
                  {shotWheel.boundaryRuns} runs from 4s &amp; 6s
                </div>
              </div>
              <div className="text-2xl font-bold tracking-tight text-[#0F172A] dark:text-[#F5F5F5]">
                {shotWheel.boundaryPct}%
              </div>
            </div>

            <div className="space-y-1 text-[11.5px] kb-muted leading-snug">
              <div className="tabular">
                {visibleShotRays.length === 0
                  ? shotFilter === 'boundaries'
                    ? 'No 4s or 6s recorded yet.'
                    : 'No scoring shots recorded yet.'
                  : shotFilter === 'boundaries'
                    ? `Showing ${visibleShotRays.length} boundary ${visibleShotRays.length === 1 ? 'ray' : 'rays'} of ${shotWheel.totalScoring} scoring shots.`
                    : `Plotting ${shotWheel.totalScoring} scoring ${shotWheel.totalScoring === 1 ? 'delivery' : 'deliveries'} from ${shotWheel.totalDeliveries} recorded.`}
              </div>
              <p className="text-[11px] italic opacity-90">
                Angles are illustratively mapped from recorded deliveries.
              </p>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}

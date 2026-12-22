import React, { useId, useMemo, useState } from 'react';
import { Award, BarChart3, Flame, Target, Zap } from 'lucide-react';
import { computeGraphData, computeKeyMoments, getTeamColor } from '../lib/cricketStats.js';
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

export default function MatchGraphs({ balls = [], match = null, scorecard = null }) {
  const uid = useId().replace(/:/g, '');
  const [hoveredManhattanOver, setHoveredManhattanOver] = useState(null);
  const [hoveredWormOver, setHoveredWormOver] = useState(null);

  const { inn1, inn2, oversLimit, breakdown } = useMemo(
    () => computeGraphData(balls, match),
    [balls, match]
  );

  const moments = useMemo(
    () => computeKeyMoments(balls, match, scorecard),
    [balls, match, scorecard]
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

          <div className="p-5 grid grid-cols-2 lg:grid-cols-4 gap-3">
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
    </div>
  );
}

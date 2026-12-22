import React, { useMemo, useState } from 'react';
import { BarChart3 } from 'lucide-react';
import { computeGraphData, getTeamColor } from '../lib/cricketStats.js';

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

export default function MatchGraphs({ balls = [], match = null }) {
  const [hoveredManhattanOver, setHoveredManhattanOver] = useState(null);
  const [hoveredWormOver, setHoveredWormOver] = useState(null);

  const { inn1, inn2, oversLimit, breakdown } = useMemo(
    () => computeGraphData(balls, match),
    [balls, match]
  );

  const hasData = Boolean(inn1 || inn2);

  if (!hasData) {
    return (
      <section aria-label="Match graphs" className="cb-card px-4 py-12 text-center">
        <div className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-gray-100 dark:bg-[#232830] text-gray-400 dark:text-gray-500">
          <BarChart3 className="h-5 w-5" aria-hidden="true" />
        </div>
        <h3 className="text-sm font-semibold text-gray-900 dark:text-gray-100">
          No match graphs yet
        </h3>
        <p className="mt-1 text-xs text-gray-500 dark:text-gray-400 max-w-xs mx-auto">
          Manhattan bars, cumulative worm comparison, and scoring breakdown appear once play begins.
        </p>
      </section>
    );
  }

  const inn1Color = inn1 ? getTeamColor(inn1.teamCode, match, '#1D4ED8') : '#1D4ED8';
  let inn2Color = inn2 ? getTeamColor(inn2.teamCode, match, '#D97706') : '#D97706';
  if (inn1 && inn2 && inn1Color.toLowerCase() === inn2Color.toLowerCase()) {
    inn2Color = '#D97706';
  }

  // Chart dimensions
  const width = 640;
  const height = 240;
  const pad = { top: 28, right: 20, bottom: 34, left: 38 };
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

  const buildWormPath = (series) => {
    if (!series?.overs?.length) return '';
    const points = [{ over: 0, cumulative: 0 }, ...series.overs];
    return points
      .map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${wormX(pt.over).toFixed(1)} ${wormY(pt.cumulative).toFixed(1)}`)
      .join(' ');
  };

  // Breakdown percentages (runs-based for horizontal bar)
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
    { label: 'Dots', value: breakdown.dots, cls: 'text-gray-700 dark:text-gray-200' },
    { label: '1s', value: breakdown.singles, cls: 'text-[#1D4ED8] dark:text-[#60A5FA]' },
    { label: '2s/3s', value: breakdown.twos + breakdown.threes, cls: 'text-[#1D4ED8] dark:text-[#60A5FA]' },
    { label: '4s', value: breakdown.fours, cls: 'text-[#1D4ED8] dark:text-[#60A5FA]' },
    { label: '6s', value: breakdown.sixes, cls: 'text-[#6D28D9] dark:text-[#A78BFA]' },
    { label: 'Extras', value: breakdown.extras, cls: 'text-[#B45309] dark:text-[#FCD34D]' }
  ];

  return (
    <div className="space-y-4">
      {/* 1. Manhattan Chart */}
      <section aria-label="Manhattan chart: runs per over" className="cb-card overflow-hidden">
        <div className="cb-section-bar px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-gray-900 dark:text-gray-100">
              Manhattan · Runs per Over
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs text-gray-700 dark:text-gray-300">
            {inn1 && (
              <span className="inline-flex items-center gap-1.5 font-medium tabular">
                <span
                  className="h-2.5 w-2.5 rounded-sm shrink-0"
                  style={{ backgroundColor: inn1Color }}
                  aria-hidden="true"
                />
                {inn1.teamCode}
              </span>
            )}
            {inn2 && (
              <span className="inline-flex items-center gap-1.5 font-medium tabular">
                <span
                  className="h-2.5 w-2.5 rounded-sm shrink-0"
                  style={{ backgroundColor: inn2Color }}
                  aria-hidden="true"
                />
                {inn2.teamCode}
              </span>
            )}
            <span className="inline-flex items-center gap-1 text-gray-500 dark:text-gray-400">
              <span className="h-2 w-2 rounded-full bg-[#DC2626]" aria-hidden="true" />
              Wicket
            </span>
          </div>
        </div>

        {/* Dynamic Hover Readout Bar */}
        <div className="px-4 pt-3 flex items-center justify-between gap-2 min-h-[28px] text-xs text-gray-600 dark:text-gray-400">
          {hoveredManhattanOver ? (
            <div className="inline-flex flex-wrap items-center gap-2 rounded border border-gray-200 dark:border-[#2D333B] bg-[#F7F9FA] dark:bg-[#232830] px-2.5 py-1 tabular">
              <span className="font-bold text-gray-900 dark:text-gray-100">
                Over {hoveredManhattanOver}
              </span>
              {hoveredManhattan1 && (
                <span className="text-gray-700 dark:text-gray-200">
                  <span className="font-semibold" style={{ color: inn1Color }}>
                    {inn1.teamCode}
                  </span>{' '}
                  {hoveredManhattan1.runs} runs
                  {hoveredManhattan1.wickets > 0
                    ? ` (${hoveredManhattan1.wickets} wkt)`
                    : ''}
                </span>
              )}
              {hoveredManhattan2 && (
                <span className="text-gray-700 dark:text-gray-200">
                  <span className="text-gray-400">·</span>{' '}
                  <span className="font-semibold" style={{ color: inn2Color }}>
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
            <span className="text-[11px] text-gray-400 dark:text-gray-500">
              Hover or focus any over for details
            </span>
          )}
        </div>

        <div className="px-2 sm:px-4 pb-3 pt-1">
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
                        ? 'stroke-gray-300 dark:stroke-[#3D4550]'
                        : 'stroke-gray-100 dark:stroke-[#262C34]'
                    }
                    strokeWidth={1}
                  />
                  <text
                    x={pad.left - 8}
                    y={y + 4}
                    textAnchor="end"
                    className="fill-gray-500 dark:fill-gray-400 text-[11px] tabular"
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
                ? Math.min(26, Math.max(8, (groupW - 16) / 2))
                : Math.min(44, Math.max(14, groupW * 0.56));
              const gap = twoInnings ? 4 : 0;
              const totalBarsW = twoInnings ? barW * 2 + gap : barW;
              const startX = gx + (groupW - totalBarsW) / 2;

              const renderBar = (entry, x, color, teamCode) => {
                if (!entry) return null;
                const barH = Math.max(entry.runs > 0 ? 3 : 2, (entry.runs / Math.max(1, manhattanMax)) * plotH);
                const y = pad.top + plotH - barH;
                const centerX = x + barW / 2;
                const wicketCount = Math.min(3, Number(entry.wickets || 0));
                return (
                  <g key={teamCode}>
                    <rect
                      x={x}
                      y={y}
                      width={barW}
                      height={barH}
                      rx={2}
                      fill={color}
                      opacity={hoveredManhattanOver && !isHovered ? 0.55 : 1}
                    />
                    <text
                      x={centerX}
                      y={y - 5}
                      textAnchor="middle"
                      className="fill-gray-700 dark:fill-gray-200 text-[10px] font-semibold tabular"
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
                            cy={Math.max(7, y - 19)}
                            r={3.2}
                            fill="#DC2626"
                          />
                        );
                      })}
                  </g>
                );
              };

              const tooltipParts = [`Over ${ov}`];
              if (d1) tooltipParts.push(`${inn1.teamCode}: ${d1.runs} runs${d1.wickets ? `, ${d1.wickets} wkt` : ''}`);
              if (d2) tooltipParts.push(`${inn2.teamCode}: ${d2.runs} runs${d2.wickets ? `, ${d2.wickets} wkt` : ''}`);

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
                    x={gx}
                    y={pad.top - 16}
                    width={groupW}
                    height={plotH + 20}
                    fill={isHovered ? 'currentColor' : 'transparent'}
                    className="text-gray-900/[0.04] dark:text-white/[0.05]"
                  />
                  {d1 && renderBar(d1, startX, inn1Color, inn1.teamCode)}
                  {twoInnings && d2 && renderBar(d2, startX + barW + gap, inn2Color, inn2.teamCode)}
                  <text
                    x={gx + groupW / 2}
                    y={height - 12}
                    textAnchor="middle"
                    className={`text-[11px] tabular ${
                      isHovered
                        ? 'fill-gray-900 dark:fill-white font-bold'
                        : 'fill-gray-500 dark:fill-gray-400'
                    }`}
                  >
                    Ov {ov}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>
      </section>

      {/* 2. The Worm Chart */}
      <section aria-label="The Worm chart: cumulative runs comparison" className="cb-card overflow-hidden">
        <div className="cb-section-bar px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-gray-900 dark:text-gray-100">
            The Worm · Cumulative Runs
          </h2>

          <div className="flex flex-wrap items-center gap-3 text-xs text-gray-700 dark:text-gray-300 tabular">
            {inn1 && (
              <span className="inline-flex items-center gap-1.5 font-medium">
                <span
                  className="h-0.5 w-3.5 rounded-full shrink-0"
                  style={{ backgroundColor: inn1Color }}
                  aria-hidden="true"
                />
                {inn1.teamCode} {inn1.totalRuns}/{inn1.totalWickets}
              </span>
            )}
            {inn2 && (
              <span className="inline-flex items-center gap-1.5 font-medium">
                <span
                  className="h-0.5 w-3.5 rounded-full shrink-0"
                  style={{ backgroundColor: inn2Color }}
                  aria-hidden="true"
                />
                {inn2.teamCode} {inn2.totalRuns}/{inn2.totalWickets}
              </span>
            )}
          </div>
        </div>

        {/* Dynamic Tooltip Pill */}
        <div className="px-4 pt-3 flex items-center justify-between gap-2 min-h-[28px] text-xs text-gray-600 dark:text-gray-400">
          {hoveredWormOver ? (
            <div className="inline-flex flex-wrap items-center gap-2 rounded border border-gray-200 dark:border-[#2D333B] bg-[#F7F9FA] dark:bg-[#232830] px-2.5 py-1 tabular">
              <span className="font-bold text-gray-900 dark:text-gray-100">
                After Over {hoveredWormOver}
              </span>
              {hoveredWorm1 && (
                <span className="text-gray-700 dark:text-gray-200">
                  <span className="font-semibold" style={{ color: inn1Color }}>
                    {inn1.teamCode}
                  </span>{' '}
                  {hoveredWorm1.cumulative}/{hoveredWorm1.teamWickets}
                </span>
              )}
              {hoveredWorm2 && (
                <span className="text-gray-700 dark:text-gray-200">
                  <span className="text-gray-400">·</span>{' '}
                  <span className="font-semibold" style={{ color: inn2Color }}>
                    {inn2.teamCode}
                  </span>{' '}
                  {hoveredWorm2.cumulative}/{hoveredWorm2.teamWickets}
                </span>
              )}
              {!hoveredWorm1 && !hoveredWorm2 && <span>Not reached yet</span>}
            </div>
          ) : (
            <span className="text-[11px] text-gray-400 dark:text-gray-500">
              Red markers indicate wickets fallen in that over
            </span>
          )}
        </div>

        <div className="px-2 sm:px-4 pb-3 pt-1">
          <svg
            viewBox={`0 0 ${width} ${height}`}
            className="w-full h-auto block select-none"
            role="img"
            aria-label={`Worm line chart comparing cumulative runs for ${inn1?.teamCode || ''}${inn2 ? ` and ${inn2.teamCode}` : ''}`}
            onMouseLeave={() => setHoveredWormOver(null)}
          >
            {/* Gridlines & Y-axis ticks */}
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
                        ? 'stroke-gray-300 dark:stroke-[#3D4550]'
                        : 'stroke-gray-100 dark:stroke-[#262C34]'
                    }
                    strokeWidth={1}
                  />
                  <text
                    x={pad.left - 8}
                    y={y + 4}
                    textAnchor="end"
                    className="fill-gray-500 dark:fill-gray-400 text-[11px] tabular"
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
              className="fill-gray-500 dark:fill-gray-400 text-[11px] tabular"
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
                    ? 'fill-gray-900 dark:fill-white font-bold'
                    : 'fill-gray-500 dark:fill-gray-400'
                }`}
              >
                Ov {ov}
              </text>
            ))}

            {/* Hover crosshair */}
            {hoveredWormOver && (
              <line
                x1={wormX(hoveredWormOver)}
                x2={wormX(hoveredWormOver)}
                y1={pad.top}
                y2={pad.top + plotH}
                className="stroke-gray-300 dark:stroke-[#3D4550]"
                strokeDasharray="3 3"
                strokeWidth={1}
              />
            )}

            {/* Innings 1 line */}
            {inn1 && (
              <path
                d={buildWormPath(inn1)}
                fill="none"
                stroke={inn1Color}
                strokeWidth={2.5}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )}

            {/* Innings 2 line */}
            {inn2 && (
              <path
                d={buildWormPath(inn2)}
                fill="none"
                stroke={inn2Color}
                strokeWidth={2.5}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )}

            {/* Data point markers & wicket circles */}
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
                        className="stroke-white dark:stroke-[#1B1F24]"
                        strokeWidth={1.75}
                      />
                    ) : (
                      <circle
                        cx={cx}
                        cy={cy}
                        r={isActive ? 4.5 : 3}
                        fill={color}
                        className="stroke-white dark:stroke-[#1B1F24]"
                        strokeWidth={1.25}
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
        </div>
      </section>

      {/* 3. Scoring Breakdown Strip */}
      <section aria-label="Scoring breakdown" className="cb-card overflow-hidden">
        <div className="cb-section-bar px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-gray-900 dark:text-gray-100">
            Scoring Breakdown
          </h2>
          <span className="text-xs text-gray-500 dark:text-gray-400 tabular">
            {breakdown.totalBalls} deliveries · {boundaryPct}% runs in boundaries
          </span>
        </div>

        <div className="p-4 space-y-4">
          <div className="grid grid-cols-3 sm:grid-cols-6 gap-2.5">
            {breakdownItems.map((item) => (
              <div
                key={item.label}
                className="rounded-md border border-gray-200 dark:border-[#2D333B] bg-[#F7F9FA] dark:bg-[#232830] px-3 py-2.5 text-center"
              >
                <div className={`text-lg font-extrabold tabular leading-tight ${item.cls}`}>
                  {item.value}
                </div>
                <div className="mt-0.5 text-[11px] font-medium text-gray-500 dark:text-gray-400">
                  {item.label}
                </div>
              </div>
            ))}
          </div>

          {/* Boundary Percentage Bar */}
          <div>
            <div className="flex items-center justify-between text-xs mb-1.5 tabular">
              <span className="font-semibold text-gray-700 dark:text-gray-300">
                Runs Distribution ({totalRunsScored} total)
              </span>
              <span className="font-semibold text-gray-900 dark:text-gray-100">
                {boundaryRuns} boundary runs ({boundaryPct}%)
              </span>
            </div>
            <div
              className="h-2.5 w-full rounded-full overflow-hidden flex bg-gray-100 dark:bg-[#262C34]"
              role="img"
              aria-label={`Runs distribution: ${Math.round(fourPct)}% fours, ${Math.round(sixPct)}% sixes, ${Math.round(runPct)}% running, ${Math.round(extPct)}% extras`}
            >
              {fourPct > 0 && (
                <div
                  className="h-full bg-[#1D4ED8]"
                  style={{ width: `${fourPct}%` }}
                  title={`4s: ${fourRuns} runs`}
                />
              )}
              {sixPct > 0 && (
                <div
                  className="h-full bg-[#6D28D9]"
                  style={{ width: `${sixPct}%` }}
                  title={`6s: ${sixRuns} runs`}
                />
              )}
              {runPct > 0 && (
                <div
                  className="h-full bg-[#2563EB]"
                  style={{ width: `${runPct}%` }}
                  title={`Running: ${runningRuns} runs`}
                />
              )}
              {extPct > 0 && (
                <div
                  className="h-full bg-[#D97706]"
                  style={{ width: `${extPct}%` }}
                  title={`Extras: ${extraRuns} runs`}
                />
              )}
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-gray-600 dark:text-gray-400 tabular">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-[#1D4ED8]" aria-hidden="true" />
                4s ({fourRuns})
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-[#6D28D9]" aria-hidden="true" />
                6s ({sixRuns})
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-[#2563EB]" aria-hidden="true" />
                Running ({runningRuns})
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-[#D97706]" aria-hidden="true" />
                Extras ({extraRuns})
              </span>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}

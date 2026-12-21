import React, { useMemo, useRef } from 'react';
import { Inbox } from 'lucide-react';
import { computeOverSummaries, getBallBadgeStyle } from '../lib/cricketStats.js';

const FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'wickets', label: 'Wickets' },
  { id: 'boundaries', label: 'Boundaries' },
  { id: 'extras', label: 'Extras' }
];

function isWicketBall(ball) {
  return Boolean(ball?.isWicket || ball?.eventTag === 'WICKET');
}

function isBoundaryBall(ball) {
  if (ball?.extraType === 'wide') return false;
  return (
    ball?.eventTag === 'FOUR' ||
    ball?.eventTag === 'SIX' ||
    Number(ball?.runsBat) === 4 ||
    Number(ball?.runsBat) === 6
  );
}

function isExtraBall(ball) {
  return Boolean(ball?.extraType || Number(ball?.extras || 0) > 0 || ball?.eventTag === 'EXTRA');
}

function isSixBall(ball) {
  return (
    ball?.extraType !== 'wide' &&
    (ball?.eventTag === 'SIX' || Number(ball?.runsBat) === 6)
  );
}

function isFourBall(ball) {
  return (
    ball?.extraType !== 'wide' &&
    (ball?.eventTag === 'FOUR' || Number(ball?.runsBat) === 4)
  );
}

function getBallIdentity(ball, fallbackIdx) {
  if (ball?.seq !== undefined && ball?.seq !== null) {
    return `seq-${ball.seq}`;
  }
  return `${ball?.innings ?? 1}-${ball?.over ?? 0}-${ball?.ballInOver ?? 0}-${fallbackIdx}`;
}

function formatOverLabel(ball) {
  if (ball?.over !== undefined && ball?.ballInOver !== undefined) {
    const completedOvers = Math.max(0, Number(ball.over) - 1);
    return `${completedOvers}.${Number(ball.ballInOver)}`;
  }
  return ball?.oversText || '0.0';
}

function getEventKeyword(ball) {
  if (isWicketBall(ball)) {
    return {
      text: 'OUT',
      cls: 'font-bold text-[#DC2626] dark:text-[#F87171]'
    };
  }
  if (isSixBall(ball)) {
    return {
      text: 'SIX',
      cls: 'font-bold text-[#6D28D9] dark:text-[#A78BFA]'
    };
  }
  if (isFourBall(ball)) {
    return {
      text: 'FOUR',
      cls: 'font-bold text-[#1D4ED8] dark:text-[#60A5FA]'
    };
  }
  if (ball?.extraType === 'wide') {
    const runs = Number(ball.extras || 1);
    return {
      text: runs > 1 ? `Wide +${runs - 1}` : 'Wide',
      cls: 'font-semibold text-[#92400E] dark:text-[#FCD34D]'
    };
  }
  if (ball?.extraType === 'noball') {
    const bat = Number(ball.runsBat || 0);
    return {
      text: bat > 0 ? `No ball +${bat}` : 'No ball',
      cls: 'font-semibold text-[#92400E] dark:text-[#FCD34D]'
    };
  }
  if (ball?.label) {
    return {
      text: ball.label,
      cls: 'font-medium text-gray-900 dark:text-gray-100'
    };
  }
  const total = Number(ball?.totalRuns ?? 0);
  return {
    text: total === 0 ? 'no run' : total === 1 ? '1 run' : `${total} runs`,
    cls: 'font-medium text-gray-900 dark:text-gray-100'
  };
}

function FeedSkeleton() {
  return (
    <div className="divide-y divide-gray-100 dark:divide-[#262C34]" aria-hidden="true">
      {[0, 1, 2, 3, 4].map((idx) => (
        <div key={idx} className="px-4 py-3.5 flex items-start gap-3">
          <div className="w-14 shrink-0 flex flex-col items-center gap-1.5 pt-0.5">
            <div className="h-3 w-8 rounded skeleton-shimmer" />
            <div className="h-6 w-6 rounded-full skeleton-shimmer" />
          </div>
          <div className="flex-1 space-y-2 pt-0.5">
            <div className="h-3.5 w-3/4 rounded skeleton-shimmer" />
            <div className="h-3.5 w-full rounded skeleton-shimmer" />
          </div>
        </div>
      ))}
    </div>
  );
}

function OverSummaryStrip({ summary }) {
  const runsText = summary.runs === 1 ? '1 run' : `${summary.runs} runs`;
  const teamLabel = summary.battingTeam ? `${summary.battingTeam} ` : '';
  const rrText = Number(summary.runRate || 0).toFixed(2);
  const wicketsText = summary.wickets > 0 ? ` · ${summary.wickets} wkt${summary.wickets > 1 ? 's' : ''}` : '';

  return (
    <div
      className="cb-over-summary px-4 py-2.5 flex flex-wrap items-center justify-between gap-2.5"
      aria-label={`End of over ${summary.over}: ${runsText}, ${teamLabel}${summary.totalTeamRuns} for ${summary.totalTeamWickets}`}
    >
      <div className="text-xs sm:text-[13px] text-[#005A45] dark:text-[#A7F3D0] leading-snug">
        <span className="font-bold text-[#005A45] dark:text-[#6EE7B7] tabular">
          End of Over {summary.over}
        </span>
        <span className="mx-1.5 text-[#009270]/60 dark:text-[#6EE7B7]/40" aria-hidden="true">
          ·
        </span>
        <span className="font-semibold tabular text-gray-800 dark:text-gray-100">
          {runsText}
        </span>
        {wicketsText ? (
          <span className="font-semibold tabular text-[#DC2626] dark:text-[#F87171]">
            {wicketsText}
          </span>
        ) : null}
        <span className="mx-1.5 text-[#009270]/60 dark:text-[#6EE7B7]/40" aria-hidden="true">
          ·
        </span>
        <span className="font-bold tabular text-gray-900 dark:text-white">
          {teamLabel}
          {summary.totalTeamRuns}/{summary.totalTeamWickets}
        </span>{' '}
        <span className="text-[11px] sm:text-xs font-medium tabular text-gray-600 dark:text-gray-300">
          (RR: {rrText})
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1" aria-label={`Over ${summary.over} deliveries`}>
          {summary.balls.map((overBall, idx) => {
            const badge = getBallBadgeStyle(overBall);
            const isWideText = badge.text.length > 2;
            return (
              <span
                key={getBallIdentity(overBall, idx)}
                title={`${formatOverLabel(overBall)} · ${overBall.label || badge.text}`}
                className={`h-5 inline-flex items-center justify-center rounded-full font-bold tabular leading-none ${
                  isWideText ? 'px-1.5 text-[9px]' : 'w-5 text-[10px]'
                } ${badge.cls}`}
              >
                {badge.text}
              </span>
            );
          })}
        </div>
        {summary.bowler && (
          <span className="text-xs font-medium text-gray-700 dark:text-gray-300 whitespace-nowrap">
            {summary.bowler}
          </span>
        )}
      </div>
    </div>
  );
}

export default function BallFeed({
  balls = [],
  match = null,
  filter = 'all',
  onFilterChange,
  loading = false
}) {
  const tabRefs = useRef([]);

  const orderedBalls = useMemo(() => {
    const safe = Array.isArray(balls) ? balls : [];
    const activeCycle = Number(match?.currentCycle || 0);
    const currentCycleBalls =
      activeCycle > 0
        ? safe.filter((b) => !b?.cycle || Number(b.cycle) === activeCycle)
        : safe;
    return [...currentCycleBalls].sort((a, b) => Number(b?.seq || 0) - Number(a?.seq || 0));
  }, [balls, match?.currentCycle]);

  const overEndSummaryByBall = useMemo(() => {
    const summaries = computeOverSummaries(orderedBalls, match);
    const endMap = new Map();
    for (const summary of summaries.values()) {
      if (summary.complete && summary.balls.length > 0) {
        const lastBall = summary.balls[summary.balls.length - 1];
        endMap.set(lastBall, summary);
        if (lastBall?.seq !== undefined && lastBall?.seq !== null) {
          endMap.set(`seq-${lastBall.seq}`, summary);
        }
      }
    }
    return endMap;
  }, [orderedBalls, match]);

  const counts = useMemo(() => {
    let wickets = 0;
    let boundaries = 0;
    let extras = 0;
    for (const ball of orderedBalls) {
      if (isWicketBall(ball)) wickets += 1;
      if (isBoundaryBall(ball)) boundaries += 1;
      if (isExtraBall(ball)) extras += 1;
    }
    return {
      all: orderedBalls.length,
      wickets,
      boundaries,
      extras
    };
  }, [orderedBalls]);

  const filteredBalls = useMemo(() => {
    if (filter === 'wickets') return orderedBalls.filter(isWicketBall);
    if (filter === 'boundaries') return orderedBalls.filter(isBoundaryBall);
    if (filter === 'extras') return orderedBalls.filter(isExtraBall);
    return orderedBalls;
  }, [orderedBalls, filter]);

  const handleFilterKeyDown = (e, idx) => {
    let nextIdx = null;
    if (e.key === 'ArrowRight') nextIdx = (idx + 1) % FILTERS.length;
    else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + FILTERS.length) % FILTERS.length;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = FILTERS.length - 1;

    if (nextIdx !== null) {
      e.preventDefault();
      onFilterChange?.(FILTERS[nextIdx].id);
      tabRefs.current[nextIdx]?.focus();
    }
  };

  const latestBall = orderedBalls[0] || null;

  return (
    <section
      aria-label="Ball-by-ball commentary"
      className="cb-card overflow-hidden"
    >
      {/* Polite screen-reader live announcement for newest delivery */}
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {latestBall
          ? `${formatOverLabel(latestBall)} ${latestBall.bowler} to ${latestBall.striker}, ${latestBall.label || ''}. ${latestBall.commentary || ''}`
          : ''}
      </div>

      {/* Top Header & Filter Tabs */}
      <div className="cb-section-bar px-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <h2 className="py-2.5 text-sm font-bold text-gray-900 dark:text-gray-100">
          Commentary
        </h2>

        <div
          role="tablist"
          aria-label="Filter commentary deliveries"
          className="flex items-center gap-1 overflow-x-auto no-scrollbar max-w-full"
        >
          {FILTERS.map((item, idx) => {
            const active = filter === item.id;
            const count = counts[item.id] ?? 0;
            return (
              <button
                key={item.id}
                ref={(el) => {
                  tabRefs.current[idx] = el;
                }}
                type="button"
                role="tab"
                id={`commentary-tab-${item.id}`}
                aria-selected={active}
                aria-controls="commentary-panel"
                tabIndex={active ? 0 : -1}
                onClick={() => onFilterChange?.(item.id)}
                onKeyDown={(e) => handleFilterKeyDown(e, idx)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-2.5 text-xs font-semibold whitespace-nowrap border-b-2 transition-colors ${
                  active
                    ? 'border-[#009270] text-[#007559] dark:text-[#4DD4AC]'
                    : 'border-transparent text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-200'
                }`}
              >
                <span>{item.label}</span>
                <span
                  className={`tabular text-[11px] ${
                    active ? 'text-[#007559]/80 dark:text-[#4DD4AC]/80' : 'text-gray-400 dark:text-gray-500'
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Commentary Panel */}
      <div
        id="commentary-panel"
        role="tabpanel"
        aria-labelledby={`commentary-tab-${filter}`}
      >
        {loading && orderedBalls.length === 0 ? (
          <FeedSkeleton />
        ) : orderedBalls.length === 0 ? (
          <div className="px-4 py-12 text-center">
            <div className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-gray-100 dark:bg-[#232830] text-gray-400 dark:text-gray-500">
              <Inbox className="h-5 w-5" aria-hidden="true" />
            </div>
            <h3 className="text-sm font-semibold text-gray-900 dark:text-gray-100">
              No deliveries yet
            </h3>
            <p className="mt-1 text-xs text-gray-500 dark:text-gray-400 max-w-xs mx-auto">
              Ball-by-ball commentary will appear here as soon as the first delivery is bowled.
            </p>
          </div>
        ) : filteredBalls.length === 0 ? (
          <div className="px-4 py-10 text-center">
            <p className="text-sm font-semibold text-gray-900 dark:text-gray-100">
              No {filter} recorded yet
            </p>
            <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
              Showing 0 of {orderedBalls.length} deliveries.
            </p>
            {onFilterChange && (
              <button
                type="button"
                onClick={() => onFilterChange('all')}
                className="mt-3 inline-flex items-center rounded-md border border-gray-300 dark:border-[#374151] bg-white dark:bg-[#232830] px-3 py-1.5 text-xs font-semibold text-[#007559] dark:text-[#4DD4AC] hover:bg-gray-50 dark:hover:bg-[#2D333B] transition-colors"
              >
                Show all deliveries
              </button>
            )}
          </div>
        ) : (
          <ol aria-label="Deliveries in reverse chronological order">
            {filteredBalls.map((ball, index) => {
              const overLabel = formatOverLabel(ball);
              const badge = getBallBadgeStyle(ball);
              const keyword = getEventKeyword(ball);
              const isWideText = badge.text.length > 2;
              const isLatest = index === 0 && ball.seq === orderedBalls[0]?.seq;
              const completedSummary =
                filter === 'all'
                  ? overEndSummaryByBall.get(ball) ||
                    (ball?.seq !== undefined && ball?.seq !== null
                      ? overEndSummaryByBall.get(`seq-${ball.seq}`)
                      : null)
                  : null;

              const ballKey = getBallIdentity(ball, index);

              return (
                <li
                  key={ballKey}
                  className={isLatest ? 'animate-row-in' : ''}
                >
                  {completedSummary && <OverSummaryStrip summary={completedSummary} />}

                  <div className="px-4 py-3.5 border-b border-gray-100 dark:border-[#262C34] flex items-start gap-3 hover:bg-gray-50/70 dark:hover:bg-[#232830]/40 transition-colors">
                    {/* Left Column: Over.Ball & 24px Flat Pill */}
                    <div className="w-14 shrink-0 flex flex-col items-center gap-1.5 pt-0.5">
                      <span className="text-xs font-bold tabular text-gray-800 dark:text-gray-200 leading-none">
                        {overLabel}
                      </span>
                      <span
                        className={`h-6 inline-flex items-center justify-center rounded-full font-bold tabular leading-none ${
                          isWideText ? 'px-1.5 text-[9px] min-w-[24px]' : 'w-6 text-[11px]'
                        } ${badge.cls}`}
                        aria-label={`Outcome ${ball.label || badge.text}`}
                      >
                        {badge.text}
                      </span>
                    </div>

                    {/* Right Column: Lead + Semantic Keyword + Commentary */}
                    <div className="flex-1 min-w-0 text-[13px] sm:text-sm leading-relaxed text-gray-700 dark:text-gray-300">
                      <p>
                        <span className="font-semibold text-gray-900 dark:text-gray-100">
                          {ball.bowler} to {ball.striker},
                        </span>{' '}
                        <span className={keyword.cls}>{keyword.text}</span>
                        {ball.commentary ? (
                          <span className="text-gray-700 dark:text-gray-300">
                            {', '}
                            {ball.commentary}
                          </span>
                        ) : null}
                      </p>

                      {!ball.commentary && ball.commentaryStatus === 'pending' && (
                        <div
                          className="mt-1.5 h-3 w-2/3 max-w-sm rounded skeleton-shimmer"
                          aria-label="Commentary pending"
                        />
                      )}
                    </div>
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </div>
    </section>
  );
}

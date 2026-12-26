import React, { useMemo, useRef, useState } from 'react';
import { Inbox } from 'lucide-react';
import { computeOverSummaries, getBallBadgeStyle } from '../lib/cricketStats.js';
import { formatBallCommentary } from '../lib/hinglishCommentary.js';

const COMMENTARY_LANG_KEY = 'krikbuzz_commentary_lang';

const LANG_OPTIONS = [
  { id: 'en', label: 'EN' },
  { id: 'hinglish', label: 'Hinglish' }
];

function readInitialLang() {
  try {
    return localStorage.getItem(COMMENTARY_LANG_KEY) === 'hinglish' ? 'hinglish' : 'en';
  } catch {
    return 'en';
  }
}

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
      cls: 'font-bold text-[#5B4BC4] dark:text-[#A598F2]'
    };
  }
  if (isFourBall(ball)) {
    return {
      text: 'FOUR',
      cls: 'font-bold text-[#0052CC] dark:text-[#F5F5F5]'
    };
  }
  if (ball?.extraType === 'wide') {
    const runs = Number(ball.extras || 1);
    return {
      text: runs > 1 ? `Wide +${runs - 1}` : 'Wide',
      cls: 'font-semibold text-[#92400E] dark:text-[#E9C46A]'
    };
  }
  if (ball?.extraType === 'noball') {
    const bat = Number(ball.runsBat || 0);
    return {
      text: bat > 0 ? `No ball +${bat}` : 'No ball',
      cls: 'font-semibold text-[#92400E] dark:text-[#E9C46A]'
    };
  }
  if (ball?.label) {
    return {
      text: ball.label,
      cls: 'font-medium text-[#0F172A] dark:text-[#F5F5F5]'
    };
  }
  const total = Number(ball?.totalRuns ?? 0);
  return {
    text: total === 0 ? 'no run' : total === 1 ? '1 run' : `${total} runs`,
    cls: 'font-medium text-[#0F172A] dark:text-[#F5F5F5]'
  };
}

function FeedSkeleton() {
  return (
    <div className="divide-y divide-[#EEF1F5] dark:divide-[#2A2A2A]" aria-hidden="true">
      {[0, 1, 2, 3, 4].map((idx) => (
        <div key={idx} className="px-5 py-4 flex items-start gap-4">
          <div className="w-12 shrink-0 flex flex-col items-center gap-1.5 pt-0.5">
            <div className="h-3 w-7 rounded skeleton-shimmer" />
            <div className="h-[26px] w-[26px] rounded-full skeleton-shimmer" />
          </div>
          <div className="flex-1 space-y-2.5 pt-0.5">
            <div className="h-3.5 w-3/5 rounded skeleton-shimmer" />
            <div className="h-3.5 w-11/12 rounded skeleton-shimmer" />
          </div>
        </div>
      ))}
    </div>
  );
}

function OverSummaryBand({ summary }) {
  const runsText = summary.runs === 1 ? '1 run' : `${summary.runs} runs`;
  const teamLabel = summary.battingTeam ? `${summary.battingTeam} ` : '';
  const rrText = Number(summary.runRate || 0).toFixed(2);
  const wicketsText =
    summary.wickets > 0 ? ` (${summary.wickets} wkt${summary.wickets > 1 ? 's' : ''})` : '';

  return (
    <div
      className="kb-over-band px-5 py-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2"
      aria-label={`End of over ${summary.over}: ${runsText}${wicketsText}, ${teamLabel}${summary.totalTeamRuns} for ${summary.totalTeamWickets}, run rate ${rrText}`}
    >
      <div className="text-[13px] leading-snug text-[#1E3A5F] dark:text-[#C5D6EE]">
        <span className="font-bold text-[#0B2D66] dark:text-[#F5F5F5] tabular">
          End of Over {summary.over}
        </span>
        <span className="mx-2 text-[#0052CC]/35 dark:text-[#F5F5F5]" aria-hidden="true">
          ·
        </span>
        <span className="font-semibold tabular text-[#0F172A] dark:text-[#F5F5F5]">
          {runsText}
        </span>
        {wicketsText ? (
          <span className="font-semibold tabular text-[#DC2626] dark:text-[#F87171]">
            {wicketsText}
          </span>
        ) : null}
        <span className="mx-2 text-[#0052CC]/35 dark:text-[#F5F5F5]" aria-hidden="true">
          ·
        </span>
        <span className="font-bold tabular text-[#0F172A] dark:text-[#F5F5F5]">
          {teamLabel}
          {summary.totalTeamRuns}/{summary.totalTeamWickets}
        </span>{' '}
        <span className="text-xs font-medium tabular kb-secondary">
          (RR {rrText})
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-2.5">
        <div className="flex items-center gap-1" aria-label={`Over ${summary.over} deliveries`}>
          {summary.balls.map((overBall, idx) => {
            const badge = getBallBadgeStyle(overBall);
            const isWideText = badge.text.length > 2;
            return (
              <span
                key={getBallIdentity(overBall, idx)}
                title={`${formatOverLabel(overBall)} · ${overBall.label || badge.text}`}
                className={`h-[22px] inline-flex items-center justify-center rounded-full font-bold tabular leading-none ${
                  isWideText ? 'px-1.5 min-w-[22px] text-[9px]' : 'w-[22px] text-[10px]'
                } ${badge.cls}`}
              >
                {badge.text}
              </span>
            );
          })}
        </div>
        {summary.bowler && (
          <span className="text-xs font-semibold text-[#334155] dark:text-[#C5D0DF] whitespace-nowrap">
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
  const [lang, setLang] = useState(readInitialLang);

  const handleLangChange = (next) => {
    const normalized = next === 'hinglish' ? 'hinglish' : 'en';
    setLang(normalized);
    try {
      localStorage.setItem(COMMENTARY_LANG_KEY, normalized);
    } catch {
      // Ignore storage quota / privacy mode errors
    }
  };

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
      className="kb-panel overflow-hidden"
    >
      {/* Polite screen-reader live announcement for newest delivery */}
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {latestBall
          ? `${formatOverLabel(latestBall)} ${latestBall.bowler} to ${latestBall.striker}, ${latestBall.label || ''}. ${formatBallCommentary(latestBall, lang)}`
          : ''}
      </div>

      {/* Top Header & Segmented Filter Tabs */}
      <div className="kb-header-row px-3.5 sm:px-5 py-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <h2 className="text-[14px] font-semibold tracking-tight text-[#0F172A] dark:text-[#F5F5F5] whitespace-nowrap">
            Commentary
          </h2>

          <div
            role="group"
            aria-label="Commentary language"
            className="inline-flex shrink-0 items-center gap-0.5 rounded-lg border border-[#E2E8F0] dark:border-[#2E2E2E] bg-[#EEF2F6]/80 dark:bg-[#141414] p-0.5"
          >
            {LANG_OPTIONS.map((option) => {
              const active = lang === option.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => handleLangChange(option.id)}
                  className={`rounded-md px-2 py-1 text-[11px] font-semibold leading-none whitespace-nowrap transition-colors ${
                    active
                      ? 'bg-white dark:bg-[#2A2A2A] text-[#0052CC] dark:text-[#F5F5F5] shadow-[0_1px_2px_rgba(15,23,42,0.06)] dark:shadow-none'
                      : 'text-[#475569] dark:text-[#9E9E9E] hover:text-[#0F172A] dark:hover:text-[#FFFFFF]'
                  }`}
                >
                  {option.label}
                </button>
              );
            })}
          </div>
        </div>

        <div
          role="tablist"
          aria-label="Filter commentary deliveries"
          className="inline-flex items-center gap-0.5 rounded-lg border border-[#E2E8F0] dark:border-[#2E2E2E] bg-[#EEF2F6]/80 dark:bg-[#141414] p-0.5 overflow-x-auto no-scrollbar max-w-full"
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
                className={`inline-flex items-center gap-1 sm:gap-1.5 rounded-md px-2 sm:px-2.5 py-1.5 text-[11px] sm:text-xs font-semibold whitespace-nowrap transition-colors ${
                  active
                    ? 'bg-white dark:bg-[#2A2A2A] text-[#0052CC] dark:text-[#F5F5F5] shadow-[0_1px_2px_rgba(15,23,42,0.06)] dark:shadow-none'
                    : 'text-[#475569] dark:text-[#9E9E9E] hover:text-[#0F172A] dark:hover:text-[#FFFFFF]'
                }`}
              >
                <span>{item.label}</span>
                <span
                  className={`tabular text-[11px] font-semibold ${
                    active
                      ? 'text-[#0052CC]/75 dark:text-[#F5F5F5]'
                      : 'text-[#64748B] dark:text-[#808080]'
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
          <div className="px-5 py-14 text-center">
            <div className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-[#F1F5F9] dark:bg-[#262626] kb-muted">
              <Inbox className="h-5 w-5" aria-hidden="true" />
            </div>
            <h3 className="text-sm font-semibold text-[#0F172A] dark:text-[#F5F5F5]">
              No deliveries yet
            </h3>
            <p className="mt-1 text-[13px] kb-muted max-w-xs mx-auto leading-relaxed">
              Ball-by-ball commentary will appear here as soon as the first delivery is bowled.
            </p>
          </div>
        ) : filteredBalls.length === 0 ? (
          <div className="px-5 py-12 text-center">
            <p className="text-sm font-semibold text-[#0F172A] dark:text-[#F5F5F5]">
              No {filter} recorded yet
            </p>
            <p className="mt-1 text-[13px] kb-muted tabular">
              Showing 0 of {orderedBalls.length} deliveries.
            </p>
            {onFilterChange && (
              <button
                type="button"
                onClick={() => onFilterChange('all')}
                className="mt-4 inline-flex items-center rounded-lg border border-[#E2E8F0] dark:border-[#2E2E2E] bg-white dark:bg-[#262626] px-3.5 py-2 text-xs font-semibold text-[#0052CC] dark:text-[#F5F5F5] hover:bg-[#F8FAFC] dark:hover:bg-[#22304C] transition-colors"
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
              const isWicket = isWicketBall(ball);
              const commentaryText = formatBallCommentary(ball, lang);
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
                  className={`group ${isLatest ? 'animate-row-in' : ''}`}
                >
                  {completedSummary && <OverSummaryBand summary={completedSummary} />}

                  <div
                    className={`px-5 py-4 border-b border-[#EEF1F5] dark:border-[#2A2A2A] group-last:border-b-0 flex items-start gap-4 transition-colors ${
                      isWicket
                        ? 'bg-[#FEF2F2]/45 dark:bg-[#24161C]/45 hover:bg-[#FEF2F2]/75 dark:hover:bg-[#2B1B22]/55'
                        : 'hover:bg-[#F8FAFC] dark:hover:bg-[#262626]/70'
                    }`}
                  >
                    {/* Left Column: Over.Ball & 26px Circular Flat Pill */}
                    <div className="w-12 shrink-0 flex flex-col items-center gap-1.5 pt-0.5">
                      <span className="text-[12px] font-bold tabular text-[#0F172A] dark:text-[#F5F5F5] leading-none">
                        {overLabel}
                      </span>
                      <span
                        className={`h-[26px] inline-flex items-center justify-center rounded-full font-bold tabular leading-none ${
                          isWideText ? 'px-1.5 min-w-[26px] text-[9.5px]' : 'w-[26px] text-[11px]'
                        } ${badge.cls}`}
                        aria-label={`Outcome ${ball.label || badge.text}`}
                      >
                        {badge.text}
                      </span>
                    </div>

                    {/* Right Column: Editorial Lead + Typographic Outcome + Commentary */}
                    <div className="flex-1 min-w-0 text-[14px] leading-relaxed text-[#475569] dark:text-[#C5D0DF]">
                      <p>
                        <span className="font-semibold text-[#0F172A] dark:text-[#F5F5F5]">
                          {ball.bowler} to {ball.striker},
                        </span>{' '}
                        <span className={keyword.cls}>{keyword.text}</span>
                        {commentaryText ? (
                          <span>
                            {', '}
                            {commentaryText}
                          </span>
                        ) : null}
                      </p>

                      {!commentaryText && ball.commentaryStatus === 'pending' && (
                        <div
                          className="mt-2 h-3.5 w-3/5 max-w-sm rounded skeleton-shimmer"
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

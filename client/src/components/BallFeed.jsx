import React, { useMemo } from 'react';
import { Filter, Inbox, RotateCcw, Sparkles } from 'lucide-react';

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

function getOutcomeDisplay(ball) {
  if (isWicketBall(ball)) {
    return {
      text: 'W',
      cls: 'bg-red-500/20 text-red-300 border-red-500/50'
    };
  }
  if (ball?.extraType === 'wide') {
    return {
      text: ball.extras > 1 ? `Wd+${ball.extras - 1}` : 'Wd',
      cls: 'bg-amber-500/10 text-amber-200 border-amber-500/35'
    };
  }
  if (ball?.extraType === 'noball') {
    return {
      text: ball.runsBat > 0 ? `Nb+${ball.runsBat}` : 'Nb',
      cls: 'bg-amber-500/10 text-amber-200 border-amber-500/35'
    };
  }
  if (ball?.extraType === 'bye') {
    return {
      text: `${ball.totalRuns || ball.extras || 0}B`,
      cls: 'bg-slate-700/60 text-amber-200 border-amber-500/30'
    };
  }
  if (ball?.extraType === 'legbye') {
    return {
      text: `${ball.totalRuns || ball.extras || 0}Lb`,
      cls: 'bg-slate-700/60 text-amber-200 border-amber-500/30'
    };
  }
  const runsBat = Number(ball?.runsBat ?? ball?.totalRuns ?? 0);
  if (ball?.eventTag === 'SIX' || runsBat === 6) {
    return {
      text: '6',
      cls: 'bg-indigo-500/20 text-indigo-300 border-indigo-500/50'
    };
  }
  if (ball?.eventTag === 'FOUR' || runsBat === 4) {
    return {
      text: '4',
      cls: 'bg-amber-500/20 text-amber-300 border-amber-500/50'
    };
  }
  const total = Number(ball?.totalRuns ?? runsBat);
  if (total === 0) {
    return {
      text: '•',
      cls: 'bg-slate-900/90 text-slate-400 border-slate-700/80'
    };
  }
  return {
    text: String(total),
    cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
  };
}

function getTagBadge(eventTag) {
  switch (eventTag) {
    case 'WICKET':
      return { text: 'WICKET', cls: 'border-red-500/45 bg-red-500/15 text-red-300' };
    case 'SIX':
      return { text: 'SIX', cls: 'border-indigo-500/45 bg-indigo-500/15 text-indigo-200' };
    case 'FOUR':
      return { text: 'FOUR', cls: 'border-amber-500/45 bg-amber-500/15 text-amber-200' };
    case 'EXTRA':
      return { text: 'EXTRA', cls: 'border-amber-500/30 bg-slate-800/80 text-amber-200/90' };
    case 'OVER_END':
      return { text: 'OVER END', cls: 'border-slate-600/70 bg-slate-800/90 text-slate-200' };
    case 'INNINGS_END':
      return { text: 'INNINGS END', cls: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200' };
    case 'MATCH_END':
      return { text: 'MATCH END', cls: 'border-indigo-400/50 bg-indigo-500/20 text-indigo-100' };
    default:
      return null;
  }
}

function FeedSkeleton() {
  return (
    <div className="divide-y divide-slate-800/80">
      {[0, 1, 2, 3, 4].map((idx) => (
        <div key={idx} className="p-3.5 sm:p-4 flex items-start gap-3">
          <div className="w-11 space-y-1.5 shrink-0">
            <div className="h-3.5 w-9 rounded skeleton-shimmer" />
            <div className="h-3 w-7 rounded skeleton-shimmer" />
          </div>
          <div className="h-9 w-9 rounded-full skeleton-shimmer shrink-0" />
          <div className="flex-1 space-y-2">
            <div className="h-4 w-3/4 rounded skeleton-shimmer" />
            <div className="h-3.5 w-full rounded skeleton-shimmer" />
          </div>
          <div className="h-5 w-11 rounded skeleton-shimmer shrink-0" />
        </div>
      ))}
    </div>
  );
}

export default function BallFeed({
  balls = [],
  loading = false,
  filter = 'all',
  onFilterChange
}) {
  const orderedBalls = useMemo(() => {
    const safe = Array.isArray(balls) ? balls : [];
    return [...safe].sort((a, b) => Number(b?.seq || 0) - Number(a?.seq || 0));
  }, [balls]);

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

  return (
    <section
      aria-label="Ball-by-ball commentary feed"
      className="stadium-card rounded-2xl overflow-hidden"
    >
      {/* Filter Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 sm:px-4 py-3 border-b border-slate-800/80 bg-[#0B1220]/70">
        <div className="flex items-center gap-1.5 text-xs font-bold text-slate-200">
          <Filter className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
          <span>Deliveries</span>
        </div>

        <div
          role="tablist"
          aria-label="Filter deliveries"
          className="flex items-center gap-1 overflow-x-auto scrollbar-thin max-w-full"
        >
          {FILTERS.map((item) => {
            const active = filter === item.id;
            const count = counts[item.id] ?? 0;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                aria-pressed={active}
                onClick={() => onFilterChange?.(item.id)}
                onKeyDown={(e) => {
                  const idx = FILTERS.findIndex((f) => f.id === item.id);
                  if (e.key === 'ArrowRight') {
                    e.preventDefault();
                    onFilterChange?.(FILTERS[(idx + 1) % FILTERS.length].id);
                  } else if (e.key === 'ArrowLeft') {
                    e.preventDefault();
                    onFilterChange?.(FILTERS[(idx - 1 + FILTERS.length) % FILTERS.length].id);
                  }
                }}
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap transition-all focus-visible:ring-2 focus-visible:ring-emerald-500 ${
                  active
                    ? item.id === 'wickets'
                      ? 'border-red-500/50 bg-red-500/15 text-red-200'
                      : item.id === 'boundaries'
                        ? 'border-amber-500/50 bg-amber-500/15 text-amber-200'
                        : item.id === 'extras'
                          ? 'border-indigo-500/50 bg-indigo-500/15 text-indigo-200'
                          : 'border-emerald-500/50 bg-emerald-500/15 text-emerald-200'
                    : 'border-slate-800 bg-slate-900/70 text-slate-400 hover:text-slate-200 hover:border-slate-700'
                }`}
              >
                <span>{item.label}</span>
                <span className="font-mono tabular text-[10px] opacity-80">{count}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Feed Content */}
      {loading && orderedBalls.length === 0 ? (
        <FeedSkeleton />
      ) : orderedBalls.length === 0 ? (
        <div className="px-4 py-12 text-center">
          <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-full border border-slate-700/80 bg-slate-800/60">
            <Inbox className="h-5 w-5 text-slate-400" aria-hidden="true" />
          </div>
          <h3 className="text-sm font-semibold text-white">No deliveries yet</h3>
          <p className="mt-1 text-xs text-slate-400 max-w-xs mx-auto">
            Live ball-by-ball updates and AI commentary will appear here as soon as play begins.
          </p>
        </div>
      ) : filteredBalls.length === 0 ? (
        <div className="px-4 py-10 text-center">
          <p className="text-sm font-semibold text-slate-200">No balls match this filter</p>
          <p className="mt-1 text-xs text-slate-400">
            Try switching back to see all {orderedBalls.length} deliveries.
          </p>
          {onFilterChange && (
            <button
              type="button"
              onClick={() => onFilterChange('all')}
              className="mt-3 inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3 py-1.5 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/20 transition-colors"
            >
              Clear filter
            </button>
          )}
        </div>
      ) : (
        <ol className="divide-y divide-slate-800/80" aria-label="Latest deliveries">
          {filteredBalls.map((ball, index) => {
            const outcome = getOutcomeDisplay(ball);
            const tag = getTagBadge(ball.eventTag);
            const isLatest = index === 0 && ball.seq === orderedBalls[0]?.seq;
            const overLabel =
              ball.over !== undefined && ball.ballInOver !== undefined
                ? `${ball.over}.${ball.ballInOver}`
                : ball.oversText || '0.0';

            return (
              <li
                key={ball.seq ?? `${ball.innings}-${overLabel}-${index}`}
                className={`p-3.5 sm:p-4 flex items-start gap-2.5 sm:gap-3.5 transition-colors hover:bg-slate-800/30 ${
                  isLatest ? 'animate-ball-in bg-emerald-500/[0.03]' : ''
                } ${
                  isWicketBall(ball)
                    ? 'border-l-2 border-l-red-500/70'
                    : ball.eventTag === 'SIX'
                      ? 'border-l-2 border-l-indigo-500/70'
                      : ball.eventTag === 'FOUR'
                        ? 'border-l-2 border-l-amber-500/70'
                        : 'border-l-2 border-l-transparent'
                }`}
              >
                {/* Left Column: Over.Ball & #seq */}
                <div className="w-10 sm:w-12 shrink-0 flex flex-col items-start pt-0.5">
                  <span className="font-mono tabular text-xs sm:text-sm font-bold text-slate-100 leading-none">
                    {overLabel}
                  </span>
                  {ball.seq !== undefined && (
                    <span className="mt-1.5 rounded bg-slate-800/90 px-1 py-0.5 font-mono tabular text-[9px] font-semibold text-slate-400 leading-none">
                      #{ball.seq}
                    </span>
                  )}
                </div>

                {/* Outcome Circle */}
                <div
                  className={`h-8 w-8 sm:h-9 sm:w-9 shrink-0 rounded-full border flex items-center justify-center font-mono tabular text-xs font-extrabold ${outcome.cls}`}
                  aria-label={`Outcome: ${ball.label || outcome.text}`}
                >
                  {outcome.text.length > 2 ? (
                    <span className="text-[9px] leading-none">{outcome.text}</span>
                  ) : (
                    outcome.text
                  )}
                </div>

                {/* Main Body: Headline, Badges, Commentary */}
                <div className="flex-1 min-w-0 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <p className="text-xs sm:text-sm font-semibold text-slate-100 leading-snug">
                      <span className="text-slate-300">{ball.bowler}</span>
                      <span className="text-slate-500 font-normal"> to </span>
                      <span className="text-white">{ball.striker}</span>
                      <span className="text-slate-500 font-normal">, </span>
                      <span
                        className={
                          isWicketBall(ball)
                            ? 'text-red-300 font-bold'
                            : ball.eventTag === 'SIX'
                              ? 'text-indigo-200 font-bold'
                              : ball.eventTag === 'FOUR'
                                ? 'text-amber-200 font-bold'
                                : 'text-emerald-200/95'
                        }
                      >
                        {ball.label}
                      </span>
                    </p>

                    {tag && (
                      <span
                        className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[9px] font-extrabold tracking-wider uppercase leading-none ${tag.cls}`}
                      >
                        {tag.text}
                      </span>
                    )}

                    {ball.replay === true && (
                      <span className="inline-flex items-center gap-0.5 rounded border border-indigo-500/40 bg-indigo-500/15 px-1.5 py-0.5 text-[9px] font-bold tracking-wider text-indigo-200 uppercase leading-none">
                        <RotateCcw className="h-2.5 w-2.5" aria-hidden="true" />
                        REPLAY
                      </span>
                    )}
                  </div>

                  {ball.commentary ? (
                    <div className="text-xs sm:text-[13px] text-slate-300 leading-relaxed flex flex-wrap items-baseline gap-1.5">
                      <span>{ball.commentary}</span>
                      {ball.commentaryProvider && (
                        <span className="inline-flex items-center gap-0.5 rounded bg-slate-800/90 border border-slate-700/70 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-slate-400">
                          <Sparkles className="h-2.5 w-2.5 text-amber-400/90" aria-hidden="true" />
                          {ball.commentaryProvider}
                        </span>
                      )}
                    </div>
                  ) : ball.commentaryStatus === 'pending' ? (
                    <div className="flex items-center gap-2 pt-0.5">
                      <span className="inline-block h-3 w-44 max-w-full rounded-full skeleton-shimmer" />
                      <span className="text-[11px] italic text-slate-400">
                        Generating AI commentary...
                      </span>
                    </div>
                  ) : null}
                </div>

                {/* Right Score Snapshot */}
                <div className="shrink-0 text-right pt-0.5">
                  <span className="inline-block rounded-md border border-slate-800 bg-[#0B1220]/90 px-1.5 py-0.5 font-mono tabular text-[11px] font-bold text-slate-200">
                    {ball.teamRuns ?? 0}/{ball.teamWickets ?? 0}
                  </span>
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}

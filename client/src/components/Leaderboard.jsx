import { Trophy, Medal, Award, Crown, Sparkles } from 'lucide-react';

function getInitials(name) {
  const parts = String(name || 'Fan')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'FN';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function getRankVisual(rank) {
  if (rank === 1) {
    return {
      badge: 'bg-amber-500/20 text-amber-300 border-amber-400/50 shadow-[0_0_16px_-4px_rgba(245,158,11,0.45)]',
      row: 'border-amber-500/20 bg-amber-500/[0.04]',
      icon: Crown
    };
  }
  if (rank === 2) {
    return {
      badge: 'bg-slate-300/15 text-slate-200 border-slate-300/40',
      row: 'border-slate-700/60 bg-slate-800/25',
      icon: Medal
    };
  }
  if (rank === 3) {
    return {
      badge: 'bg-orange-600/20 text-orange-300 border-orange-500/40',
      row: 'border-orange-500/15 bg-orange-500/[0.03]',
      icon: Award
    };
  }
  return {
    badge: 'bg-slate-800/80 text-slate-400 border-slate-700/70',
    row: 'border-slate-800/80 bg-slate-900/40',
    icon: null
  };
}

export default function Leaderboard({ entries = [], currentUserId = null, loading = false }) {
  const safeEntries = Array.isArray(entries) ? entries : [];

  return (
    <section
      aria-label="Top Predictors Leaderboard"
      className="stadium-card rounded-2xl border border-slate-800/80 shadow-xl overflow-hidden"
    >
      <div className="flex items-center justify-between px-4 py-3.5 sm:px-5 border-b border-slate-800/80 bg-stadium-surface/80">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-amber-500/15 border border-amber-400/30 text-amber-400">
            <Trophy className="h-4 w-4" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-semibold tracking-tight text-slate-100 truncate">
              Top Predictors
            </h3>
            <p className="text-[11px] text-slate-400 truncate">Live over-bucket standings</p>
          </div>
        </div>

        <span className="inline-flex items-center rounded-full border border-slate-700/80 bg-slate-900/80 px-2.5 py-0.5 font-mono text-[11px] font-medium text-slate-300 tabular shrink-0">
          {safeEntries.length} {safeEntries.length === 1 ? 'fan' : 'fans'}
        </span>
      </div>

      <div className="p-3 sm:p-4">
        {loading && safeEntries.length === 0 ? (
          <div className="space-y-2.5" aria-busy="true" aria-label="Loading leaderboard">
            {[0, 1, 2, 3].map((idx) => (
              <div
                key={idx}
                className="flex items-center justify-between gap-3 rounded-xl border border-slate-800/80 bg-slate-900/50 px-3 py-2.5"
              >
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <div className="h-7 w-7 rounded-lg skeleton-shimmer shrink-0" />
                  <div className="h-8 w-8 rounded-full skeleton-shimmer shrink-0" />
                  <div className="space-y-1.5 flex-1 max-w-[160px]">
                    <div className="h-3.5 w-3/4 rounded skeleton-shimmer" />
                    <div className="h-2.5 w-1/2 rounded skeleton-shimmer" />
                  </div>
                </div>
                <div className="h-5 w-14 rounded-md skeleton-shimmer shrink-0" />
              </div>
            ))}
          </div>
        ) : safeEntries.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-800 bg-slate-900/35 px-4 py-8 text-center">
            <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-2xl bg-slate-800/70 border border-slate-700/70 text-amber-400/90">
              <Sparkles className="h-5 w-5" aria-hidden="true" />
            </div>
            <p className="text-sm font-medium text-slate-200">
              No scored predictions yet — pick the next over to claim #1!
            </p>
            <p className="mt-1 text-xs text-slate-400 max-w-xs">
              Points unlock automatically the moment each predicted over completes.
            </p>
          </div>
        ) : (
          <ol className="space-y-2" aria-label="Leaderboard rankings">
            {safeEntries.map((entry, idx) => {
              const rank = typeof entry?.rank === 'number' ? entry.rank : idx + 1;
              const entryUserId = entry?.userId ?? entry?.id ?? null;
              const name = entry?.userName || entry?.name || 'Fan';
              const points = entry?.points ?? entry?.score ?? 0;
              const exactHits = entry?.exactHits ?? entry?.correct ?? entry?.hits ?? entry?.correctPredictions;
              const adjacentHits = entry?.adjacentHits ?? 0;
              const scored = entry?.scoredPredictions ?? entry?.total ?? entry?.attempts ?? entry?.totalPredictions;
              const total = entry?.totalPredictions ?? entry?.total ?? scored;
              const isCurrentUser =
                currentUserId != null && entryUserId != null && String(entryUserId) === String(currentUserId);
              const visual = getRankVisual(rank);
              const RankIcon = visual.icon;
              const hasAccuracy = typeof exactHits === 'number' && typeof scored === 'number' && scored > 0;
              const rowKey = entryUserId ? `${entryUserId}-${rank}` : `${name}-${rank}`;

              return (
                <li
                  key={rowKey}
                  className={`flex items-center justify-between gap-3 rounded-xl border px-3 py-2.5 transition-colors ${
                    isCurrentUser
                      ? 'border-emerald-500/45 bg-emerald-500/[0.09] shadow-[0_0_20px_-10px_rgba(16,185,129,0.5)]'
                      : `${visual.row} hover:border-slate-700/90 hover:bg-slate-800/40`
                  }`}
                >
                  <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
                    <span
                      className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border font-mono text-xs font-bold tabular ${visual.badge}`}
                      aria-label={`Rank ${rank}`}
                    >
                      {RankIcon ? (
                        <RankIcon className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        rank
                      )}
                    </span>

                    <div
                      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full border font-mono text-[11px] font-bold ${
                        isCurrentUser
                          ? 'bg-emerald-500/20 border-emerald-400/40 text-emerald-300'
                          : rank === 1
                            ? 'bg-amber-500/15 border-amber-400/35 text-amber-200'
                            : 'bg-slate-800 border-slate-700/80 text-slate-200'
                      }`}
                      aria-hidden="true"
                    >
                      {getInitials(name)}
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span
                          className={`text-sm font-semibold truncate ${
                            isCurrentUser ? 'text-emerald-200' : 'text-slate-100'
                          }`}
                        >
                          {name}
                        </span>
                        {isCurrentUser && (
                          <span className="inline-flex shrink-0 items-center rounded-full bg-emerald-500/20 border border-emerald-400/40 px-1.5 py-px text-[10px] font-bold uppercase tracking-wider text-emerald-300">
                            YOU
                          </span>
                        )}
                      </div>

                      {typeof exactHits === 'number' || typeof total === 'number' ? (
                        <p className="text-[11px] text-slate-400 font-mono tabular truncate">
                          {hasAccuracy
                            ? `${exactHits ?? 0} exact${adjacentHits > 0 ? ` · ${adjacentHits} close` : ''} · ${total ?? scored} ${total === 1 ? 'pick' : 'picks'}`
                            : `${exactHits ?? 0} exact${typeof total === 'number' ? ` · ${total} ${total === 1 ? 'pick' : 'picks'}` : ''}`}
                        </p>
                      ) : (
                        <p className="text-[11px] text-slate-500 truncate">Match predictor</p>
                      )}
                    </div>
                  </div>

                  <div className="shrink-0 text-right">
                    <span
                      className={`inline-flex items-baseline gap-1 font-mono text-sm font-bold tabular ${
                        isCurrentUser
                          ? 'text-emerald-300'
                          : rank === 1
                            ? 'text-amber-300'
                            : 'text-slate-100'
                      }`}
                    >
                      <span>{points}</span>
                      <span className="text-[11px] font-medium text-slate-400">pts</span>
                    </span>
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

function getInitials(name) {
  const parts = String(name || 'Fan')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'F';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function getRankBadgeClasses(rank) {
  if (rank === 1) {
    return 'bg-amber-50 text-amber-800 border border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800/60';
  }
  if (rank === 2) {
    return 'bg-[#F4F6FA] text-[#334155] border border-[#CBD5E1] dark:bg-[#262626] dark:text-[#D4D4D4] dark:border-[#334669]';
  }
  if (rank === 3) {
    return 'bg-orange-50 text-orange-800 border border-orange-200 dark:bg-orange-950/50 dark:text-orange-300 dark:border-orange-800/60';
  }
  return 'kb-muted';
}

function formatStatsLine(entry) {
  const hasExact = entry?.exactHits !== undefined && entry?.exactHits !== null;
  const hasAdjacent = entry?.adjacentHits !== undefined && entry?.adjacentHits !== null;
  const hasScored = entry?.scoredPredictions !== undefined && entry?.scoredPredictions !== null;
  const hasTotal = entry?.totalPredictions !== undefined && entry?.totalPredictions !== null;

  if (!hasExact && !hasAdjacent && !hasScored && !hasTotal) {
    return 'Predictor';
  }

  const exactHits = Number(entry?.exactHits ?? 0);
  const adjacentHits = Number(entry?.adjacentHits ?? 0);
  const scoredPredictions = hasScored ? Number(entry.scoredPredictions) : null;
  const totalPredictions = hasTotal
    ? Number(entry.totalPredictions)
    : scoredPredictions !== null
      ? scoredPredictions
      : null;

  const parts = [];
  if (hasExact || exactHits > 0) {
    parts.push(`${exactHits} exact`);
  }
  if (hasAdjacent || adjacentHits > 0) {
    parts.push(`${adjacentHits} close`);
  }

  if (totalPredictions !== null) {
    const pickWord = totalPredictions === 1 ? 'pick' : 'picks';
    if (scoredPredictions !== null && scoredPredictions !== totalPredictions) {
      parts.push(`${totalPredictions} ${pickWord} (${scoredPredictions} scored)`);
    } else {
      parts.push(`${totalPredictions} ${pickWord}`);
    }
  } else if (scoredPredictions !== null) {
    parts.push(`${scoredPredictions} scored`);
  }

  return parts.join(' · ') || 'Predictor';
}

export default function Leaderboard({ entries = [], currentUserId = null, loading = false }) {
  const safeEntries = Array.isArray(entries) ? entries : [];

  return (
    <section aria-label="Leaderboard" className="kb-panel overflow-hidden">
      <div className="kb-header-row flex items-center justify-between gap-3 px-4 py-3">
        <h3 className="text-[13px] font-semibold tracking-[-0.01em] text-[#0F172A] dark:text-[#F5F5F5]">
          Leaderboard
        </h3>
        <span className="text-[11px] font-medium kb-muted tabular whitespace-nowrap">
          {safeEntries.length} {safeEntries.length === 1 ? 'fan' : 'fans'}
        </span>
      </div>

      {loading && safeEntries.length === 0 ? (
        <div
          className="divide-y divide-[#EEF2F6] dark:divide-[#2E2E2E] px-4"
          aria-busy="true"
          aria-label="Loading leaderboard"
        >
          {[0, 1, 2, 3].map((idx) => (
            <div key={idx} className="flex items-center justify-between gap-3 py-3">
              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                <div className="h-5 w-5 rounded-full skeleton-shimmer shrink-0" />
                <div className="h-7 w-7 rounded-full skeleton-shimmer shrink-0" />
                <div className="space-y-1.5 flex-1 max-w-[150px]">
                  <div className="h-3 w-3/4 rounded skeleton-shimmer" />
                  <div className="h-2.5 w-full rounded skeleton-shimmer" />
                </div>
              </div>
              <div className="h-4 w-10 rounded skeleton-shimmer shrink-0" />
            </div>
          ))}
        </div>
      ) : safeEntries.length === 0 ? (
        <div className="px-4 py-8 text-center">
          <p className="text-[13px] font-medium text-[#0F172A] dark:text-[#F5F5F5]">
            No standings yet
          </p>
          <p className="mt-1 text-xs leading-relaxed kb-muted">
            Predict the next over to appear on the board once it settles.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse" aria-label="Leaderboard standings">
            <thead>
              <tr className="border-b kb-divider bg-[#F8FAFC]/70 dark:bg-[#1F1F1F]/60 text-[10px] font-semibold uppercase tracking-[0.06em] kb-muted">
                <th scope="col" className="w-11 py-2 pl-4 pr-1 text-center">
                  #
                </th>
                <th scope="col" className="py-2 px-2">
                  Fan
                </th>
                <th scope="col" className="py-2 pl-2 pr-4 text-right">
                  Pts
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEF2F6] dark:divide-[#2E2E2E]">
              {safeEntries.map((entry, idx) => {
                const rank = typeof entry?.rank === 'number' ? entry.rank : idx + 1;
                const entryUserId = entry?.userId ?? entry?.id ?? null;
                const name = entry?.userName || entry?.name || 'Fan';
                const points = entry?.points ?? entry?.score ?? 0;
                const isCurrentUser =
                  currentUserId != null &&
                  entryUserId != null &&
                  String(entryUserId) === String(currentUserId);
                const rowKey = entryUserId ? `${entryUserId}-${rank}` : `${name}-${rank}`;
                const statsLine = formatStatsLine(entry);

                return (
                  <tr
                    key={rowKey}
                    className={`transition-colors ${
                      isCurrentUser
                        ? 'bg-[#EFF4FC]/70 dark:bg-[#222222]'
                        : 'hover:bg-[#F4F6FA] dark:hover:bg-[#262626]'
                    }`}
                  >
                    <td className="py-2.5 pl-4 pr-1 text-center align-middle">
                      <span
                        className={`inline-flex h-5 w-5 items-center justify-center rounded-full text-[11px] font-semibold tabular ${getRankBadgeClasses(
                          rank
                        )}`}
                        aria-label={`Rank ${rank}`}
                      >
                        {rank}
                      </span>
                    </td>

                    <td className="py-2.5 px-2 align-middle">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[10px] font-semibold ${
                            isCurrentUser
                              ? 'bg-[#0052CC] text-white dark:bg-[#F5F5F5] dark:text-[#111111]'
                              : 'bg-[#F4F6FA] text-[#475569] border border-[#E2E8F0] dark:bg-[#262626] dark:text-[#C2C2C2] dark:border-[#2E2E2E]'
                          }`}
                          aria-hidden="true"
                        >
                          {getInitials(name)}
                        </span>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span
                              className={`text-[13px] font-semibold truncate ${
                                isCurrentUser
                                  ? 'text-[#0052CC] dark:text-[#F5F5F5]'
                                  : 'text-[#0F172A] dark:text-[#F5F5F5]'
                              }`}
                            >
                              {name}
                            </span>
                            {isCurrentUser && (
                              <span className="shrink-0 rounded border border-[#D4E2F7] bg-[#EFF4FC] px-1.5 py-px text-[10px] font-semibold text-[#0052CC] dark:border-[#363636] dark:bg-[#222222] dark:text-[#F5F5F5]">
                                You
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] kb-muted tabular truncate">
                            {statsLine}
                          </p>
                        </div>
                      </div>
                    </td>

                    <td className="py-2.5 pl-2 pr-4 text-right align-middle whitespace-nowrap">
                      <span className="text-[13px] font-bold text-[#0F172A] dark:text-[#F5F5F5] tabular">
                        {points}
                      </span>
                      <span className="ml-1 text-[11px] kb-muted">
                        pts
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

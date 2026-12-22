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
    return 'bg-amber-100 text-amber-800 border border-amber-300 dark:bg-amber-900/40 dark:text-amber-300 dark:border-amber-700/60';
  }
  if (rank === 2) {
    return 'bg-slate-100 text-slate-700 border border-slate-300 dark:bg-slate-700/40 dark:text-slate-200 dark:border-slate-500/70';
  }
  if (rank === 3) {
    return 'bg-orange-100 text-orange-800 border border-orange-300 dark:bg-orange-900/40 dark:text-orange-300 dark:border-orange-700/60';
  }
  return 'text-gray-500 dark:text-gray-400';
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
    <section aria-label="Leaderboard" className="cb-card overflow-hidden">
      <div className="cb-section-bar flex items-center justify-between gap-2 px-4 py-2.5">
        <h3 className="text-[13px] font-bold tracking-tight text-gray-900 dark:text-gray-100">
          Leaderboard
        </h3>
        <span className="text-[11px] font-medium text-gray-500 dark:text-gray-400 tabular">
          {safeEntries.length} {safeEntries.length === 1 ? 'fan' : 'fans'}
        </span>
      </div>

      {loading && safeEntries.length === 0 ? (
        <div className="divide-y divide-gray-100 dark:divide-[#2D333B]/70 px-4" aria-busy="true" aria-label="Loading leaderboard">
          {[0, 1, 2, 3].map((idx) => (
            <div key={idx} className="flex items-center justify-between gap-3 py-2.5">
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
        <div className="px-4 py-7 text-center">
          <p className="text-xs text-gray-500 dark:text-gray-400">
            No scored predictions yet. Predict the next over to get on the board.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse" aria-label="Leaderboard standings">
            <thead>
              <tr className="border-b cb-divider bg-gray-50/70 dark:bg-[#1B1F24] text-[10px] font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">
                <th scope="col" className="w-10 py-1.5 pl-4 pr-1 text-center">
                  #
                </th>
                <th scope="col" className="py-1.5 px-2">
                  Fan
                </th>
                <th scope="col" className="py-1.5 pl-2 pr-4 text-right">
                  Pts
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-[#2D333B]/70">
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
                        ? 'bg-[#EFF6FF]/70 dark:bg-[#162235]/70'
                        : 'hover:bg-gray-50/80 dark:hover:bg-[#232830]/60'
                    }`}
                  >
                    <td className="py-2.5 pl-4 pr-1 text-center align-middle">
                      <span
                        className={`inline-flex h-5 w-5 items-center justify-center rounded-full text-[11px] font-bold tabular ${getRankBadgeClasses(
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
                          className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[10px] font-bold ${
                            isCurrentUser
                              ? 'bg-[#2563EB] text-white'
                              : 'bg-gray-100 text-gray-700 dark:bg-[#232830] dark:text-gray-300'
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
                                  ? 'text-[#1D4ED8] dark:text-emerald-300'
                                  : 'text-gray-900 dark:text-gray-100'
                              }`}
                            >
                              {name}
                            </span>
                            {isCurrentUser && (
                              <span className="shrink-0 rounded border border-[#BFDBFE] bg-[#EFF6FF] px-1.5 py-px text-[10px] font-semibold text-[#1D4ED8] dark:border-[#263B59] dark:bg-[#162235] dark:text-emerald-300">
                                You
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-gray-500 dark:text-gray-400 tabular truncate">
                            {statsLine}
                          </p>
                        </div>
                      </div>
                    </td>

                    <td className="py-2.5 pl-2 pr-4 text-right align-middle whitespace-nowrap">
                      <span className="text-[13px] font-bold text-gray-900 dark:text-gray-100 tabular">
                        {points}
                      </span>
                      <span className="ml-1 text-[11px] text-gray-500 dark:text-gray-400">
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

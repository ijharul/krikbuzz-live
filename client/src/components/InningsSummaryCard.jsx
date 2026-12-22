import React from 'react';

export default function InningsSummaryCard({ summaries = [] }) {
  if (!Array.isArray(summaries) || summaries.length === 0) {
    return null;
  }

  const ordered = [...summaries].sort(
    (a, b) => Number(b?.innings || 0) - Number(a?.innings || 0)
  );

  return (
    <section aria-label="Innings break reports" className="flex flex-col gap-3">
      {ordered.map((summary, idx) => {
        const innNum = Number(summary?.innings || idx + 1);
        const team = summary?.battingTeam || `Innings ${innNum}`;
        const runs = summary?.runs ?? 0;
        const wickets = summary?.wickets ?? 0;
        const overs = summary?.overs || '0.0';
        const runRate = Number(summary?.runRate);
        const highlights = Array.isArray(summary?.highlights)
          ? summary.highlights.filter(Boolean).slice(0, 3)
          : [];

        return (
          <article
            key={summary?.id || `${summary?.matchId || 'match'}-${summary?.cycle || 1}-${innNum}`}
            className="cb-card border-l-4 border-l-[#2563EB] overflow-hidden animate-row-in"
          >
            <div className="cb-section-bar px-4 py-2 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs sm:text-[13px] font-bold text-gray-900 dark:text-gray-100 tabular">
                Innings {innNum} Summary · {team} {runs}/{wickets} ({overs})
              </h3>
              {Number.isFinite(runRate) && runRate > 0 && (
                <span className="text-[11px] font-medium text-gray-500 dark:text-gray-400 tabular">
                  RR {runRate.toFixed(2)}
                </span>
              )}
            </div>

            <div className="px-4 py-3 space-y-2.5">
              {summary?.headline && (
                <p className="text-sm font-semibold text-gray-900 dark:text-gray-100 leading-snug">
                  {summary.headline}
                </p>
              )}

              {highlights.length > 0 && (
                <ol className="space-y-1.5">
                  {highlights.map((item, hIdx) => (
                    <li
                      key={`${innNum}-hl-${hIdx}`}
                      className="flex items-start gap-2 text-xs sm:text-[13px] text-gray-700 dark:text-gray-300 leading-relaxed"
                    >
                      <span className="font-bold tabular text-[#1D4ED8] dark:text-[#60A5FA] shrink-0">
                        {hIdx + 1}.
                      </span>
                      <span>{item}</span>
                    </li>
                  ))}
                </ol>
              )}

              {summary?.provider && (
                <p className="pt-0.5 text-[11px] text-gray-400 dark:text-gray-500">
                  Auto-generated from scorecard
                </p>
              )}
            </div>
          </article>
        );
      })}
    </section>
  );
}

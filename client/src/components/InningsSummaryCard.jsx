import React, { useEffect, useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';

export default function InningsSummaryCard({ summaries = [], matchStatus = 'live' }) {
  const [expanded, setExpanded] = useState(matchStatus === 'innings_break');

  useEffect(() => {
    if (matchStatus === 'innings_break') {
      setExpanded(true);
    } else if (matchStatus === 'live') {
      setExpanded(false);
    }
  }, [matchStatus]);

  if (!Array.isArray(summaries) || summaries.length === 0) {
    return null;
  }

  const ordered = [...summaries].sort(
    (a, b) => Number(b?.innings || 0) - Number(a?.innings || 0)
  );

  return (
    <section aria-label="Innings break reports" className="flex flex-col gap-2">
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
        const isOpen = expanded || idx === 0 && matchStatus === 'completed';

        return (
          <article
            key={summary?.id || `${summary?.matchId || 'match'}-${summary?.cycle || 1}-${innNum}`}
            className="cb-card border-l-[3px] border-l-[#2563EB] dark:border-l-white/70 overflow-hidden"
          >
            <button
              type="button"
              onClick={() => setExpanded((prev) => !prev)}
              aria-expanded={isOpen}
              className="w-full px-4 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-gray-50 dark:hover:bg-[#222222] transition-colors"
            >
              <div className="flex items-center gap-2 min-w-0 text-xs sm:text-[13px]">
                <span className="font-bold text-gray-900 dark:text-white shrink-0 tabular">
                  Inn {innNum} Summary
                </span>
                <span className="text-gray-400" aria-hidden="true">·</span>
                <span className="font-semibold text-gray-700 dark:text-neutral-200 tabular shrink-0">
                  {team} {runs}/{wickets} ({overs})
                </span>
                {summary?.headline && (
                  <span className="hidden sm:inline text-gray-500 dark:text-neutral-400 truncate">
                    — {summary.headline}
                  </span>
                )}
              </div>

              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#1D4ED8] dark:text-neutral-300 shrink-0">
                <span className="hidden sm:inline">{isOpen ? 'Hide' : '3 highlights'}</span>
                {isOpen ? (
                  <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                )}
              </span>
            </button>

            {isOpen && (
              <div className="px-4 pb-3 pt-1 border-t cb-divider space-y-2">
                <div className="flex items-center justify-between gap-2">
                  {summary?.headline && (
                    <p className="text-[13px] font-semibold text-gray-900 dark:text-white leading-snug">
                      {summary.headline}
                    </p>
                  )}
                  {Number.isFinite(runRate) && runRate > 0 && (
                    <span className="text-[11px] font-medium text-gray-500 dark:text-neutral-400 tabular shrink-0">
                      RR {runRate.toFixed(2)}
                    </span>
                  )}
                </div>

                {highlights.length > 0 && (
                  <ol className="space-y-1">
                    {highlights.map((item, hIdx) => (
                      <li
                        key={`${innNum}-hl-${hIdx}`}
                        className="flex items-start gap-2 text-xs sm:text-[13px] text-gray-700 dark:text-neutral-300 leading-relaxed"
                      >
                        <span className="font-bold tabular text-[#1D4ED8] dark:text-white shrink-0">
                          {hIdx + 1}.
                        </span>
                        <span>{item}</span>
                      </li>
                    ))}
                  </ol>
                )}
              </div>
            )}
          </article>
        );
      })}
    </section>
  );
}

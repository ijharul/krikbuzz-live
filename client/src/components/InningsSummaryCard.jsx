import React, { useEffect, useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import TeamFlag from './TeamFlag.jsx';

export default function InningsSummaryCard({ summaries = [], matchStatus = 'live' }) {
  const shouldAutoExpand =
    matchStatus === 'innings_break' || matchStatus === 'completed';
  const ordered = Array.isArray(summaries)
    ? [...summaries].sort((a, b) => Number(b?.innings || 0) - Number(a?.innings || 0))
    : [];
  const summaryKeys = ordered
    .map((s, idx) => Number(s?.innings || idx + 1))
    .join(',');

  const [openMap, setOpenMap] = useState({});

  useEffect(() => {
    const next = {};
    if (shouldAutoExpand && summaryKeys) {
      for (const key of summaryKeys.split(',')) {
        next[Number(key)] = true;
      }
    }
    setOpenMap(next);
  }, [matchStatus, shouldAutoExpand, summaryKeys]);

  if (ordered.length === 0) {
    return null;
  }

  return (
    <section aria-label="Innings break reports" className="flex flex-col gap-2.5">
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
        const headline = summary?.headline || `${team} posted ${runs}/${wickets} in ${overs} overs`;
        const panelId = `innings-summary-panel-${innNum}`;
        const isOpen = Boolean(openMap[innNum]);

        return (
          <article
            key={summary?.id || `${summary?.matchId || 'match'}-${summary?.cycle || 1}-${innNum}`}
            className="kb-panel overflow-hidden"
          >
            <button
              type="button"
              onClick={() =>
                setOpenMap((prev) => ({ ...prev, [innNum]: !prev[innNum] }))
              }
              aria-expanded={isOpen}
              aria-controls={panelId}
              className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-[#F8FAFC] dark:hover:bg-[#262626] transition-colors"
            >
              <div className="flex items-center gap-2.5 min-w-0 text-xs sm:text-[13px]">
                <span className="inline-flex h-5 items-center rounded border border-[#E2E8F0] dark:border-[#2E2E2E] bg-[#F1F5F9] dark:bg-[#262626] px-1.5 text-[10px] font-bold uppercase tracking-wider text-[#475569] dark:text-[#C2C2C2] shrink-0">
                  INN {innNum}
                </span>
                {summary?.battingTeam && <TeamFlag code={team} size="xs" />}
                <span className="font-semibold text-[#0F172A] dark:text-[#F5F5F5] tabular shrink-0">
                  {team} {runs}/{wickets} ({overs})
                </span>
                <span className="hidden sm:inline kb-muted truncate">
                  — {headline}
                </span>
              </div>

              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0052CC] dark:text-[#F5F5F5] shrink-0 whitespace-nowrap">
                <span className="hidden sm:inline">
                  {isOpen
                    ? 'Hide'
                    : `${highlights.length || 0} ${highlights.length === 1 ? 'highlight' : 'highlights'}`}
                </span>
                {isOpen ? (
                  <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                )}
              </span>
            </button>

            {isOpen && (
              <div
                id={panelId}
                className="px-4 py-3 border-t kb-divider bg-[#F8FAFC]/60 dark:bg-[#1A1A1A] space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[13px] font-semibold text-[#0F172A] dark:text-[#F5F5F5] leading-snug">
                    {headline}
                  </p>
                  {Number.isFinite(runRate) && runRate > 0 && (
                    <span className="text-[11px] font-medium kb-muted tabular shrink-0">
                      RR {runRate.toFixed(2)}
                    </span>
                  )}
                </div>

                {highlights.length > 0 && (
                  <ol className="space-y-1.5">
                    {highlights.map((item, hIdx) => (
                      <li
                        key={`${innNum}-hl-${hIdx}`}
                        className="flex items-start gap-2 text-xs sm:text-[13px] kb-secondary leading-relaxed"
                      >
                        <span className="font-bold tabular text-[#0052CC] dark:text-[#F5F5F5] shrink-0">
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

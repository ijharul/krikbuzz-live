import React from 'react';
import { CheckCircle2, Sparkles } from 'lucide-react';

export default function InningsSummaryCard({ summaries = [] }) {
  if (!Array.isArray(summaries) || summaries.length === 0) {
    return null;
  }

  const ordered = [...summaries].sort((a, b) => Number(b?.innings || 0) - Number(a?.innings || 0));

  return (
    <section
      aria-label="Innings summaries"
      className="flex flex-col gap-3"
    >
      {ordered.map((summary, idx) => {
        const innNum = Number(summary?.innings || idx + 1);
        const isSecond = innNum === 2;
        const highlights = Array.isArray(summary?.highlights)
          ? summary.highlights.filter(Boolean).slice(0, 3)
          : [];
        const provider = summary?.provider || 'ai';

        return (
          <article
            key={summary?.id || `${summary?.matchId || 'match'}-${summary?.cycle || 1}-${innNum}`}
            className={`relative overflow-hidden rounded-2xl border p-4 sm:p-5 animate-ball-in ${
              isSecond
                ? 'border-indigo-500/45 bg-gradient-to-br from-indigo-950/60 via-[#131E30]/95 to-[#0F172A]/98 shadow-six-glow'
                : 'border-emerald-500/45 bg-gradient-to-br from-emerald-950/50 via-[#131E30]/95 to-[#0F172A]/98 shadow-stadium-glow'
            }`}
          >
            {/* Top accent gradient strip */}
            <div
              aria-hidden="true"
              className={`absolute inset-x-0 top-0 h-0.5 ${
                isSecond
                  ? 'bg-gradient-to-r from-indigo-400 via-violet-400 to-emerald-400'
                  : 'bg-gradient-to-r from-emerald-400 via-amber-400 to-indigo-400'
              }`}
            />

            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div className="flex items-center gap-2 flex-wrap">
                <span
                  className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-extrabold tracking-wider uppercase ${
                    isSecond
                      ? 'border-indigo-400/50 bg-indigo-500/20 text-indigo-200'
                      : 'border-emerald-400/50 bg-emerald-500/20 text-emerald-200'
                  }`}
                >
                  INNINGS {innNum} SUMMARY
                </span>

                <span className="inline-flex items-center gap-1 rounded-full border border-slate-700/80 bg-slate-900/80 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-300">
                  <Sparkles className="h-3 w-3 text-amber-400" aria-hidden="true" />
                  {provider}
                </span>
              </div>

              {/* Team Score Pill */}
              <div className="inline-flex items-center gap-2 rounded-xl border border-slate-700/80 bg-[#070B12]/70 px-3 py-1">
                <span className="text-xs font-extrabold tracking-wider text-white uppercase">
                  {summary?.battingTeam || `INN ${innNum}`}
                </span>
                <span className="font-mono tabular text-sm font-bold text-emerald-300">
                  {summary?.runs ?? 0}/{summary?.wickets ?? 0}
                </span>
                <span className="font-mono tabular text-xs text-slate-400">
                  ({summary?.overs || '0.0'})
                </span>
                <span className="hidden sm:inline font-mono tabular text-[11px] text-amber-300/90 border-l border-slate-700/80 pl-2">
                  RR {Number(summary?.runRate || 0).toFixed(2)}
                </span>
              </div>
            </div>

            {summary?.headline && (
              <h3 className="text-sm sm:text-base font-bold text-white leading-snug">
                {summary.headline}
              </h3>
            )}

            {highlights.length > 0 && (
              <ul className="mt-3 space-y-1.5">
                {highlights.map((item, hIdx) => (
                  <li
                    key={`${innNum}-hl-${hIdx}`}
                    className="flex items-start gap-2 text-xs sm:text-[13px] text-slate-200 leading-relaxed"
                  >
                    <CheckCircle2
                      className={`h-4 w-4 shrink-0 mt-0.5 ${
                        hIdx === 0 ? 'text-emerald-400' : 'text-amber-400'
                      }`}
                      aria-hidden="true"
                    />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            )}
          </article>
        );
      })}
    </section>
  );
}

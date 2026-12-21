import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ClipboardList, WifiOff } from 'lucide-react';

function extractInningsArray(scorecard) {
  if (!scorecard) return [];
  if (Array.isArray(scorecard.innings)) {
    return scorecard.innings.filter(Boolean);
  }
  const result = [];
  if (scorecard.innings1) result.push(scorecard.innings1);
  if (scorecard.innings2) result.push(scorecard.innings2);
  if (result.length > 0) return result;
  if (Array.isArray(scorecard.batting) || Array.isArray(scorecard.bowling)) {
    return [scorecard];
  }
  if (
    scorecard.current &&
    (Array.isArray(scorecard.current.batting) || Array.isArray(scorecard.current.bowling))
  ) {
    return [scorecard.current];
  }
  return [];
}

function getTeamLabel(team, fallback) {
  if (!team) return fallback;
  if (typeof team === 'object') {
    return team.code || team.name || fallback;
  }
  return String(team);
}

function getTeamFullName(team, fallback) {
  if (!team) return fallback;
  if (typeof team === 'object') {
    return team.name || team.code || fallback;
  }
  return String(team);
}

function formatExtrasBreakdown(extrasObj, fallbackTotal = 0) {
  if (typeof extrasObj === 'number') {
    return { total: extrasObj, detail: '' };
  }
  if (!extrasObj || typeof extrasObj !== 'object') {
    return { total: Number(fallbackTotal || 0), detail: '' };
  }
  const parts = [];
  if (extrasObj.wide > 0) parts.push(`wd ${extrasObj.wide}`);
  if (extrasObj.noball > 0) parts.push(`nb ${extrasObj.noball}`);
  if (extrasObj.bye > 0) parts.push(`b ${extrasObj.bye}`);
  if (extrasObj.legbye > 0) parts.push(`lb ${extrasObj.legbye}`);
  const total =
    extrasObj.total ??
    (Number(extrasObj.wide || 0) +
      Number(extrasObj.noball || 0) +
      Number(extrasObj.bye || 0) +
      Number(extrasObj.legbye || 0));
  return { total: Number(total || 0), detail: parts.join(', ') };
}

function ScorecardSkeleton() {
  return (
    <div className="stadium-card rounded-2xl p-4 sm:p-5 space-y-4">
      <div className="flex items-center gap-2">
        <div className="h-9 w-28 rounded-xl skeleton-shimmer" />
        <div className="h-9 w-28 rounded-xl skeleton-shimmer" />
      </div>
      <div className="space-y-2">
        {[0, 1, 2, 3, 4].map((i) => (
          <div key={i} className="h-9 w-full rounded-lg skeleton-shimmer" />
        ))}
      </div>
      <div className="space-y-2 pt-2">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-9 w-full rounded-lg skeleton-shimmer" />
        ))}
      </div>
    </div>
  );
}

export default function ScorecardTab({
  match,
  scorecard,
  loading = false,
  isOffline = false,
  lastSyncedAt = null
}) {
  const inningsList = useMemo(() => extractInningsArray(scorecard), [scorecard]);
  const [selectedIdx, setSelectedIdx] = useState(0);
  const tabRefs = useRef([]);

  useEffect(() => {
    if (inningsList.length === 0) return;
    if (selectedIdx >= inningsList.length) {
      setSelectedIdx(Math.max(0, inningsList.length - 1));
    }
  }, [inningsList.length, selectedIdx]);

  // Automatically focus 2nd innings once it starts if match is in 2nd innings and user hasn't picked
  const prevLenRef = useRef(inningsList.length);
  useEffect(() => {
    if (prevLenRef.current < 2 && inningsList.length >= 2) {
      setSelectedIdx(1);
    }
    prevLenRef.current = inningsList.length;
  }, [inningsList.length]);

  const handleTabKeyDown = (e, idx) => {
    if (inningsList.length <= 1) return;
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      const next = (idx + 1) % inningsList.length;
      setSelectedIdx(next);
      tabRefs.current[next]?.focus();
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      const next = (idx - 1 + inningsList.length) % inningsList.length;
      setSelectedIdx(next);
      tabRefs.current[next]?.focus();
    } else if (e.key === 'Home') {
      e.preventDefault();
      setSelectedIdx(0);
      tabRefs.current[0]?.focus();
    } else if (e.key === 'End') {
      e.preventDefault();
      const last = inningsList.length - 1;
      setSelectedIdx(last);
      tabRefs.current[last]?.focus();
    }
  };

  if (loading && inningsList.length === 0) {
    return <ScorecardSkeleton />;
  }

  if (inningsList.length === 0) {
    return (
      <section className="stadium-card rounded-2xl px-4 py-12 text-center">
        <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-full border border-slate-700/80 bg-slate-800/60">
          <ClipboardList className="h-5 w-5 text-slate-400" aria-hidden="true" />
        </div>
        <h3 className="text-sm font-semibold text-white">Scorecard not available yet</h3>
        <p className="mt-1 text-xs text-slate-400 max-w-xs mx-auto">
          Batting figures, bowling spells, and fall of wickets will appear once the innings starts.
        </p>
      </section>
    );
  }

  const active = inningsList[selectedIdx] || inningsList[0];
  const battingRows = Array.isArray(active?.batting) ? active.batting : [];
  const bowlingRows = Array.isArray(active?.bowling) ? active.bowling : [];
  const fallOfWickets = Array.isArray(active?.fallOfWickets) ? active.fallOfWickets : [];
  const extras = formatExtrasBreakdown(
    active?.extrasBreakdown ?? active?.extras,
    typeof active?.extras === 'number' ? active.extras : 0
  );
  const strikerName =
    typeof active?.striker === 'object' ? active.striker?.name : active?.striker;
  const nonStrikerName =
    typeof active?.nonStriker === 'object' ? active.nonStriker?.name : active?.nonStriker;

  const formattedSyncTime = lastSyncedAt
    ? new Date(lastSyncedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    : null;

  return (
    <section
      aria-label="Full match scorecard"
      className="stadium-card rounded-2xl overflow-hidden"
    >
      {/* Offline Notice Banner */}
      {isOffline && (
        <div className="flex items-center gap-2 border-b border-amber-500/35 bg-amber-950/60 px-4 py-2 text-xs text-amber-200">
          <WifiOff className="h-3.5 w-3.5 text-amber-400 shrink-0" aria-hidden="true" />
          <span>
            Cached offline scorecard
            {formattedSyncTime ? ` · Last synced ${formattedSyncTime}` : ''}
          </span>
        </div>
      )}

      {/* Innings Switcher Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 sm:px-4 py-3 border-b border-slate-800/80 bg-[#0B1220]/70">
        <div
          role="tablist"
          aria-label="Select innings scorecard"
          className="flex items-center gap-1.5"
        >
          {inningsList.map((inn, idx) => {
            const isSelected = idx === selectedIdx;
            const innNum = Number(inn?.innings || idx + 1);
            const ordinal = innNum === 2 ? '2nd Innings' : '1st Innings';
            const teamCode = getTeamLabel(inn?.battingTeam, `INN ${innNum}`);
            return (
              <button
                key={innNum}
                ref={(el) => {
                  tabRefs.current[idx] = el;
                }}
                type="button"
                role="tab"
                id={`scorecard-tab-${innNum}`}
                aria-selected={isSelected}
                aria-controls={`scorecard-panel-${innNum}`}
                tabIndex={isSelected ? 0 : -1}
                onClick={() => setSelectedIdx(idx)}
                onKeyDown={(e) => handleTabKeyDown(e, idx)}
                className={`inline-flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-all focus-visible:ring-2 focus-visible:ring-emerald-500 ${
                  isSelected
                    ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-200'
                    : 'border-slate-800 bg-slate-900/70 text-slate-400 hover:text-slate-200 hover:border-slate-700'
                }`}
              >
                <span>{ordinal}</span>
                <span className="font-mono tabular text-[11px] opacity-90">
                  {teamCode} {inn?.runs ?? 0}/{inn?.wickets ?? 0}
                </span>
              </button>
            );
          })}
        </div>

        <div className="text-xs font-mono tabular text-slate-400">
          {getTeamFullName(active?.battingTeam, match?.shortTitle || 'Innings')} ·{' '}
          <span className="text-slate-200 font-semibold">
            {active?.overs || '0.0'} ov
          </span>
        </div>
      </div>

      {/* Active Innings Panel */}
      <div
        role="tabpanel"
        id={`scorecard-panel-${Number(active?.innings || selectedIdx + 1)}`}
        aria-labelledby={`scorecard-tab-${Number(active?.innings || selectedIdx + 1)}`}
        className="divide-y divide-slate-800/80"
      >
        {/* Batting Table */}
        <div>
          <div className="px-4 py-2.5 bg-slate-900/40 flex items-center justify-between">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300">
              Batting
            </h3>
            {active?.runRate !== undefined && (
              <span className="font-mono tabular text-[11px] text-slate-400">
                RR <strong className="text-emerald-300">{Number(active.runRate || 0).toFixed(2)}</strong>
              </span>
            )}
          </div>
          <div className="overflow-x-auto scrollbar-thin">
            <table className="w-full min-w-[500px] text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-800/80 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  <th className="py-2 pl-4 pr-2">Batter</th>
                  <th className="py-2 px-2">Dismissal</th>
                  <th className="py-2 px-2 text-right">R</th>
                  <th className="py-2 px-2 text-right">B</th>
                  <th className="py-2 px-2 text-right">4s</th>
                  <th className="py-2 px-2 text-right">6s</th>
                  <th className="py-2 pl-2 pr-4 text-right">SR</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 text-xs sm:text-[13px]">
                {battingRows.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-6 text-center text-xs text-slate-500">
                      No batters have faced a delivery yet.
                    </td>
                  </tr>
                ) : (
                  battingRows.map((row, idx) => {
                    const isNotOut = row?.isOut === false || row?.out === false || row?.notOut === true;
                    const isStriker = Boolean(strikerName && row?.name === strikerName && isNotOut);
                    const isAtCrease =
                      isNotOut &&
                      Boolean(
                        (strikerName && row?.name === strikerName) ||
                          (nonStrikerName && row?.name === nonStrikerName)
                      );
                    const dismissal =
                      row?.dismissalText || (isNotOut ? 'not out' : 'out');

                    return (
                      <tr
                        key={row?.name || idx}
                        className={`transition-colors hover:bg-slate-800/25 ${
                          isAtCrease ? 'bg-emerald-500/[0.04]' : ''
                        }`}
                      >
                        <td className="py-2.5 pl-4 pr-2 font-semibold whitespace-nowrap">
                          <span className="inline-flex items-center gap-1.5">
                            {isNotOut && (
                              <span
                                className={`h-1.5 w-1.5 rounded-full shrink-0 ${
                                  isStriker
                                    ? 'bg-emerald-400 shadow-[0_0_6px_rgba(16,185,129,0.9)]'
                                    : 'bg-emerald-500/60'
                                }`}
                                aria-hidden="true"
                              />
                            )}
                            <span className={isNotOut ? 'text-white' : 'text-slate-200'}>
                              {row?.name || 'Batter'}
                              {isStriker ? (
                                <span className="text-emerald-400 ml-0.5">*</span>
                              ) : null}
                            </span>
                          </span>
                        </td>
                        <td
                          className={`py-2.5 px-2 text-xs ${
                            isNotOut ? 'text-emerald-300/90 italic' : 'text-slate-400'
                          }`}
                        >
                          {dismissal}
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono tabular font-bold text-white">
                          {row?.runs ?? 0}
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono tabular text-slate-300">
                          {row?.balls ?? 0}
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono tabular text-amber-300/90">
                          {row?.fours ?? 0}
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono tabular text-indigo-300/90">
                          {row?.sixes ?? 0}
                        </td>
                        <td className="py-2.5 pl-2 pr-4 text-right font-mono tabular text-slate-300">
                          {Number(row?.strikeRate ?? 0).toFixed(1)}
                        </td>
                      </tr>
                    );
                  })
                )}

                {/* Extras Row */}
                <tr className="bg-[#0B1220]/60 text-xs">
                  <td className="py-2.5 pl-4 pr-2 font-semibold text-slate-300">Extras</td>
                  <td className="py-2.5 px-2 text-slate-400 font-mono tabular">
                    {extras.detail ? `(${extras.detail})` : '—'}
                  </td>
                  <td
                    colSpan={5}
                    className="py-2.5 pl-2 pr-4 text-right font-mono tabular font-bold text-slate-100"
                  >
                    {extras.total}
                  </td>
                </tr>

                {/* Total Row */}
                <tr className="bg-slate-900/75 text-sm font-bold">
                  <td className="py-3 pl-4 pr-2 text-white">Total</td>
                  <td className="py-3 px-2 text-xs font-mono tabular font-normal text-slate-300">
                    ({active?.wickets ?? 0} wkts, {active?.overs || '0.0'} ov)
                  </td>
                  <td
                    colSpan={5}
                    className="py-3 pl-2 pr-4 text-right font-mono tabular text-emerald-300"
                  >
                    {active?.runs ?? 0}/{active?.wickets ?? 0}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        {/* Fall of Wickets */}
        {fallOfWickets.length > 0 && (
          <div className="px-4 py-3 bg-[#0B1220]/45 space-y-2">
            <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Fall of Wickets
            </h4>
            <div className="flex flex-wrap gap-1.5">
              {fallOfWickets.map((fow, idx) => (
                <span
                  key={`${fow?.wicketNumber || idx}-${fow?.player || ''}`}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-red-500/25 bg-red-500/[0.07] px-2.5 py-1 text-[11px] text-slate-200"
                >
                  <span className="font-mono tabular font-bold text-red-300">
                    {fow?.runs ?? 0}/{fow?.wicketNumber ?? idx + 1}
                  </span>
                  <span className="font-medium truncate max-w-[130px]">{fow?.player || 'Batter'}</span>
                  <span className="font-mono tabular text-slate-400">({fow?.overs || '0.0'})</span>
                </span>
              ))}
            </div>
          </div>
        )}

        {/* Bowling Table */}
        <div>
          <div className="px-4 py-2.5 bg-slate-900/40">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300">
              Bowling
            </h3>
          </div>
          <div className="overflow-x-auto scrollbar-thin">
            <table className="w-full min-w-[420px] text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-800/80 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  <th className="py-2 pl-4 pr-2">Bowler</th>
                  <th className="py-2 px-2 text-right">O</th>
                  <th className="py-2 px-2 text-right">M</th>
                  <th className="py-2 px-2 text-right">R</th>
                  <th className="py-2 px-2 text-right">W</th>
                  <th className="py-2 pl-2 pr-4 text-right">Econ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 text-xs sm:text-[13px]">
                {bowlingRows.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-6 text-center text-xs text-slate-500">
                      No overs bowled yet.
                    </td>
                  </tr>
                ) : (
                  bowlingRows.map((row, idx) => (
                    <tr
                      key={row?.name || idx}
                      className="transition-colors hover:bg-slate-800/25"
                    >
                      <td className="py-2.5 pl-4 pr-2 font-semibold text-slate-100 whitespace-nowrap">
                        {row?.name || 'Bowler'}
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono tabular text-slate-300">
                        {row?.overs ?? '0.0'}
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono tabular text-slate-400">
                        {row?.maidens ?? 0}
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono tabular text-slate-200">
                        {row?.runsConceded ?? row?.runs ?? 0}
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono tabular font-bold text-red-300">
                        {row?.wickets ?? 0}
                      </td>
                      <td className="py-2.5 pl-2 pr-4 text-right font-mono tabular text-emerald-300">
                        {Number(row?.economy ?? 0).toFixed(2)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </section>
  );
}

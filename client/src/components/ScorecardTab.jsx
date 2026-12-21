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
  const wd = Number(extrasObj.wide || 0);
  const nb = Number(extrasObj.noball || 0);
  const b = Number(extrasObj.bye || 0);
  const lb = Number(extrasObj.legbye || 0);
  const total = Number(extrasObj.total ?? wd + nb + b + lb);
  return {
    total,
    detail: `wd ${wd}, nb ${nb}, b ${b}, lb ${lb}`
  };
}

function getSquadPlayersForTeam(match, battingTeam) {
  if (!match || !battingTeam) return [];
  const code = String(
    typeof battingTeam === 'object' ? battingTeam.code || battingTeam.name : battingTeam
  )
    .trim()
    .toUpperCase();
  const teamA = match.teamA;
  const teamB = match.teamB;

  if (
    teamA &&
    (teamA.code?.toUpperCase() === code || teamA.name?.toUpperCase() === code) &&
    Array.isArray(teamA.players)
  ) {
    return teamA.players;
  }
  if (
    teamB &&
    (teamB.code?.toUpperCase() === code || teamB.name?.toUpperCase() === code) &&
    Array.isArray(teamB.players)
  ) {
    return teamB.players;
  }
  return [];
}

function ScorecardSkeleton() {
  return (
    <div className="cb-card overflow-hidden" aria-hidden="true">
      <div className="cb-section-bar px-4 py-3 flex items-center gap-4">
        <div className="h-4 w-36 rounded skeleton-shimmer" />
        <div className="h-4 w-36 rounded skeleton-shimmer" />
      </div>
      <div className="p-4 space-y-2.5">
        {[0, 1, 2, 3, 4].map((i) => (
          <div key={i} className="h-9 w-full rounded skeleton-shimmer" />
        ))}
        <div className="pt-3 space-y-2.5">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-8 w-full rounded skeleton-shimmer" />
          ))}
        </div>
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

  const prevLenRef = useRef(inningsList.length);
  useEffect(() => {
    if (prevLenRef.current < 2 && inningsList.length >= 2) {
      setSelectedIdx(1);
    }
    prevLenRef.current = inningsList.length;
  }, [inningsList.length]);

  const handleTabKeyDown = (e, idx) => {
    if (inningsList.length <= 1) return;
    let next = null;
    if (e.key === 'ArrowRight') next = (idx + 1) % inningsList.length;
    else if (e.key === 'ArrowLeft') next = (idx - 1 + inningsList.length) % inningsList.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = inningsList.length - 1;

    if (next !== null) {
      e.preventDefault();
      setSelectedIdx(next);
      tabRefs.current[next]?.focus();
    }
  };

  if (loading && inningsList.length === 0) {
    return <ScorecardSkeleton />;
  }

  if (inningsList.length === 0) {
    return (
      <section className="cb-card px-4 py-12 text-center" aria-label="Scorecard">
        <div className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-gray-100 dark:bg-[#232830] text-gray-400 dark:text-gray-500">
          <ClipboardList className="h-5 w-5" aria-hidden="true" />
        </div>
        <h3 className="text-sm font-semibold text-gray-900 dark:text-gray-100">
          Scorecard not available yet
        </h3>
        <p className="mt-1 text-xs text-gray-500 dark:text-gray-400 max-w-xs mx-auto">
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

  const battedNamesSet = new Set(
    battingRows.map((row) => String(row?.name || '').trim().toLowerCase()).filter(Boolean)
  );
  const squadPlayers = getSquadPlayersForTeam(match, active?.battingTeam);
  const yetToBat = squadPlayers.filter(
    (player) => !battedNamesSet.has(String(player || '').trim().toLowerCase())
  );

  const formattedSyncTime = lastSyncedAt
    ? new Date(lastSyncedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    : null;

  const activeInnNum = Number(active?.innings || selectedIdx + 1);
  const activeRunRate = Number(active?.runRate ?? 0).toFixed(2);

  return (
    <section aria-label="Full match scorecard" className="cb-card overflow-hidden">
      {/* Offline Banner — only when offline */}
      {isOffline && (
        <div
          role="status"
          className="flex items-center gap-2 border-b border-amber-200 dark:border-[#5C461B] bg-amber-50 dark:bg-[#2B2212] px-4 py-2 text-xs text-amber-900 dark:text-amber-200"
        >
          <WifiOff className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400 shrink-0" aria-hidden="true" />
          <span>
            Cached offline scorecard
            {formattedSyncTime ? ` · Last synced ${formattedSyncTime}` : ''}
          </span>
        </div>
      )}

      {/* Underline Innings Tabs */}
      <div className="border-b border-gray-200 dark:border-[#2D333B] px-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 bg-white dark:bg-[#1B1F24]">
        <div
          role="tablist"
          aria-label="Select innings scorecard"
          className="flex items-center gap-4 overflow-x-auto no-scrollbar max-w-full"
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
                className={`py-3 text-xs sm:text-[13px] font-semibold whitespace-nowrap border-b-2 transition-colors ${
                  isSelected
                    ? 'border-[#009270] text-[#007559] dark:text-[#4DD4AC]'
                    : 'border-transparent text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-200'
                }`}
              >
                <span>{ordinal}</span>
                <span className="mx-1.5 text-gray-300 dark:text-gray-600" aria-hidden="true">
                  ·
                </span>
                <span className="tabular font-bold">
                  {teamCode} {inn?.runs ?? 0}/{inn?.wickets ?? 0}
                </span>
              </button>
            );
          })}
        </div>

        <div className="py-2 text-xs text-gray-500 dark:text-gray-400 tabular whitespace-nowrap">
          {getTeamFullName(active?.battingTeam, match?.shortTitle || 'Innings')}
          {' · '}
          <span className="font-semibold text-gray-800 dark:text-gray-200">
            {active?.overs || '0.0'} ov
          </span>
        </div>
      </div>

      {/* Active Innings Panel */}
      <div
        role="tabpanel"
        id={`scorecard-panel-${activeInnNum}`}
        aria-labelledby={`scorecard-tab-${activeInnNum}`}
      >
        {/* Batting Table */}
        <div className="overflow-x-auto scrollbar-thin">
          <table className="w-full min-w-[440px] text-left border-collapse">
            <thead>
              <tr className="cb-section-bar text-[11px] font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">
                <th scope="col" className="py-2.5 pl-4 pr-3">
                  Batter
                </th>
                <th scope="col" className="py-2.5 px-2 text-right w-12">
                  R
                </th>
                <th scope="col" className="py-2.5 px-2 text-right w-12">
                  B
                </th>
                <th scope="col" className="py-2.5 px-2 text-right w-12">
                  4s
                </th>
                <th scope="col" className="py-2.5 px-2 text-right w-12">
                  6s
                </th>
                <th scope="col" className="py-2.5 pl-2 pr-4 text-right w-16">
                  SR
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-[#262C34] text-[13px]">
              {battingRows.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="py-6 px-4 text-center text-xs text-gray-500 dark:text-gray-400"
                  >
                    No batters have faced a delivery yet.
                  </td>
                </tr>
              ) : (
                battingRows.map((row, idx) => {
                  const isNotOut =
                    row?.isOut === false ||
                    row?.out === false ||
                    row?.notOut === true ||
                    row?.status === 'batting';
                  const isStriker = Boolean(strikerName && row?.name === strikerName && isNotOut);
                  const dismissal = row?.dismissalText || (isNotOut ? 'not out' : 'out');

                  return (
                    <tr
                      key={row?.name || idx}
                      className="hover:bg-gray-50 dark:hover:bg-[#232830]/55 transition-colors"
                    >
                      <td className="py-2.5 pl-4 pr-3 align-top">
                        <div className="font-semibold text-gray-900 dark:text-gray-100 leading-tight">
                          {row?.name || 'Batter'}
                          {isStriker ? (
                            <span className="ml-0.5 text-[#009270] dark:text-[#4DD4AC]" title="On strike">
                              *
                            </span>
                          ) : null}
                        </div>
                        <div
                          className={`mt-0.5 text-[11px] leading-tight ${
                            isNotOut
                              ? 'text-[#007559] dark:text-[#4DD4AC] font-medium'
                              : 'text-gray-500 dark:text-gray-400'
                          }`}
                        >
                          {dismissal}
                        </div>
                      </td>
                      <td className="py-2.5 px-2 text-right tabular font-bold text-gray-900 dark:text-gray-100 align-top">
                        {row?.runs ?? 0}
                      </td>
                      <td className="py-2.5 px-2 text-right tabular text-gray-600 dark:text-gray-300 align-top">
                        {row?.balls ?? 0}
                      </td>
                      <td className="py-2.5 px-2 text-right tabular text-gray-600 dark:text-gray-300 align-top">
                        {row?.fours ?? 0}
                      </td>
                      <td className="py-2.5 px-2 text-right tabular text-gray-600 dark:text-gray-300 align-top">
                        {row?.sixes ?? 0}
                      </td>
                      <td className="py-2.5 pl-2 pr-4 text-right tabular text-gray-600 dark:text-gray-300 align-top">
                        {Number(row?.strikeRate ?? 0).toFixed(1)}
                      </td>
                    </tr>
                  );
                })
              )}

              {/* Extras Row */}
              <tr className="border-t border-gray-200 dark:border-[#2D333B] text-[13px]">
                <td className="py-2.5 pl-4 pr-3 font-medium text-gray-700 dark:text-gray-300">
                  Extras
                </td>
                <td colSpan={5} className="py-2.5 pl-2 pr-4 text-right tabular">
                  <span className="font-bold text-gray-900 dark:text-gray-100">
                    {extras.total}
                  </span>
                  {extras.detail ? (
                    <span className="ml-1.5 text-xs text-gray-500 dark:text-gray-400">
                      ({extras.detail})
                    </span>
                  ) : null}
                </td>
              </tr>

              {/* Total Row */}
              <tr className="bg-[#F7F9FA] dark:bg-[#232830] border-y border-gray-200 dark:border-[#2D333B] text-[13px] sm:text-sm">
                <td className="py-3 pl-4 pr-3 font-bold text-gray-900 dark:text-white">
                  Total
                </td>
                <td colSpan={5} className="py-3 pl-2 pr-4 text-right tabular">
                  <span className="font-extrabold text-gray-900 dark:text-white">
                    {active?.runs ?? 0}/{active?.wickets ?? 0}
                  </span>
                  <span className="ml-2 text-xs font-medium text-gray-600 dark:text-gray-300">
                    ({active?.overs || '0.0'} ov, RR {activeRunRate})
                  </span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        {/* Yet to bat */}
        {yetToBat.length > 0 && (
          <div className="px-4 py-3 border-b border-gray-200 dark:border-[#2D333B] text-xs leading-relaxed">
            <span className="font-semibold text-gray-900 dark:text-gray-100 mr-2">
              Yet to bat
            </span>
            <span className="text-gray-600 dark:text-gray-400">
              {yetToBat.join(', ')}
            </span>
          </div>
        )}

        {/* Fall of Wickets */}
        {fallOfWickets.length > 0 && (
          <div className="px-4 py-3 border-b border-gray-200 dark:border-[#2D333B]">
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400 mb-1.5">
              Fall of Wickets
            </h3>
            <p className="text-xs leading-relaxed text-gray-700 dark:text-gray-300 tabular">
              {fallOfWickets.map((fow, idx) => (
                <React.Fragment key={`${fow?.wicketNumber || idx}-${fow?.player || ''}`}>
                  {idx > 0 ? <span className="text-gray-400 dark:text-gray-500">, </span> : null}
                  <span className="font-bold text-gray-900 dark:text-gray-100">
                    {fow?.runs ?? 0}-{fow?.wicketNumber ?? idx + 1}
                  </span>{' '}
                  <span className="text-gray-600 dark:text-gray-400">
                    ({fow?.player || 'Batter'}, {fow?.overs || '0.0'} ov)
                  </span>
                </React.Fragment>
              ))}
            </p>
          </div>
        )}

        {/* Bowling Table */}
        <div className="overflow-x-auto scrollbar-thin">
          <table className="w-full min-w-[420px] text-left border-collapse">
            <thead>
              <tr className="cb-section-bar text-[11px] font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">
                <th scope="col" className="py-2.5 pl-4 pr-3">
                  Bowler
                </th>
                <th scope="col" className="py-2.5 px-2 text-right w-12">
                  O
                </th>
                <th scope="col" className="py-2.5 px-2 text-right w-12">
                  M
                </th>
                <th scope="col" className="py-2.5 px-2 text-right w-12">
                  R
                </th>
                <th scope="col" className="py-2.5 px-2 text-right w-12">
                  W
                </th>
                <th scope="col" className="py-2.5 pl-2 pr-4 text-right w-16">
                  ECON
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-[#262C34] text-[13px]">
              {bowlingRows.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="py-6 px-4 text-center text-xs text-gray-500 dark:text-gray-400"
                  >
                    No overs bowled yet.
                  </td>
                </tr>
              ) : (
                bowlingRows.map((row, idx) => {
                  const wickets = Number(row?.wickets ?? 0);
                  return (
                    <tr
                      key={row?.name || idx}
                      className="hover:bg-gray-50 dark:hover:bg-[#232830]/55 transition-colors"
                    >
                      <td className="py-2.5 pl-4 pr-3 font-semibold text-gray-900 dark:text-gray-100 whitespace-nowrap">
                        {row?.name || 'Bowler'}
                      </td>
                      <td className="py-2.5 px-2 text-right tabular text-gray-600 dark:text-gray-300">
                        {row?.overs ?? '0.0'}
                      </td>
                      <td className="py-2.5 px-2 text-right tabular text-gray-500 dark:text-gray-400">
                        {row?.maidens ?? 0}
                      </td>
                      <td className="py-2.5 px-2 text-right tabular text-gray-700 dark:text-gray-200">
                        {row?.runsConceded ?? row?.runs ?? 0}
                      </td>
                      <td
                        className={`py-2.5 px-2 text-right tabular ${
                          wickets > 0
                            ? 'font-bold text-[#DC2626] dark:text-[#F87171]'
                            : 'text-gray-600 dark:text-gray-300'
                        }`}
                      >
                        {wickets}
                      </td>
                      <td className="py-2.5 pl-2 pr-4 text-right tabular text-gray-700 dark:text-gray-200">
                        {Number(row?.economy ?? 0).toFixed(2)}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}

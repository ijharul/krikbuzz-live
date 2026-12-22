import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ClipboardList, WifiOff } from 'lucide-react';
import TeamFlag from './TeamFlag.jsx';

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
    <div className="kb-panel overflow-hidden" aria-hidden="true">
      <div className="kb-header-row px-5 py-3.5 flex items-center gap-6">
        <div className="h-4 w-40 rounded skeleton-shimmer" />
        <div className="h-4 w-40 rounded skeleton-shimmer" />
      </div>
      <div className="p-5 space-y-3">
        {[0, 1, 2, 3, 4].map((i) => (
          <div key={i} className="h-10 w-full rounded-md skeleton-shimmer" />
        ))}
        <div className="pt-4 space-y-2.5">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-9 w-full rounded-md skeleton-shimmer" />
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
      <section className="kb-panel px-5 py-14 text-center" aria-label="Scorecard">
        <div className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-[#F1F5F9] dark:bg-[#262626] kb-muted">
          <ClipboardList className="h-5 w-5" aria-hidden="true" />
        </div>
        <h3 className="text-sm font-semibold text-[#0F172A] dark:text-[#F5F5F5]">
          Scorecard not available yet
        </h3>
        <p className="mt-1 text-[13px] kb-muted max-w-xs mx-auto leading-relaxed">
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
    <section aria-label="Full match scorecard" className="kb-panel overflow-hidden">
      {/* Offline Banner — strictly when offline */}
      {isOffline && (
        <div
          role="status"
          className="flex items-center gap-2 border-b border-[#F5D08A] dark:border-[#3A3A3A] bg-[#FFFBEB] dark:bg-[#222222] px-5 py-2.5 text-xs font-medium text-[#92400E] dark:text-[#E9C46A]"
        >
          <WifiOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>
            Cached offline scorecard
            {formattedSyncTime ? ` · Last synced ${formattedSyncTime}` : ''}
          </span>
        </div>
      )}

      {/* Underline Innings Switcher */}
      <div className="border-b kb-divider px-5 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 bg-white dark:bg-[#1A1A1A]">
        <div
          role="tablist"
          aria-label="Select innings scorecard"
          className="flex items-center gap-6 overflow-x-auto no-scrollbar max-w-full"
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
                className={`inline-flex items-center py-3.5 text-[13px] font-semibold whitespace-nowrap border-b-2 transition-colors ${
                  isSelected
                    ? 'border-[#0052CC] dark:border-[#F5F5F5] text-[#0052CC] dark:text-[#F5F5F5]'
                    : 'border-transparent kb-muted hover:text-[#0F172A] dark:hover:text-[#FFFFFF]'
                }`}
              >
                <span>{ordinal}</span>
                <span
                  className="mx-1.5 text-[#CBD5E1] dark:text-[#3B4C6B]"
                  aria-hidden="true"
                >
                  ·
                </span>
                <span
                  className={`inline-flex items-center gap-1.5 tabular font-bold ${
                    isSelected
                      ? 'text-[#0F172A] dark:text-[#F5F5F5]'
                      : 'text-[#475569] dark:text-[#9E9E9E]'
                  }`}
                >
                  <TeamFlag code={teamCode} size="xs" />
                  <span>
                    {teamCode} {inn?.runs ?? 0}/{inn?.wickets ?? 0}
                  </span>
                </span>
              </button>
            );
          })}
        </div>

        <div className="py-2.5 text-xs kb-muted tabular whitespace-nowrap">
          {getTeamFullName(active?.battingTeam, match?.shortTitle || 'Innings')}
          {' · '}
          <span className="font-semibold text-[#0F172A] dark:text-[#F5F5F5]">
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
          <table className="w-full min-w-[460px] text-left border-collapse">
            <thead>
              <tr className="kb-header-row text-[11px] font-semibold uppercase tracking-[0.06em] kb-muted">
                <th scope="col" className="py-3 px-4 pl-5">
                  Batter
                </th>
                <th scope="col" className="py-3 px-4 text-right w-14">
                  R
                </th>
                <th scope="col" className="py-3 px-4 text-right w-14">
                  B
                </th>
                <th scope="col" className="py-3 px-4 text-right w-14">
                  4s
                </th>
                <th scope="col" className="py-3 px-4 text-right w-14">
                  6s
                </th>
                <th scope="col" className="py-3 px-4 pr-5 text-right w-20">
                  SR
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEF1F5] dark:divide-[#2A2A2A] text-[13.5px]">
              {battingRows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 px-5 text-center text-xs kb-muted">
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
                  const runs = Number(row?.runs ?? 0);
                  const batterMilestone = runs >= 100 ? '100' : runs >= 50 ? '50' : null;

                  return (
                    <tr
                      key={row?.name || idx}
                      className="hover:bg-[#F8FAFC] dark:hover:bg-[#262626]/70 transition-colors"
                    >
                      <td className="py-3 px-4 pl-5 align-top">
                        <div className="flex items-center gap-1.5 font-semibold text-[#0F172A] dark:text-[#F5F5F5] leading-snug">
                          <span>
                            {row?.name || 'Batter'}
                            {isStriker ? (
                              <span
                                className="ml-0.5 text-[#0052CC] dark:text-[#F5F5F5]"
                                title="On strike"
                                aria-label="(on strike)"
                              >
                                *
                              </span>
                            ) : null}
                          </span>
                          {batterMilestone === '100' && (
                            <span
                              className="inline-flex items-center rounded border px-1.5 py-[1px] text-[10px] font-bold leading-tight tabular border-[#F5D08A] bg-[#FFFBEB] text-[#92400E] dark:border-[#3A3A3A] dark:bg-[#222222] dark:text-[#E9C46A]"
                              title="Century"
                              aria-label="Century milestone"
                            >
                              100
                            </span>
                          )}
                          {batterMilestone === '50' && (
                            <span
                              className="inline-flex items-center rounded border px-1.5 py-[1px] text-[10px] font-bold leading-tight tabular border-[#D4E2F7] bg-[#EFF4FC] text-[#0052CC] dark:border-[#363636] dark:bg-[#222222] dark:text-[#F5F5F5]"
                              title="Half-century"
                              aria-label="Half-century milestone"
                            >
                              50
                            </span>
                          )}
                        </div>
                        <div
                          className={`mt-0.5 text-[12px] leading-snug ${
                            isNotOut
                              ? 'text-[#0F6E4A] dark:text-[#5FD3A8] font-medium'
                              : 'kb-muted'
                          }`}
                        >
                          {dismissal}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right tabular font-bold text-[#0F172A] dark:text-[#F5F5F5] align-top">
                        {row?.runs ?? 0}
                      </td>
                      <td className="py-3 px-4 text-right tabular kb-secondary align-top">
                        {row?.balls ?? 0}
                      </td>
                      <td className="py-3 px-4 text-right tabular kb-secondary align-top">
                        {row?.fours ?? 0}
                      </td>
                      <td className="py-3 px-4 text-right tabular kb-secondary align-top">
                        {row?.sixes ?? 0}
                      </td>
                      <td className="py-3 px-4 pr-5 text-right tabular kb-secondary align-top">
                        {Number(row?.strikeRate ?? 0).toFixed(1)}
                      </td>
                    </tr>
                  );
                })
              )}

              {/* Extras Row */}
              <tr className="border-t kb-divider text-[13.5px]">
                <td className="py-3 px-4 pl-5 font-medium kb-secondary">Extras</td>
                <td colSpan={5} className="py-3 px-4 pr-5 text-right tabular">
                  <span className="font-bold text-[#0F172A] dark:text-[#F5F5F5]">
                    {extras.total}
                  </span>
                  {extras.detail ? (
                    <span className="ml-2 text-xs kb-muted">({extras.detail})</span>
                  ) : null}
                </td>
              </tr>

              {/* Total Row */}
              <tr className="bg-white dark:bg-[#1A1A1A] border-t border-[#CBD5E1] dark:border-[#334663] border-b kb-divider text-[14px]">
                <td className="py-3.5 px-4 pl-5 font-bold text-[#0F172A] dark:text-[#F5F5F5]">
                  Total
                </td>
                <td colSpan={5} className="py-3.5 px-4 pr-5 text-right tabular">
                  <span className="font-bold text-[#0F172A] dark:text-[#F5F5F5]">
                    {active?.runs ?? 0}/{active?.wickets ?? 0}
                  </span>
                  <span className="ml-2 text-xs font-medium kb-secondary">
                    ({active?.overs || '0.0'} ov, RR {activeRunRate})
                  </span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        {/* Yet to bat */}
        {yetToBat.length > 0 && (
          <div className="px-5 py-3.5 border-b kb-divider text-[13px] leading-relaxed">
            <span className="font-semibold text-[#0F172A] dark:text-[#F5F5F5] mr-2">
              Yet to bat
            </span>
            <span className="kb-muted">{yetToBat.join(', ')}</span>
          </div>
        )}

        {/* Fall of Wickets */}
        {fallOfWickets.length > 0 && (
          <div className="px-5 py-3.5 border-b kb-divider">
            <h3 className="text-[11px] font-semibold uppercase tracking-[0.06em] kb-muted mb-1.5">
              Fall of Wickets
            </h3>
            <p className="text-[13px] leading-relaxed kb-secondary tabular">
              {fallOfWickets.map((fow, idx) => (
                <React.Fragment key={`${fow?.wicketNumber || idx}-${fow?.player || ''}`}>
                  {idx > 0 ? <span className="kb-muted">, </span> : null}
                  <span className="font-bold text-[#0F172A] dark:text-[#F5F5F5]">
                    {fow?.runs ?? 0}-{fow?.wicketNumber ?? idx + 1}
                  </span>{' '}
                  <span className="kb-muted">
                    ({fow?.player || 'Batter'}, {fow?.overs || '0.0'} ov)
                  </span>
                </React.Fragment>
              ))}
            </p>
          </div>
        )}

        {/* Bowling Table */}
        <div className="overflow-x-auto scrollbar-thin">
          <table className="w-full min-w-[440px] text-left border-collapse">
            <thead>
              <tr className="kb-header-row text-[11px] font-semibold uppercase tracking-[0.06em] kb-muted">
                <th scope="col" className="py-3 px-4 pl-5">
                  Bowler
                </th>
                <th scope="col" className="py-3 px-4 text-right w-14">
                  O
                </th>
                <th scope="col" className="py-3 px-4 text-right w-14">
                  M
                </th>
                <th scope="col" className="py-3 px-4 text-right w-14">
                  R
                </th>
                <th scope="col" className="py-3 px-4 text-right w-14">
                  W
                </th>
                <th scope="col" className="py-3 px-4 pr-5 text-right w-20">
                  ECON
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEF1F5] dark:divide-[#2A2A2A] text-[13.5px]">
              {bowlingRows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 px-5 text-center text-xs kb-muted">
                    No overs bowled yet.
                  </td>
                </tr>
              ) : (
                bowlingRows.map((row, idx) => {
                  const wickets = Number(row?.wickets ?? 0);
                  const bowlerMilestone = wickets >= 5 ? '5W' : wickets >= 3 ? '3W' : null;
                  return (
                    <tr
                      key={row?.name || idx}
                      className="hover:bg-[#F8FAFC] dark:hover:bg-[#262626]/70 transition-colors"
                    >
                      <td className="py-3 px-4 pl-5 font-semibold text-[#0F172A] dark:text-[#F5F5F5] whitespace-nowrap">
                        <span className="inline-flex items-center gap-1.5">
                          <span>{row?.name || 'Bowler'}</span>
                          {bowlerMilestone === '5W' && (
                            <span
                              className="inline-flex items-center rounded border px-1.5 py-[1px] text-[10px] font-bold leading-tight tabular border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C] dark:border-[#51252C] dark:bg-[#241A1A] dark:text-[#F87171]"
                              title="Five-wicket haul"
                              aria-label="Five-wicket haul"
                            >
                              5W
                            </span>
                          )}
                          {bowlerMilestone === '3W' && (
                            <span
                              className="inline-flex items-center rounded border px-1.5 py-[1px] text-[10px] font-bold leading-tight tabular border-[#D4E2F7] bg-[#EFF4FC] text-[#0052CC] dark:border-[#363636] dark:bg-[#222222] dark:text-[#F5F5F5]"
                              title="Three-wicket haul"
                              aria-label="Three-wicket haul"
                            >
                              3W
                            </span>
                          )}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right tabular kb-secondary">
                        {row?.overs ?? '0.0'}
                      </td>
                      <td className="py-3 px-4 text-right tabular kb-muted">
                        {row?.maidens ?? 0}
                      </td>
                      <td className="py-3 px-4 text-right tabular text-[#0F172A] dark:text-[#F5F5F5]">
                        {row?.runsConceded ?? row?.runs ?? 0}
                      </td>
                      <td
                        className={`py-3 px-4 text-right tabular ${
                          wickets > 0
                            ? 'font-bold text-[#DC2626] dark:text-[#F87171]'
                            : 'kb-secondary'
                        }`}
                      >
                        {wickets}
                      </td>
                      <td className="py-3 px-4 pr-5 text-right tabular kb-secondary">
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

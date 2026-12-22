import React from 'react';

function resolveTeamCode(ref, fallback) {
  if (!ref) return fallback;
  if (typeof ref === 'string') return ref.toUpperCase();
  return String(ref.code || ref.name || fallback).toUpperCase();
}

function getStatusMeta(status) {
  switch (String(status || '').toLowerCase()) {
    case 'live':
      return {
        label: 'LIVE',
        dotClass: 'bg-[#EF4444]',
        textClass: 'text-[#F87171]'
      };
    case 'innings_break':
      return {
        label: 'BREAK',
        dotClass: 'bg-[#F59E0B]',
        textClass: 'text-[#FCD34D]'
      };
    case 'completed':
      return {
        label: 'DONE',
        dotClass: 'bg-gray-400',
        textClass: 'text-gray-300'
      };
    default:
      return {
        label: 'IDLE',
        dotClass: 'bg-gray-500',
        textClass: 'text-gray-400'
      };
  }
}

function hasInningsActivity(inn) {
  if (!inn) return false;
  return (
    Number(inn.runs || 0) > 0 ||
    Number(inn.wickets || 0) > 0 ||
    Number(inn.legalBalls || 0) > 0 ||
    (inn.overs && String(inn.overs) !== '0.0')
  );
}

function formatScore(inn) {
  if (!inn) return null;
  const runs = Number(inn.runs ?? 0);
  const wickets = Number(inn.wickets ?? 0);
  const overs = inn.overs || '0.0';
  return `${runs}/${wickets} (${overs})`;
}

function extractMatchRows(match) {
  const sc = match?.scorecard || {};
  const inn1 = sc.innings1 || (Array.isArray(sc.innings) ? sc.innings[0] : null);
  const inn2 = sc.innings2 || (Array.isArray(sc.innings) ? sc.innings[1] : null);
  const current = sc.current || null;
  const currentInnNum = Number(current?.innings || match?.currentInnings || 1);
  const status = String(match?.status || '').toLowerCase();

  const teamACode = resolveTeamCode(match?.teamA, 'TMA');
  const teamBCode = resolveTeamCode(match?.teamB, 'TMB');
  const battingFirstIsB = match?.battingFirst === 'B';
  const defaultFirst = battingFirstIsB ? teamBCode : teamACode;
  const defaultSecond = battingFirstIsB ? teamACode : teamBCode;

  const firstCode = resolveTeamCode(inn1?.battingTeam, defaultFirst);
  const secondCode = resolveTeamCode(
    inn2?.battingTeam,
    firstCode === teamACode ? teamBCode : teamACode || defaultSecond
  );

  const showInn1Score =
    Boolean(inn1) &&
    (hasInningsActivity(inn1) || status === 'live' || status === 'innings_break' || status === 'completed');

  const showInn2Score =
    Boolean(inn2) &&
    (hasInningsActivity(inn2) || currentInnNum === 2 || status === 'completed');

  const inn1Text = showInn1Score
    ? formatScore(inn1)
    : currentInnNum === 1 && current && hasInningsActivity(current)
      ? formatScore(current)
      : null;

  const inn2Text = showInn2Score
    ? formatScore(inn2)
    : currentInnNum === 2 && current && hasInningsActivity(current)
      ? formatScore(current)
      : null;

  const winner = match?.winner ? String(match.winner).toUpperCase() : null;

  const rows = [
    {
      code: firstCode,
      score: inn1Text,
      isActive:
        status === 'completed'
          ? winner === firstCode
          : status === 'live' && currentInnNum === 1
    },
    {
      code: secondCode,
      score: inn2Text,
      isActive:
        status === 'completed'
          ? winner === secondCode
          : status === 'live' && currentInnNum === 2
    }
  ];

  return rows;
}

export default function MatchStrip({ matches = [], activeMatchId, onSelectMatch }) {
  if (!Array.isArray(matches) || matches.length === 0) {
    return null;
  }

  return (
    <nav
      aria-label="Live matches"
      className="w-full bg-[#162333] dark:bg-[#0B0D10] border-b border-black/25 dark:border-[#1E232A]"
    >
      <div className="max-w-7xl mx-auto px-0 sm:px-6">
        <div className="flex items-stretch overflow-x-auto no-scrollbar divide-x divide-white/10">
          {matches.map((match) => {
            const id = match.id || match.matchId;
            const isActive = id === activeMatchId;
            const hasActivity =
              Number(match?.lastSeq || 0) > 0 ||
              hasInningsActivity(match?.scorecard?.innings1) ||
              hasInningsActivity(match?.scorecard?.innings2);
            const effectiveStatus =
              match.status === 'live' && !match.simulatorEnabled && !hasActivity
                ? 'ready'
                : match.status;
            const status = getStatusMeta(effectiveStatus);
            const format = match.format || 'T6';
            const rows = extractMatchRows(match);

            return (
              <button
                key={id}
                type="button"
                aria-pressed={isActive}
                onClick={() => onSelectMatch?.(id)}
                className={`relative shrink-0 min-w-[205px] max-w-[250px] px-3.5 py-2 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#2563EB] ${
                  isActive
                    ? 'bg-[#1E3046] dark:bg-[#171B22] text-white'
                    : 'text-gray-300 hover:bg-white/[0.06] hover:text-white'
                }`}
              >
                {/* Active turf highlight bar (left + bottom) */}
                {isActive && (
                  <>
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-y-0 left-0 w-[3px] bg-[#2563EB]"
                    />
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-x-0 bottom-0 h-[2px] bg-[#2563EB]"
                    />
                  </>
                )}

                {/* Meta row */}
                <div className="flex items-center justify-between gap-2 mb-1.5 text-[10px] font-semibold tracking-wider uppercase leading-none">
                  <span className={isActive ? 'text-gray-300' : 'text-gray-400'}>
                    {format}
                  </span>
                  <span className={`inline-flex items-center gap-1 ${status.textClass}`}>
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${status.dotClass} ${
                        status.label === 'LIVE' ? 'animate-pulse' : ''
                      }`}
                      aria-hidden="true"
                    />
                    {status.label}
                  </span>
                </div>

                {/* Team scorelines */}
                <div className="space-y-1">
                  {rows.map((row, idx) => (
                    <div
                      key={`${id}-${row.code}-${idx}`}
                      className="flex items-center justify-between gap-3 text-xs leading-tight"
                    >
                      <span
                        className={`tracking-wide truncate ${
                          row.isActive
                            ? 'font-bold text-white'
                            : isActive
                              ? 'font-medium text-gray-200'
                              : 'font-medium text-gray-300'
                        }`}
                      >
                        {row.code}
                      </span>
                      <span
                        className={`tabular whitespace-nowrap ${
                          row.score
                            ? row.isActive
                              ? 'font-bold text-white'
                              : isActive
                                ? 'font-semibold text-gray-200'
                                : 'font-medium text-gray-300'
                            : 'text-[11px] text-gray-500'
                        }`}
                      >
                        {row.score || '—'}
                      </span>
                    </div>
                  ))}
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </nav>
  );
}

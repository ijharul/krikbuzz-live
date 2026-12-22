import React from 'react';

function resolveTeamCode(ref, fallback) {
  if (!ref) return fallback;
  if (typeof ref === 'string') return ref.toUpperCase();
  return String(ref.code || ref.name || fallback).toUpperCase();
}

function getStatusMeta(status) {
  switch (String(status || '').toLowerCase()) {
    case 'live':
      return { label: 'LIVE', dotClass: 'bg-[#EF4444]', textClass: 'text-[#F87171]' };
    case 'innings_break':
      return { label: 'BREAK', dotClass: 'bg-[#F59E0B]', textClass: 'text-[#FCD34D]' };
    case 'completed':
      return { label: 'DONE', dotClass: 'bg-neutral-400', textClass: 'text-neutral-300' };
    default:
      return { label: 'IDLE', dotClass: 'bg-neutral-500', textClass: 'text-neutral-400' };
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

function shortScore(inn) {
  if (!inn) return '';
  return `${Number(inn.runs ?? 0)}/${Number(inn.wickets ?? 0)}`;
}

export default function MatchStrip({ matches = [], activeMatchId, onSelectMatch }) {
  if (!Array.isArray(matches) || matches.length === 0) return null;

  return (
    <nav
      aria-label="Live matches"
      className="w-full bg-[#162333] dark:bg-[#0A0A0A] border-b border-black/20 dark:border-[#242424]"
    >
      <div className="max-w-7xl mx-auto px-2 sm:px-6 flex items-center overflow-x-auto no-scrollbar divide-x divide-white/10 h-[36px]">
        {matches.map((match) => {
          const id = match.id || match.matchId;
          const isActive = id === activeMatchId;
          const sc = match?.scorecard || {};
          const inn1 = sc.innings1 || (Array.isArray(sc.innings) ? sc.innings[0] : null);
          const inn2 = sc.innings2 || (Array.isArray(sc.innings) ? sc.innings[1] : null);
          const hasActivity =
            Number(match?.lastSeq || 0) > 0 ||
            hasInningsActivity(inn1) ||
            hasInningsActivity(inn2);
          const effectiveStatus =
            match.status === 'live' && !match.simulatorEnabled && !hasActivity
              ? 'ready'
              : match.status;
          const status = getStatusMeta(effectiveStatus);

          const teamACode = resolveTeamCode(match?.teamA, 'TMA');
          const teamBCode = resolveTeamCode(match?.teamB, 'TMB');
          const battingFirstIsB = match?.battingFirst === 'B';
          const firstCode = resolveTeamCode(
            inn1?.battingTeam,
            battingFirstIsB ? teamBCode : teamACode
          );
          const secondCode = resolveTeamCode(
            inn2?.battingTeam,
            firstCode === teamACode ? teamBCode : teamACode
          );
          const showInn1 = hasActivity && inn1;
          const showInn2 =
            inn2 &&
            (hasInningsActivity(inn2) ||
              Number(sc.currentInnings || match?.currentInnings || 1) === 2);

          return (
            <button
              key={id}
              type="button"
              aria-pressed={isActive}
              onClick={() => onSelectMatch?.(id)}
              className={`relative shrink-0 h-full px-3.5 flex items-center gap-2.5 text-xs whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#2563EB] ${
                isActive
                  ? 'bg-white/10 text-white'
                  : 'text-gray-300 hover:bg-white/[0.06] hover:text-white'
              }`}
            >
              {isActive && (
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 bottom-0 h-[2px] bg-[#2563EB] dark:bg-white"
                />
              )}
              <span className={`inline-flex items-center gap-1 text-[10px] font-bold tracking-wider uppercase ${status.textClass}`}>
                <span
                  className={`h-1.5 w-1.5 rounded-full ${status.dotClass} ${
                    status.label === 'LIVE' ? 'animate-pulse' : ''
                  }`}
                  aria-hidden="true"
                />
                {status.label}
              </span>
              <span className="tabular font-medium">
                <strong className={isActive ? 'text-white' : 'text-gray-200'}>{firstCode}</strong>
                {showInn1 ? ` ${shortScore(inn1)}` : ''}
                <span className="mx-1.5 text-gray-500">vs</span>
                <strong className={isActive ? 'text-white' : 'text-gray-200'}>{secondCode}</strong>
                {showInn2 ? ` ${shortScore(inn2)}` : ''}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}

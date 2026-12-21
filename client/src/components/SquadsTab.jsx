import React from 'react';
import { Calendar, MapPin, Users } from 'lucide-react';
import { getTeamColor } from '../lib/cricketStats.js';

function getStatusLabel(status) {
  switch (status) {
    case 'live':
      return { text: 'Live', cls: 'text-[#007559] dark:text-[#4DD4AC]' };
    case 'innings_break':
      return { text: 'Innings Break', cls: 'text-[#B45309] dark:text-[#FCD34D]' };
    case 'completed':
      return { text: 'Completed', cls: 'text-gray-600 dark:text-gray-400' };
    default:
      return { text: 'Scheduled', cls: 'text-gray-600 dark:text-gray-400' };
  }
}

function TeamSquadCard({ team, match }) {
  const players = Array.isArray(team?.players) ? team.players : [];
  const bowlersSet = new Set(
    (Array.isArray(team?.bowlers) ? team.bowlers : [])
      .map((name) => String(name || '').trim().toLowerCase())
      .filter(Boolean)
  );
  const teamColor = getTeamColor(team?.code, match, '#009270');

  return (
    <section
      aria-label={`${team?.name || team?.code || 'Team'} playing XI`}
      className="cb-card overflow-hidden flex flex-col"
    >
      {/* Flat team color strip */}
      <div className="h-1 w-full" style={{ backgroundColor: teamColor }} aria-hidden="true" />

      <div className="cb-section-bar px-4 py-3 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <span
            className="h-7 w-7 rounded-full shrink-0 flex items-center justify-center text-[10px] font-extrabold text-white tracking-tight"
            style={{ backgroundColor: teamColor }}
            aria-hidden="true"
          >
            {(team?.code || 'TM').slice(0, 3)}
          </span>
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-gray-900 dark:text-gray-100 truncate leading-tight">
              {team?.name || team?.code || 'Team'}
            </h3>
            <p className="text-[11px] font-medium text-gray-500 dark:text-gray-400 leading-tight">
              {team?.code || 'XI'} · Playing XI
            </p>
          </div>
        </div>
        <span className="text-xs font-medium text-gray-500 dark:text-gray-400 tabular shrink-0">
          {players.length} players
        </span>
      </div>

      {players.length === 0 ? (
        <div className="px-4 py-8 text-center text-xs text-gray-500 dark:text-gray-400">
          Squad not announced yet.
        </div>
      ) : (
        <ol className="divide-y divide-gray-100 dark:divide-[#262C34]">
          {players.map((player, idx) => {
            const isBowler = bowlersSet.has(String(player || '').trim().toLowerCase());
            return (
              <li
                key={`${team?.code || 'team'}-${player}-${idx}`}
                className="px-4 py-2.5 flex items-center justify-between gap-3 hover:bg-gray-50 dark:hover:bg-[#232830]/55 transition-colors"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="w-5 text-xs font-medium tabular text-gray-400 dark:text-gray-500 shrink-0 text-right">
                    {idx + 1}
                  </span>
                  <span className="text-[13px] font-medium text-gray-900 dark:text-gray-100 truncate">
                    {player}
                  </span>
                </div>
                <span
                  className={`shrink-0 rounded px-2 py-0.5 text-[10px] font-semibold border ${
                    isBowler
                      ? 'bg-[#EBF5F2] text-[#007559] border-[#CDE5DD] dark:bg-[#1C2824] dark:text-[#6EE7B7] dark:border-[#2A423A]'
                      : 'bg-gray-100 text-gray-600 border-gray-200 dark:bg-[#232830] dark:text-gray-300 dark:border-[#2D333B]'
                  }`}
                >
                  {isBowler ? 'Bowler' : 'Bat'}
                </span>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}

export default function SquadsTab({ match }) {
  const hasTeams = Boolean(match?.teamA || match?.teamB);

  if (!match || !hasTeams) {
    return (
      <section aria-label="Playing XIs" className="cb-card px-4 py-12 text-center">
        <div className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-gray-100 dark:bg-[#232830] text-gray-400 dark:text-gray-500">
          <Users className="h-5 w-5" aria-hidden="true" />
        </div>
        <h3 className="text-sm font-semibold text-gray-900 dark:text-gray-100">
          Squads unavailable
        </h3>
        <p className="mt-1 text-xs text-gray-500 dark:text-gray-400 max-w-xs mx-auto">
          Playing XIs and match venue information will appear once a match is loaded.
        </p>
      </section>
    );
  }

  const statusMeta = getStatusLabel(match.status);
  const oversLimit = match.oversLimit ? `${match.oversLimit} overs/side` : null;

  return (
    <div className="space-y-4">
      {/* Venue & Format Match Info Strip */}
      <section
        aria-label="Match information"
        className="cb-card px-4 py-3 flex flex-wrap items-center justify-between gap-3"
      >
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs sm:text-[13px]">
          <span className="inline-flex items-center rounded border border-gray-200 dark:border-[#2D333B] bg-[#F7F9FA] dark:bg-[#232830] px-2 py-0.5 text-[11px] font-bold text-gray-800 dark:text-gray-200 uppercase">
            {match.format || 'T6'}
          </span>
          {match.venue && (
            <span className="inline-flex items-center gap-1.5 text-gray-700 dark:text-gray-300 font-medium">
              <MapPin className="h-3.5 w-3.5 text-[#009270] shrink-0" aria-hidden="true" />
              {match.venue}
            </span>
          )}
          {oversLimit && (
            <span className="inline-flex items-center gap-1.5 text-gray-500 dark:text-gray-400 tabular">
              <Calendar className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              {oversLimit}
            </span>
          )}
        </div>

        <span className={`text-xs font-bold uppercase tracking-wide ${statusMeta.cls}`}>
          {statusMeta.text}
        </span>
      </section>

      {/* 2-Column Playing XIs */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <TeamSquadCard team={match.teamA} match={match} />
        <TeamSquadCard team={match.teamB} match={match} />
      </div>
    </div>
  );
}

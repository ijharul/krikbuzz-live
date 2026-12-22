import React from 'react';
import { Calendar, MapPin, Users } from 'lucide-react';
import { getTeamColor } from '../lib/cricketStats.js';

function getStatusMeta(status) {
  switch (status) {
    case 'live':
      return {
        text: 'Live',
        cls: 'text-[#0F6E4A] dark:text-[#5FD3A8]'
      };
    case 'innings_break':
      return {
        text: 'Innings Break',
        cls: 'text-[#92400E] dark:text-[#E9C46A]'
      };
    case 'completed':
      return {
        text: 'Completed',
        cls: 'kb-secondary'
      };
    default:
      return {
        text: 'Scheduled',
        cls: 'kb-muted'
      };
  }
}

function TeamSquadCard({ team, match }) {
  const players = Array.isArray(team?.players) ? team.players : [];
  const bowlersSet = new Set(
    (Array.isArray(team?.bowlers) ? team.bowlers : [])
      .map((name) => String(name || '').trim().toLowerCase())
      .filter(Boolean)
  );
  const teamColor = getTeamColor(team?.code, match, '#0052CC');

  return (
    <section
      aria-label={`${team?.name || team?.code || 'Team'} playing XI`}
      className="kb-panel overflow-hidden flex flex-col"
    >
      {/* Team color hairline top stripe */}
      <div className="h-[3px] w-full" style={{ backgroundColor: teamColor }} aria-hidden="true" />

      <div className="kb-header-row px-5 py-3.5 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <span
            className="h-8 w-8 rounded-full shrink-0 flex items-center justify-center text-[10px] font-bold text-white tracking-tight"
            style={{ backgroundColor: teamColor }}
            aria-hidden="true"
          >
            {(team?.code || 'TM').slice(0, 3)}
          </span>
          <div className="min-w-0">
            <h3 className="text-[14px] font-semibold text-[#0F172A] dark:text-[#EEF2F6] truncate leading-tight">
              {team?.name || team?.code || 'Team'}
            </h3>
            <p className="mt-0.5 text-[11.5px] font-medium kb-muted leading-tight">
              {team?.code || 'XI'} · Playing XI
            </p>
          </div>
        </div>
        <span className="text-xs font-medium kb-muted tabular shrink-0">
          {players.length} {players.length === 1 ? 'player' : 'players'}
        </span>
      </div>

      {players.length === 0 ? (
        <div className="px-5 py-10 text-center text-[13px] kb-muted">
          Squad not announced yet.
        </div>
      ) : (
        <ol className="divide-y divide-[#EEF1F5] dark:divide-[#1E2A40]">
          {players.map((player, idx) => {
            const isBowler = bowlersSet.has(String(player || '').trim().toLowerCase());
            return (
              <li
                key={`${team?.code || 'team'}-${player}-${idx}`}
                className="px-5 py-3 flex items-center justify-between gap-3 hover:bg-[#F8FAFC] dark:hover:bg-[#1A253B]/70 transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="w-5 text-xs font-medium tabular kb-muted shrink-0 text-right">
                    {idx + 1}
                  </span>
                  <span className="text-[13.5px] font-medium text-[#0F172A] dark:text-[#EEF2F6] truncate">
                    {player}
                  </span>
                </div>
                <span
                  className={`shrink-0 rounded-md px-2 py-0.5 text-[10.5px] font-semibold border ${
                    isBowler
                      ? 'bg-[#EFF4FC] text-[#0052CC] border-[#D4E2F7] dark:bg-[#18233A] dark:text-[#5B9BFF] dark:border-[#273856]'
                      : 'bg-[#F8FAFC] text-[#475569] border-[#E2E8F0] dark:bg-[#1A253B] dark:text-[#8E9FB8] dark:border-[#233048]'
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
      <section aria-label="Playing XIs" className="kb-panel px-5 py-14 text-center">
        <div className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-[#F1F5F9] dark:bg-[#1A253B] kb-muted">
          <Users className="h-5 w-5" aria-hidden="true" />
        </div>
        <h3 className="text-sm font-semibold text-[#0F172A] dark:text-[#EEF2F6]">
          Squads unavailable
        </h3>
        <p className="mt-1 text-[13px] kb-muted max-w-xs mx-auto leading-relaxed">
          Playing XIs and match venue information will appear once a match is loaded.
        </p>
      </section>
    );
  }

  const statusMeta = getStatusMeta(match.status);
  const oversLimit = match.oversLimit ? `${match.oversLimit} overs/side` : '—';

  return (
    <div className="space-y-4">
      {/* Match Details Strip */}
      <section
        aria-label="Match information"
        className="kb-panel px-5 py-3.5 grid grid-cols-2 sm:grid-cols-4 gap-x-6 gap-y-3"
      >
        <div className="min-w-0">
          <div className="text-[11px] font-semibold uppercase tracking-[0.06em] kb-muted">
            Format
          </div>
          <div className="mt-0.5 text-[13.5px] font-semibold text-[#0F172A] dark:text-[#EEF2F6] uppercase">
            {match.format || 'T6'}
          </div>
        </div>

        <div className="min-w-0">
          <div className="text-[11px] font-semibold uppercase tracking-[0.06em] kb-muted">
            Venue
          </div>
          <div className="mt-0.5 flex items-center gap-1.5 text-[13.5px] font-medium text-[#0F172A] dark:text-[#EEF2F6] min-w-0">
            <MapPin className="h-3.5 w-3.5 text-[#0052CC] dark:text-[#5B9BFF] shrink-0" aria-hidden="true" />
            <span className="truncate">{match.venue || 'TBD'}</span>
          </div>
        </div>

        <div className="min-w-0">
          <div className="text-[11px] font-semibold uppercase tracking-[0.06em] kb-muted">
            Overs
          </div>
          <div className="mt-0.5 flex items-center gap-1.5 text-[13.5px] font-medium kb-secondary tabular">
            <Calendar className="h-3.5 w-3.5 kb-muted shrink-0" aria-hidden="true" />
            <span>{oversLimit}</span>
          </div>
        </div>

        <div className="min-w-0">
          <div className="text-[11px] font-semibold uppercase tracking-[0.06em] kb-muted">
            Status
          </div>
          <div className={`mt-0.5 text-[13.5px] font-semibold ${statusMeta.cls}`}>
            {statusMeta.text}
          </div>
        </div>
      </section>

      {/* 2-Column Playing XIs */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <TeamSquadCard team={match.teamA} match={match} />
        <TeamSquadCard team={match.teamB} match={match} />
      </div>
    </div>
  );
}

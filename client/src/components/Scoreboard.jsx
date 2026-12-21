import React from 'react';
import { Flame, MapPin, RefreshCw, Trophy, Zap } from 'lucide-react';

function resolveTeamInfo(team, match, fallbackCode = 'TBD') {
  if (!team) {
    return { code: fallbackCode, name: fallbackCode, color: '#10B981' };
  }
  if (typeof team === 'object') {
    return {
      code: team.code || fallbackCode,
      name: team.name || team.code || fallbackCode,
      color: team.color || '#10B981'
    };
  }
  const code = String(team);
  if (match?.teamA?.code?.toUpperCase() === code.toUpperCase()) {
    return { code: match.teamA.code, name: match.teamA.name, color: match.teamA.color || '#10B981' };
  }
  if (match?.teamB?.code?.toUpperCase() === code.toUpperCase()) {
    return { code: match.teamB.code, name: match.teamB.name, color: match.teamB.color || '#818CF8' };
  }
  return { code, name: code, color: '#10B981' };
}

function findPlayerStats(playerRef, battingList = []) {
  if (!playerRef) return null;
  if (typeof playerRef === 'object' && playerRef.name) {
    return playerRef;
  }
  const name = typeof playerRef === 'string' ? playerRef : playerRef?.name;
  if (!name) return null;
  const found = Array.isArray(battingList)
    ? battingList.find((p) => p?.name === name)
    : null;
  return (
    found || {
      name,
      runs: 0,
      balls: 0,
      fours: 0,
      sixes: 0,
      strikeRate: 0
    }
  );
}

function findBowlerStats(bowlerRef, bowlingList = []) {
  if (!bowlerRef) return null;
  if (typeof bowlerRef === 'object' && bowlerRef.name) {
    return bowlerRef;
  }
  const name = typeof bowlerRef === 'string' ? bowlerRef : bowlerRef?.name;
  if (!name) return null;
  const found = Array.isArray(bowlingList)
    ? bowlingList.find((p) => p?.name === name)
    : null;
  return (
    found || {
      name,
      overs: '0.0',
      maidens: 0,
      runsConceded: 0,
      wickets: 0,
      economy: 0
    }
  );
}

function getBallPillProps(ball) {
  if (!ball) return { label: '·', cls: 'border-slate-700/80 bg-slate-800/70 text-slate-400' };
  if (ball.isWicket || ball.eventTag === 'WICKET') {
    return {
      label: 'W',
      cls: 'border-red-500/60 bg-red-500/20 text-red-300 shadow-[0_0_12px_-3px_rgba(239,68,68,0.65)]'
    };
  }
  if (ball.extraType === 'wide') {
    return {
      label: ball.extras > 1 ? `Wd+${ball.extras - 1}` : 'Wd',
      cls: 'border-amber-500/40 bg-slate-800/90 text-amber-200'
    };
  }
  if (ball.extraType === 'noball') {
    return {
      label: ball.runsBat > 0 ? `Nb+${ball.runsBat}` : 'Nb',
      cls: 'border-amber-500/40 bg-slate-800/90 text-amber-200'
    };
  }
  if (ball.extraType === 'bye') {
    return {
      label: `${ball.totalRuns || ball.extras || 0}B`,
      cls: 'border-amber-500/35 bg-slate-800/90 text-amber-200/90'
    };
  }
  if (ball.extraType === 'legbye') {
    return {
      label: `${ball.totalRuns || ball.extras || 0}Lb`,
      cls: 'border-amber-500/35 bg-slate-800/90 text-amber-200/90'
    };
  }
  const runsBat = Number(ball.runsBat ?? ball.totalRuns ?? 0);
  if (runsBat === 6 || ball.eventTag === 'SIX') {
    return {
      label: '6',
      cls: 'border-indigo-400/70 bg-indigo-500/25 text-indigo-200 shadow-[0_0_12px_-3px_rgba(129,140,248,0.6)]'
    };
  }
  if (runsBat === 4 || ball.eventTag === 'FOUR') {
    return {
      label: '4',
      cls: 'border-amber-400/70 bg-amber-500/20 text-amber-200 shadow-[0_0_12px_-3px_rgba(245,158,11,0.5)]'
    };
  }
  if (Number(ball.totalRuns ?? runsBat) === 0) {
    return {
      label: '0',
      cls: 'border-slate-700/80 bg-slate-900/90 text-slate-400'
    };
  }
  return {
    label: String(ball.totalRuns ?? runsBat),
    cls: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200'
  };
}

function getStatusBadge(status) {
  switch (status) {
    case 'live':
      return {
        text: 'LIVE',
        cls: 'border-emerald-500/45 bg-emerald-500/15 text-emerald-300',
        dot: true
      };
    case 'innings_break':
      return {
        text: 'INNINGS BREAK',
        cls: 'border-amber-500/45 bg-amber-500/15 text-amber-300',
        dot: false
      };
    case 'completed':
      return {
        text: 'COMPLETED',
        cls: 'border-indigo-500/45 bg-indigo-500/15 text-indigo-200',
        dot: false
      };
    default:
      return {
        text: 'SCHEDULED',
        cls: 'border-slate-700/80 bg-slate-800/80 text-slate-300',
        dot: false
      };
  }
}

function formatRate(value) {
  const num = Number(value);
  return Number.isFinite(num) ? num.toFixed(2) : '0.00';
}

function ScoreboardSkeleton() {
  return (
    <section
      aria-label="Loading scoreboard"
      className="stadium-card rounded-2xl p-4 sm:p-6 space-y-5"
    >
      <div className="flex items-center justify-between gap-3">
        <div className="h-5 w-44 rounded-lg skeleton-shimmer" />
        <div className="h-5 w-20 rounded-full skeleton-shimmer" />
      </div>
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-2">
          <div className="h-4 w-28 rounded skeleton-shimmer" />
          <div className="h-12 w-48 rounded-xl skeleton-shimmer" />
        </div>
        <div className="h-12 w-36 rounded-xl skeleton-shimmer" />
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div className="h-24 rounded-xl skeleton-shimmer" />
        <div className="h-24 rounded-xl skeleton-shimmer" />
      </div>
      <div className="h-10 w-full rounded-xl skeleton-shimmer" />
    </section>
  );
}

export default function Scoreboard({
  match,
  scorecard,
  snapshot,
  lastBall,
  loading = false,
  onRefresh
}) {
  if (loading && !match && !scorecard && !snapshot) {
    return <ScoreboardSkeleton />;
  }

  // Defensively resolve active innings and previous innings from any shape
  const currentInningsNum = Number(
    snapshot?.current?.innings ??
      snapshot?.currentInnings ??
      snapshot?.innings ??
      scorecard?.currentInnings ??
      scorecard?.current?.innings ??
      match?.currentInnings ??
      lastBall?.innings ??
      1
  );

  const inningsList = Array.isArray(scorecard?.innings)
    ? scorecard.innings
    : Array.isArray(snapshot?.innings)
      ? snapshot.innings
      : null;

  const inn1 =
    scorecard?.innings1 ??
    snapshot?.innings1 ??
    (inningsList ? inningsList[0] : null);

  const inn2 =
    scorecard?.innings2 ??
    snapshot?.innings2 ??
    (inningsList ? inningsList[1] : null);

  const activeInningsObj =
    scorecard?.current ??
    (currentInningsNum === 2 ? inn2 || inn1 : inn1) ??
    snapshot?.current ??
    scorecard ??
    snapshot ??
    null;

  const fullActiveInnings =
    currentInningsNum === 2 ? inn2 || activeInningsObj : inn1 || activeInningsObj;

  const battingTeam = resolveTeamInfo(
    scorecard?.current?.battingTeam ??
      snapshot?.battingTeam ??
      activeInningsObj?.battingTeam ??
      snapshot?.current?.battingTeam ??
      (currentInningsNum === 2
        ? match?.battingFirst === 'B'
          ? match?.teamA
          : match?.teamB
        : match?.battingFirst === 'B'
          ? match?.teamB
          : match?.teamA),
    match,
    'BAT'
  );

  const bowlingTeam = resolveTeamInfo(
    scorecard?.current?.bowlingTeam ??
      snapshot?.bowlingTeam ??
      activeInningsObj?.bowlingTeam ??
      snapshot?.current?.bowlingTeam ??
      (currentInningsNum === 2
        ? match?.battingFirst === 'B'
          ? match?.teamB
          : match?.teamA
        : match?.battingFirst === 'B'
          ? match?.teamA
          : match?.teamB),
    match,
    'BWL'
  );

  const runs = Number(
    snapshot?.runs ??
      snapshot?.current?.runs ??
      scorecard?.current?.runs ??
      activeInningsObj?.runs ??
      0
  );
  const wickets = Number(
    snapshot?.wickets ??
      snapshot?.current?.wickets ??
      scorecard?.current?.wickets ??
      activeInningsObj?.wickets ??
      0
  );
  const oversText = String(
    snapshot?.oversText ??
      snapshot?.overs ??
      snapshot?.current?.overs ??
      scorecard?.current?.overs ??
      activeInningsObj?.overs ??
      '0.0'
  );
  const runRate =
    snapshot?.runRate ??
    snapshot?.current?.runRate ??
    scorecard?.current?.runRate ??
    activeInningsObj?.runRate ??
    0;

  const oversLimit = Number(match?.oversLimit ?? snapshot?.oversLimit ?? 6);
  const target =
    snapshot?.target ??
    snapshot?.current?.target ??
    scorecard?.current?.target ??
    activeInningsObj?.target ??
    (currentInningsNum === 2 && inn1 ? Number(inn1.runs || 0) + 1 : null);

  const legalBalls = Number(
    snapshot?.legalBalls ??
      snapshot?.current?.legalBalls ??
      scorecard?.current?.legalBalls ??
      activeInningsObj?.legalBalls ??
      0
  );

  const runsNeeded =
    snapshot?.runsNeeded ??
    snapshot?.requiredRuns ??
    snapshot?.current?.requiredRuns ??
    scorecard?.current?.requiredRuns ??
    (target !== null ? Math.max(0, Number(target) - runs) : null);

  const ballsRemaining =
    snapshot?.ballsRemaining ??
    snapshot?.remainingBalls ??
    snapshot?.current?.remainingBalls ??
    scorecard?.current?.remainingBalls ??
    (target !== null ? Math.max(0, oversLimit * 6 - legalBalls) : null);

  const requiredRunRate =
    snapshot?.requiredRunRate ??
    snapshot?.current?.requiredRunRate ??
    scorecard?.current?.requiredRunRate ??
    (runsNeeded !== null && runsNeeded > 0 && ballsRemaining > 0
      ? (runsNeeded * 6) / ballsRemaining
      : 0);

  const battingTable = fullActiveInnings?.batting || scorecard?.batting || [];
  const bowlingTable = fullActiveInnings?.bowling || scorecard?.bowling || [];

  const striker = findPlayerStats(
    scorecard?.current?.striker ??
      fullActiveInnings?.striker ??
      snapshot?.striker ??
      snapshot?.current?.striker,
    battingTable
  );
  const nonStriker = findPlayerStats(
    scorecard?.current?.nonStriker ??
      fullActiveInnings?.nonStriker ??
      snapshot?.nonStriker ??
      snapshot?.current?.nonStriker,
    battingTable
  );
  const bowler = findBowlerStats(
    scorecard?.current?.bowler ??
      fullActiveInnings?.bowler ??
      snapshot?.bowler ??
      snapshot?.current?.bowler,
    bowlingTable
  );

  const thisOverBalls =
    scorecard?.current?.currentOverBalls ??
    snapshot?.thisOver ??
    fullActiveInnings?.currentOverBalls ??
    snapshot?.current?.currentOverBalls ??
    snapshot?.currentOverBalls ??
    [];

  const previousInnings = currentInningsNum === 2 && inn1 ? inn1 : null;
  const previousTeam = previousInnings
    ? resolveTeamInfo(previousInnings.battingTeam, match, 'INN1')
    : null;

  const eventTag = lastBall?.eventTag || (lastBall?.isWicket ? 'WICKET' : null);
  const glowClass =
    eventTag === 'WICKET'
      ? 'border-red-500/55 shadow-wicket-glow'
      : eventTag === 'SIX'
        ? 'border-indigo-500/55 shadow-six-glow'
        : eventTag === 'FOUR'
          ? 'border-amber-500/55 shadow-four-glow'
          : 'border-slate-700/70 shadow-stadium-glow';

  const statusBadge = getStatusBadge(match?.status || snapshot?.status);
  const shortTitle =
    match?.shortTitle ||
    snapshot?.shortTitle ||
    match?.title ||
    `${battingTeam.code} vs ${bowlingTeam.code}`;
  const venue = match?.venue || snapshot?.venue || '';
  const format = match?.format || snapshot?.format || 'T6';

  const showEventBanner =
    eventTag === 'WICKET' || eventTag === 'SIX' || eventTag === 'FOUR';

  const srAnnouncement = lastBall
    ? `${battingTeam.name} ${runs} for ${wickets} after ${oversText} overs. Last ball: ${lastBall.bowler} to ${lastBall.striker}, ${lastBall.label}.`
    : `${battingTeam.name} ${runs} for ${wickets} after ${oversText} overs.`;

  return (
    <section
      aria-label="Live match scoreboard"
      className={`stadium-card rounded-2xl overflow-hidden border transition-all duration-300 ${glowClass}`}
    >
      {/* Screen reader live score announcer */}
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {srAnnouncement}
      </div>

      {/* Top Meta Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 sm:px-5 py-2.5 border-b border-slate-800/80 bg-[#0B1220]/70">
        <div className="flex items-center gap-2 min-w-0">
          <span className="shrink-0 rounded-md border border-slate-700/80 bg-slate-800/80 px-1.5 py-0.5 font-mono text-[10px] font-bold tracking-wider text-slate-200 uppercase">
            {format}
          </span>
          <span className="truncate text-xs sm:text-sm font-semibold text-slate-100">
            {shortTitle}
          </span>
          {venue && (
            <span className="hidden sm:inline-flex items-center gap-1 truncate text-xs text-slate-400">
              <MapPin className="h-3 w-3 shrink-0 text-slate-500" aria-hidden="true" />
              <span className="truncate">{venue}</span>
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[10px] font-bold tracking-wider uppercase ${statusBadge.cls}`}
          >
            {statusBadge.dot && (
              <span className="relative flex h-1.5 w-1.5" aria-hidden="true">
                <span className="absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75 animate-ping" />
                <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-emerald-400" />
              </span>
            )}
            {statusBadge.text}
          </span>
          {onRefresh && (
            <button
              type="button"
              onClick={onRefresh}
              aria-label="Sync scoreboard"
              className="rounded-lg p-1 text-slate-400 hover:text-white hover:bg-slate-800/70 transition-colors lg:hidden"
            >
              <RefreshCw className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Live Event Flash Banner */}
      {showEventBanner && (
        <div
          key={lastBall?.seq ?? eventTag}
          className={`animate-ball-in flex items-center justify-between gap-3 px-4 sm:px-5 py-2 border-b text-xs sm:text-sm font-bold ${
            eventTag === 'WICKET'
              ? 'border-red-500/40 bg-gradient-to-r from-red-600/30 via-red-500/20 to-transparent text-red-200'
              : eventTag === 'SIX'
                ? 'border-indigo-500/40 bg-gradient-to-r from-indigo-600/30 via-violet-500/20 to-transparent text-indigo-100'
                : 'border-amber-500/40 bg-gradient-to-r from-amber-500/25 via-amber-400/15 to-transparent text-amber-100'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            {eventTag === 'WICKET' ? (
              <Flame className="h-4 w-4 text-red-400 shrink-0" aria-hidden="true" />
            ) : (
              <Zap
                className={`h-4 w-4 shrink-0 ${
                  eventTag === 'SIX' ? 'text-indigo-300' : 'text-amber-300'
                }`}
                aria-hidden="true"
              />
            )}
            <span className="truncate">
              {eventTag === 'WICKET'
                ? `WICKET! ${lastBall?.dismissedPlayer || lastBall?.striker || 'Batter'} ${lastBall?.wicketType ? `(${lastBall.wicketType})` : ''}`
                : eventTag === 'SIX'
                  ? `MASSIVE SIX! ${lastBall?.striker || 'Batter'} launches it over the ropes!`
                  : `CRACKING FOUR! ${lastBall?.striker || 'Batter'} finds the boundary!`}
            </span>
          </div>
          {lastBall?.over && (
            <span className="font-mono tabular text-[11px] opacity-90 shrink-0">
              {lastBall.over}.{lastBall.ballInOver}
            </span>
          )}
        </div>
      )}

      {/* Main Score Block */}
      <div className="p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          {/* Batting Team & Score */}
          <div className="space-y-1.5 min-w-0">
            <div className="flex items-center gap-2.5 flex-wrap">
              <span
                className="inline-flex h-7 w-11 items-center justify-center rounded-lg border text-xs font-extrabold tracking-wider text-white shadow-sm"
                style={{
                  backgroundColor: `${battingTeam.color}28`,
                  borderColor: `${battingTeam.color}70`
                }}
              >
                {battingTeam.code}
              </span>
              <h1 className="text-base sm:text-lg font-bold text-white truncate">
                {battingTeam.name}
              </h1>
              <span className="text-[11px] font-medium text-slate-400">
                Inn {currentInningsNum} vs {bowlingTeam.code}
              </span>
            </div>

            <div className="flex items-baseline gap-2.5 sm:gap-3 flex-wrap">
              <div
                key={`${runs}-${wickets}`}
                className="font-mono tabular text-4xl sm:text-5xl font-bold tracking-tight text-white leading-none animate-score-flash"
              >
                {runs}/{wickets}
              </div>
              <div className="font-mono tabular text-base sm:text-lg font-semibold text-slate-300">
                ({oversText} <span className="text-slate-500 text-sm">ov</span>)
              </div>
              <span className="inline-flex items-center gap-1 rounded-lg border border-slate-700/80 bg-slate-900/80 px-2 py-0.5 font-mono tabular text-xs font-semibold text-emerald-300">
                <span className="text-slate-400 font-sans font-medium text-[10px]">CRR</span>
                {formatRate(runRate)}
              </span>
            </div>

            {/* Venue on mobile */}
            {venue && (
              <p className="sm:hidden flex items-center gap-1 text-[11px] text-slate-400 truncate">
                <MapPin className="h-3 w-3 shrink-0 text-slate-500" aria-hidden="true" />
                <span className="truncate">{venue}</span>
              </p>
            )}
          </div>

          {/* Right Context: Result / Chase Equation / Previous Innings */}
          <div className="flex flex-col sm:items-end gap-2 shrink-0">
            {previousInnings && (
              <div className="inline-flex items-center gap-2 rounded-xl border border-slate-800 bg-[#0B1220]/90 px-3 py-1.5 text-xs">
                <span className="font-bold text-slate-300">{previousTeam?.code}</span>
                <span className="font-mono tabular font-bold text-white">
                  {previousInnings.runs}/{previousInnings.wickets}
                </span>
                <span className="font-mono tabular text-slate-400">
                  ({previousInnings.overs || '0.0'})
                </span>
              </div>
            )}

            {match?.status === 'completed' && (match?.resultText || snapshot?.resultText) ? (
              <div className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 text-xs sm:text-sm font-bold text-emerald-200">
                <Trophy className="h-4 w-4 text-amber-400 shrink-0" aria-hidden="true" />
                <span>{match?.resultText || snapshot?.resultText}</span>
              </div>
            ) : currentInningsNum === 2 && target !== null ? (
              <div className="flex flex-wrap sm:justify-end items-center gap-2 text-xs">
                <span className="rounded-lg border border-amber-500/35 bg-amber-500/10 px-2.5 py-1 font-semibold text-amber-200 font-mono tabular">
                  Need {runsNeeded ?? 0} off {ballsRemaining ?? 0}
                </span>
                <span className="rounded-lg border border-slate-700/80 bg-slate-900/80 px-2 py-1 font-mono tabular text-slate-300">
                  Tgt <strong className="text-white">{target}</strong>
                </span>
                <span className="rounded-lg border border-indigo-500/35 bg-indigo-500/10 px-2 py-1 font-mono tabular text-indigo-200">
                  RRR {formatRate(requiredRunRate)}
                </span>
              </div>
            ) : (
              <div className="text-xs text-slate-400 font-mono tabular">
                {oversLimit} over contest · 1st innings
              </div>
            )}
          </div>
        </div>

        {/* Crease Strip: Batters + Bowler */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 pt-1">
          {/* Batters */}
          <div className="md:col-span-7 rounded-xl border border-slate-800/90 bg-[#0B1220]/75 overflow-hidden">
            <div className="grid grid-cols-12 items-center px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400 border-b border-slate-800/80 bg-slate-900/50">
              <span className="col-span-5">Batter</span>
              <span className="col-span-3 text-right">R (B)</span>
              <span className="col-span-1 text-right">4s</span>
              <span className="col-span-1 text-right">6s</span>
              <span className="col-span-2 text-right">SR</span>
            </div>
            {[
              { player: striker, isStriker: true },
              { player: nonStriker, isStriker: false }
            ].map(({ player, isStriker }, idx) => (
              <div
                key={player?.name || `slot-${idx}`}
                className={`grid grid-cols-12 items-center px-3 py-2 text-xs ${
                  idx === 0 ? 'border-b border-slate-800/60' : ''
                } ${isStriker ? 'bg-emerald-500/[0.05]' : ''}`}
              >
                <div className="col-span-5 flex items-center gap-1.5 min-w-0 pr-1">
                  <span
                    className={`h-1.5 w-1.5 rounded-full shrink-0 ${
                      isStriker ? 'bg-emerald-400 shadow-[0_0_8px_rgba(16,185,129,0.9)]' : 'bg-slate-600'
                    }`}
                    aria-hidden="true"
                  />
                  <span
                    className={`truncate font-semibold ${
                      isStriker ? 'text-white' : 'text-slate-300'
                    }`}
                  >
                    {player?.name || '—'}
                    {isStriker && player?.name ? (
                      <span className="text-emerald-400 ml-0.5" aria-label="on strike">
                        *
                      </span>
                    ) : null}
                  </span>
                </div>
                <div className="col-span-3 text-right font-mono tabular">
                  <span className="font-bold text-white">{player?.runs ?? 0}</span>
                  <span className="text-slate-400 ml-0.5">({player?.balls ?? 0})</span>
                </div>
                <div className="col-span-1 text-right font-mono tabular text-amber-300/90">
                  {player?.fours ?? 0}
                </div>
                <div className="col-span-1 text-right font-mono tabular text-indigo-300/90">
                  {player?.sixes ?? 0}
                </div>
                <div className="col-span-2 text-right font-mono tabular text-slate-300">
                  {Number(player?.strikeRate ?? 0).toFixed(0)}
                </div>
              </div>
            ))}
          </div>

          {/* Current Bowler */}
          <div className="md:col-span-5 rounded-xl border border-slate-800/90 bg-[#0B1220]/75 overflow-hidden flex flex-col justify-between">
            <div className="flex items-center justify-between px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400 border-b border-slate-800/80 bg-slate-900/50">
              <span>Current Bowler</span>
              <span className="font-mono">O-M-R-W</span>
            </div>
            <div className="p-3 flex items-center justify-between gap-2 my-auto">
              <div className="min-w-0">
                <p className="text-sm font-bold text-white truncate">
                  {bowler?.name || '—'}
                </p>
                <p className="mt-0.5 text-[11px] font-mono tabular text-slate-400">
                  Econ{' '}
                  <span className="font-semibold text-emerald-300">
                    {formatRate(bowler?.economy)}
                  </span>
                </p>
              </div>
              <div className="shrink-0 rounded-lg border border-slate-700/80 bg-slate-900/90 px-2.5 py-1.5 font-mono tabular text-xs sm:text-sm font-bold text-white">
                {bowler?.overs ?? '0.0'}-{bowler?.maidens ?? 0}-{bowler?.runsConceded ?? 0}-
                <span className="text-red-300">{bowler?.wickets ?? 0}</span>
              </div>
            </div>
          </div>
        </div>

        {/* This Over Strip */}
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-800/80 bg-[#0B1220]/70 px-3 py-2.5">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mr-1 shrink-0">
            This Over
          </span>
          {Array.isArray(thisOverBalls) && thisOverBalls.length > 0 ? (
            <div className="flex items-center gap-1.5 flex-wrap">
              {thisOverBalls.map((ball, idx) => {
                const { label, cls } = getBallPillProps(ball);
                return (
                  <span
                    key={ball.seq ?? `${idx}-${label}`}
                    title={`${ball.over ?? ''}.${ball.ballInOver ?? ''} — ${ball.label || label}`}
                    className={`inline-flex h-7 min-w-[28px] px-1.5 items-center justify-center rounded-full border font-mono tabular text-[11px] font-bold transition-transform ${cls} ${
                      idx === thisOverBalls.length - 1 ? 'animate-ball-in ring-1 ring-white/20' : ''
                    }`}
                  >
                    {label}
                  </span>
                );
              })}
            </div>
          ) : (
            <span className="text-xs text-slate-500">Waiting for first ball of the over...</span>
          )}
        </div>
      </div>
    </section>
  );
}

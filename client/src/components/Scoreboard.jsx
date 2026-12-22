import React, { useMemo } from 'react';
import { RefreshCw } from 'lucide-react';
import {
  computeCurrentPartnership,
  computeWinProbability,
  getBallBadgeStyle,
  getTeamColor
} from '../lib/cricketStats.js';

function resolveTeamInfo(team, match, fallbackCode = 'TBD') {
  if (!team) {
    return {
      code: fallbackCode,
      name: fallbackCode,
      color: getTeamColor(fallbackCode, match)
    };
  }
  if (typeof team === 'object') {
    const code = String(team.code || fallbackCode).toUpperCase();
    return {
      code,
      name: team.name || code,
      color: team.color || getTeamColor(code, match)
    };
  }
  const code = String(team).toUpperCase();
  if (match?.teamA?.code?.toUpperCase() === code) {
    return {
      code: match.teamA.code.toUpperCase(),
      name: match.teamA.name || code,
      color: getTeamColor(code, match)
    };
  }
  if (match?.teamB?.code?.toUpperCase() === code) {
    return {
      code: match.teamB.code.toUpperCase(),
      name: match.teamB.name || code,
      color: getTeamColor(code, match)
    };
  }
  return { code, name: code, color: getTeamColor(code, match) };
}

function findPlayerStats(playerRef, battingList = []) {
  if (!playerRef) return null;
  if (typeof playerRef === 'object' && playerRef.name) return playerRef;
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
  if (typeof bowlerRef === 'object' && bowlerRef.name) return bowlerRef;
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

function shortPlayerName(name) {
  const clean = String(name || '').trim();
  if (!clean) return '—';
  if (clean.length <= 13) return clean;
  const parts = clean.split(/\s+/);
  return parts[parts.length - 1] || clean;
}

function formatRate(value) {
  const num = Number(value);
  return Number.isFinite(num) ? num.toFixed(2) : '0.00';
}

function getStatusDisplay(status) {
  switch (String(status || '').toLowerCase()) {
    case 'live':
      return {
        label: 'LIVE',
        cls: 'text-[#DC2626] dark:text-[#F87171]',
        dot: true
      };
    case 'innings_break':
      return {
        label: 'INNINGS BREAK',
        cls: 'text-[#B45309] dark:text-[#E9C46A]',
        dot: false
      };
    case 'completed':
      return {
        label: 'COMPLETED',
        cls: 'text-[#0052CC] dark:text-[#5B9BFF]',
        dot: false
      };
    default:
      return {
        label: 'IDLE',
        cls: 'text-[#64748B] dark:text-[#8E9FB8]',
        dot: false
      };
  }
}

function hasInningsStarted(inn) {
  if (!inn) return false;
  return (
    Number(inn.runs || 0) > 0 ||
    Number(inn.wickets || 0) > 0 ||
    Number(inn.legalBalls || 0) > 0 ||
    (inn.overs && String(inn.overs) !== '0.0')
  );
}

function ScoreboardSkeleton() {
  return (
    <section
      aria-label="Loading scoreboard"
      className="kb-panel overflow-hidden p-5 sm:p-6"
    >
      <div className="flex items-center justify-between gap-3 mb-5 min-h-[24px]">
        <div className="h-3.5 w-48 rounded skeleton-shimmer" />
        <div className="h-5 w-20 rounded-md skeleton-shimmer" />
      </div>

      <div className="space-y-4">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="h-8 w-8 rounded-md skeleton-shimmer shrink-0" />
            <div className="h-4 w-28 sm:w-36 rounded skeleton-shimmer" />
          </div>
          <div className="h-8 w-28 rounded skeleton-shimmer" />
        </div>
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="h-8 w-8 rounded-md skeleton-shimmer shrink-0" />
            <div className="h-4 w-24 sm:w-32 rounded skeleton-shimmer" />
          </div>
          <div className="h-6 w-24 rounded skeleton-shimmer" />
        </div>
      </div>

      <div className="mt-5 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="h-4 w-64 max-w-full rounded skeleton-shimmer" />
        <div className="w-full md:w-[220px] space-y-1.5">
          <div className="flex justify-between">
            <div className="h-3 w-14 rounded skeleton-shimmer" />
            <div className="h-3 w-14 rounded skeleton-shimmer" />
          </div>
          <div className="h-1.5 w-full rounded-full skeleton-shimmer" />
        </div>
      </div>

      <div className="pt-4 mt-4 border-t kb-divider flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center gap-1.5">
          <div className="h-3 w-16 rounded skeleton-shimmer mr-1" />
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-6 w-6 rounded-full skeleton-shimmer" />
          ))}
        </div>
        <div className="h-3.5 w-52 rounded skeleton-shimmer" />
      </div>
    </section>
  );
}

export default function Scoreboard({
  match,
  scorecard,
  snapshot,
  balls = [],
  lastBall,
  loading = false,
  onRefresh
}) {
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

  const partnership = useMemo(
    () => computeCurrentPartnership(balls, currentInningsNum, match),
    [balls, currentInningsNum, match]
  );

  if (loading && !match && !scorecard && !snapshot) {
    return <ScoreboardSkeleton />;
  }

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

  const battingFirstIsB = match?.battingFirst === 'B';
  const defaultFirstTeam = battingFirstIsB ? match?.teamB : match?.teamA;
  const defaultSecondTeam = battingFirstIsB ? match?.teamA : match?.teamB;

  const firstTeam = resolveTeamInfo(
    inn1?.battingTeam ?? defaultFirstTeam,
    match,
    'INN1'
  );
  const secondTeam = resolveTeamInfo(
    inn2?.battingTeam ?? defaultSecondTeam,
    match,
    'INN2'
  );

  const battingTeam = resolveTeamInfo(
    scorecard?.current?.battingTeam ??
      snapshot?.battingTeam ??
      activeInningsObj?.battingTeam ??
      snapshot?.current?.battingTeam ??
      (currentInningsNum === 2 ? secondTeam : firstTeam),
    match,
    'BAT'
  );

  const bowlingTeam = resolveTeamInfo(
    scorecard?.current?.bowlingTeam ??
      snapshot?.bowlingTeam ??
      activeInningsObj?.bowlingTeam ??
      snapshot?.current?.bowlingTeam ??
      (currentInningsNum === 2 ? firstTeam : secondTeam),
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
  const runRate = Number(
    snapshot?.runRate ??
      snapshot?.current?.runRate ??
      scorecard?.current?.runRate ??
      activeInningsObj?.runRate ??
      0
  );

  const oversLimit = Number(match?.oversLimit ?? snapshot?.oversLimit ?? 6);
  const maxWickets = Number(match?.maxWickets ?? 10);
  const legalBalls = Number(
    snapshot?.legalBalls ??
      snapshot?.current?.legalBalls ??
      scorecard?.current?.legalBalls ??
      activeInningsObj?.legalBalls ??
      0
  );

  const target =
    snapshot?.target ??
    snapshot?.current?.target ??
    scorecard?.current?.target ??
    activeInningsObj?.target ??
    (currentInningsNum === 2 && inn1 ? Number(inn1.runs || 0) + 1 : null);

  const requiredRuns =
    snapshot?.requiredRuns ??
    snapshot?.runsNeeded ??
    snapshot?.current?.requiredRuns ??
    scorecard?.current?.requiredRuns ??
    (target !== null ? Math.max(0, Number(target) - runs) : null);

  const remainingBalls =
    snapshot?.remainingBalls ??
    snapshot?.ballsRemaining ??
    snapshot?.current?.remainingBalls ??
    scorecard?.current?.remainingBalls ??
    (target !== null ? Math.max(0, oversLimit * 6 - legalBalls) : null);

  const requiredRunRate = Number(
    snapshot?.requiredRunRate ??
      snapshot?.current?.requiredRunRate ??
      scorecard?.current?.requiredRunRate ??
      (requiredRuns !== null && requiredRuns > 0 && remainingBalls > 0
        ? (requiredRuns * 6) / remainingBalls
        : 0)
  );

  const matchStatus = String(match?.status || snapshot?.status || '').toLowerCase();
  const statusDisplay = getStatusDisplay(matchStatus);
  const winnerCode = String(match?.winner || snapshot?.winner || '').toUpperCase();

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

  const inn1Runs = Number(inn1?.runs ?? (currentInningsNum === 1 ? runs : 0));
  const inn1Wickets = Number(inn1?.wickets ?? (currentInningsNum === 1 ? wickets : 0));
  const inn1Overs = String(inn1?.overs ?? (currentInningsNum === 1 ? oversText : '0.0'));

  const inn2Started = currentInningsNum === 2 || hasInningsStarted(inn2);
  const inn2Runs = Number(inn2?.runs ?? (currentInningsNum === 2 ? runs : 0));
  const inn2Wickets = Number(inn2?.wickets ?? (currentInningsNum === 2 ? wickets : 0));
  const inn2Overs = String(inn2?.overs ?? (currentInningsNum === 2 ? oversText : '0.0'));

  const firstRowHighlighted =
    matchStatus === 'completed'
      ? winnerCode === firstTeam.code
      : currentInningsNum === 1;
  const secondRowHighlighted =
    matchStatus === 'completed'
      ? winnerCode === secondTeam.code
      : currentInningsNum === 2;

  const isCompleted = matchStatus === 'completed';
  const isBreak = matchStatus === 'innings_break';
  const resultText = match?.resultText || snapshot?.resultText || '';
  const projectedScore = legalBalls > 0 ? Math.round(runRate * oversLimit) : null;

  const winProbRaw = computeWinProbability({
    status: matchStatus,
    winner: winnerCode || null,
    currentInnings: currentInningsNum,
    battingTeamCode: battingTeam.code,
    bowlingTeamCode: bowlingTeam.code,
    runs,
    wickets,
    legalBalls,
    oversLimit,
    maxWickets,
    target
  });

  const firstIsBatting =
    String(winProbRaw?.battingTeam || '').toUpperCase() === firstTeam.code;
  const firstPct = winProbRaw
    ? firstIsBatting
      ? winProbRaw.battingPct
      : winProbRaw.bowlingPct
    : 50;
  const secondPct = winProbRaw ? 100 - firstPct : 50;

  const eventTag = lastBall?.eventTag || (lastBall?.isWicket ? 'WICKET' : null);
  const showEventChip =
    eventTag === 'WICKET' || eventTag === 'SIX' || eventTag === 'FOUR';

  const venue = match?.venue || snapshot?.venue || '';

  const srAnnouncement = lastBall
    ? `${battingTeam.name} ${runs} for ${wickets} in ${oversText} overs. Last ball: ${lastBall.bowler} to ${lastBall.striker}, ${lastBall.label}.`
    : `${battingTeam.name} ${runs} for ${wickets} in ${oversText} overs.`;

  const hasActiveCrease = Boolean(striker?.name || nonStriker?.name || bowler?.name);

  return (
    <section
      aria-label="Live match scoreboard"
      className="kb-panel overflow-hidden p-5 sm:p-6"
    >
      {/* Screen reader live score announcer */}
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {srAnnouncement}
      </div>

      {/* Top quiet row: single authoritative status + format/venue + reserved event chip slot */}
      <div className="flex items-center justify-between gap-3 mb-4 min-h-[24px]">
        <div className="flex items-center gap-2.5 min-w-0 text-xs kb-muted">
          <span
            className={`inline-flex items-center gap-1.5 text-[11px] font-bold tracking-[0.06em] uppercase whitespace-nowrap shrink-0 ${statusDisplay.cls}`}
          >
            {statusDisplay.dot && (
              <span className="relative flex h-1.5 w-1.5" aria-hidden="true">
                <span className="absolute inline-flex h-full w-full rounded-full bg-[#DC2626] dark:bg-[#E14A4A] opacity-75 animate-ping" />
                <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-[#DC2626] dark:bg-[#E14A4A]" />
              </span>
            )}
            {statusDisplay.label}
          </span>
          <span className="truncate">
            {match?.format || 'T6'}
            {venue ? ` · ${venue}` : ''}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {showEventChip && (
            <span
              key={lastBall?.seq ?? eventTag}
              className={`animate-row-in inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-bold tracking-wide leading-tight whitespace-nowrap ${
                eventTag === 'WICKET'
                  ? 'bg-[#DC2626] dark:bg-[#E14A4A] text-white'
                  : eventTag === 'SIX'
                    ? 'bg-[#5B4BC4] dark:bg-[#6E60D3] text-white'
                    : 'bg-[#0052CC] dark:bg-[#2F72E8] text-white'
              }`}
            >
              {eventTag === 'WICKET'
                ? `OUT · ${shortPlayerName(lastBall?.dismissedPlayer || lastBall?.striker)}`
                : eventTag === 'SIX'
                  ? `SIX · ${shortPlayerName(lastBall?.striker)}`
                  : `FOUR · ${shortPlayerName(lastBall?.striker)}`}
            </span>
          )}

          {onRefresh && !showEventChip && (
            <button
              type="button"
              onClick={onRefresh}
              aria-label="Sync scoreboard"
              className="sm:hidden flex h-6 w-6 items-center justify-center rounded-md text-[#64748B] hover:text-[#0F172A] hover:bg-[#F1F5F9] dark:text-[#8E9FB8] dark:hover:text-[#EEF2F6] dark:hover:bg-[#1A253B] transition-colors"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {/* Middle main matchup zone: spacious 2-row score display */}
      <div className="space-y-3.5">
        {/* Team 1 */}
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <span
              className={`inline-flex h-8 ${
                firstTeam.code.length > 3 ? 'min-w-[32px] px-1.5' : 'w-8'
              } items-center justify-center rounded-md text-[10px] font-bold tracking-tight text-white shrink-0`}
              style={{ backgroundColor: firstTeam.color }}
              aria-hidden="true"
            >
              {firstTeam.code}
            </span>
            <span
              className={`text-[16px] truncate leading-snug ${
                firstRowHighlighted
                  ? 'font-semibold text-[#0F172A] dark:text-[#EEF2F6]'
                  : 'font-medium kb-secondary'
              }`}
            >
              {firstTeam.name}
            </span>
          </div>

          <div
            key={currentInningsNum === 1 ? `i1-${inn1Runs}-${inn1Wickets}` : 'i1-done'}
            className={`tabular whitespace-nowrap rounded px-1 -mr-1 ${
              currentInningsNum === 1 && !isCompleted ? 'animate-cell-flash' : ''
            }`}
          >
            <span
              className={
                firstRowHighlighted
                  ? 'text-[28px] sm:text-[32px] font-bold tracking-tight text-[#0F172A] dark:text-[#EEF2F6] leading-none'
                  : 'text-[20px] font-semibold kb-muted leading-none'
              }
            >
              {inn1Runs}/{inn1Wickets}
            </span>
            <span className="ml-2 text-xs sm:text-[13px] font-medium kb-muted">
              ({inn1Overs} ov)
            </span>
          </div>
        </div>

        {/* Team 2 */}
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <span
              className={`inline-flex h-8 ${
                secondTeam.code.length > 3 ? 'min-w-[32px] px-1.5' : 'w-8'
              } items-center justify-center rounded-md text-[10px] font-bold tracking-tight text-white shrink-0`}
              style={{ backgroundColor: secondTeam.color }}
              aria-hidden="true"
            >
              {secondTeam.code}
            </span>
            <span
              className={`text-[16px] truncate leading-snug ${
                secondRowHighlighted && inn2Started
                  ? 'font-semibold text-[#0F172A] dark:text-[#EEF2F6]'
                  : 'font-medium kb-secondary'
              }`}
            >
              {secondTeam.name}
            </span>
          </div>

          {inn2Started ? (
            <div
              key={currentInningsNum === 2 ? `i2-${inn2Runs}-${inn2Wickets}` : 'i2-done'}
              className={`tabular whitespace-nowrap rounded px-1 -mr-1 ${
                currentInningsNum === 2 && !isCompleted ? 'animate-cell-flash' : ''
              }`}
            >
              <span
                className={
                  secondRowHighlighted
                    ? 'text-[28px] sm:text-[32px] font-bold tracking-tight text-[#0F172A] dark:text-[#EEF2F6] leading-none'
                    : 'text-[20px] font-semibold kb-muted leading-none'
                }
              >
                {inn2Runs}/{inn2Wickets}
              </span>
              <span className="ml-2 text-xs sm:text-[13px] font-medium kb-muted">
                ({inn2Overs} ov)
              </span>
            </div>
          ) : (
            <span className="text-sm italic kb-muted whitespace-nowrap">
              Yet to bat
            </span>
          )}
        </div>
      </div>

      {/* Situation / Equation row + compact Win Probability bar */}
      <div className="mt-4 flex flex-col md:flex-row md:items-center md:justify-between gap-3">
        <div className="text-sm leading-snug tabular min-w-0">
          {isCompleted ? (
            <p className="font-semibold text-[#0052CC] dark:text-[#5B9BFF]">
              {resultText || 'Match completed'}
            </p>
          ) : isBreak ? (
            <p>
              <span className="font-semibold text-[#B45309] dark:text-[#E9C46A]">
                Innings break
              </span>
              {target !== null ? (
                <span className="kb-muted">
                  {' '}· {secondTeam.code} need {target} runs in {oversLimit} ov
                </span>
              ) : null}
            </p>
          ) : currentInningsNum === 2 && target !== null ? (
            <p>
              <span className="font-semibold text-[#DC2626] dark:text-[#F87171]">
                {battingTeam.code} need {requiredRuns ?? 0} runs in {remainingBalls ?? 0} balls
              </span>
              <span className="kb-muted">
                {' '}· RRR {formatRate(requiredRunRate)}
              </span>
            </p>
          ) : (
            <p>
              <span className="font-semibold text-[#0F172A] dark:text-[#EEF2F6]">
                {battingTeam.code} batting
              </span>
              <span className="kb-muted">
                {projectedScore !== null ? ` · Projected ${projectedScore}` : ` · CRR ${formatRate(runRate)}`}
              </span>
            </p>
          )}
        </div>

        {winProbRaw && (
          <div className="w-full md:w-[220px] shrink-0 space-y-1.5">
            <div className="flex items-center justify-between text-[11px] leading-none tabular">
              <span className="font-semibold text-[#0F172A] dark:text-[#EEF2F6]">
                {firstTeam.code} {firstPct}%
              </span>
              <span className="text-[10px] font-medium uppercase tracking-wider kb-muted">
                Win Prob
              </span>
              <span className="font-semibold text-[#0F172A] dark:text-[#EEF2F6]">
                {secondTeam.code} {secondPct}%
              </span>
            </div>
            <div
              role="img"
              aria-label={`Win probability: ${firstTeam.code} ${firstPct} percent, ${secondTeam.code} ${secondPct} percent`}
              className="flex h-1.5 w-full overflow-hidden rounded-full bg-[#E2E8F0] dark:bg-[#233048]"
            >
              <div
                className="h-full transition-[width] duration-500 ease-out"
                style={{ width: `${firstPct}%`, backgroundColor: firstTeam.color }}
              />
              <div
                className="h-full transition-[width] duration-500 ease-out"
                style={{ width: `${secondPct}%`, backgroundColor: secondTeam.color }}
              />
            </div>
          </div>
        )}
      </div>

      {/* Hairline footer: This Over pills + Active batters & bowler */}
      <div className="pt-4 mt-4 border-t kb-divider flex flex-col lg:flex-row lg:items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2.5 flex-wrap">
          <span className="text-[11px] font-semibold uppercase tracking-[0.05em] kb-muted shrink-0">
            This Over
          </span>
          {Array.isArray(thisOverBalls) && thisOverBalls.length > 0 ? (
            <div className="flex items-center gap-1.5 flex-wrap">
              {thisOverBalls.map((ball, idx) => {
                const { text, cls } = getBallBadgeStyle(ball);
                return (
                  <span
                    key={ball.seq ?? `${idx}-${text}`}
                    title={ball.oversText ? `Over ${ball.oversText}` : ''}
                    className={`inline-flex h-6 ${
                      text.length > 2 ? 'min-w-[24px] px-1.5' : 'w-6'
                    } items-center justify-center rounded-full tabular text-[11px] font-bold leading-none ${cls}`}
                  >
                    {text}
                  </span>
                );
              })}
            </div>
          ) : (
            <span className="text-xs kb-muted">Waiting for first ball</span>
          )}
        </div>

        {(hasActiveCrease || partnership.balls > 0 || partnership.runs > 0) && (
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs kb-secondary tabular">
            {(partnership.balls > 0 || partnership.runs > 0) && (
              <span className="lg:hidden">
                P&apos;ship{' '}
                <strong className="font-semibold text-[#0F172A] dark:text-[#EEF2F6]">
                  {partnership.runs}({partnership.balls})
                </strong>
                {hasActiveCrease && (
                  <span className="ml-2 text-[#CBD5E1] dark:text-[#334566]" aria-hidden="true">
                    ·
                  </span>
                )}
              </span>
            )}

            {(striker?.name || nonStriker?.name) && (
              <span>
                {striker?.name && (
                  <span title={striker.name}>
                    <strong className="font-semibold text-[#0F172A] dark:text-[#EEF2F6]">
                      {shortPlayerName(striker.name)}*
                    </strong>{' '}
                    {striker.runs ?? 0}({striker.balls ?? 0})
                  </span>
                )}
                {striker?.name && nonStriker?.name ? ', ' : ''}
                {nonStriker?.name && (
                  <span title={nonStriker.name}>
                    {shortPlayerName(nonStriker.name)} {nonStriker.runs ?? 0}({nonStriker.balls ?? 0})
                  </span>
                )}
              </span>
            )}

            {bowler?.name && (
              <>
                {(striker?.name || nonStriker?.name) && (
                  <span className="text-[#CBD5E1] dark:text-[#334566]" aria-hidden="true">
                    ·
                  </span>
                )}
                <span title={bowler.name}>
                  <span className="font-medium text-[#0F172A] dark:text-[#EEF2F6]">
                    {shortPlayerName(bowler.name)}
                  </span>{' '}
                  {bowler.overs ?? '0.0'}-{bowler.maidens ?? 0}-{bowler.runsConceded ?? 0}-{bowler.wickets ?? 0}
                </span>
              </>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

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
        cls: 'text-[#B45309] dark:text-[#D4D4D4]',
        dot: false
      };
    case 'completed':
      return {
        label: 'COMPLETED',
        cls: 'text-[#1D4ED8] dark:text-white',
        dot: false
      };
    default:
      return {
        label: 'SCHEDULED',
        cls: 'text-gray-500 dark:text-gray-400',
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
    <section aria-label="Loading scoreboard" className="cb-card overflow-hidden">
      <div className="cb-section-bar px-4 py-2.5 flex items-center justify-between gap-3">
        <div className="h-3.5 w-56 rounded skeleton-shimmer" />
        <div className="h-3.5 w-16 rounded skeleton-shimmer" />
      </div>
      <div className="px-4 py-4 space-y-4">
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="h-7 w-9 rounded skeleton-shimmer" />
              <div className="h-5 w-32 rounded skeleton-shimmer" />
            </div>
            <div className="h-6 w-28 rounded skeleton-shimmer" />
          </div>
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="h-7 w-9 rounded skeleton-shimmer" />
              <div className="h-5 w-28 rounded skeleton-shimmer" />
            </div>
            <div className="h-6 w-24 rounded skeleton-shimmer" />
          </div>
        </div>
        <div className="h-4 w-72 max-w-full rounded skeleton-shimmer" />
        <div className="space-y-1.5 pt-1">
          <div className="flex justify-between">
            <div className="h-3 w-20 rounded skeleton-shimmer" />
            <div className="h-3 w-24 rounded skeleton-shimmer" />
          </div>
          <div className="h-1.5 w-full rounded-full skeleton-shimmer" />
        </div>
      </div>
      <div className="border-t cb-divider px-4 py-2.5 flex items-center justify-between gap-3">
        <div className="flex items-center gap-1.5">
          <div className="h-3 w-14 rounded skeleton-shimmer" />
          <div className="h-6 w-6 rounded-full skeleton-shimmer" />
          <div className="h-6 w-6 rounded-full skeleton-shimmer" />
          <div className="h-6 w-6 rounded-full skeleton-shimmer" />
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

  // Build stacked scorelines (always 1st innings on top, 2nd innings underneath).
  const inn1Runs = Number(inn1?.runs ?? (currentInningsNum === 1 ? runs : 0));
  const inn1Wickets = Number(inn1?.wickets ?? (currentInningsNum === 1 ? wickets : 0));
  const inn1Overs = String(inn1?.overs ?? (currentInningsNum === 1 ? oversText : '0.0'));

  const inn2Started =
    currentInningsNum === 2 || hasInningsStarted(inn2);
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
  const showEventBanner =
    eventTag === 'WICKET' || eventTag === 'SIX' || eventTag === 'FOUR';

  const title =
    match?.title ||
    match?.shortTitle ||
    snapshot?.shortTitle ||
    `${firstTeam.code} vs ${secondTeam.code}`;
  const venue = match?.venue || snapshot?.venue || '';

  const srAnnouncement = lastBall
    ? `${battingTeam.name} ${runs} for ${wickets} in ${oversText} overs. Last ball: ${lastBall.bowler} to ${lastBall.striker}, ${lastBall.label}.`
    : `${battingTeam.name} ${runs} for ${wickets} in ${oversText} overs.`;

  const hasActiveCrease = Boolean(striker?.name || nonStriker?.name || bowler?.name);

  return (
    <section aria-label="Live match scoreboard" className="w-full">
      {/* Screen reader live score announcer */}
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {srAnnouncement}
      </div>

      {/* Main Horizontal Score Row (ESPN x FotMob open editorial rhythm) */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pt-3.5 pb-2.5">
        {/* Left: Team Scores + Situation */}
        <div className="min-w-0 space-y-1.5">
          {/* Breadcrumb + Live Status */}
          <div className="flex flex-wrap items-center gap-2 text-xs text-gray-500 dark:text-neutral-400">
            <span className="font-medium text-gray-700 dark:text-neutral-300 truncate">
              {title}
            </span>
            {venue ? <span className="hidden sm:inline truncate">· {venue}</span> : null}
            <span
              className={`inline-flex items-center gap-1.5 text-[11px] font-bold tracking-wide uppercase whitespace-nowrap ${statusDisplay.cls}`}
            >
              {statusDisplay.dot && (
                <span className="relative flex h-1.5 w-1.5" aria-hidden="true">
                  <span className="absolute inline-flex h-full w-full rounded-full bg-[#DC2626] opacity-75 animate-ping" />
                  <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-[#DC2626]" />
                </span>
              )}
              {statusDisplay.label}
            </span>
            {onRefresh && (
              <button
                type="button"
                onClick={onRefresh}
                aria-label="Sync scoreboard"
                className="ml-auto rounded p-1 text-gray-500 hover:text-gray-800 dark:text-neutral-400 dark:hover:text-white transition-colors lg:hidden"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>

          {/* Scores — stacked on mobile, crisp side-by-side on desktop */}
          <div className="flex flex-col sm:flex-row sm:items-baseline sm:gap-5 gap-1.5">
            {/* 1st Innings */}
            <div className="flex items-center justify-between sm:justify-start gap-2.5">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className="inline-flex h-5 min-w-[34px] px-1.5 items-center justify-center rounded text-[10px] font-bold tracking-wide text-white shrink-0"
                  style={{ backgroundColor: firstTeam.color }}
                >
                  {firstTeam.code}
                </span>
                <span
                  className={`text-sm truncate ${
                    firstRowHighlighted
                      ? 'font-bold text-gray-900 dark:text-white'
                      : 'font-medium text-gray-600 dark:text-neutral-400'
                  }`}
                >
                  {firstTeam.name}
                </span>
                {!isCompleted && !isBreak && currentInningsNum === 1 && (
                  <span className="h-1.5 w-1.5 rounded-full bg-[#2563EB] dark:bg-white shrink-0" aria-label="Batting" />
                )}
              </div>
              <div
                key={currentInningsNum === 1 ? `i1-${inn1Runs}-${inn1Wickets}` : 'i1-done'}
                className={`tabular whitespace-nowrap rounded px-1 ${
                  currentInningsNum === 1 && !isCompleted ? 'animate-score-tick' : ''
                }`}
              >
                <span
                  className={
                    firstRowHighlighted
                      ? 'text-xl sm:text-2xl font-bold text-gray-900 dark:text-white'
                      : 'text-base sm:text-lg font-semibold text-gray-500 dark:text-neutral-400'
                  }
                >
                  {inn1Runs}/{inn1Wickets}
                </span>
                <span className="ml-1 text-xs text-gray-500 dark:text-neutral-500">
                  ({inn1Overs})
                </span>
              </div>
            </div>

            <span className="hidden sm:inline text-gray-300 dark:text-neutral-700" aria-hidden="true">|</span>

            {/* 2nd Innings */}
            <div className="flex items-center justify-between sm:justify-start gap-2.5">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className="inline-flex h-5 min-w-[34px] px-1.5 items-center justify-center rounded text-[10px] font-bold tracking-wide text-white shrink-0"
                  style={{ backgroundColor: secondTeam.color }}
                >
                  {secondTeam.code}
                </span>
                <span
                  className={`text-sm truncate ${
                    secondRowHighlighted && inn2Started
                      ? 'font-bold text-gray-900 dark:text-white'
                      : 'font-medium text-gray-600 dark:text-neutral-400'
                  }`}
                >
                  {secondTeam.name}
                </span>
                {!isCompleted && !isBreak && currentInningsNum === 2 && (
                  <span className="h-1.5 w-1.5 rounded-full bg-[#2563EB] dark:bg-white shrink-0" aria-label="Batting" />
                )}
              </div>
              {inn2Started ? (
                <div
                  key={currentInningsNum === 2 ? `i2-${inn2Runs}-${inn2Wickets}` : 'i2-done'}
                  className={`tabular whitespace-nowrap rounded px-1 ${
                    currentInningsNum === 2 && !isCompleted ? 'animate-score-tick' : ''
                  }`}
                >
                  <span
                    className={
                      secondRowHighlighted
                        ? 'text-xl sm:text-2xl font-bold text-gray-900 dark:text-white'
                        : 'text-base sm:text-lg font-semibold text-gray-500 dark:text-neutral-400'
                    }
                  >
                    {inn2Runs}/{inn2Wickets}
                  </span>
                  <span className="ml-1 text-xs text-gray-500 dark:text-neutral-500">
                    ({inn2Overs})
                  </span>
                </div>
              ) : (
                <span className="text-xs italic text-gray-400 dark:text-neutral-500">
                  Yet to bat
                </span>
              )}
            </div>
          </div>

          {/* Situation / Result + Inline Event Callout */}
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[13px] leading-snug tabular">
            {isCompleted ? (
              <span className="font-semibold text-[#1D4ED8] dark:text-white">
                {resultText || 'Match completed'}
              </span>
            ) : isBreak ? (
              <span className="font-semibold text-[#B45309] dark:text-neutral-200">
                Innings break
                {target !== null ? (
                  <span className="font-medium text-gray-600 dark:text-neutral-400">
                    {' '}· {secondTeam.code} need {target} in {oversLimit} ov
                  </span>
                ) : null}
              </span>
            ) : currentInningsNum === 2 && target !== null ? (
              <p>
                <span className="font-semibold text-[#B91C1C] dark:text-[#F87171]">
                  {battingTeam.code} need {requiredRuns ?? 0} in {remainingBalls ?? 0} balls
                </span>
                <span className="text-gray-500 dark:text-neutral-400">
                  {' '}· RRR {formatRate(requiredRunRate)} · CRR {formatRate(runRate)}
                </span>
              </p>
            ) : (
              <p>
                <span className="font-semibold text-[#1D4ED8] dark:text-white">
                  {battingTeam.code} batting
                </span>
                <span className="text-gray-500 dark:text-neutral-400">
                  {' '}· CRR {formatRate(runRate)}
                  {projectedScore !== null ? ` · Projected ${projectedScore}` : ''}
                </span>
              </p>
            )}

            {showEventBanner && (
              <span
                key={lastBall?.seq ?? eventTag}
                className={`animate-row-in inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-bold tracking-wide ${
                  eventTag === 'WICKET'
                    ? 'bg-[#DC2626] text-white'
                    : eventTag === 'SIX'
                      ? 'bg-[#6D28D9] text-white'
                      : 'bg-[#1D4ED8] text-white'
                }`}
              >
                {eventTag === 'WICKET'
                  ? `OUT · ${shortPlayerName(lastBall?.dismissedPlayer || lastBall?.striker)}`
                  : eventTag === 'SIX'
                    ? `SIX · ${shortPlayerName(lastBall?.striker)}`
                    : `FOUR · ${shortPlayerName(lastBall?.striker)}`}
              </span>
            )}
          </div>
        </div>

        {/* Right: Sleek Compact Win Probability Meter */}
        {winProbRaw && (
          <div className="w-full md:w-[220px] shrink-0 space-y-1.5">
            <div className="flex items-center justify-between text-[11px] leading-none tabular">
              <span className="font-semibold text-gray-700 dark:text-neutral-200">
                {firstTeam.code} {firstPct}%
              </span>
              <span className="text-[10px] font-medium uppercase tracking-wider text-gray-400 dark:text-neutral-500">
                Win Prob
              </span>
              <span className="font-semibold text-gray-700 dark:text-neutral-200">
                {secondTeam.code} {secondPct}%
              </span>
            </div>
            <div
              role="img"
              aria-label={`Win probability: ${firstTeam.code} ${firstPct} percent, ${secondTeam.code} ${secondPct} percent`}
              className="flex h-1.5 w-full overflow-hidden rounded-full bg-gray-200 dark:bg-[#2E2E2E]"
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

      {/* Subtle Single-Line Over & Crease Strip */}
      <div className="py-2 border-t cb-divider flex flex-col lg:flex-row lg:items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-[11px] font-semibold uppercase tracking-wide text-gray-500 dark:text-neutral-400 shrink-0">
            This Over
          </span>
          {Array.isArray(thisOverBalls) && thisOverBalls.length > 0 ? (
            <div className="flex items-center gap-1.5 flex-wrap">
              {thisOverBalls.map((ball, idx) => {
                const { text, cls } = getBallBadgeStyle(ball);
                return (
                  <span
                    key={ball.seq ?? `${idx}-${text}`}
                    title={`${ball.oversText || ''}`}
                    className={`inline-flex h-5 min-w-[20px] px-1 items-center justify-center rounded-full tabular text-[10px] font-bold leading-none ${cls}`}
                  >
                    {text}
                  </span>
                );
              })}
            </div>
          ) : (
            <span className="text-xs text-gray-400 dark:text-neutral-500">
              Waiting for first ball
            </span>
          )}
        </div>

        {(hasActiveCrease || partnership.balls > 0 || partnership.runs > 0) && (
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-gray-600 dark:text-neutral-400 tabular">
            <span>
              P&apos;ship{' '}
              <strong className="font-semibold text-gray-900 dark:text-neutral-100">
                {partnership.runs}({partnership.balls})
              </strong>
            </span>
            {(striker?.name || nonStriker?.name) && (
              <>
                <span className="text-gray-300 dark:text-neutral-700" aria-hidden="true">·</span>
                <span>
                  {striker?.name && (
                    <span title={striker.name}>
                      <strong className="font-semibold text-gray-900 dark:text-neutral-100">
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
              </>
            )}
            {bowler?.name && (
              <>
                <span className="text-gray-300 dark:text-neutral-700" aria-hidden="true">·</span>
                <span title={bowler.name}>
                  <span className="text-gray-800 dark:text-neutral-200 font-medium">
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

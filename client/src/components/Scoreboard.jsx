import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, RefreshCw, Share2, Trophy } from 'lucide-react';
import TeamFlag from './TeamFlag.jsx';
import PitchAnimation from './PitchAnimation.jsx';
import {
  computeBatterVsBowler,
  computeCurrentPartnership,
  computePlayerOfTheMatch,
  computeWinProbability,
  getBallBadgeStyle,
  getTeamCelebrationColors,
  getTeamColor,
  isOnHatTrick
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

function formatStrikeRate(player) {
  if (!player) return '0.00';
  const sr = Number(player.strikeRate);
  if (Number.isFinite(sr) && sr > 0) return sr.toFixed(2);
  const runs = Number(player.runs || 0);
  const balls = Number(player.balls || 0);
  return balls > 0 ? ((runs * 100) / balls).toFixed(2) : '0.00';
}

function formatEconomy(bowler) {
  if (!bowler) return '0.00';
  const econ = Number(bowler.economy);
  if (Number.isFinite(econ) && econ > 0) return econ.toFixed(2);
  const runs = Number(bowler.runsConceded || 0);
  const lb = Number(bowler.legalBalls);
  if (Number.isFinite(lb) && lb > 0) return ((runs * 6) / lb).toFixed(2);
  if (bowler.overs) {
    const [ov, b] = String(bowler.overs).split('.').map(Number);
    const totalBalls = (Number.isFinite(ov) ? ov : 0) * 6 + (Number.isFinite(b) ? b : 0);
    if (totalBalls > 0) return ((runs * 6) / totalBalls).toFixed(2);
  }
  return '0.00';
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
        cls: 'text-[#0052CC] dark:text-[#F5F5F5]',
        dot: false
      };
    default:
      return {
        label: 'IDLE',
        cls: 'text-[#64748B] dark:text-[#9E9E9E]',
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
  onRefresh,
  onShareScore
}) {
  const [copied, setCopied] = useState(false);
  const copyTimerRef = useRef(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const nextTransitionAt = match?.nextTransitionAt ?? snapshot?.nextTransitionAt ?? null;

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) {
        clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!nextTransitionAt) return undefined;
    const targetMs =
      typeof nextTransitionAt === 'number'
        ? nextTransitionAt
        : new Date(nextTransitionAt).getTime();
    if (!Number.isFinite(targetMs) || targetMs <= Date.now()) {
      setNowMs(Date.now());
      return undefined;
    }
    setNowMs(Date.now());
    const timer = setInterval(() => {
      const current = Date.now();
      setNowMs(current);
      if (current >= targetMs) {
        clearInterval(timer);
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [nextTransitionAt]);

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

  const hatTrickBowler = useMemo(
    () => isOnHatTrick(balls, match),
    [balls, match]
  );

  const potm = useMemo(
    () => (scorecard || snapshot ? computePlayerOfTheMatch(scorecard, snapshot) : null),
    [scorecard, snapshot]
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

  const matchup = computeBatterVsBowler(balls, striker?.name, bowler?.name, match);
  const hasH2H = Boolean(matchup && matchup.balls > 0);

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

  const winnerTeam =
    winnerCode && winnerCode === firstTeam.code
      ? firstTeam
      : winnerCode && winnerCode === secondTeam.code
        ? secondTeam
        : null;

  const celebrationPalette = winnerTeam ? getTeamCelebrationColors(winnerTeam.code) : null;
  const celebrationAccent = celebrationPalette
    ? celebrationPalette[0] === '#111827'
      ? '#64748B'
      : celebrationPalette[0]
    : '#0052CC';

  const nextTransitionMs = nextTransitionAt
    ? typeof nextTransitionAt === 'number'
      ? nextTransitionAt
      : new Date(nextTransitionAt).getTime()
    : NaN;
  const countdownSeconds =
    Number.isFinite(nextTransitionMs) && nextTransitionMs > nowMs
      ? Math.max(0, Math.ceil((nextTransitionMs - nowMs) / 1000))
      : 0;

  const showHatTrickChip = !isCompleted && !isBreak && Boolean(hatTrickBowler);

  const scoreSummaryText = (() => {
    const formatLabel = match?.format || 'T6';
    const inn1Part = `${firstTeam.code} ${inn1Runs}/${inn1Wickets} (${inn1Overs})`;
    const inn2Part = inn2Started
      ? `${secondTeam.code} ${inn2Runs}/${inn2Wickets} (${inn2Overs})`
      : `${secondTeam.code} yet to bat`;
    let statusPart = `CRR ${formatRate(runRate)}`;
    if (isCompleted) {
      statusPart = resultText || 'Match completed';
    } else if (isBreak) {
      statusPart =
        target !== null
          ? `Innings break · ${secondTeam.code} need ${target}`
          : 'Innings break';
    } else if (currentInningsNum === 2 && target !== null) {
      statusPart = `${battingTeam.code} need ${requiredRuns ?? 0} off ${remainingBalls ?? 0}b`;
    }
    return `Krikbuzz Live · ${formatLabel}: ${inn1Part} vs ${inn2Part} · ${statusPart}`;
  })();

  const handleShareClick = () => {
    if (typeof onShareScore === 'function') {
      onShareScore(scoreSummaryText);
    } else if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(scoreSummaryText).catch(() => {});
    }
    setCopied(true);
    if (copyTimerRef.current) {
      clearTimeout(copyTimerRef.current);
    }
    copyTimerRef.current = setTimeout(() => {
      setCopied(false);
    }, 2000);
  };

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
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 mb-4 min-h-[24px]">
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

        <div className="flex items-center gap-1.5 shrink-0 flex-wrap justify-end">
          {showHatTrickChip && (
            <span
              role="status"
              className="inline-flex items-center gap-1 rounded-md border border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C] dark:border-[#7F1D1D] dark:bg-[#2A1417] dark:text-[#FCA5A5] px-2 py-0.5 text-[11px] font-bold tracking-wide leading-tight whitespace-nowrap"
            >
              <span
                className="h-1.5 w-1.5 rounded-full bg-[#DC2626] dark:bg-[#F87171] animate-pulse"
                aria-hidden="true"
              />
              Hat-trick ball · {shortPlayerName(hatTrickBowler)}
            </span>
          )}

          {showEventChip && (
            <span
              key={lastBall?.seq ?? eventTag}
              className={`animate-row-in inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-bold tracking-wide leading-tight whitespace-nowrap ${
                eventTag === 'WICKET'
                  ? 'bg-[#DC2626] dark:bg-[#E14A4A] text-white'
                  : eventTag === 'SIX'
                    ? 'bg-[#5B4BC4] dark:bg-[#6E60D3] text-white'
                    : 'bg-[#0052CC] dark:bg-[#F5F5F5] text-white dark:text-[#111111]'
              }`}
            >
              {eventTag === 'WICKET'
                ? `OUT · ${shortPlayerName(lastBall?.dismissedPlayer || lastBall?.striker)}`
                : eventTag === 'SIX'
                  ? `SIX · ${shortPlayerName(lastBall?.striker)}`
                  : `FOUR · ${shortPlayerName(lastBall?.striker)}`}
            </span>
          )}

          <button
            type="button"
            onClick={handleShareClick}
            aria-label="Copy live score"
            title={copied ? 'Score copied' : 'Copy live score'}
            className="flex h-6 w-6 items-center justify-center rounded-md text-[#64748B] hover:text-[#0F172A] hover:bg-[#F1F5F9] dark:text-[#9E9E9E] dark:hover:text-[#FFFFFF] dark:hover:bg-[#262626] transition-colors"
          >
            {copied ? (
              <Check className="h-3.5 w-3.5 text-[#0F766E] dark:text-[#5FD3A8]" aria-hidden="true" />
            ) : (
              <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
            )}
          </button>

          {onRefresh && !showEventChip && (
            <button
              type="button"
              onClick={onRefresh}
              aria-label="Sync scoreboard"
              className="sm:hidden flex h-6 w-6 items-center justify-center rounded-md text-[#64748B] hover:text-[#0F172A] hover:bg-[#F1F5F9] dark:text-[#9E9E9E] dark:hover:text-[#FFFFFF] dark:hover:bg-[#262626] transition-colors"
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
            <TeamFlag
              code={firstTeam.code}
              name={firstTeam.name}
              color={firstTeam.color}
              size="md"
            />
            <span
              className={`text-[16px] truncate leading-snug ${
                firstRowHighlighted
                  ? 'font-semibold text-[#0F172A] dark:text-[#F5F5F5]'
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
              className={`inline-block origin-right ${
                currentInningsNum === 1 && !isCompleted ? 'animate-score-bump ' : ''
              }${
                firstRowHighlighted
                  ? 'text-[28px] sm:text-[32px] font-bold tracking-tight text-[#0F172A] dark:text-[#F5F5F5] leading-none'
                  : 'text-[20px] font-semibold kb-muted leading-none'
              }`}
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
            <TeamFlag
              code={secondTeam.code}
              name={secondTeam.name}
              color={secondTeam.color}
              size="md"
            />
            <span
              className={`text-[16px] truncate leading-snug ${
                secondRowHighlighted && inn2Started
                  ? 'font-semibold text-[#0F172A] dark:text-[#F5F5F5]'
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
                className={`inline-block origin-right ${
                  currentInningsNum === 2 && !isCompleted ? 'animate-score-bump ' : ''
                }${
                  secondRowHighlighted
                    ? 'text-[28px] sm:text-[32px] font-bold tracking-tight text-[#0F172A] dark:text-[#F5F5F5] leading-none'
                    : 'text-[20px] font-semibold kb-muted leading-none'
                }`}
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

      {/* Winner Celebration Strip (completed matches) */}
      {isCompleted && (
        <div
          className="mt-4 rounded-lg border px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 bg-[#F8FAFC] dark:bg-[#1F1F1F] border-[#E2E8F0] dark:border-[#2E2E2E]"
          style={{
            borderLeftWidth: '3px',
            borderLeftColor: celebrationAccent,
            backgroundImage: `linear-gradient(90deg, ${celebrationAccent}14 0%, transparent 65%)`
          }}
        >
          <div className="flex items-center gap-3 min-w-0">
            {winnerTeam ? (
              <TeamFlag
                code={winnerTeam.code}
                name={winnerTeam.name}
                color={winnerTeam.color}
                size="lg"
              />
            ) : (
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-[#EEF4FF] text-[#0052CC] dark:bg-[#262626] dark:text-[#F5F5F5]">
                <Trophy className="h-4 w-4" aria-hidden="true" />
              </span>
            )}
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 min-w-0">
                {winnerTeam && (
                  <Trophy
                    className="h-3.5 w-3.5 shrink-0 text-[#B45309] dark:text-[#E9C46A]"
                    aria-hidden="true"
                  />
                )}
                <p className="text-sm font-bold text-[#0F172A] dark:text-[#F5F5F5] leading-snug truncate">
                  {resultText || 'Match completed'}
                </p>
              </div>
              {potm && (
                <div className="mt-0.5 flex items-center gap-1.5 text-xs kb-secondary tabular flex-wrap">
                  <span className="font-semibold text-[#0052CC] dark:text-[#F5F5F5]">
                    POTM:
                  </span>
                  {potm.team && (
                    <TeamFlag
                      code={potm.team}
                      color={getTeamColor(potm.team, match)}
                      size="xs"
                    />
                  )}
                  <span className="font-medium text-[#0F172A] dark:text-[#F5F5F5]">
                    {potm.name}
                  </span>
                  {potm.summary && (
                    <span className="kb-muted">· {potm.summary}</span>
                  )}
                </div>
              )}
            </div>
          </div>

          {countdownSeconds > 0 && (
            <span className="inline-flex items-center self-start sm:self-center rounded-md border border-[#E2E8F0] dark:border-[#2E2E2E] bg-white dark:bg-[#1A1A1A] px-2.5 py-1 text-[11px] font-semibold tabular kb-secondary whitespace-nowrap shrink-0">
              Next match in {countdownSeconds}s
            </span>
          )}
        </div>
      )}

      {/* Situation / Equation row + compact Win Probability bar */}
      <div
        className={`${
          isCompleted ? 'mt-3' : 'mt-4'
        } flex flex-col md:flex-row md:items-center md:justify-between gap-3`}
      >
        <div className="text-sm leading-snug tabular min-w-0">
          {isCompleted ? (
            <p className="text-xs font-medium kb-muted">
              {winProbRaw?.label || 'Final result'}
            </p>
          ) : isBreak ? (
            <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span>
                <span className="font-semibold text-[#B45309] dark:text-[#E9C46A]">
                  Innings break
                </span>
                {target !== null ? (
                  <span className="kb-muted">
                    {' '}· {secondTeam.code} need {target} runs in {oversLimit} ov
                  </span>
                ) : null}
              </span>
              {countdownSeconds > 0 && (
                <span className="inline-flex items-center rounded border border-[#F5D08A] bg-[#FEF3C7] text-[#92400E] dark:border-[#3A3A3A] dark:bg-[#262626] dark:text-[#E9C46A] px-1.5 py-0.5 text-[11px] font-semibold tabular leading-none whitespace-nowrap">
                  2nd innings in {countdownSeconds}s
                </span>
              )}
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
              <span className="font-semibold text-[#0F172A] dark:text-[#F5F5F5]">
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
              <span className="font-semibold text-[#0F172A] dark:text-[#F5F5F5]">
                {firstTeam.code} {firstPct}%
              </span>
              <span className="text-[10px] font-medium uppercase tracking-wider kb-muted">
                Win Prob
              </span>
              <span className="font-semibold text-[#0F172A] dark:text-[#F5F5F5]">
                {secondTeam.code} {secondPct}%
              </span>
            </div>
            <div
              role="img"
              aria-label={`Win probability: ${firstTeam.code} ${firstPct} percent, ${secondTeam.code} ${secondPct} percent`}
              className="flex h-1.5 w-full overflow-hidden rounded-full bg-[#E2E8F0] dark:bg-[#2E2E2E]"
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

      {/* Live ball-and-bat delivery pitch animation */}
      <PitchAnimation
        lastBall={lastBall}
        battingColor={battingTeam.color}
        bowlingColor={bowlingTeam.color}
        matchStatus={matchStatus}
      />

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
          <div className="flex flex-col lg:items-end gap-1 min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs kb-secondary tabular">
              {(partnership.balls > 0 || partnership.runs > 0) && (
                <span className="lg:hidden">
                  P&apos;ship{' '}
                  <strong className="font-semibold text-[#0F172A] dark:text-[#F5F5F5]">
                    {partnership.runs}({partnership.balls})
                  </strong>
                  {hasActiveCrease && (
                    <span className="ml-2 text-[#CBD5E1] dark:text-[#4A4A4A]" aria-hidden="true">
                      ·
                    </span>
                  )}
                </span>
              )}

              {(striker?.name || nonStriker?.name) && (
                <span>
                  {striker?.name && (
                    <span title={`${striker.name} · SR ${formatStrikeRate(striker)}`}>
                      <strong className="font-semibold text-[#0F172A] dark:text-[#F5F5F5]">
                        {shortPlayerName(striker.name)}*
                      </strong>{' '}
                      {striker.runs ?? 0}({striker.balls ?? 0})
                    </span>
                  )}
                  {striker?.name && nonStriker?.name ? ', ' : ''}
                  {nonStriker?.name && (
                    <span title={`${nonStriker.name} · SR ${formatStrikeRate(nonStriker)}`}>
                      {shortPlayerName(nonStriker.name)} {nonStriker.runs ?? 0}({nonStriker.balls ?? 0})
                    </span>
                  )}
                </span>
              )}

              {bowler?.name && (
                <>
                  {(striker?.name || nonStriker?.name) && (
                    <span className="text-[#CBD5E1] dark:text-[#4A4A4A]" aria-hidden="true">
                      ·
                    </span>
                  )}
                  <span title={`${bowler.name} · Econ ${formatEconomy(bowler)}`}>
                    <span className="font-medium text-[#0F172A] dark:text-[#F5F5F5]">
                      {shortPlayerName(bowler.name)}
                    </span>{' '}
                    {bowler.overs ?? '0.0'}-{bowler.maidens ?? 0}-{bowler.runsConceded ?? 0}-{bowler.wickets ?? 0}
                  </span>
                </>
              )}
            </div>

            {hasH2H && (
              <div
                className="flex flex-wrap items-center lg:justify-end gap-x-1 text-[11px] leading-snug kb-muted tabular"
                title={`${shortPlayerName(matchup.striker)} vs ${shortPlayerName(matchup.bowler)} in this match`}
              >
                <span className="text-[10px] font-semibold uppercase tracking-[0.06em]">
                  H2H
                </span>
                <strong className="font-semibold text-[#0F172A] dark:text-[#F5F5F5]">
                  {matchup.runs}({matchup.balls})
                </strong>
                <span>
                  (SR {Math.round(matchup.strikeRate)}
                  {matchup.fours > 0 && (
                    <>
                      {' · '}
                      <span className="font-medium text-[#0052CC] dark:text-[#F5F5F5]">
                        {matchup.fours}×4
                      </span>
                    </>
                  )}
                  {matchup.sixes > 0 && (
                    <>
                      {' · '}
                      <span className="font-medium text-[#5B4BC4] dark:text-[#A598F2]">
                        {matchup.sixes}×6
                      </span>
                    </>
                  )}
                  {matchup.dismissals > 0 && (
                    <>
                      {' · '}
                      <span className="font-semibold text-[#DC2626] dark:text-[#F87171]">
                        {matchup.dismissals}W
                      </span>
                    </>
                  )}
                  )
                </span>
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

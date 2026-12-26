import React, { useMemo, useRef } from 'react';
import {
  BarChart3,
  ClipboardList,
  MessageSquareText,
  RefreshCw,
  Users,
  WifiOff
} from 'lucide-react';
import { computeCurrentPartnership, getTeamColor } from '../lib/cricketStats.js';
import TeamFlag from './TeamFlag.jsx';

const VIEW_ITEMS = [
  { id: 'live', label: 'Commentary', Icon: MessageSquareText },
  { id: 'scorecard', label: 'Scorecard', Icon: ClipboardList },
  { id: 'graphs', label: 'Match Graphs', Icon: BarChart3 },
  { id: 'squads', label: 'Squads', Icon: Users }
];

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
        dotClass: 'bg-[#DC2626] dark:bg-[#E14A4A]',
        textClass: 'text-[#DC2626] dark:text-[#F87171]',
        pulse: true
      };
    case 'innings_break':
      return {
        label: 'BREAK',
        dotClass: 'bg-[#D97706] dark:bg-[#E9C46A]',
        textClass: 'text-[#B45309] dark:text-[#E9C46A]',
        pulse: false
      };
    case 'completed':
      return {
        label: 'DONE',
        dotClass: 'bg-[#94A3B8] dark:bg-[#64748B]',
        textClass: 'text-[#64748B] dark:text-[#9E9E9E]',
        pulse: false
      };
    default:
      return {
        label: 'IDLE',
        dotClass: 'bg-[#94A3B8] dark:bg-[#64748B]',
        textClass: 'text-[#64748B] dark:text-[#9E9E9E]',
        pulse: false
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

function extractExtrasTotal(inn) {
  if (!inn) return 0;
  const ex = inn.extras;
  if (typeof ex === 'number' && Number.isFinite(ex)) return ex;
  if (ex && typeof ex === 'object') {
    const wd = Number(ex.wide || 0);
    const nb = Number(ex.noball || 0);
    const b = Number(ex.bye || 0);
    const lb = Number(ex.legbye || 0);
    return Number(ex.total ?? wd + nb + b + lb);
  }
  return Number(inn.extrasTotal || 0);
}

function formatRate(value) {
  const num = Number(value);
  return Number.isFinite(num) ? num.toFixed(2) : '0.00';
}

function getStreamStatusMeta(wsStatus) {
  switch (String(wsStatus || '').toLowerCase()) {
    case 'live':
      return {
        label: 'Live',
        dotClass: 'bg-emerald-500 dark:bg-emerald-400',
        textClass: 'text-emerald-700 dark:text-emerald-400',
        pulse: false
      };
    case 'replaying':
      return {
        label: 'Syncing…',
        dotClass: 'bg-amber-500 dark:bg-amber-400',
        textClass: 'text-amber-700 dark:text-amber-400',
        pulse: true
      };
    case 'connecting':
      return {
        label: 'Syncing…',
        dotClass: 'bg-amber-500 dark:bg-amber-400',
        textClass: 'text-amber-700 dark:text-amber-400',
        pulse: true
      };
    case 'reconnecting':
      return {
        label: 'Reconnecting…',
        dotClass: 'bg-amber-500 dark:bg-amber-400',
        textClass: 'text-amber-700 dark:text-amber-400',
        pulse: true
      };
    case 'offline':
    default:
      return {
        label: 'Offline',
        dotClass: 'bg-slate-400 dark:bg-slate-500',
        textClass: 'text-[#64748B] dark:text-[#9E9E9E]',
        pulse: false
      };
  }
}

export default function SidebarNav({
  matches = [],
  activeMatchId,
  onSelectMatch,
  activeTab = 'live',
  onSelectTab,
  snapshot,
  scorecard,
  match,
  balls = [],
  wsStatus = 'live',
  lastSeq = 0,
  lastLatencyMs = null,
  replayCount = 0,
  disconnectCountdown = 0,
  onSimulateDisconnect
}) {
  const viewRefs = useRef([]);

  const currentInningsNum = Number(
    snapshot?.current?.innings ??
      snapshot?.currentInnings ??
      snapshot?.innings ??
      scorecard?.currentInnings ??
      scorecard?.current?.innings ??
      match?.currentInnings ??
      1
  );

  const partnership = useMemo(
    () => computeCurrentPartnership(balls, currentInningsNum, match),
    [balls, currentInningsNum, match]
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
    (currentInningsNum === 2 ? inn2 || inn1 : inn1) ??
    scorecard?.current ??
    snapshot?.current ??
    scorecard ??
    snapshot ??
    null;

  const runs = Number(
    snapshot?.runs ??
      snapshot?.current?.runs ??
      scorecard?.current?.runs ??
      activeInningsObj?.runs ??
      0
  );
  const legalBalls = Number(
    snapshot?.legalBalls ??
      snapshot?.current?.legalBalls ??
      scorecard?.current?.legalBalls ??
      activeInningsObj?.legalBalls ??
      0
  );
  const runRate = Number(
    snapshot?.runRate ??
      snapshot?.current?.runRate ??
      scorecard?.current?.runRate ??
      activeInningsObj?.runRate ??
      0
  );
  const oversLimit = Number(match?.oversLimit ?? snapshot?.oversLimit ?? 6);
  const matchStatus = String(match?.status || snapshot?.status || '').toLowerCase();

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

  const projectedScore = legalBalls > 0 ? Math.round(runRate * oversLimit) : null;
  const isChase = currentInningsNum === 2 && target !== null && matchStatus !== 'completed';
  const showTargetCompleted = currentInningsNum === 2 && target !== null && matchStatus === 'completed';

  const extrasTotal = useMemo(() => {
    const candidate =
      (currentInningsNum === 2 ? inn2 : inn1) ??
      scorecard?.current ??
      activeInningsObj;
    const fromCandidate = extractExtrasTotal(candidate);
    if (fromCandidate > 0 || !Array.isArray(balls) || balls.length === 0) {
      return fromCandidate;
    }
    const activeCycle = Number(match?.currentCycle || 0);
    return balls
      .filter(
        (b) =>
          Number(b?.innings || 1) === currentInningsNum &&
          (!activeCycle || !b?.cycle || Number(b.cycle) === activeCycle)
      )
      .reduce((acc, b) => acc + Number(b?.extras || 0), 0);
  }, [activeInningsObj, balls, currentInningsNum, inn1, inn2, match?.currentCycle, scorecard?.current]);

  const streamMeta = getStreamStatusMeta(wsStatus);
  const isOffline = String(wsStatus || '').toLowerCase() === 'offline';
  const isSimulating = Number(disconnectCountdown || 0) > 0;
  const formattedLatency =
    lastLatencyMs != null && Number.isFinite(Number(lastLatencyMs))
      ? `${Math.round(Number(lastLatencyMs))}ms`
      : '—';

  const handleViewKeyDown = (event, index) => {
    const total = VIEW_ITEMS.length;
    let nextIndex = -1;
    if (event.key === 'ArrowDown') nextIndex = (index + 1) % total;
    else if (event.key === 'ArrowUp') nextIndex = (index - 1 + total) % total;
    else if (event.key === 'Home') nextIndex = 0;
    else if (event.key === 'End') nextIndex = total - 1;
    if (nextIndex >= 0) {
      event.preventDefault();
      const targetItem = VIEW_ITEMS[nextIndex];
      onSelectTab?.(targetItem.id);
      viewRefs.current[nextIndex]?.focus();
    }
  };

  return (
    <aside
      aria-label="Match centre navigation"
      className="w-[232px] xl:w-[248px] shrink-0 space-y-6"
    >
      {/* Section 1: MATCHES */}
      {Array.isArray(matches) && matches.length > 0 && (
        <section aria-label="Matches">
          <h2 className="px-2 mb-2 text-[11px] font-semibold uppercase tracking-[0.06em] kb-muted">
            Matches
          </h2>
          <div className="space-y-1.5">
            {matches.map((item) => {
              const id = item.id || item.matchId;
              const isActive = id === activeMatchId;
              const sc = item?.scorecard || {};
              const mInn1 =
                sc.innings1 || (Array.isArray(sc.innings) ? sc.innings[0] : null);
              const mInn2 =
                sc.innings2 || (Array.isArray(sc.innings) ? sc.innings[1] : null);
              const hasActivity =
                Number(item?.lastSeq || 0) > 0 ||
                hasInningsActivity(mInn1) ||
                hasInningsActivity(mInn2);
              const effectiveStatus =
                item.status === 'live' && !item.simulatorEnabled && !hasActivity
                  ? 'ready'
                  : item.status;
              const status = getStatusMeta(effectiveStatus);

              const teamACode = resolveTeamCode(item?.teamA, 'TMA');
              const teamBCode = resolveTeamCode(item?.teamB, 'TMB');
              const battingFirstIsB = item?.battingFirst === 'B';
              const firstCode = resolveTeamCode(
                mInn1?.battingTeam,
                battingFirstIsB ? teamBCode : teamACode
              );
              const secondCode = resolveTeamCode(
                mInn2?.battingTeam,
                firstCode === teamACode ? teamBCode : teamACode
              );
              const showInn1 = hasActivity && mInn1;
              const showInn2 =
                mInn2 &&
                (hasInningsActivity(mInn2) ||
                  Number(sc.currentInnings || item?.currentInnings || 1) === 2);

              const firstColor = getTeamColor(firstCode, item);
              const secondColor = getTeamColor(secondCode, item);
              const curInn = Number(sc.currentInnings || item?.currentInnings || 1);
              const formatLabel = item?.format || 'T6';

              return (
                <button
                  key={id}
                  type="button"
                  aria-pressed={isActive}
                  onClick={() => onSelectMatch?.(id)}
                  className={`w-full text-left rounded-lg px-3 py-2.5 transition-colors border ${
                    isActive
                      ? 'bg-white dark:bg-[#1A1A1A] border-[#E2E8F0] dark:border-[#2E2E2E] shadow-[0_1px_2px_rgba(15,23,42,0.04)] dark:shadow-none'
                      : 'bg-transparent border-transparent hover:bg-white/75 dark:hover:bg-[#1F1F1F] hover:border-[#E2E8F0]/70 dark:hover:border-[#303030]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <span className="text-[10px] font-medium uppercase tracking-wide kb-muted">
                      {formatLabel}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 text-[10px] font-bold tracking-wider uppercase ${status.textClass}`}
                    >
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${status.dotClass} ${
                          status.pulse ? 'animate-pulse' : ''
                        }`}
                        aria-hidden="true"
                      />
                      {status.label}
                    </span>
                  </div>

                  <div className="space-y-1 text-xs tabular">
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5 min-w-0">
                        <TeamFlag code={firstCode} color={firstColor} size="xs" />
                        <span
                          className={`truncate ${
                            isActive || curInn === 1
                              ? 'font-semibold text-[#0F172A] dark:text-[#F5F5F5]'
                              : 'font-medium kb-secondary'
                          }`}
                        >
                          {firstCode}
                        </span>
                      </span>
                      <span
                        className={
                          showInn1
                            ? curInn === 1 && effectiveStatus === 'live'
                              ? 'font-bold text-[#0F172A] dark:text-[#F5F5F5]'
                              : 'font-semibold kb-secondary'
                            : 'kb-muted'
                        }
                      >
                        {showInn1
                          ? `${Number(mInn1.runs ?? 0)}/${Number(mInn1.wickets ?? 0)}`
                          : '—'}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5 min-w-0">
                        <TeamFlag code={secondCode} color={secondColor} size="xs" />
                        <span
                          className={`truncate ${
                            isActive && showInn2
                              ? 'font-semibold text-[#0F172A] dark:text-[#F5F5F5]'
                              : 'font-medium kb-secondary'
                          }`}
                        >
                          {secondCode}
                        </span>
                      </span>
                      <span
                        className={
                          showInn2
                            ? curInn === 2 && effectiveStatus === 'live'
                              ? 'font-bold text-[#0F172A] dark:text-[#F5F5F5]'
                              : 'font-semibold kb-secondary'
                            : 'kb-muted'
                        }
                      >
                        {showInn2
                          ? `${Number(mInn2.runs ?? 0)}/${Number(mInn2.wickets ?? 0)}`
                          : '—'}
                      </span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Section 2: VIEWS */}
      <section aria-labelledby="sidebar-views-heading">
        <h2
          id="sidebar-views-heading"
          className="px-2 mb-2 text-[11px] font-semibold uppercase tracking-[0.06em] kb-muted"
        >
          Views
        </h2>
        <div
          role="tablist"
          aria-orientation="vertical"
          aria-label="Match views"
          className="space-y-0.5"
        >
          {VIEW_ITEMS.map(({ id, label, Icon }, idx) => {
            const isActive = activeTab === id;
            return (
              <button
                key={id}
                ref={(el) => {
                  viewRefs.current[idx] = el;
                }}
                type="button"
                role="tab"
                aria-selected={isActive}
                tabIndex={isActive ? 0 : -1}
                onClick={() => onSelectTab?.(id)}
                onKeyDown={(e) => handleViewKeyDown(e, idx)}
                className={`w-full flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] transition-colors text-left ${
                  isActive
                    ? 'bg-[#EFF4FC] text-[#0052CC] dark:bg-[#262626] dark:text-[#F5F5F5] font-semibold'
                    : 'text-[#475569] dark:text-[#C2C2C2] hover:bg-white/80 dark:hover:bg-[#1F1F1F] hover:text-[#0F172A] dark:hover:text-[#FFFFFF] font-medium'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Section 3: LIVE METRICS */}
      <section aria-label="Live match metrics">
        <h2 className="px-2 mb-2 text-[11px] font-semibold uppercase tracking-[0.06em] kb-muted">
          Live Metrics
        </h2>
        <div className="kb-panel overflow-hidden grid grid-cols-2">
          <div className="p-3 border-r border-b kb-divider">
            <div className="text-[11px] font-medium uppercase tracking-wider kb-muted leading-none mb-1.5">
              CRR
            </div>
            <div className="text-[16px] font-bold tabular text-[#0F172A] dark:text-[#F5F5F5] leading-tight">
              {formatRate(runRate)}
            </div>
          </div>

          <div className="p-3 border-b kb-divider">
            <div className="text-[11px] font-medium uppercase tracking-wider kb-muted leading-none mb-1.5">
              {isChase ? 'RRR' : showTargetCompleted ? 'TARGET' : 'PROJ'}
            </div>
            <div
              className={`text-[16px] font-bold tabular leading-tight ${
                isChase && requiredRunRate >= 10
                  ? 'text-[#DC2626] dark:text-[#F87171]'
                  : 'text-[#0F172A] dark:text-[#F5F5F5]'
              }`}
            >
              {isChase
                ? formatRate(requiredRunRate)
                : showTargetCompleted
                  ? target
                  : projectedScore !== null
                    ? projectedScore
                    : '—'}
            </div>
          </div>

          <div className="p-3 border-r kb-divider">
            <div className="text-[11px] font-medium uppercase tracking-wider kb-muted leading-none mb-1.5">
              P&apos;ship
            </div>
            <div className="text-[16px] font-bold tabular text-[#0F172A] dark:text-[#F5F5F5] leading-tight">
              {partnership.runs}
              <span className="ml-0.5 text-xs font-medium kb-muted">
                ({partnership.balls})
              </span>
            </div>
          </div>

          <div className="p-3">
            <div className="text-[11px] font-medium uppercase tracking-wider kb-muted leading-none mb-1.5">
              Extras
            </div>
            <div className="text-[16px] font-bold tabular text-[#0F172A] dark:text-[#F5F5F5] leading-tight">
              {extrasTotal}
            </div>
          </div>
        </div>
      </section>

      {/* Section 4: STREAM & REPLAY */}
      <section aria-label="Stream and replay status">
        <h2 className="px-2 mb-2 text-[11px] font-semibold uppercase tracking-[0.06em] kb-muted">
          Stream &amp; Replay
        </h2>
        <div className="kb-panel p-3 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span
              className={`inline-flex items-center gap-1.5 text-xs font-semibold leading-none ${streamMeta.textClass}`}
            >
              <span
                className={`h-2 w-2 rounded-full shrink-0 ${streamMeta.dotClass} ${
                  streamMeta.pulse ? 'animate-pulse' : ''
                }`}
                aria-hidden="true"
              />
              {streamMeta.label}
            </span>
            <span className="inline-flex items-center rounded border border-[#E2E8F0] dark:border-[#303030] bg-[#F1F5F9] dark:bg-[#242424] px-1.5 py-0.5 text-[10px] font-semibold tabular kb-secondary leading-none">
              {`seq #${Number(lastSeq || 0)}`}
            </span>
          </div>

          <div className="flex items-center justify-between gap-2 text-[11px] leading-none">
            <span className="kb-muted tabular">
              Latency:{' '}
              <span className="font-semibold text-[#334155] dark:text-[#E5E5E5]">
                {formattedLatency}
              </span>
            </span>
            {Number(replayCount || 0) > 0 && (
              <span className="inline-flex items-center rounded border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/50 px-1.5 py-0.5 text-[10px] font-semibold tabular text-emerald-700 dark:text-emerald-300 leading-none">
                {`Synced +${Number(replayCount)}`}
              </span>
            )}
          </div>

          {onSimulateDisconnect && (
            <div className="pt-2.5 border-t kb-divider">
              <button
                type="button"
                onClick={() => onSimulateDisconnect()}
                disabled={isSimulating || isOffline}
                className="w-full inline-flex items-center justify-center gap-1.5 rounded-md border border-[#E2E8F0] dark:border-[#303030] bg-[#F8FAFC] dark:bg-[#1F1F1F] hover:bg-[#F1F5F9] dark:hover:bg-[#262626] px-2.5 py-1.5 text-[11px] font-medium text-[#334155] dark:text-[#D4D4D4] transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isSimulating ? (
                  <>
                    <RefreshCw className="h-3 w-3 shrink-0 animate-spin" aria-hidden="true" />
                    <span className="tabular">{`Reconnecting in ${Number(disconnectCountdown)}s…`}</span>
                  </>
                ) : (
                  <>
                    <WifiOff className="h-3 w-3 shrink-0" aria-hidden="true" />
                    <span>Test 5s disconnect</span>
                  </>
                )}
              </button>
            </div>
          )}
        </div>
      </section>
    </aside>
  );
}

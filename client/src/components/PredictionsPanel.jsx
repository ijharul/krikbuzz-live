import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Target,
  Lock,
  CheckCircle2,
  AlertTriangle,
  Clock,
  LogIn,
  Loader2,
  Flame,
  Gauge,
  Shield,
  History
} from 'lucide-react';
import Leaderboard from './Leaderboard';

const BUCKETS = [
  {
    value: '0-5',
    label: '0–5 Runs',
    hint: 'Tight over',
    icon: Shield,
    activeClasses:
      'border-emerald-400/70 bg-emerald-500/15 text-emerald-100 shadow-[0_0_24px_-8px_rgba(16,185,129,0.5)]',
    badgeClasses: 'text-emerald-300 bg-emerald-500/15 border-emerald-500/30'
  },
  {
    value: '6-10',
    label: '6–10 Runs',
    hint: 'Steady rate',
    icon: Gauge,
    activeClasses:
      'border-amber-400/70 bg-amber-500/15 text-amber-100 shadow-[0_0_24px_-8px_rgba(245,158,11,0.45)]',
    badgeClasses: 'text-amber-300 bg-amber-500/15 border-amber-500/30'
  },
  {
    value: '11+',
    label: '11+ Runs',
    hint: 'Big over',
    icon: Flame,
    activeClasses:
      'border-indigo-400/70 bg-indigo-500/15 text-indigo-100 shadow-[0_0_24px_-8px_rgba(129,140,248,0.5)]',
    badgeClasses: 'text-indigo-300 bg-indigo-500/15 border-indigo-500/30'
  }
];

function formatBucketLabel(bucket) {
  if (bucket === '0-5') return '0–5 Runs';
  if (bucket === '6-10') return '6–10 Runs';
  if (bucket === '11+') return '11+ Runs';
  return bucket || '—';
}

function normalizeTarget(nextPredictableOver, match) {
  const isCompleted = match?.status === 'completed';

  if (typeof nextPredictableOver === 'number' && Number.isFinite(nextPredictableOver)) {
    const innings = match?.currentInnings ?? match?.innings ?? 1;
    return {
      innings,
      over: nextPredictableOver,
      locked: isCompleted,
      reason: isCompleted ? 'Match completed' : null,
      message: isCompleted ? 'This match has ended. Final predictions are locked.' : null
    };
  }

  if (nextPredictableOver && typeof nextPredictableOver === 'object') {
    const rawInnings = nextPredictableOver.innings ?? match?.currentInnings ?? match?.innings ?? 1;
    const rawOver = nextPredictableOver.over;
    const hasValidOver = rawOver !== null && rawOver !== undefined && Number.isFinite(Number(rawOver));
    return {
      innings: Number(rawInnings) || 1,
      over: hasValidOver ? Number(rawOver) : null,
      locked: Boolean(isCompleted || nextPredictableOver.locked || !hasValidOver),
      reason: isCompleted ? 'Match completed' : nextPredictableOver.reason || null,
      message: isCompleted
        ? 'This match has ended. Predictions are now closed.'
        : nextPredictableOver.message || null
    };
  }

  const fallbackInnings = match?.currentInnings ?? match?.innings ?? 1;
  return {
    innings: Number(fallbackInnings) || 1,
    over: null,
    locked: true,
    reason: isCompleted ? 'Match completed' : 'No open over',
    message: isCompleted
      ? 'This match has ended. Check final leaderboard standings below.'
      : 'Waiting for the next predictable over window to open.'
  };
}

export default function PredictionsPanel({
  match,
  matchId,
  nextPredictableOver,
  myPredictions = [],
  leaderboard = [],
  user,
  onOpenAuth,
  onSubmitPrediction,
  leaderboardLoading = false
}) {
  const [selectedBucket, setSelectedBucket] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const [optimisticPick, setOptimisticPick] = useState(null);
  const radioRefs = useRef([]);

  const target = useMemo(
    () => normalizeTarget(nextPredictableOver, match),
    [nextPredictableOver, match]
  );

  const safePredictions = Array.isArray(myPredictions) ? myPredictions : [];
  const targetKey = target.over !== null ? `${matchId ?? 'm'}-${target.innings}-${target.over}` : null;

  useEffect(() => {
    setSelectedBucket(null);
    setFeedback(null);
    setOptimisticPick(null);
  }, [matchId]);

  const existingPrediction = useMemo(() => {
    if (target.over === null) return null;
    const fromServer = safePredictions.find(
      (p) => Number(p?.innings ?? 1) === Number(target.innings) && Number(p?.over) === Number(target.over)
    );
    if (fromServer) return fromServer;
    if (optimisticPick && optimisticPick.key === targetKey) {
      return optimisticPick.prediction;
    }
    return null;
  }, [safePredictions, target.innings, target.over, optimisticPick, targetKey]);

  const isLocked = target.locked || Boolean(existingPrediction);
  const isCompleted = match?.status === 'completed';

  const handleRadioKeyDown = (event, index) => {
    if (isLocked) return;
    let nextIndex = -1;
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
      nextIndex = (index + 1) % BUCKETS.length;
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
      nextIndex = (index - 1 + BUCKETS.length) % BUCKETS.length;
    } else if (event.key === ' ' || event.key === 'Enter') {
      event.preventDefault();
      setSelectedBucket(BUCKETS[index].value);
      setFeedback(null);
      return;
    }
    if (nextIndex >= 0) {
      event.preventDefault();
      setSelectedBucket(BUCKETS[nextIndex].value);
      setFeedback(null);
      radioRefs.current[nextIndex]?.focus();
    }
  };

  const handleSubmit = async (e) => {
    e?.preventDefault?.();

    if (!user) {
      onOpenAuth?.('login');
      return;
    }

    if (isLocked || target.over === null) return;

    if (!selectedBucket) {
      setFeedback({
        type: 'warning',
        title: 'Choose a run bucket',
        message: 'Select 0–5, 6–10, or 11+ runs before locking in your pick.'
      });
      return;
    }

    setSubmitting(true);
    setFeedback(null);

    try {
      const result = await onSubmitPrediction?.({
        innings: target.innings,
        over: target.over,
        bucket: selectedBucket
      });

      const savedPrediction = result?.prediction || result || {
        innings: target.innings,
        over: target.over,
        bucket: selectedBucket,
        status: 'open'
      };

      setOptimisticPick({
        key: targetKey,
        prediction: savedPrediction
      });
      setFeedback({
        type: 'success',
        title: 'Prediction locked in!',
        message: `Your pick (${formatBucketLabel(selectedBucket)}) for Innings ${target.innings} · Over ${target.over} is saved.`
      });
    } catch (err) {
      const status = err?.status ?? err?.statusCode ?? err?.response?.status;
      if (status === 409) {
        setFeedback({
          type: 'locked',
          title: 'Prediction window locked',
          message:
            err?.message ||
            'This over is already locked or you have already submitted a prediction for it.'
        });
      } else if (status === 401) {
        setFeedback({
          type: 'warning',
          title: 'Sign in required',
          message: err?.message || 'Please sign in to submit your prediction.'
        });
        onOpenAuth?.('login');
      } else {
        setFeedback({
          type: 'error',
          title: 'Could not save prediction',
          message: err?.message || 'Something went wrong while submitting your pick. Please try again.'
        });
      }
    } finally {
      setSubmitting(false);
    }
  };

  const sortedHistory = useMemo(() => {
    return [...safePredictions].sort((a, b) => {
      const innDiff = Number(b?.innings ?? 1) - Number(a?.innings ?? 1);
      if (innDiff !== 0) return innDiff;
      return Number(b?.over ?? 0) - Number(a?.over ?? 0);
    });
  }, [safePredictions]);

  return (
    <div className="space-y-4">
      <section
        aria-label="Next Over Prediction"
        className="stadium-card rounded-2xl border border-slate-800/80 shadow-xl overflow-hidden"
      >
        <div className="flex flex-wrap items-center justify-between gap-2.5 px-4 py-3.5 sm:px-5 border-b border-slate-800/80 bg-stadium-surface/80">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 border border-emerald-400/30 text-emerald-400">
              <Target className="h-4 w-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-semibold tracking-tight text-slate-100">
                Predict Next Over
              </h2>
              <p className="text-[11px] text-slate-400 truncate">
                Call the run bucket before the first ball bowls
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {target.over !== null ? (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-700/80 bg-slate-900/90 px-2.5 py-1 font-mono text-[11px] font-semibold text-slate-100 tabular">
                Innings {target.innings} · Over {target.over}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-700/80 bg-slate-900/90 px-2.5 py-1 font-mono text-[11px] font-medium text-slate-400">
                {isCompleted ? 'Final' : 'Standby'}
              </span>
            )}

            {existingPrediction ? (
              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-semibold text-emerald-300">
                <Lock className="h-3 w-3" aria-hidden="true" />
                Locked
              </span>
            ) : isLocked ? (
              <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/40 bg-amber-500/15 px-2.5 py-1 text-[11px] font-semibold text-amber-300">
                <Lock className="h-3 w-3" aria-hidden="true" />
                {isCompleted ? 'Closed' : 'Locked'}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-semibold text-emerald-300">
                <span className="relative flex h-2 w-2" aria-hidden="true">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                  <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-400" />
                </span>
                Open
              </span>
            )}
          </div>
        </div>

        <div className="p-4 sm:p-5 space-y-4">
          {feedback && (
            <div
              role={feedback.type === 'success' ? 'status' : 'alert'}
              aria-live="polite"
              className={`flex items-start gap-2.5 rounded-xl border px-3.5 py-3 text-xs sm:text-sm ${
                feedback.type === 'success'
                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
                  : feedback.type === 'locked'
                    ? 'border-amber-500/40 bg-amber-500/10 text-amber-200'
                    : feedback.type === 'warning'
                      ? 'border-amber-500/35 bg-amber-500/10 text-amber-200'
                      : 'border-red-500/40 bg-red-500/10 text-red-200'
              }`}
            >
              {feedback.type === 'success' ? (
                <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5 text-emerald-400" aria-hidden="true" />
              ) : feedback.type === 'locked' ? (
                <Lock className="h-4 w-4 shrink-0 mt-0.5 text-amber-400" aria-hidden="true" />
              ) : (
                <AlertTriangle
                  className={`h-4 w-4 shrink-0 mt-0.5 ${
                    feedback.type === 'error' ? 'text-red-400' : 'text-amber-400'
                  }`}
                  aria-hidden="true"
                />
              )}
              <div className="min-w-0">
                <p className="font-semibold">{feedback.title}</p>
                <p className="mt-0.5 text-xs opacity-90">{feedback.message}</p>
              </div>
            </div>
          )}

          {existingPrediction ? (
            <div className="rounded-xl border border-emerald-500/40 bg-gradient-to-br from-emerald-500/[0.12] via-emerald-500/[0.06] to-transparent p-4 shadow-stadium-glow">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-500/20 border border-emerald-400/40 text-emerald-300">
                    <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-emerald-300">
                      Pick Locked · Innings {existingPrediction.innings ?? target.innings} · Over{' '}
                      {existingPrediction.over ?? target.over}
                    </p>
                    <p className="mt-1 text-base font-bold text-slate-50 font-mono tabular">
                      {formatBucketLabel(existingPrediction.bucket)}
                    </p>
                    <p className="mt-1 text-xs text-slate-300">
                      {existingPrediction.status === 'scored' || existingPrediction.scored
                        ? `Scored! You earned ${existingPrediction.points ?? 0} pts.`
                        : 'Awaiting over completion — points settle automatically once the over closes.'}
                    </p>
                  </div>
                </div>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/40 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-semibold text-emerald-200">
                  <Clock className="h-3 w-3" aria-hidden="true" />
                  {existingPrediction.status === 'scored' || existingPrediction.scored
                    ? 'Scored'
                    : 'Pending result'}
                </span>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              {target.locked && (target.message || target.reason) && (
                <div className="flex items-start gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/[0.08] px-3.5 py-3 text-xs text-amber-200">
                  <Lock className="h-4 w-4 shrink-0 mt-0.5 text-amber-400" aria-hidden="true" />
                  <p>{target.message || target.reason}</p>
                </div>
              )}

              <div>
                <p
                  id="prediction-bucket-label"
                  className="mb-2.5 text-xs font-medium uppercase tracking-wider text-slate-400"
                >
                  Select expected runs in {target.over !== null ? `Over ${target.over}` : 'the next over'}
                </p>

                <div
                  role="radiogroup"
                  aria-labelledby="prediction-bucket-label"
                  className="grid grid-cols-1 sm:grid-cols-3 gap-2.5"
                >
                  {BUCKETS.map((bucket, idx) => {
                    const Icon = bucket.icon;
                    const isSelected = selectedBucket === bucket.value;
                    const tabIndex = isSelected || (!selectedBucket && idx === 0) ? 0 : -1;

                    return (
                      <button
                        key={bucket.value}
                        ref={(el) => {
                          radioRefs.current[idx] = el;
                        }}
                        type="button"
                        role="radio"
                        aria-checked={isSelected}
                        disabled={isLocked || submitting}
                        tabIndex={isLocked ? -1 : tabIndex}
                        onKeyDown={(e) => handleRadioKeyDown(e, idx)}
                        onClick={() => {
                          setSelectedBucket(bucket.value);
                          setFeedback(null);
                        }}
                        className={`group relative flex flex-col items-start gap-1.5 rounded-xl border p-3.5 text-left transition-all duration-150 ${
                          isSelected
                            ? bucket.activeClasses
                            : isLocked
                              ? 'border-slate-800/70 bg-slate-900/35 text-slate-500 cursor-not-allowed opacity-70'
                              : 'border-slate-800 bg-slate-900/65 text-slate-200 hover:border-slate-600 hover:bg-slate-800/70 active:scale-[0.99]'
                        }`}
                      >
                        <div className="flex w-full items-center justify-between gap-2">
                          <span
                            className={`inline-flex h-7 w-7 items-center justify-center rounded-lg border transition-colors ${
                              isSelected
                                ? bucket.badgeClasses
                                : 'border-slate-700/80 bg-slate-800/80 text-slate-400 group-hover:text-slate-200'
                            }`}
                          >
                            <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                          </span>
                          <span
                            className={`h-4 w-4 rounded-full border-2 flex items-center justify-center transition-colors ${
                              isSelected ? 'border-current' : 'border-slate-600'
                            }`}
                            aria-hidden="true"
                          >
                            {isSelected && <span className="h-2 w-2 rounded-full bg-current" />}
                          </span>
                        </div>
                        <span className="font-mono text-sm font-bold tracking-tight tabular">
                          {bucket.label}
                        </span>
                        <span className="text-[11px] text-slate-400">{bucket.hint}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {!user ? (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-emerald-500/25 bg-emerald-500/[0.06] px-4 py-3">
                  <div className="text-xs text-slate-300">
                    <span className="font-semibold text-emerald-300">Sign in to lock your pick</span>{' '}
                    and climb the live match leaderboard.
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenAuth?.('login')}
                    className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-semibold text-obsidian transition hover:bg-emerald-400 active:scale-[0.98]"
                  >
                    <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
                    Sign In to Predict
                  </button>
                </div>
              ) : (
                <button
                  type="submit"
                  disabled={isLocked || submitting || !selectedBucket}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-obsidian shadow-stadium-glow transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:bg-slate-800 disabled:text-slate-500 disabled:shadow-none active:scale-[0.99]"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      Locking prediction…
                    </>
                  ) : isLocked ? (
                    <>
                      <Lock className="h-4 w-4" aria-hidden="true" />
                      {isCompleted ? 'Match Completed' : 'Over Locked'}
                    </>
                  ) : (
                    <>
                      <Target className="h-4 w-4" aria-hidden="true" />
                      {selectedBucket
                        ? `Lock In ${formatBucketLabel(selectedBucket)} · Over ${target.over}`
                        : 'Select a Run Bucket'}
                    </>
                  )}
                </button>
              )}
            </form>
          )}

          {sortedHistory.length > 0 && (
            <div className="border-t border-slate-800/80 pt-4">
              <div className="mb-2.5 flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400">
                  <History className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>My Predictions</span>
                </div>
                <span className="font-mono text-[11px] text-slate-500 tabular">
                  {sortedHistory.length} total
                </span>
              </div>

              <ul className="space-y-1.5 max-h-56 overflow-y-auto scrollbar-thin pr-1">
                {sortedHistory.map((pred, idx) => {
                  const isScored =
                    pred?.status === 'scored' ||
                    pred?.scored === true ||
                    (pred?.actualBucket != null && pred?.actualBucket !== '') ||
                    (pred?.actualRuns !== null && pred?.actualRuns !== undefined);
                  const pts = Number(pred?.points ?? 0);
                  const won = isScored && pts > 0;
                  const predKey =
                    pred?.id || pred?._id || `${pred?.innings ?? 1}-${pred?.over ?? idx}-${pred?.bucket}`;

                  return (
                    <li
                      key={predKey}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800/80 bg-slate-900/55 px-3 py-2 text-xs"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-mono font-semibold text-slate-200 tabular shrink-0">
                          Inn {pred?.innings ?? 1} · Ov {pred?.over ?? '?'}
                        </span>
                        <span className="rounded-md border border-slate-700/80 bg-slate-800/80 px-2 py-0.5 font-mono text-[11px] font-medium text-slate-100 tabular">
                          {formatBucketLabel(pred?.bucket)}
                        </span>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {isScored ? (
                          <>
                            {(pred?.actualRuns !== null && pred?.actualRuns !== undefined) ||
                            pred?.actualBucket ? (
                              <span className="text-[11px] text-slate-400 font-mono tabular">
                                Actual:{' '}
                                {pred?.actualRuns !== null && pred?.actualRuns !== undefined
                                  ? `${pred.actualRuns}`
                                  : ''}
                                {pred?.actualRuns !== null &&
                                pred?.actualRuns !== undefined &&
                                pred?.actualBucket
                                  ? ` (${pred.actualBucket})`
                                  : pred?.actualBucket || ''}
                              </span>
                            ) : null}
                            <span
                              className={`inline-flex items-center rounded-full border px-2 py-0.5 font-mono text-[11px] font-bold tabular ${
                                won
                                  ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                                  : 'border-slate-700/80 bg-slate-800/80 text-slate-400'
                              }`}
                            >
                              {won ? `+${pts} pts` : '0 pts'}
                            </span>
                          </>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/35 bg-amber-500/10 px-2 py-0.5 text-[11px] font-semibold text-amber-300">
                            <span className="h-1.5 w-1.5 rounded-full bg-amber-400 animate-pulse" aria-hidden="true" />
                            Open
                          </span>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </div>
      </section>

      <Leaderboard
        entries={leaderboard}
        currentUserId={user?.id}
        loading={leaderboardLoading}
      />
    </div>
  );
}

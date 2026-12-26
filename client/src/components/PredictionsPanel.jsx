import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Lock,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  LogIn,
  Zap
} from 'lucide-react';
import Leaderboard from './Leaderboard';

const BUCKETS = [
  { value: '0-5', label: '0-5', hint: 'Tight' },
  { value: '6-10', label: '6-10', hint: 'Steady' },
  { value: '11+', label: '11+', hint: 'Big over' }
];

function formatBucketLabel(bucket) {
  if (bucket === '0-5' || bucket === '6-10' || bucket === '11+') return bucket;
  return bucket || '—';
}

function isPredictionScored(pred) {
  return Boolean(
    pred?.status === 'scored' ||
      pred?.scored === true ||
      (pred?.actualBucket != null && pred?.actualBucket !== '') ||
      (pred?.actualRuns !== null && pred?.actualRuns !== undefined)
  );
}

function normalizeTarget(nextPredictableOver, match) {
  const isCompleted = match?.status === 'completed';

  if (typeof nextPredictableOver === 'number' && Number.isFinite(nextPredictableOver)) {
    const innings = match?.currentInnings ?? match?.innings ?? 1;
    return {
      innings,
      over: nextPredictableOver,
      locked: isCompleted,
      reason: isCompleted ? 'Complete' : null,
      message: isCompleted ? 'This match has ended. Predictions are closed.' : null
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
      reason: isCompleted ? 'Complete' : nextPredictableOver.reason || null,
      message: isCompleted
        ? 'This match has ended. Predictions are closed.'
        : nextPredictableOver.message || null
    };
  }

  const fallbackInnings = match?.currentInnings ?? match?.innings ?? 1;
  return {
    innings: Number(fallbackInnings) || 1,
    over: null,
    locked: true,
    reason: isCompleted ? 'Complete' : 'Locked',
    message: isCompleted
      ? 'This match has ended. Final standings are below.'
      : 'Waiting for the next over window to open.'
  };
}

function getPointsPillClasses(isScored, pts) {
  if (!isScored) {
    return 'bg-[#EFF4FC] text-[#0052CC] border-[#D4E2F7] dark:bg-[#222222] dark:text-[#F5F5F5] dark:border-[#363636]';
  }
  if (pts >= 10) {
    return 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800/60';
  }
  if (pts > 0) {
    return 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800/60';
  }
  return 'bg-[#F4F6FA] text-[#475569] border-[#E2E8F0] dark:bg-[#262626] dark:text-[#9E9E9E] dark:border-[#2E2E2E]';
}

export default function PredictionsPanel({
  match,
  matchId,
  nextPredictableOver,
  myPredictions = [],
  leaderboard = [],
  user,
  onOpenAuth,
  onDemoLogin,
  onSubmitPrediction,
  leaderboardLoading = false
}) {
  const [selectedBucket, setSelectedBucket] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [demoBusy, setDemoBusy] = useState(false);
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

  const statusLabel = isCompleted
    ? 'Complete'
    : target.over !== null
      ? existingPrediction || target.locked
        ? `Inn ${target.innings} · Over ${target.over} · Locked`
        : `Inn ${target.innings} · Over ${target.over}`
      : 'Locked';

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

  const handleDemoLogin = async () => {
    if (demoBusy || !onDemoLogin) return;
    setDemoBusy(true);
    setFeedback(null);
    try {
      await onDemoLogin();
    } catch (err) {
      setFeedback({
        type: 'error',
        title: 'Demo sign-in failed',
        message: err?.message || 'Could not start demo session right now. Please try again.'
      });
    } finally {
      setDemoBusy(false);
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
        title: 'Choose a run range',
        message: 'Select 0-5, 6-10, or 11+ before locking your pick.'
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
        title: 'Pick locked',
        message: `${formatBucketLabel(selectedBucket)} runs for Inn ${target.innings} · Over ${target.over}.`
      });
    } catch (err) {
      const status = err?.status ?? err?.statusCode ?? err?.response?.status;
      if (status === 409) {
        setFeedback({
          type: 'locked',
          title: 'Over already locked',
          message:
            err?.message ||
            'This over is closed or you have already placed a pick for it.'
        });
      } else if (status === 401) {
        setFeedback({
          type: 'warning',
          title: 'Sign in required',
          message: err?.message || 'Please sign in to submit your pick.'
        });
        onOpenAuth?.('login');
      } else {
        setFeedback({
          type: 'error',
          title: 'Could not save pick',
          message: err?.message || 'Something went wrong. Please try again.'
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

  const existingScored = existingPrediction ? isPredictionScored(existingPrediction) : false;
  const existingPoints = Number(existingPrediction?.points ?? 0);

  return (
    <div className="flex flex-col gap-4">
      <section aria-label="Over Prediction" className="kb-panel overflow-hidden">
        <div className="kb-header-row flex items-center justify-between gap-3 px-4 py-3">
          <h2 className="text-[13px] font-semibold tracking-[-0.01em] text-[#0F172A] dark:text-[#F5F5F5]">
            Over Prediction
          </h2>
          <span className="text-[11px] font-medium kb-muted tabular whitespace-nowrap">
            {statusLabel}
          </span>
        </div>

        <div className="p-4 space-y-3.5">
          <p className="text-xs leading-relaxed kb-secondary">
            Pick runs in the next over · 10 exact, 3 close.
          </p>

          {feedback && (
            <div
              role={feedback.type === 'success' ? 'status' : 'alert'}
              aria-live="polite"
              className={`flex items-start gap-2 rounded-lg border px-3 py-2.5 text-xs leading-snug ${
                feedback.type === 'success'
                  ? 'border-emerald-200 bg-emerald-50/70 text-emerald-900 dark:border-[#244030] dark:bg-[#17241C] dark:text-emerald-200'
                  : feedback.type === 'locked' || feedback.type === 'warning'
                    ? 'border-amber-200 bg-amber-50/70 text-amber-900 dark:border-[#4A3E20] dark:bg-[#241F15] dark:text-amber-200'
                    : 'border-rose-200 bg-rose-50/70 text-rose-900 dark:border-[#4A2525] dark:bg-[#241818] dark:text-rose-200'
              }`}
            >
              {feedback.type === 'success' ? (
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
              ) : feedback.type === 'locked' ? (
                <Lock className="h-3.5 w-3.5 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" aria-hidden="true" />
              ) : (
                <AlertTriangle
                  className={`h-3.5 w-3.5 shrink-0 mt-0.5 ${
                    feedback.type === 'error'
                      ? 'text-rose-600 dark:text-rose-400'
                      : 'text-amber-600 dark:text-amber-400'
                  }`}
                  aria-hidden="true"
                />
              )}
              <div className="min-w-0">
                <span className="font-semibold">{feedback.title}:</span>{' '}
                <span>{feedback.message}</span>
              </div>
            </div>
          )}

          {existingPrediction ? (
            <div className="rounded-lg border border-[#D4E2F7] bg-[#EFF4FC] px-3.5 py-3 dark:border-[#363636] dark:bg-[#222222]">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-[#0052CC] dark:text-[#F5F5F5]" aria-hidden="true" />
                  <div className="min-w-0">
                    <p className="text-[13px] font-semibold text-[#0F172A] dark:text-[#F5F5F5] tabular">
                      Locked: {formatBucketLabel(existingPrediction.bucket)} runs
                    </p>
                    <p className="mt-0.5 text-[11px] kb-secondary tabular">
                      Inn {existingPrediction.innings ?? target.innings} · Over{' '}
                      {existingPrediction.over ?? target.over}
                      {existingScored
                        ? ` · Earned ${existingPoints} pts`
                        : ' · Settles when over ends'}
                    </p>
                  </div>
                </div>
                <span
                  className={`inline-flex shrink-0 min-w-[44px] items-center justify-center rounded-md border px-2 py-0.5 text-[11px] font-semibold tabular ${getPointsPillClasses(
                    existingScored,
                    existingPoints
                  )}`}
                >
                  {existingScored ? (existingPoints > 0 ? `+${existingPoints}` : '0') : 'Open'}
                </span>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-3.5">
              {target.locked && (target.message || target.reason) && (
                <div className="flex items-center gap-2 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2.5 text-xs kb-secondary dark:border-[#2E2E2E] dark:bg-[#262626]">
                  <Lock className="h-3.5 w-3.5 shrink-0 kb-muted" aria-hidden="true" />
                  <span>{target.message || target.reason}</span>
                </div>
              )}

              <div>
                <span id="prediction-bucket-label" className="sr-only">
                  Select runs in {target.over !== null ? `Over ${target.over}` : 'the next over'}
                </span>
                <div
                  role="radiogroup"
                  aria-labelledby="prediction-bucket-label"
                  className="grid grid-cols-3 gap-2"
                >
                  {BUCKETS.map((bucket, idx) => {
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
                        className={`flex flex-col items-center justify-center rounded-lg border px-2 py-3 text-center transition-colors ${
                          isSelected
                            ? 'border-[#0052CC] bg-[#EFF4FC] text-[#0052CC] dark:border-[#F5F5F5] dark:bg-[#222222] dark:text-[#F5F5F5]'
                            : isLocked
                              ? 'cursor-not-allowed border-[#E2E8F0] bg-[#F8FAFC] text-[#94A3B8] dark:border-[#2E2E2E] dark:bg-[#262626]/50 dark:text-[#64748B]'
                              : 'border-[#E2E8F0] bg-white text-[#0F172A] hover:border-[#CBD5E1] hover:bg-[#F4F6FA] dark:border-[#2E2E2E] dark:bg-[#1A1A1A] dark:text-[#F5F5F5] dark:hover:border-[#334669] dark:hover:bg-[#262626]'
                        }`}
                      >
                        <span className="text-[14px] font-bold leading-tight tabular">
                          {bucket.label}
                        </span>
                        <span
                          className={`mt-1 text-[11px] font-medium leading-tight ${
                            isSelected
                              ? 'text-[#0052CC]/85 dark:text-[#F5F5F5]'
                              : isLocked
                                ? 'text-[#94A3B8] dark:text-[#64748B]'
                                : 'kb-muted'
                          }`}
                        >
                          {bucket.hint}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {!user ? (
                <div className="space-y-2">
                  <div className={onDemoLogin ? 'flex flex-wrap items-center gap-2' : ''}>
                    <button
                      type="button"
                      onClick={() => onOpenAuth?.('login')}
                      className={`kb-btn-primary inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2.5 text-[12.5px] font-semibold whitespace-nowrap ${
                        onDemoLogin ? 'flex-1 min-w-[132px]' : 'w-full'
                      }`}
                    >
                      <LogIn className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      Sign in to play
                    </button>
                    {onDemoLogin && (
                      <button
                        type="button"
                        onClick={handleDemoLogin}
                        disabled={demoBusy}
                        className="inline-flex flex-1 min-w-[132px] items-center justify-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white px-3 py-2.5 text-[12.5px] font-semibold text-[#0F172A] whitespace-nowrap transition-colors hover:border-[#94A3B8] hover:bg-[#F4F6FA] disabled:cursor-not-allowed disabled:opacity-60 dark:border-[#2E2E2E] dark:bg-[#1A1A1A] dark:text-[#F5F5F5] dark:hover:border-[#454545] dark:hover:bg-[#262626]"
                      >
                        {demoBusy ? (
                          <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" aria-hidden="true" />
                        ) : (
                          <Zap className="h-3.5 w-3.5 shrink-0 text-[#0052CC] dark:text-[#F5F5F5]" aria-hidden="true" />
                        )}
                        Try Demo Fan
                      </button>
                    )}
                  </div>
                  <p className="text-center text-[11px] kb-muted">
                    Track your picks and climb the match standings.
                  </p>
                </div>
              ) : (
                <button
                  type="submit"
                  disabled={isLocked || submitting || !selectedBucket}
                  className="kb-btn-primary inline-flex w-full items-center justify-center gap-1.5 rounded-lg px-4 py-2.5 text-[13px] font-semibold disabled:cursor-not-allowed disabled:bg-[#E2E8F0] disabled:text-[#64748B] disabled:hover:bg-[#E2E8F0] dark:disabled:bg-[#242424] dark:disabled:text-[#64748B] dark:disabled:hover:bg-[#242424]"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                      Locking…
                    </>
                  ) : isLocked ? (
                    <>
                      <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                      {isCompleted ? 'Complete' : 'Locked'}
                    </>
                  ) : (
                    'Lock Pick'
                  )}
                </button>
              )}
            </form>
          )}

          {sortedHistory.length > 0 && (
            <div className="border-t kb-divider pt-3.5">
              <div className="mb-2 flex items-center justify-between">
                <h3 className="text-[11px] font-semibold uppercase tracking-[0.06em] kb-muted">
                  Your Picks
                </h3>
                <span className="text-[11px] font-medium kb-muted tabular">
                  {sortedHistory.length}
                </span>
              </div>

              <ul className="divide-y divide-[#EEF2F6] dark:divide-[#2E2E2E] max-h-48 overflow-y-auto scrollbar-thin">
                {sortedHistory.map((pred, idx) => {
                  const isScored = isPredictionScored(pred);
                  const pts = Number(pred?.points ?? 0);
                  const predKey =
                    pred?.id || pred?._id || `${pred?.innings ?? 1}-${pred?.over ?? idx}-${pred?.bucket}`;

                  return (
                    <li
                      key={predKey}
                      className="flex items-center justify-between gap-2 py-2.5 text-xs"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-medium kb-secondary tabular shrink-0">
                          Inn {pred?.innings ?? 1} · Ov {pred?.over ?? '?'}
                        </span>
                        <span className="font-semibold text-[#0F172A] dark:text-[#F5F5F5] tabular">
                          {formatBucketLabel(pred?.bucket)}
                        </span>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {isScored &&
                          ((pred?.actualRuns !== null && pred?.actualRuns !== undefined) ||
                            pred?.actualBucket) && (
                            <span className="text-[11px] kb-muted tabular">
                              {pred?.actualRuns !== null && pred?.actualRuns !== undefined
                                ? `${pred.actualRuns} runs`
                                : pred.actualBucket}
                            </span>
                          )}
                        <span
                          className={`inline-flex min-w-[44px] items-center justify-center rounded-md border px-1.5 py-0.5 text-[11px] font-semibold tabular ${getPointsPillClasses(
                            isScored,
                            pts
                          )}`}
                        >
                          {isScored ? (pts > 0 ? `+${pts}` : '0') : 'Open'}
                        </span>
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

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Lock,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  LogIn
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

function normalizeTarget(nextPredictableOver, match) {
  const isCompleted = match?.status === 'completed';

  if (typeof nextPredictableOver === 'number' && Number.isFinite(nextPredictableOver)) {
    const innings = match?.currentInnings ?? match?.innings ?? 1;
    return {
      innings,
      over: nextPredictableOver,
      locked: isCompleted,
      reason: isCompleted ? 'Match complete' : null,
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
      reason: isCompleted ? 'Match complete' : nextPredictableOver.reason || null,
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
    reason: isCompleted ? 'Match complete' : 'Locked',
    message: isCompleted
      ? 'This match has ended. Final standings are below.'
      : 'Waiting for the next over window to open.'
  };
}

function getPointsPillClasses(isScored, pts) {
  if (!isScored) {
    return 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800/70 dark:text-slate-300 dark:border-slate-700';
  }
  if (pts >= 10) {
    return 'bg-[#EFF6FF] text-[#1D4ED8] border-[#BFDBFE] dark:bg-[#162235] dark:text-emerald-300 dark:border-[#263B59]';
  }
  if (pts > 0) {
    return 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800/60';
  }
  return 'bg-gray-100 text-gray-600 border-gray-200 dark:bg-[#232830] dark:text-gray-400 dark:border-[#2D333B]';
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

  const statusLabel = isCompleted
    ? 'Match complete'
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

  return (
    <div className="space-y-4">
      <section aria-label="Over Prediction" className="cb-card overflow-hidden">
        <div className="cb-section-bar flex items-center justify-between gap-2 px-4 py-2.5">
          <h2 className="text-[13px] font-bold tracking-tight text-gray-900 dark:text-gray-100">
            Over Prediction
          </h2>
          <span className="text-[11px] font-medium text-gray-500 dark:text-gray-400 tabular truncate">
            {statusLabel}
          </span>
        </div>

        <div className="p-4 space-y-3.5">
          <p className="text-xs text-gray-600 dark:text-gray-400">
            Pick runs in the next over · 10 pts exact, 3 pts close.
          </p>

          {feedback && (
            <div
              role={feedback.type === 'success' ? 'status' : 'alert'}
              aria-live="polite"
              className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-xs ${
                feedback.type === 'success'
                  ? 'border-[#BFDBFE] bg-[#EFF6FF] text-[#1E3A8A] dark:border-[#263B59] dark:bg-[#162235] dark:text-emerald-200'
                  : feedback.type === 'locked' || feedback.type === 'warning'
                    ? 'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/35 dark:text-amber-200'
                    : 'border-red-200 bg-red-50 text-red-800 dark:border-red-800/60 dark:bg-red-950/35 dark:text-red-200'
              }`}
            >
              {feedback.type === 'success' ? (
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0 mt-0.5 text-[#2563EB]" aria-hidden="true" />
              ) : feedback.type === 'locked' ? (
                <Lock className="h-3.5 w-3.5 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" aria-hidden="true" />
              ) : (
                <AlertTriangle
                  className={`h-3.5 w-3.5 shrink-0 mt-0.5 ${
                    feedback.type === 'error'
                      ? 'text-red-600 dark:text-red-400'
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
            <div className="rounded-lg border border-[#BFDBFE] bg-[#EFF6FF] px-3.5 py-3 dark:border-[#263B59] dark:bg-[#162235]">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-[#2563EB]" aria-hidden="true" />
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[#1E3A8A] dark:text-emerald-200 tabular">
                      Locked: {formatBucketLabel(existingPrediction.bucket)} runs
                    </p>
                    <p className="text-[11px] text-gray-600 dark:text-gray-400 tabular">
                      Inn {existingPrediction.innings ?? target.innings} · Over{' '}
                      {existingPrediction.over ?? target.over}
                      {existingPrediction.status === 'scored' || existingPrediction.scored
                        ? ` · Earned ${existingPrediction.points ?? 0} pts`
                        : ' · Settles when over ends'}
                    </p>
                  </div>
                </div>
                <span
                  className={`shrink-0 rounded border px-2 py-0.5 text-[11px] font-semibold tabular ${
                    existingPrediction.status === 'scored' || existingPrediction.scored
                      ? getPointsPillClasses(true, Number(existingPrediction.points ?? 0))
                      : getPointsPillClasses(false, 0)
                  }`}
                >
                  {existingPrediction.status === 'scored' || existingPrediction.scored
                    ? Number(existingPrediction.points ?? 0) > 0
                      ? `+${existingPrediction.points}`
                      : '0'
                    : 'Open'}
                </span>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-3">
              {target.locked && (target.message || target.reason) && (
                <div className="flex items-center gap-2 rounded-lg border border-gray-200 bg-[#F7F9FA] px-3 py-2 text-xs text-gray-600 dark:border-[#2D333B] dark:bg-[#232830] dark:text-gray-400">
                  <Lock className="h-3.5 w-3.5 shrink-0 text-gray-400" aria-hidden="true" />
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
                        className={`flex flex-col items-center justify-center rounded-lg border px-2 py-2.5 text-center transition-colors ${
                          isSelected
                            ? 'border-[#2563EB] bg-[#EFF6FF] text-[#1E3A8A] dark:border-[#2563EB] dark:bg-[#162235] dark:text-emerald-200'
                            : isLocked
                              ? 'border-gray-200 bg-gray-50 text-gray-400 cursor-not-allowed dark:border-[#2D333B] dark:bg-[#232830]/60 dark:text-gray-500'
                              : 'border-gray-200 bg-white text-gray-800 hover:border-gray-300 hover:bg-gray-50 dark:border-[#2D333B] dark:bg-[#1B1F24] dark:text-gray-200 dark:hover:border-[#444C56] dark:hover:bg-[#232830]'
                        }`}
                      >
                        <span className="text-sm font-bold leading-tight tabular">
                          {bucket.label}
                        </span>
                        <span
                          className={`mt-0.5 text-[11px] leading-tight ${
                            isSelected
                              ? 'text-[#1D4ED8] dark:text-emerald-300/90'
                              : 'text-gray-500 dark:text-gray-400'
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
                <div className="flex items-center justify-between gap-2.5 rounded-lg border border-gray-200 bg-[#F7F9FA] px-3 py-2.5 dark:border-[#2D333B] dark:bg-[#232830]">
                  <span className="text-xs text-gray-600 dark:text-gray-300">
                    Sign in to track picks &amp; points.
                  </span>
                  <button
                    type="button"
                    onClick={() => onOpenAuth?.('login')}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-[#2563EB] px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#1D4ED8]"
                  >
                    <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
                    Sign in to play
                  </button>
                </div>
              ) : (
                <button
                  type="submit"
                  disabled={isLocked || submitting || !selectedBucket}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#2563EB] px-4 py-2 text-[13px] font-semibold text-white transition-colors hover:bg-[#1D4ED8] disabled:cursor-not-allowed disabled:bg-gray-200 disabled:text-gray-500 dark:disabled:bg-[#232830] dark:disabled:text-gray-500"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                      Locking…
                    </>
                  ) : isLocked ? (
                    <>
                      <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                      {isCompleted ? 'Match complete' : 'Locked'}
                    </>
                  ) : (
                    'Lock Pick'
                  )}
                </button>
              )}
            </form>
          )}

          {sortedHistory.length > 0 && (
            <div className="border-t cb-divider pt-3">
              <div className="mb-1.5 flex items-center justify-between">
                <h3 className="text-[11px] font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">
                  Your Picks
                </h3>
                <span className="text-[11px] text-gray-500 dark:text-gray-400 tabular">
                  {sortedHistory.length}
                </span>
              </div>

              <ul className="divide-y divide-gray-100 dark:divide-[#2D333B]/70 max-h-48 overflow-y-auto scrollbar-thin">
                {sortedHistory.map((pred, idx) => {
                  const isScored =
                    pred?.status === 'scored' ||
                    pred?.scored === true ||
                    (pred?.actualBucket != null && pred?.actualBucket !== '') ||
                    (pred?.actualRuns !== null && pred?.actualRuns !== undefined);
                  const pts = Number(pred?.points ?? 0);
                  const predKey =
                    pred?.id || pred?._id || `${pred?.innings ?? 1}-${pred?.over ?? idx}-${pred?.bucket}`;

                  return (
                    <li
                      key={predKey}
                      className="flex items-center justify-between gap-2 py-2 text-xs"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-medium text-gray-700 dark:text-gray-300 tabular shrink-0">
                          Inn {pred?.innings ?? 1} · Ov {pred?.over ?? '?'}
                        </span>
                        <span className="font-semibold text-gray-900 dark:text-gray-100 tabular">
                          {formatBucketLabel(pred?.bucket)}
                        </span>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {isScored &&
                          ((pred?.actualRuns !== null && pred?.actualRuns !== undefined) ||
                            pred?.actualBucket) && (
                            <span className="text-[11px] text-gray-500 dark:text-gray-400 tabular">
                              {pred?.actualRuns !== null && pred?.actualRuns !== undefined
                                ? `${pred.actualRuns} runs`
                                : pred.actualBucket}
                            </span>
                          )}
                        <span
                          className={`inline-flex min-w-[42px] items-center justify-center rounded border px-1.5 py-0.5 text-[11px] font-semibold tabular ${getPointsPillClasses(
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

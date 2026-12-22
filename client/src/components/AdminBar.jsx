import React, { useEffect, useState } from 'react';
import { Loader2, Pause, Play, RotateCcw, SlidersHorizontal } from 'lucide-react';

export default function AdminBar({ user, match, busy = false, onSimulate }) {
  const [confirmReset, setConfirmReset] = useState(false);

  useEffect(() => {
    if (!confirmReset) return;
    const timer = setTimeout(() => setConfirmReset(false), 5000);
    return () => clearTimeout(timer);
  }, [confirmReset]);

  if (user?.role !== 'admin') {
    return null;
  }

  const isPaused = Boolean(match?.simulatorPaused);

  const handleAction = (payload) => {
    if (busy) return;
    setConfirmReset(false);
    onSimulate?.(payload);
  };

  const handleResetClick = () => {
    if (busy) return;
    if (!confirmReset) {
      setConfirmReset(true);
      return;
    }
    setConfirmReset(false);
    onSimulate?.({ action: 'reset' });
  };

  const neutralBtn =
    'inline-flex items-center justify-center rounded-md border border-gray-300 dark:border-[#3A414B] bg-white dark:bg-[#232830] px-2.5 py-1 text-xs font-semibold text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-[#2D333B] transition-colors disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap';

  return (
    <section
      aria-label="Match controls for admin"
      className="w-full bg-[#FFFBEB] dark:bg-[#262112] border-b border-amber-200 dark:border-amber-900/60"
    >
      <div className="max-w-7xl mx-auto px-3 sm:px-6 py-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 shrink-0">
          <SlidersHorizontal
            className="h-3.5 w-3.5 text-amber-700 dark:text-amber-300"
            aria-hidden="true"
          />
          <span className="text-xs font-semibold text-amber-900 dark:text-amber-200">
            Match Controls (Admin)
          </span>
          {busy && (
            <Loader2
              className="h-3.5 w-3.5 animate-spin text-amber-700 dark:text-amber-300"
              aria-label="Applying match control action"
            />
          )}
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          <button
            type="button"
            disabled={busy}
            onClick={() => handleAction({})}
            className="inline-flex items-center justify-center rounded-md border border-[#1D4ED8] bg-[#2563EB] px-2.5 py-1 text-xs font-semibold text-white hover:bg-[#1D4ED8] transition-colors disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap"
          >
            Next Ball
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={() => handleAction({ forcedOutcome: 'wicket' })}
            className="inline-flex items-center justify-center rounded-md border border-red-300 dark:border-red-800/80 bg-white dark:bg-[#2A1517] px-2.5 py-1 text-xs font-semibold text-[#B91C1C] dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/60 transition-colors disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap"
          >
            Wicket
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={() => handleAction({ forcedOutcome: 'six' })}
            className="inline-flex items-center justify-center rounded-md border border-violet-300 dark:border-violet-800/80 bg-white dark:bg-[#221B35] px-2.5 py-1 text-xs font-semibold tabular text-[#6D28D9] dark:text-violet-300 hover:bg-violet-50 dark:hover:bg-violet-950/60 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            6
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={() => handleAction({ forcedOutcome: 'four' })}
            className="inline-flex items-center justify-center rounded-md border border-blue-300 dark:border-blue-800/80 bg-white dark:bg-[#152238] px-2.5 py-1 text-xs font-semibold tabular text-[#1D4ED8] dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-950/60 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            4
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={() => handleAction({ forcedOutcome: 'dot' })}
            className={neutralBtn}
          >
            Dot
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={() => handleAction({ forcedOutcome: 'wide' })}
            className={neutralBtn}
          >
            Wide
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={() => handleAction({ forcedOutcome: 'noball' })}
            className={neutralBtn}
          >
            No Ball
          </button>

          <span
            className="hidden sm:inline-block h-4 w-px bg-amber-300/80 dark:bg-amber-800/70 mx-0.5"
            aria-hidden="true"
          />

          <button
            type="button"
            disabled={busy}
            onClick={() => handleAction({ action: isPaused ? 'resume' : 'pause' })}
            className="inline-flex items-center gap-1 rounded-md border border-amber-400/80 dark:border-amber-700 bg-white dark:bg-[#2F2713] px-2.5 py-1 text-xs font-semibold text-amber-900 dark:text-amber-200 hover:bg-amber-100/70 dark:hover:bg-[#3B3117] transition-colors disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap"
          >
            {isPaused ? (
              <>
                <Play className="h-3 w-3" aria-hidden="true" />
                Resume
              </>
            ) : (
              <>
                <Pause className="h-3 w-3" aria-hidden="true" />
                Pause
              </>
            )}
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={handleResetClick}
            className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-semibold transition-colors disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap ${
              confirmReset
                ? 'border-[#DC2626] bg-[#DC2626] text-white hover:bg-[#B91C1C]'
                : 'border-red-300 dark:border-red-800/70 bg-white dark:bg-[#2A1517] text-[#B91C1C] dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/60'
            }`}
          >
            <RotateCcw className="h-3 w-3" aria-hidden="true" />
            {confirmReset ? 'Confirm Reset?' : 'Reset'}
          </button>
        </div>
      </div>
    </section>
  );
}

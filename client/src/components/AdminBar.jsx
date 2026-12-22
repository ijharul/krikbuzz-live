import React, { useEffect, useState } from 'react';
import { FastForward, Loader2, Pause, Play, Plus, RotateCcw, SlidersHorizontal } from 'lucide-react';

export default function AdminBar({ user, match, busy = false, onSimulate, onOpenCreateMatch }) {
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

  const handleOpenCreate = () => {
    setConfirmReset(false);
    onOpenCreateMatch?.();
  };

  const neutralBtn =
    'inline-flex items-center justify-center rounded-md border border-[#E2E8F0] dark:border-[#2A3954] bg-white dark:bg-[#131C2E] px-2.5 py-1 text-xs font-semibold text-[#334155] dark:text-[#CBD5E1] hover:bg-[#F8FAFC] dark:hover:bg-[#1A253B] transition-colors disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap';

  return (
    <section
      aria-label="Admin Match Controls"
      aria-busy={busy}
      className="w-full bg-[#FFFBEB] dark:bg-[#1B1811] border-b border-[#F3DFA8] dark:border-[#3D331E]"
    >
      <div className="w-full px-3 sm:px-6 lg:px-8 py-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 shrink-0">
          <SlidersHorizontal
            className="h-3.5 w-3.5 text-[#B45309] dark:text-[#E9C46A]"
            aria-hidden="true"
          />
          <span className="text-xs font-semibold text-[#92400E] dark:text-[#E9C46A]">
            Admin Match Controls
          </span>
          {busy && (
            <Loader2
              className="h-3.5 w-3.5 animate-spin text-[#B45309] dark:text-[#E9C46A]"
              aria-label="Applying match control action"
            />
          )}
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          <button
            type="button"
            disabled={busy}
            onClick={() => handleAction({})}
            className="kb-btn-primary inline-flex items-center justify-center rounded-md px-2.5 py-1 text-xs font-semibold disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap"
          >
            Next Ball
          </button>

          <button
            type="button"
            disabled={busy}
            aria-label="Bowl over (6 balls)"
            onClick={() => handleAction({ count: 6 })}
            className="inline-flex items-center gap-1 rounded-md border border-[#BFDBFE] dark:border-[#274472] bg-white dark:bg-[#131C2E] px-2.5 py-1 text-xs font-semibold tabular text-[#0052CC] dark:text-[#5B9BFF] hover:bg-[#EFF4FC] dark:hover:bg-[#16243D] transition-colors disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap"
          >
            <FastForward className="h-3 w-3" aria-hidden="true" />
            Bowl Over (6)
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={() => handleAction({ forcedOutcome: 'wicket' })}
            className="inline-flex items-center justify-center rounded-md border border-[#FCA5A5] dark:border-[#5C2629] bg-white dark:bg-[#131C2E] px-2.5 py-1 text-xs font-semibold text-[#B91C1C] dark:text-[#F87171] hover:bg-[#FEF2F2] dark:hover:bg-[#2A1719] transition-colors disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap"
          >
            Wicket
          </button>

          <button
            type="button"
            disabled={busy}
            aria-label="Simulate six"
            onClick={() => handleAction({ forcedOutcome: 'six' })}
            className="inline-flex items-center justify-center rounded-md border border-[#C4B5FD] dark:border-[#3F366A] bg-white dark:bg-[#131C2E] px-2.5 py-1 text-xs font-semibold tabular text-[#5B4BC4] dark:text-[#A59BF2] hover:bg-[#F5F3FF] dark:hover:bg-[#1E1A33] transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            6
          </button>

          <button
            type="button"
            disabled={busy}
            aria-label="Simulate four"
            onClick={() => handleAction({ forcedOutcome: 'four' })}
            className="inline-flex items-center justify-center rounded-md border border-[#BFDBFE] dark:border-[#274472] bg-white dark:bg-[#131C2E] px-2.5 py-1 text-xs font-semibold tabular text-[#0052CC] dark:text-[#5B9BFF] hover:bg-[#EFF4FC] dark:hover:bg-[#16243D] transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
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
            className="hidden sm:inline-block h-4 w-px bg-[#E6CE8A] dark:bg-[#4A3F25] mx-0.5"
            aria-hidden="true"
          />

          <button
            type="button"
            disabled={busy}
            onClick={() => handleAction({ action: isPaused ? 'resume' : 'pause' })}
            className="inline-flex items-center gap-1 rounded-md border border-[#E6CE8A] dark:border-[#4A3F25] bg-white dark:bg-[#131C2E] px-2.5 py-1 text-xs font-semibold text-[#92400E] dark:text-[#E9C46A] hover:bg-[#FEF3C7] dark:hover:bg-[#2A2417] transition-colors disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap"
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
                ? 'border-[#DC2626] bg-[#DC2626] text-white hover:bg-[#B91C1C] dark:border-[#E14A4A] dark:bg-[#E14A4A]'
                : 'border-[#FCA5A5] dark:border-[#5C2629] bg-white dark:bg-[#131C2E] text-[#B91C1C] dark:text-[#F87171] hover:bg-[#FEF2F2] dark:hover:bg-[#2A1719]'
            }`}
          >
            <RotateCcw className="h-3 w-3" aria-hidden="true" />
            {confirmReset ? 'Confirm Reset?' : 'Reset'}
          </button>

          <span
            className="hidden sm:inline-block h-4 w-px bg-[#E6CE8A] dark:bg-[#4A3F25] mx-0.5"
            aria-hidden="true"
          />

          <button
            type="button"
            onClick={handleOpenCreate}
            className="inline-flex items-center gap-1 rounded-md border border-[#0052CC]/40 dark:border-[#5B9BFF]/45 bg-[#EFF4FC] dark:bg-[#16243D] px-2.5 py-1 text-xs font-semibold text-[#0052CC] dark:text-[#5B9BFF] hover:bg-[#DCE9FB] dark:hover:bg-[#1D2F4E] transition-colors whitespace-nowrap"
          >
            <Plus className="h-3 w-3" aria-hidden="true" />
            New Match
          </button>
        </div>
      </div>
    </section>
  );
}

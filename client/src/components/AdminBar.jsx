import React, { useEffect, useState } from 'react';
import {
  CircleDot,
  Flame,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  ShieldAlert,
  StepForward,
  Zap
} from 'lucide-react';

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

  return (
    <section
      aria-label="Director controls"
      className="border-b border-red-500/35 bg-gradient-to-r from-red-950/55 via-[#131726]/95 to-amber-950/40"
    >
      <div className="max-w-7xl mx-auto px-3 sm:px-6 py-2 flex flex-wrap items-center justify-between gap-2">
        {/* Label */}
        <div className="flex items-center gap-2 shrink-0">
          <span className="inline-flex items-center gap-1.5 rounded-md border border-red-500/45 bg-red-500/15 px-2 py-0.5 text-[10px] font-extrabold tracking-widest text-red-300 uppercase">
            <ShieldAlert className="h-3 w-3" aria-hidden="true" />
            DIRECTOR CONTROLS
          </span>
          {busy && (
            <Loader2
              className="h-3.5 w-3.5 animate-spin text-amber-300"
              aria-label="Executing simulator command"
            />
          )}
        </div>

        {/* Control Buttons */}
        <div className="flex items-center gap-1.5 flex-wrap">
          <button
            type="button"
            disabled={busy}
            onClick={() => handleAction({})}
            className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/45 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-bold text-emerald-200 hover:bg-emerald-500/25 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <StepForward className="h-3 w-3" aria-hidden="true" />
            Next Ball
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={() => handleAction({ forcedOutcome: 'wicket' })}
            className="inline-flex items-center gap-1 rounded-lg border border-red-500/50 bg-red-500/20 px-2.5 py-1 text-[11px] font-bold text-red-200 hover:bg-red-500/30 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Flame className="h-3 w-3" aria-hidden="true" />
            Wicket
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={() => handleAction({ forcedOutcome: 'six' })}
            className="inline-flex items-center gap-1 rounded-lg border border-indigo-500/50 bg-indigo-500/20 px-2.5 py-1 text-[11px] font-bold text-indigo-200 hover:bg-indigo-500/30 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Zap className="h-3 w-3" aria-hidden="true" />
            Six
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={() => handleAction({ forcedOutcome: 'four' })}
            className="inline-flex items-center gap-1 rounded-lg border border-amber-500/50 bg-amber-500/20 px-2.5 py-1 text-[11px] font-bold text-amber-200 hover:bg-amber-500/30 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            Four
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={() => handleAction({ forcedOutcome: 'dot' })}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800/80 px-2.5 py-1 text-[11px] font-semibold text-slate-200 hover:bg-slate-700/80 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <CircleDot className="h-3 w-3 text-slate-400" aria-hidden="true" />
            Dot
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={() => handleAction({ forcedOutcome: 'wide' })}
            className="inline-flex items-center gap-1 rounded-lg border border-amber-500/35 bg-slate-800/90 px-2.5 py-1 text-[11px] font-semibold text-amber-200/90 hover:bg-slate-700/90 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            Wide
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={() => handleAction({ forcedOutcome: 'noball' })}
            className="inline-flex items-center gap-1 rounded-lg border border-amber-500/35 bg-slate-800/90 px-2.5 py-1 text-[11px] font-semibold text-amber-200/90 hover:bg-slate-700/90 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            No-Ball
          </button>

          <span className="hidden sm:inline-block h-4 w-px bg-slate-700/80 mx-0.5" aria-hidden="true" />

          <button
            type="button"
            disabled={busy}
            onClick={() => handleAction({ action: isPaused ? 'resume' : 'pause' })}
            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-bold transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${
              isPaused
                ? 'border-emerald-500/50 bg-emerald-500/20 text-emerald-200 hover:bg-emerald-500/30'
                : 'border-amber-500/45 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25'
            }`}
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
            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-bold transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${
              confirmReset
                ? 'border-red-400 bg-red-600 text-white hover:bg-red-500 shadow-wicket-glow'
                : 'border-red-500/40 bg-red-950/60 text-red-300 hover:bg-red-900/60'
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

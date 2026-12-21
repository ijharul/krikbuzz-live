import React from 'react';
import {
  Bell,
  BellOff,
  ChevronDown,
  Loader2,
  LogIn,
  LogOut,
  Radio,
  RefreshCw,
  RotateCcw,
  Shield
} from 'lucide-react';

function getInitials(name, email) {
  const source = (name || email || 'F').trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

function getStatusConfig(wsStatus, isOffline, lastSeq) {
  if (isOffline || wsStatus === 'offline') {
    return {
      key: 'offline',
      containerClass: 'border-red-500/40 bg-red-500/10 text-red-300',
      dotClass: 'bg-red-400',
      pulse: false,
      spin: false,
      label: 'OFFLINE',
      seqText: null
    };
  }
  if (wsStatus === 'live') {
    return {
      key: 'live',
      containerClass: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300',
      dotClass: 'bg-emerald-400',
      pulse: true,
      spin: false,
      label: 'LIVE',
      seqText: `#${Number(lastSeq || 0)}`
    };
  }
  if (wsStatus === 'replaying') {
    return {
      key: 'replaying',
      containerClass: 'border-indigo-500/40 bg-indigo-500/15 text-indigo-200',
      dotClass: 'bg-indigo-400',
      pulse: false,
      spin: true,
      label: 'SYNCING...',
      seqText: null
    };
  }
  if (wsStatus === 'reconnecting') {
    return {
      key: 'reconnecting',
      containerClass: 'border-amber-500/40 bg-amber-500/10 text-amber-300',
      dotClass: 'bg-amber-400',
      pulse: true,
      spin: false,
      label: 'RECONNECTING...',
      seqText: null
    };
  }
  return {
    key: 'connecting',
    containerClass: 'border-slate-700/80 bg-slate-800/70 text-slate-300',
    dotClass: 'bg-slate-400',
    pulse: true,
    spin: false,
    label: 'CONNECTING...',
    seqText: null
  };
}

export default function Header({
  matches = [],
  activeMatchId,
  onSelectMatch,
  wsStatus = 'connecting',
  lastSeq = 0,
  replayCount = 0,
  isOffline = false,
  user,
  onOpenAuth,
  onLogout,
  pushEnabled = false,
  pushBusy = false,
  onTogglePush,
  onRefresh
}) {
  const status = getStatusConfig(wsStatus, isOffline, lastSeq);
  const showReplayPill = replayCount > 0 && wsStatus === 'live' && !isOffline;
  const isAdmin = user?.role === 'admin';
  const showMatchSelector = Array.isArray(matches) && matches.length > 1;

  return (
    <header className="sticky top-0 z-40 w-full stadium-glass border-b border-slate-800/80">
      <div className="max-w-7xl mx-auto px-3 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-2 min-w-0">
        {/* Left: Brand Mark + Optional Match Selector + Live Status */}
        <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
          <div className="flex items-center gap-2 shrink-0">
            <div
              className="relative flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-500/25 via-stadium-card to-indigo-500/25 border border-emerald-500/40 shadow-stadium-glow"
              aria-hidden="true"
            >
              <Radio className="h-4 w-4 sm:h-[18px] sm:w-[18px] text-emerald-300" />
              <span className="absolute -top-0.5 -right-0.5 h-2 w-2 rounded-full bg-emerald-400 ring-2 ring-[#070B12]" />
            </div>
            <div className="flex items-center gap-1.5">
              <span className="text-sm sm:text-base font-extrabold tracking-tight text-white leading-none">
                Krikbuzz
              </span>
              <span className="rounded-md bg-emerald-500/15 border border-emerald-500/40 px-1.5 py-0.5 text-[10px] font-bold tracking-wider text-emerald-300 uppercase leading-none">
                LIVE
              </span>
            </div>
          </div>

          {showMatchSelector && (
            <div className="relative hidden md:flex items-center min-w-0 max-w-[230px]">
              <select
                aria-label="Select match"
                value={activeMatchId || ''}
                onChange={(e) => onSelectMatch?.(e.target.value)}
                className="w-full appearance-none truncate rounded-xl border border-slate-700/80 bg-[#0F172A] pl-3 pr-8 py-1.5 text-xs font-semibold text-slate-100 hover:border-slate-600 focus:border-emerald-500/60 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60 transition-colors cursor-pointer"
              >
                {matches.map((m) => {
                  const id = m.id || m.matchId;
                  const label = m.shortTitle || m.title || id;
                  return (
                    <option key={id} value={id} className="bg-[#0F172A] text-slate-100">
                      {label}
                      {m.format ? ` (${m.format})` : ''}
                    </option>
                  );
                })}
              </select>
              <ChevronDown
                className="pointer-events-none absolute right-2.5 h-3.5 w-3.5 text-slate-400"
                aria-hidden="true"
              />
            </div>
          )}

          {/* Connection Status Pill */}
          <div className="flex items-center gap-1.5 min-w-0">
            <span
              role="status"
              aria-live="polite"
              aria-label={`Broadcast status: ${status.label}${status.seqText ? ` sequence ${lastSeq}` : ''}`}
              className={`inline-flex items-center gap-1.5 rounded-full border px-2 sm:px-2.5 py-1 text-[10px] sm:text-[11px] font-semibold tracking-wide whitespace-nowrap ${status.containerClass}`}
            >
              {status.spin ? (
                <Loader2 className="h-3 w-3 animate-spin text-indigo-300 shrink-0" aria-hidden="true" />
              ) : (
                <span className="relative flex h-2 w-2 shrink-0" aria-hidden="true">
                  {status.pulse && (
                    <span
                      className={`absolute inline-flex h-full w-full rounded-full opacity-75 animate-ping ${status.dotClass}`}
                    />
                  )}
                  <span className={`relative inline-flex h-2 w-2 rounded-full ${status.dotClass}`} />
                </span>
              )}
              <span className="truncate max-w-[78px] sm:max-w-none">{status.label}</span>
              {status.seqText && (
                <span className="hidden sm:inline font-mono tabular text-emerald-200/90">
                  · {status.seqText}
                </span>
              )}
            </span>

            {showReplayPill && (
              <span
                className="hidden sm:inline-flex items-center gap-1 rounded-full border border-indigo-500/40 bg-indigo-500/15 px-2 py-1 text-[10px] font-mono font-semibold tabular text-indigo-200 whitespace-nowrap animate-ball-in"
                title={`Replayed ${replayCount} missed deliveries`}
              >
                <RotateCcw className="h-2.5 w-2.5 text-indigo-300" aria-hidden="true" />
                REPLAYED {replayCount}
              </span>
            )}
          </div>
        </div>

        {/* Right: Actions */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {onRefresh && (
            <button
              type="button"
              onClick={onRefresh}
              aria-label="Refresh match"
              title="Refresh match"
              className="flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center rounded-xl border border-slate-800/90 bg-[#0F172A]/80 text-slate-300 hover:text-white hover:border-slate-700 hover:bg-slate-800/80 transition-colors focus-visible:ring-2 focus-visible:ring-emerald-500"
            >
              <RefreshCw className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
            </button>
          )}

          {onTogglePush && (
            <button
              type="button"
              onClick={onTogglePush}
              disabled={pushBusy}
              aria-pressed={pushEnabled}
              aria-label={pushEnabled ? 'Disable wicket push alerts' : 'Enable wicket push alerts'}
              title={pushEnabled ? 'Wicket alerts enabled' : 'Enable wicket alerts'}
              className={`flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center rounded-xl border transition-colors focus-visible:ring-2 focus-visible:ring-emerald-500 disabled:opacity-60 disabled:cursor-wait ${
                pushEnabled
                  ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25'
                  : 'border-slate-800/90 bg-[#0F172A]/80 text-slate-300 hover:text-white hover:border-slate-700 hover:bg-slate-800/80'
              }`}
            >
              {pushBusy ? (
                <Loader2 className="h-3.5 w-3.5 sm:h-4 sm:w-4 animate-spin" />
              ) : pushEnabled ? (
                <Bell className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
              ) : (
                <BellOff className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
              )}
            </button>
          )}

          {user ? (
            <div className="flex items-center gap-1.5 rounded-xl border border-slate-800/90 bg-[#0F172A]/90 pl-1.5 pr-1 py-1">
              <div
                className="flex h-6 w-6 sm:h-7 sm:w-7 items-center justify-center rounded-lg bg-gradient-to-br from-emerald-500/30 to-indigo-500/30 border border-emerald-500/30 text-[10px] sm:text-[11px] font-bold text-white shrink-0"
                aria-hidden="true"
              >
                {getInitials(user.name, user.email)}
              </div>
              <span className="hidden sm:inline max-w-[100px] truncate text-xs font-semibold text-slate-100">
                {user.name || user.email}
              </span>
              {isAdmin && (
                <span className="hidden sm:inline-flex items-center gap-0.5 rounded-md border border-red-500/40 bg-red-500/15 px-1.5 py-0.5 text-[10px] font-bold tracking-wider text-red-300 uppercase">
                  <Shield className="h-2.5 w-2.5" aria-hidden="true" />
                  ADMIN
                </span>
              )}
              <button
                type="button"
                onClick={onLogout}
                aria-label="Sign out"
                title="Sign out"
                className="flex h-6 w-6 sm:h-7 sm:w-7 items-center justify-center rounded-lg text-slate-400 hover:text-red-300 hover:bg-red-500/10 transition-colors focus-visible:ring-2 focus-visible:ring-emerald-500"
              >
                <LogOut className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => onOpenAuth?.('login')}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-2.5 sm:px-3.5 py-1.5 sm:py-2 text-xs font-bold text-slate-950 hover:bg-emerald-400 transition-colors shadow-sm focus-visible:ring-2 focus-visible:ring-emerald-300 whitespace-nowrap"
            >
              <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Sign In</span>
            </button>
          )}
        </div>
      </div>

      {/* Compact mobile match selector + replay pill row */}
      {(showMatchSelector || showReplayPill) && (
        <div className="md:hidden border-t border-slate-800/70 px-3 py-1.5 flex items-center justify-between gap-2 bg-[#070B12]/70">
          {showMatchSelector ? (
            <div className="relative flex-1 min-w-0">
              <select
                aria-label="Select match"
                value={activeMatchId || ''}
                onChange={(e) => onSelectMatch?.(e.target.value)}
                className="w-full appearance-none truncate rounded-lg border border-slate-800 bg-[#0F172A] pl-2.5 pr-7 py-1 text-xs font-semibold text-slate-100 focus:border-emerald-500/60 focus:outline-none"
              >
                {matches.map((m) => {
                  const id = m.id || m.matchId;
                  const label = m.shortTitle || m.title || id;
                  return (
                    <option key={id} value={id} className="bg-[#0F172A] text-slate-100">
                      {label}
                      {m.format ? ` (${m.format})` : ''}
                    </option>
                  );
                })}
              </select>
              <ChevronDown
                className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400"
                aria-hidden="true"
              />
            </div>
          ) : (
            <span />
          )}

          {showReplayPill && (
            <span className="shrink-0 inline-flex items-center gap-1 rounded-full border border-indigo-500/40 bg-indigo-500/15 px-2 py-0.5 text-[10px] font-mono font-semibold tabular text-indigo-200 whitespace-nowrap">
              <RotateCcw className="h-2.5 w-2.5 text-indigo-300" aria-hidden="true" />
              REPLAYED {replayCount}
            </span>
          )}
        </div>
      )}
    </header>
  );
}

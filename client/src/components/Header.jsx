import React from 'react';
import {
  Bell,
  BellOff,
  Loader2,
  LogOut,
  Moon,
  RefreshCw,
  Sun
} from 'lucide-react';

function getInitials(name, email) {
  const source = String(name || email || 'U').trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

function getFirstName(name, email) {
  const trimmed = String(name || '').trim();
  if (trimmed) return trimmed.split(/\s+/)[0];
  const mail = String(email || '').trim();
  if (mail.includes('@')) return mail.split('@')[0];
  return mail || 'Fan';
}

function getStatusConfig(wsStatus, isOffline) {
  if (isOffline || wsStatus === 'offline') {
    return {
      key: 'offline',
      label: 'Offline',
      dotClass: 'bg-gray-300',
      pulse: false,
      spin: false,
      pillClass: 'bg-black/25 text-white/90'
    };
  }
  if (wsStatus === 'live') {
    return {
      key: 'live',
      label: 'Live',
      dotClass: 'bg-[#FF4D4F]',
      pulse: true,
      spin: false,
      pillClass: 'bg-black/15 text-white'
    };
  }
  if (wsStatus === 'replaying') {
    return {
      key: 'replaying',
      label: 'Syncing…',
      dotClass: 'bg-white',
      pulse: false,
      spin: true,
      pillClass: 'bg-black/20 text-white'
    };
  }
  if (wsStatus === 'reconnecting') {
    return {
      key: 'reconnecting',
      label: 'Reconnecting…',
      dotClass: 'bg-[#FBBF24]',
      pulse: true,
      spin: false,
      pillClass: 'bg-black/20 text-amber-50'
    };
  }
  return {
    key: 'connecting',
    label: 'Connecting…',
    dotClass: 'bg-white/75',
    pulse: true,
    spin: false,
    pillClass: 'bg-black/15 text-white/90'
  };
}

function CricketBallMark() {
  return (
    <svg
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className="shrink-0"
    >
      <circle cx="12" cy="12" r="10.25" stroke="white" strokeWidth="1.75" />
      <path
        d="M5.4 6.2C8.4 9.2 10.2 12.8 10.6 18.9"
        stroke="white"
        strokeWidth="1.25"
        strokeDasharray="2 1.8"
        strokeLinecap="round"
      />
      <path
        d="M13.4 5.1C13.8 11.2 15.6 14.8 18.6 17.8"
        stroke="white"
        strokeWidth="1.25"
        strokeDasharray="2 1.8"
        strokeLinecap="round"
      />
    </svg>
  );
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
  onRefresh,
  theme = 'light',
  onToggleTheme
}) {
  // Keep signature compatible with match-aware callers (switcher lives in MatchStrip).
  void matches;
  void activeMatchId;
  void onSelectMatch;

  const status = getStatusConfig(wsStatus, isOffline);
  const showReplayPill = replayCount > 0 && wsStatus === 'live' && !isOffline;
  const isAdmin = user?.role === 'admin';
  const seqNumber = Number(lastSeq || 0);
  const statusTooltip =
    seqNumber > 0 ? `Stream seq #${seqNumber}` : `Connection status: ${status.label}`;
  const isDark = theme === 'dark';

  return (
    <header className="sticky top-0 z-40 w-full bg-turf dark:bg-[#0D5B47] border-b border-[#007D60] dark:border-[#094233]">
      <div className="max-w-7xl mx-auto px-2.5 sm:px-6 h-[50px] flex items-center justify-between gap-1.5 sm:gap-2 min-w-0">
        {/* Left: Brand Mark + Live Status */}
        <div className="flex items-center gap-1.5 sm:gap-3 min-w-0">
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0 select-none">
            <CricketBallMark />
            <span className="text-[17px] sm:text-[19px] font-extrabold tracking-tight text-white leading-none lowercase">
              krikbuzz
            </span>
          </div>

          <span className="hidden sm:inline-block h-4 w-px bg-white/25 shrink-0" aria-hidden="true" />

          <div className="flex items-center gap-1.5 min-w-0">
            <span
              role="status"
              aria-live="polite"
              aria-label={`Broadcast status: ${status.label}`}
              title={statusTooltip}
              className={`inline-flex items-center gap-1 sm:gap-1.5 rounded-full px-2 sm:px-2.5 py-0.5 text-[10px] sm:text-[11px] font-semibold tracking-wide whitespace-nowrap shrink-0 ${status.pillClass}`}
            >
              {status.spin ? (
                <Loader2 className="h-3 w-3 animate-spin text-white shrink-0" aria-hidden="true" />
              ) : (
                <span className="relative flex h-2 w-2 shrink-0" aria-hidden="true">
                  {status.pulse && (
                    <span
                      className={`absolute inline-flex h-full w-full rounded-full opacity-75 animate-ping ${status.dotClass}`}
                    />
                  )}
                  <span
                    className={`relative inline-flex h-2 w-2 rounded-full ring-1 ring-white/50 ${status.dotClass}`}
                  />
                </span>
              )}
              <span>{status.label}</span>
            </span>

            {showReplayPill && (
              <span
                className="hidden md:inline-flex items-center rounded-full bg-white/15 px-2.5 py-0.5 text-[11px] font-medium tabular text-white whitespace-nowrap animate-toast-in"
                title={`Synced ${replayCount} missed deliveries after reconnect`}
              >
                Synced {replayCount} missed {replayCount === 1 ? 'ball' : 'balls'}
              </span>
            )}
          </div>
        </div>

        {/* Right: Utility Icons & Auth */}
        <nav aria-label="Header actions" className="flex items-center gap-0.5 sm:gap-1.5 shrink-0">
          {onRefresh && (
            <button
              type="button"
              onClick={onRefresh}
              aria-label="Refresh match"
              title="Refresh match"
              className="hidden sm:flex h-8 w-8 items-center justify-center rounded-md text-white/90 hover:text-white hover:bg-white/15 transition-colors focus-visible:outline-white"
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
            </button>
          )}

          {onTogglePush && (
            <button
              type="button"
              onClick={onTogglePush}
              disabled={pushBusy}
              aria-pressed={pushEnabled}
              aria-label={pushEnabled ? 'Disable wicket alerts' : 'Enable wicket alerts'}
              title={pushEnabled ? 'Wicket alerts on' : 'Enable wicket alerts'}
              className={`relative flex h-8 w-8 items-center justify-center rounded-md transition-colors focus-visible:outline-white disabled:opacity-60 disabled:cursor-wait ${
                pushEnabled
                  ? 'bg-white/20 text-white hover:bg-white/25'
                  : 'text-white/90 hover:text-white hover:bg-white/15'
              }`}
            >
              {pushBusy ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : pushEnabled ? (
                <>
                  <Bell className="h-4 w-4" aria-hidden="true" />
                  <span
                    className="absolute top-1.5 right-1.5 h-1.5 w-1.5 rounded-full bg-[#FBBF24]"
                    aria-hidden="true"
                  />
                </>
              ) : (
                <BellOff className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          )}

          {onToggleTheme && (
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
              title={isDark ? 'Light mode' : 'Dark mode'}
              className="flex h-8 w-8 items-center justify-center rounded-md text-white/90 hover:text-white hover:bg-white/15 transition-colors focus-visible:outline-white"
            >
              {isDark ? (
                <Sun className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Moon className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          )}

          <span className="hidden sm:inline-block h-4 w-px bg-white/25 mx-1 shrink-0" aria-hidden="true" />

          {user ? (
            <div className="flex items-center gap-1.5">
              <div className="flex items-center gap-1.5">
                <span
                  className="flex h-7 w-7 items-center justify-center rounded-full bg-white/20 text-[11px] font-bold text-white shrink-0"
                  aria-hidden="true"
                >
                  {getInitials(user.name, user.email)}
                </span>
                <div className="hidden sm:flex items-baseline gap-1.5 leading-none">
                  <span className="text-xs font-semibold text-white max-w-[96px] truncate">
                    {getFirstName(user.name, user.email)}
                  </span>
                  {isAdmin && (
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-amber-200">
                      Admin
                    </span>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={onLogout}
                aria-label="Sign out"
                title="Sign out"
                className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-white/90 hover:text-white hover:bg-white/15 transition-colors focus-visible:outline-white whitespace-nowrap"
              >
                <LogOut className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="hidden md:inline">Sign out</span>
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => onOpenAuth?.('login')}
              className="inline-flex items-center rounded-full border border-white/75 px-3 py-1 text-xs font-semibold text-white hover:bg-white/15 transition-colors focus-visible:outline-white whitespace-nowrap"
            >
              Sign in
            </button>
          )}
        </nav>
      </div>
    </header>
  );
}

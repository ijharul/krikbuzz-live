import React from 'react';
import {
  Bell,
  BellOff,
  ChevronDown,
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
      dotClass: 'bg-[#94A3B8]',
      pulse: false,
      spin: false,
      pillClass:
        'bg-[#F1F5F9] text-[#475569] border border-[#E2E8F0] dark:bg-[#1A253B] dark:text-[#B4C0D3] dark:border-[#233048]'
    };
  }
  if (wsStatus === 'replaying') {
    return {
      key: 'replaying',
      label: 'Syncing…',
      dotClass: 'bg-[#0052CC] dark:bg-[#5B9BFF]',
      pulse: false,
      spin: true,
      pillClass:
        'bg-[#EFF4FC] text-[#0052CC] border border-[#D4E2F7] dark:bg-[#1A253B] dark:text-[#5B9BFF] dark:border-[#273856]'
    };
  }
  if (wsStatus === 'reconnecting') {
    return {
      key: 'reconnecting',
      label: 'Reconnecting…',
      dotClass: 'bg-[#D97706] dark:bg-[#E9C46A]',
      pulse: true,
      spin: false,
      pillClass:
        'bg-[#FFFBEB] text-[#92400E] border border-[#F5D08A] dark:bg-[#2A2417] dark:text-[#E9C46A] dark:border-[#4A3F25]'
    };
  }
  return {
    key: 'connecting',
    label: 'Syncing…',
    dotClass: 'bg-[#64748B] dark:bg-[#8E9FB8]',
    pulse: true,
    spin: false,
    pillClass:
      'bg-[#F1F5F9] text-[#475569] border border-[#E2E8F0] dark:bg-[#1A253B] dark:text-[#B4C0D3] dark:border-[#233048]'
  };
}

function BrandMark() {
  return (
    <span
      className="flex h-[26px] w-[26px] shrink-0 items-center justify-center rounded-md bg-[#0B1B32] dark:bg-[#1D63FF]"
      aria-hidden="true"
    >
      <svg
        width="16"
        height="16"
        viewBox="0 0 16 16"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <path
          d="M4.5 3.75V12.5M8 3.75V12.5M11.5 3.75V12.5"
          stroke="white"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
        <path
          d="M3.75 3.75H7.15M8.85 3.75H12.25"
          stroke="white"
          strokeWidth="1.4"
          strokeLinecap="round"
        />
      </svg>
    </span>
  );
}

function getMatchShortLabel(match) {
  if (match?.shortTitle) return match.shortTitle;
  const a = match?.teamA?.code || 'TMA';
  const b = match?.teamB?.code || 'TMB';
  return `${a} vs ${b}`;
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
  const status = getStatusConfig(wsStatus, isOffline);
  const showReplayPill = replayCount > 0 && wsStatus === 'live' && !isOffline;
  const showConnectionBadge = isOffline || wsStatus !== 'live';
  const isAdmin = user?.role === 'admin';
  const seqNumber = Number(lastSeq || 0);
  const statusTooltip =
    seqNumber > 0 ? `Stream seq #${seqNumber}` : `Connection status: ${status.label}`;
  const isDark = theme === 'dark';

  const ghostBtn =
    'relative flex h-8 w-8 items-center justify-center rounded-lg text-[#475569] hover:text-[#0F172A] hover:bg-[#F1F5F9] dark:text-[#8E9FB8] dark:hover:text-[#EEF2F6] dark:hover:bg-[#1A253B] transition-colors disabled:opacity-50 disabled:cursor-wait';

  return (
    <header className="sticky top-0 z-40 w-full bg-white dark:bg-[#0C1220] border-b border-[#E2E8F0] dark:border-[#1E2A40]">
      <div className="w-full max-w-[1600px] mx-auto px-3 sm:px-5 lg:px-6 h-14 flex items-center justify-between gap-3 min-w-0">
        {/* Left: Brand Mark + Desktop Breadcrumb + Mobile Match Selector + Non-live Sync Status */}
        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
          <div className="flex items-center gap-2 shrink-0 select-none">
            <BrandMark />
            <span className="text-[17px] font-bold tracking-tight text-[#0F172A] dark:text-[#EEF2F6] leading-none">
              Krikbuzz
            </span>
          </div>

          <div className="hidden lg:flex items-center gap-3 shrink-0" aria-hidden="true">
            <span className="h-4 w-px bg-[#E2E8F0] dark:bg-[#233048]" />
            <span className="text-xs font-medium text-[#64748B] dark:text-[#8E9FB8] tracking-tight">
              Live Match Centre
            </span>
          </div>

          {/* Mobile compact match switcher (replaces extra ticker bar) */}
          {Array.isArray(matches) && matches.length > 0 && (
            <div className="relative lg:hidden min-w-0 max-w-[148px] sm:max-w-[190px]">
              <select
                aria-label="Select match"
                value={activeMatchId || ''}
                onChange={(e) => onSelectMatch?.(e.target.value)}
                className="w-full appearance-none rounded-lg border border-[#E2E8F0] dark:border-[#233048] bg-[#F8FAFC] dark:bg-[#131C2E] pl-2.5 pr-7 py-1 text-xs font-semibold text-[#0F172A] dark:text-[#EEF2F6] truncate cursor-pointer hover:border-[#CBD5E1] dark:hover:border-[#334566] transition-colors"
              >
                {matches.map((m) => {
                  const id = m.id || m.matchId;
                  return (
                    <option
                      key={id}
                      value={id}
                      className="bg-white dark:bg-[#131C2E] text-[#0F172A] dark:text-[#EEF2F6]"
                    >
                      {getMatchShortLabel(m)}
                    </option>
                  );
                })}
              </select>
              <ChevronDown
                className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#64748B] dark:text-[#8E9FB8]"
                aria-hidden="true"
              />
            </div>
          )}

          {/* Connection status badge ONLY when not normal 'live', or brief post-reconnect replay chip */}
          {(showConnectionBadge || showReplayPill) && (
            <div className="flex items-center gap-2 min-w-0">
              {showConnectionBadge && (
                <span
                  role="status"
                  aria-live="polite"
                  title={statusTooltip}
                  className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold whitespace-nowrap shrink-0 ${status.pillClass}`}
                >
                  {status.spin ? (
                    <Loader2 className="h-3 w-3 animate-spin shrink-0" aria-hidden="true" />
                  ) : (
                    <span
                      className={`h-1.5 w-1.5 rounded-full shrink-0 ${status.dotClass} ${
                        status.pulse ? 'animate-pulse' : ''
                      }`}
                      aria-hidden="true"
                    />
                  )}
                  <span className="hidden sm:inline">{status.label}</span>
                  <span className="sm:hidden sr-only">{status.label}</span>
                </span>
              )}

              {showReplayPill && (
                <span
                  role="status"
                  aria-live="polite"
                  className="hidden sm:inline-flex items-center rounded-full bg-[#EFF4FC] text-[#0052CC] border border-[#D4E2F7] dark:bg-[#1A253B] dark:text-[#5B9BFF] dark:border-[#273856] px-2.5 py-0.5 text-[11px] font-semibold tabular whitespace-nowrap animate-toast-in"
                  title={
                    seqNumber > 0
                      ? `Synced ${replayCount} missed deliveries · Stream seq #${seqNumber}`
                      : `Synced ${replayCount} missed deliveries after reconnect`
                  }
                >
                  Synced +{replayCount}
                </span>
              )}
            </div>
          )}
        </div>

        {/* Right: Utility Icons & Auth */}
        <nav aria-label="Header actions" className="flex items-center gap-1 shrink-0">
          {onRefresh && (
            <button
              type="button"
              onClick={onRefresh}
              aria-label="Refresh match"
              title="Refresh match"
              className={`hidden sm:flex ${ghostBtn}`}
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
              className={`${ghostBtn} ${
                pushEnabled
                  ? 'bg-[#EFF4FC] text-[#0052CC] hover:bg-[#E1ECFC] dark:bg-[#1A253B] dark:text-[#5B9BFF] dark:hover:bg-[#22304A]'
                  : ''
              }`}
            >
              {pushBusy ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : pushEnabled ? (
                <>
                  <Bell className="h-4 w-4" aria-hidden="true" />
                  <span
                    className="absolute top-1.5 right-1.5 h-1.5 w-1.5 rounded-full bg-[#0052CC] dark:bg-[#5B9BFF]"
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
              className={ghostBtn}
            >
              {isDark ? (
                <Sun className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Moon className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          )}

          <span
            className="hidden sm:inline-block h-4 w-px bg-[#E2E8F0] dark:bg-[#233048] mx-1.5 shrink-0"
            aria-hidden="true"
          />

          {user ? (
            <div className="flex items-center gap-1.5">
              <div className="flex items-center gap-2">
                <span
                  className="flex h-7 w-7 items-center justify-center rounded-full bg-[#EFF4FC] text-[#0052CC] border border-[#D4E2F7] dark:bg-[#1A253B] dark:text-[#5B9BFF] dark:border-[#273856] text-[11px] font-bold shrink-0"
                  aria-hidden="true"
                >
                  {getInitials(user.name, user.email)}
                </span>
                <div className="hidden sm:flex items-baseline gap-1.5 leading-none">
                  <span className="text-xs font-semibold text-[#0F172A] dark:text-[#EEF2F6] max-w-[96px] truncate">
                    {getFirstName(user.name, user.email)}
                  </span>
                  {isAdmin && (
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-[#B45309] dark:text-[#E9C46A]">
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
                className={ghostBtn}
              >
                <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => onOpenAuth?.('login')}
              className="kb-btn-primary inline-flex items-center rounded-lg px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap"
            >
              Sign in
            </button>
          )}
        </nav>
      </div>
    </header>
  );
}

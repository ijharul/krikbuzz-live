import React, { useEffect, useRef, useState } from 'react';
import {
  Bell,
  BellOff,
  ChevronDown,
  Loader2,
  LogOut,
  Moon,
  Plus,
  RefreshCw,
  Sun,
  Volume2,
  VolumeX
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
        'bg-[#F1F5F9] text-[#475569] border border-[#E2E8F0] dark:bg-[#262626] dark:text-[#C2C2C2] dark:border-[#2E2E2E]'
    };
  }
  if (wsStatus === 'replaying') {
    return {
      key: 'replaying',
      label: 'Syncing…',
      dotClass: 'bg-[#0052CC] dark:bg-[#F5F5F5]',
      pulse: false,
      spin: true,
      pillClass:
        'bg-[#EFF4FC] text-[#0052CC] border border-[#D4E2F7] dark:bg-[#262626] dark:text-[#F5F5F5] dark:border-[#363636]'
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
        'bg-[#FFFBEB] text-[#92400E] border border-[#F5D08A] dark:bg-[#2A2417] dark:text-[#E9C46A] dark:border-[#3A3A3A]'
    };
  }
  return {
    key: 'connecting',
    label: 'Syncing…',
    dotClass: 'bg-[#64748B] dark:bg-[#8A8A8A]',
    pulse: true,
    spin: false,
    pillClass:
      'bg-[#F1F5F9] text-[#475569] border border-[#E2E8F0] dark:bg-[#262626] dark:text-[#C2C2C2] dark:border-[#2E2E2E]'
  };
}

function BrandMark() {
  return (
    <span
      className="flex h-[26px] w-[26px] shrink-0 items-center justify-center rounded-md bg-[#0B1B32] text-white dark:bg-[#F5F5F5] dark:text-[#111111]"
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
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
        <path
          d="M3.75 3.75H7.15M8.85 3.75H12.25"
          stroke="currentColor"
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
  soundEnabled = false,
  onToggleSound,
  userStats = null,
  onOpenCreateMatch,
  onRefresh,
  theme = 'light',
  onToggleTheme
}) {
  const [profileOpen, setProfileOpen] = useState(false);
  const [matchMenuOpen, setMatchMenuOpen] = useState(false);
  const profileRef = useRef(null);
  const matchMenuRef = useRef(null);
  const matchTriggerRef = useRef(null);
  const triggerRef = useRef(null);
  const menuRef = useRef(null);

  const status = getStatusConfig(wsStatus, isOffline);
  const showReplayPill = replayCount > 0 && wsStatus === 'live' && !isOffline;
  const showConnectionBadge = isOffline || wsStatus !== 'live';
  const isAdmin = user?.role === 'admin';
  const seqNumber = Number(lastSeq || 0);
  const statusTooltip =
    seqNumber > 0 ? `Stream seq #${seqNumber}` : `Connection status: ${status.label}`;
  const isDark = theme === 'dark';

  const hasStats = Boolean(userStats);
  const statPoints = Number(userStats?.points ?? 0);
  const statExact = Number(userStats?.exactHits ?? 0);
  const statRank =
    userStats?.rank != null && Number(userStats.rank) > 0 ? `#${userStats.rank}` : '—';
  const totalPredictions = Number(userStats?.totalPredictions ?? 0);
  const hasQuickToggles = Boolean(onToggleTheme || onToggleSound || onTogglePush);

  useEffect(() => {
    if (!user) {
      setProfileOpen(false);
    }
  }, [user]);

  useEffect(() => {
    if (!matchMenuOpen) return undefined;

    function handlePointerDown(event) {
      if (matchMenuRef.current && !matchMenuRef.current.contains(event.target)) {
        setMatchMenuOpen(false);
      }
    }

    function handleKeyDown(event) {
      if (event.key === 'Escape') {
        event.preventDefault();
        setMatchMenuOpen(false);
        matchTriggerRef.current?.focus();
      }
    }

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [matchMenuOpen]);

  useEffect(() => {
    if (!profileOpen) return undefined;

    function handlePointerDown(event) {
      if (profileRef.current && !profileRef.current.contains(event.target)) {
        setProfileOpen(false);
      }
    }

    function handleKeyDown(event) {
      if (event.key === 'Escape') {
        event.preventDefault();
        setProfileOpen(false);
        triggerRef.current?.focus();
      }
    }

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [profileOpen]);

  function handleMenuKeyDown(event) {
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
    const items = Array.from(
      menuRef.current?.querySelectorAll('[role^="menuitem"]:not([disabled])') || []
    );
    if (items.length === 0) return;

    event.preventDefault();
    const currentIndex = items.indexOf(document.activeElement);
    if (event.key === 'Home') {
      items[0].focus();
    } else if (event.key === 'End') {
      items[items.length - 1].focus();
    } else if (event.key === 'ArrowDown') {
      const next = currentIndex < 0 ? 0 : (currentIndex + 1) % items.length;
      items[next].focus();
    } else if (event.key === 'ArrowUp') {
      const prev =
        currentIndex < 0 ? items.length - 1 : (currentIndex - 1 + items.length) % items.length;
      items[prev].focus();
    }
  }

  const ghostBtn =
    'relative flex h-8 w-8 items-center justify-center rounded-lg text-[#475569] hover:text-[#0F172A] hover:bg-[#F1F5F9] dark:text-[#9E9E9E] dark:hover:text-[#FFFFFF] dark:hover:bg-[#262626] transition-colors disabled:opacity-50 disabled:cursor-wait';

  const activeIconBtn =
    'bg-[#EFF4FC] text-[#0052CC] hover:bg-[#E1ECFC] hover:text-[#003E99] dark:bg-[#262626] dark:text-[#F5F5F5] dark:hover:bg-[#2E2E2E] dark:hover:text-[#80B2FF]';

  const menuRowBtn =
    'flex w-full items-center justify-between gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-[#1E293B] hover:bg-[#F1F5F9] dark:text-[#E2E8F0] dark:hover:bg-[#262626] transition-colors disabled:opacity-50 disabled:cursor-wait';

  return (
    <header className="sticky top-0 z-40 w-full bg-white dark:bg-[#111111] border-b border-[#E2E8F0] dark:border-[#2A2A2A]">
      <div className="w-full px-2.5 sm:px-6 lg:px-8 h-14 flex items-center justify-between gap-1.5 sm:gap-3 min-w-0">
        {/* Left: Brand Mark + Desktop Breadcrumb + Mobile Match Selector + Non-live Sync Status */}
        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
          <div className="flex items-center gap-2 shrink-0 select-none">
            <BrandMark />
            <span className="hidden sm:inline text-[17px] font-bold tracking-tight text-[#0F172A] dark:text-[#F5F5F5] leading-none">
              Krikbuzz
            </span>
          </div>

          <div className="hidden lg:flex items-center gap-3 shrink-0" aria-hidden="true">
            <span className="h-4 w-px bg-[#E2E8F0] dark:bg-[#2E2E2E]" />
            <span className="text-xs font-medium text-[#64748B] dark:text-[#9E9E9E] tracking-tight">
              Live Match Centre
            </span>
          </div>

          {/* Mobile compact match switcher (custom dropdown guarantees a single chevron everywhere) */}
          {Array.isArray(matches) && matches.length > 0 && (() => {
            const activeMatch =
              matches.find((m) => (m.id || m.matchId) === activeMatchId) || matches[0];
            return (
              <div ref={matchMenuRef} className="relative lg:hidden shrink-0">
                <button
                  ref={matchTriggerRef}
                  type="button"
                  aria-label="Select match"
                  aria-haspopup="listbox"
                  aria-expanded={matchMenuOpen}
                  onClick={() => setMatchMenuOpen((open) => !open)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] dark:border-[#2E2E2E] bg-[#F8FAFC] dark:bg-[#1A1A1A] pl-2.5 pr-2 py-1 text-xs font-semibold text-[#0F172A] dark:text-[#F5F5F5] whitespace-nowrap cursor-pointer hover:border-[#CBD5E1] dark:hover:border-[#444444] transition-colors max-w-[156px] sm:max-w-[200px]"
                >
                  <span className="truncate">{getMatchShortLabel(activeMatch)}</span>
                  <ChevronDown
                    className={`h-3.5 w-3.5 shrink-0 text-[#64748B] dark:text-[#9E9E9E] transition-transform ${
                      matchMenuOpen ? 'rotate-180' : ''
                    }`}
                    aria-hidden="true"
                  />
                </button>
                {matchMenuOpen && (
                  <div
                    role="listbox"
                    aria-label="Matches"
                    className="absolute left-0 top-[calc(100%+6px)] z-50 min-w-[180px] overflow-hidden rounded-xl border border-[#E2E8F0] dark:border-[#2E2E2E] bg-white dark:bg-[#1A1A1A] p-1 shadow-[0_12px_32px_rgba(15,23,42,0.14)] dark:shadow-[0_16px_40px_rgba(0,0,0,0.48)] animate-toast-in"
                  >
                    {matches.map((m) => {
                      const id = m.id || m.matchId;
                      const isActive = id === activeMatchId;
                      const isLive = m.status === 'live';
                      return (
                        <button
                          key={id}
                          type="button"
                          role="option"
                          aria-selected={isActive}
                          onClick={() => {
                            setMatchMenuOpen(false);
                            onSelectMatch?.(id);
                          }}
                          className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-semibold transition-colors ${
                            isActive
                              ? 'bg-[#EFF4FC] text-[#0052CC] dark:bg-[#262626] dark:text-[#F5F5F5]'
                              : 'text-[#0F172A] hover:bg-[#F1F5F9] dark:text-[#E2E8F0] dark:hover:bg-[#262626]'
                          }`}
                        >
                          <span className="truncate">{getMatchShortLabel(m)}</span>
                          {isLive && (
                            <span
                              className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#DC2626] dark:bg-[#F87171]"
                              aria-label="Live"
                            />
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })()}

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
                  className="hidden sm:inline-flex items-center rounded-full bg-[#EFF4FC] text-[#0052CC] border border-[#D4E2F7] dark:bg-[#262626] dark:text-[#F5F5F5] dark:border-[#363636] px-2.5 py-0.5 text-[11px] font-semibold tabular whitespace-nowrap animate-toast-in"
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

          {onToggleSound && (
            <button
              type="button"
              onClick={onToggleSound}
              aria-pressed={soundEnabled}
              aria-label={soundEnabled ? 'Mute match sound effects' : 'Enable match sound effects'}
              title="Match sound effects (M)"
              className={`${ghostBtn} ${soundEnabled ? activeIconBtn : ''}`}
            >
              {soundEnabled ? (
                <Volume2 className="h-4 w-4" aria-hidden="true" />
              ) : (
                <VolumeX className="h-4 w-4" aria-hidden="true" />
              )}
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
              className={`${ghostBtn} ${pushEnabled ? activeIconBtn : ''}`}
            >
              {pushBusy ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : pushEnabled ? (
                <>
                  <Bell className="h-4 w-4" aria-hidden="true" />
                  <span
                    className="absolute top-1.5 right-1.5 h-1.5 w-1.5 rounded-full bg-[#0052CC] dark:bg-[#F5F5F5]"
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
              title={isDark ? 'Light mode (T)' : 'Dark mode (T)'}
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
            className="hidden sm:inline-block h-4 w-px bg-[#E2E8F0] dark:bg-[#2E2E2E] mx-1.5 shrink-0"
            aria-hidden="true"
          />

          {user ? (
            <div ref={profileRef} className="relative">
              <button
                ref={triggerRef}
                type="button"
                onClick={() => setProfileOpen((open) => !open)}
                onKeyDown={(event) => {
                  if (event.key === 'ArrowDown') {
                    event.preventDefault();
                    setProfileOpen(true);
                    requestAnimationFrame(() => {
                      const first = menuRef.current?.querySelector(
                        '[role^="menuitem"]:not([disabled])'
                      );
                      first?.focus();
                    });
                  }
                }}
                aria-haspopup="menu"
                aria-expanded={profileOpen}
                aria-controls={profileOpen ? 'kb-profile-menu' : undefined}
                aria-label={`${user.name || user.email || 'Fan'} profile menu`}
                title="Account & preferences"
                className={`flex items-center gap-2 rounded-lg pl-1 pr-1.5 sm:pr-2 py-1 transition-colors ${
                  profileOpen
                    ? 'bg-[#F1F5F9] dark:bg-[#262626]'
                    : 'hover:bg-[#F1F5F9] dark:hover:bg-[#262626]'
                }`}
              >
                <span
                  className="flex h-7 w-7 items-center justify-center rounded-full bg-[#EFF4FC] text-[#0052CC] border border-[#D4E2F7] dark:bg-[#262626] dark:text-[#F5F5F5] dark:border-[#363636] text-[11px] font-bold shrink-0"
                  aria-hidden="true"
                >
                  {getInitials(user.name, user.email)}
                </span>
                <div className="hidden sm:flex items-baseline gap-1.5 leading-none">
                  <span className="text-xs font-semibold text-[#0F172A] dark:text-[#F5F5F5] max-w-[96px] truncate">
                    {getFirstName(user.name, user.email)}
                  </span>
                  {isAdmin && (
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-[#B45309] dark:text-[#E9C46A]">
                      Admin
                    </span>
                  )}
                </div>
                <ChevronDown
                  className={`h-3.5 w-3.5 text-[#64748B] dark:text-[#9E9E9E] transition-transform shrink-0 ${
                    profileOpen ? 'rotate-180' : ''
                  }`}
                  aria-hidden="true"
                />
              </button>

              {profileOpen && (
                <div
                  ref={menuRef}
                  id="kb-profile-menu"
                  role="menu"
                  aria-label="Account and match preferences"
                  onKeyDown={handleMenuKeyDown}
                  className="absolute right-0 top-[calc(100%+8px)] z-50 w-[288px] sm:w-[304px] overflow-hidden rounded-xl border border-[#E2E8F0] dark:border-[#2E2E2E] bg-white dark:bg-[#1A1A1A] shadow-[0_12px_32px_rgba(15,23,42,0.14)] dark:shadow-[0_16px_40px_rgba(0,0,0,0.48)] animate-toast-in"
                >
                  {/* Top identity block */}
                  <div className="flex items-start gap-2.5 px-3.5 py-3 border-b border-[#E6EAF0] dark:border-[#2E2E2E]">
                    <span
                      className="flex h-9 w-9 items-center justify-center rounded-full bg-[#EFF4FC] text-[#0052CC] border border-[#D4E2F7] dark:bg-[#262626] dark:text-[#F5F5F5] dark:border-[#363636] text-xs font-bold shrink-0"
                      aria-hidden="true"
                    >
                      {getInitials(user.name, user.email)}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-semibold text-[#0F172A] dark:text-[#F5F5F5] truncate">
                          {user.name || getFirstName(user.name, user.email)}
                        </p>
                        <span
                          className={`inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider border ${
                            isAdmin
                              ? 'bg-[#FFFBEB] text-[#92400E] border-[#F5D08A] dark:bg-[#2A2417] dark:text-[#E9C46A] dark:border-[#3A3A3A]'
                              : 'bg-[#EFF4FC] text-[#0052CC] border-[#D4E2F7] dark:bg-[#262626] dark:text-[#F5F5F5] dark:border-[#363636]'
                          }`}
                        >
                          {isAdmin ? 'Admin' : 'Fan'}
                        </span>
                      </div>
                      {user.email && (
                        <p className="mt-0.5 text-[11px] text-[#64748B] dark:text-[#9E9E9E] truncate">
                          {user.email}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Your Match Stats mini readout */}
                  <div className="px-3.5 py-2.5 border-b border-[#E6EAF0] dark:border-[#2E2E2E]">
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B] dark:text-[#9E9E9E]">
                        Your Match Stats
                      </span>
                      <span className="text-[10px] font-medium text-[#64748B] dark:text-[#9E9E9E] tabular">
                        {hasStats && totalPredictions > 0
                          ? `${totalPredictions} ${totalPredictions === 1 ? 'pick' : 'picks'}`
                          : statPoints > 0
                            ? `${statPoints} pts`
                            : '0 pts starter'}
                      </span>
                    </div>
                    <div className="grid grid-cols-3 divide-x divide-[#E6EAF0] dark:divide-[#2E2E2E] rounded-lg border border-[#E6EAF0] dark:border-[#2E2E2E] bg-[#F8FAFC] dark:bg-[#141414] py-2">
                      <div className="flex flex-col items-center px-2">
                        <span className="text-[15px] font-bold leading-tight text-[#0F172A] dark:text-[#F5F5F5] tabular">
                          {statPoints}
                        </span>
                        <span className="mt-0.5 text-[10px] font-medium text-[#64748B] dark:text-[#9E9E9E]">
                          Points
                        </span>
                      </div>
                      <div className="flex flex-col items-center px-2">
                        <span className="text-[15px] font-bold leading-tight text-[#0F172A] dark:text-[#F5F5F5] tabular">
                          {statExact}
                        </span>
                        <span className="mt-0.5 text-[10px] font-medium text-[#64748B] dark:text-[#9E9E9E]">
                          Exact
                        </span>
                      </div>
                      <div className="flex flex-col items-center px-2">
                        <span className="text-[15px] font-bold leading-tight text-[#0052CC] dark:text-[#F5F5F5] tabular">
                          {statRank}
                        </span>
                        <span className="mt-0.5 text-[10px] font-medium text-[#64748B] dark:text-[#9E9E9E]">
                          Rank
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Quick toggles */}
                  {hasQuickToggles && (
                    <div className="p-1.5 space-y-0.5 border-b border-[#E6EAF0] dark:border-[#2E2E2E]">
                      {onToggleTheme && (
                        <button
                          type="button"
                          role="menuitemcheckbox"
                          aria-checked={isDark}
                          onClick={onToggleTheme}
                          className={menuRowBtn}
                        >
                          <span className="flex items-center gap-2.5 min-w-0">
                            {isDark ? (
                              <Moon className="h-4 w-4 text-[#9E9E9E] shrink-0" aria-hidden="true" />
                            ) : (
                              <Sun className="h-4 w-4 text-[#64748B] shrink-0" aria-hidden="true" />
                            )}
                            <span>Theme</span>
                          </span>
                          <span className="inline-flex items-center gap-2 shrink-0">
                            <span className="text-[11px] font-semibold text-[#64748B] dark:text-[#9E9E9E]">
                              {isDark ? 'Dark' : 'Light'}
                            </span>
                            <span
                              className={`relative inline-flex h-4 w-7 items-center rounded-full transition-colors ${
                                isDark ? 'bg-[#0052CC] dark:bg-[#F5F5F5]' : 'bg-[#CBD5E1] dark:bg-[#3A3A3A]'
                              }`}
                              aria-hidden="true"
                            >
                              <span
                                className={`inline-block h-3 w-3 rounded-full shadow-sm transition-transform ${
                                  isDark ? 'translate-x-3.5 bg-white dark:bg-[#111111]' : 'translate-x-0.5 bg-white'
                                }`}
                              />
                            </span>
                          </span>
                        </button>
                      )}

                      {onToggleSound && (
                        <button
                          type="button"
                          role="menuitemcheckbox"
                          aria-checked={soundEnabled}
                          onClick={onToggleSound}
                          className={menuRowBtn}
                        >
                          <span className="flex items-center gap-2.5 min-w-0">
                            {soundEnabled ? (
                              <Volume2 className="h-4 w-4 text-[#0052CC] dark:text-[#F5F5F5] shrink-0" aria-hidden="true" />
                            ) : (
                              <VolumeX className="h-4 w-4 text-[#64748B] dark:text-[#9E9E9E] shrink-0" aria-hidden="true" />
                            )}
                            <span>Sound FX</span>
                          </span>
                          <span className="inline-flex items-center gap-2 shrink-0">
                            <span
                              className={`text-[11px] font-semibold ${
                                soundEnabled
                                  ? 'text-[#0052CC] dark:text-[#F5F5F5]'
                                  : 'text-[#64748B] dark:text-[#9E9E9E]'
                              }`}
                            >
                              {soundEnabled ? 'On' : 'Off'}
                            </span>
                            <span
                              className={`relative inline-flex h-4 w-7 items-center rounded-full transition-colors ${
                                soundEnabled ? 'bg-[#0052CC] dark:bg-[#F5F5F5]' : 'bg-[#CBD5E1] dark:bg-[#3A3A3A]'
                              }`}
                              aria-hidden="true"
                            >
                              <span
                                className={`inline-block h-3 w-3 rounded-full shadow-sm transition-transform ${
                                  soundEnabled ? 'translate-x-3.5 bg-white dark:bg-[#111111]' : 'translate-x-0.5 bg-white'
                                }`}
                              />
                            </span>
                          </span>
                        </button>
                      )}

                      {onTogglePush && (
                        <button
                          type="button"
                          role="menuitemcheckbox"
                          aria-checked={pushEnabled}
                          disabled={pushBusy}
                          onClick={onTogglePush}
                          className={menuRowBtn}
                        >
                          <span className="flex items-center gap-2.5 min-w-0">
                            {pushBusy ? (
                              <Loader2 className="h-4 w-4 animate-spin text-[#64748B] dark:text-[#9E9E9E] shrink-0" aria-hidden="true" />
                            ) : pushEnabled ? (
                              <Bell className="h-4 w-4 text-[#0052CC] dark:text-[#F5F5F5] shrink-0" aria-hidden="true" />
                            ) : (
                              <BellOff className="h-4 w-4 text-[#64748B] dark:text-[#9E9E9E] shrink-0" aria-hidden="true" />
                            )}
                            <span>Wicket Alerts</span>
                          </span>
                          <span className="inline-flex items-center gap-2 shrink-0">
                            <span
                              className={`text-[11px] font-semibold ${
                                pushEnabled
                                  ? 'text-[#0052CC] dark:text-[#F5F5F5]'
                                  : 'text-[#64748B] dark:text-[#9E9E9E]'
                              }`}
                            >
                              {pushEnabled ? 'On' : 'Off'}
                            </span>
                            <span
                              className={`relative inline-flex h-4 w-7 items-center rounded-full transition-colors ${
                                pushEnabled ? 'bg-[#0052CC] dark:bg-[#F5F5F5]' : 'bg-[#CBD5E1] dark:bg-[#3A3A3A]'
                              }`}
                              aria-hidden="true"
                            >
                              <span
                                className={`inline-block h-3 w-3 rounded-full shadow-sm transition-transform ${
                                  pushEnabled ? 'translate-x-3.5 bg-white dark:bg-[#111111]' : 'translate-x-0.5 bg-white'
                                }`}
                              />
                            </span>
                          </span>
                        </button>
                      )}
                    </div>
                  )}

                  {/* Admin create match item */}
                  {isAdmin && onOpenCreateMatch && (
                    <div className="p-1.5 border-b border-[#E6EAF0] dark:border-[#2E2E2E]">
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setProfileOpen(false);
                          onOpenCreateMatch();
                        }}
                        className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs font-semibold text-[#0052CC] hover:bg-[#EFF4FC] dark:text-[#F5F5F5] dark:hover:bg-[#262626] transition-colors"
                      >
                        <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
                        <span>Create New Match</span>
                      </button>
                    </div>
                  )}

                  {/* Keyboard shortcuts strip */}
                  <div className="px-3.5 py-2 bg-[#F8FAFC] dark:bg-[#141414] border-b border-[#E6EAF0] dark:border-[#2E2E2E]">
                    <p className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-[10px] font-medium text-[#64748B] dark:text-[#9E9E9E]">
                      <span className="inline-flex items-center gap-1">
                        <kbd className="rounded border border-[#CBD5E1] dark:border-[#2E2E2E] bg-white dark:bg-[#1A1A1A] px-1.5 py-0.5 font-mono text-[10px] font-semibold leading-none text-[#334155] dark:text-[#D4D4D4] shadow-[0_1px_0_rgba(15,23,42,0.06)]">
                          1–4
                        </kbd>
                        <span>Views</span>
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1">
                        <kbd className="rounded border border-[#CBD5E1] dark:border-[#2E2E2E] bg-white dark:bg-[#1A1A1A] px-1.5 py-0.5 font-mono text-[10px] font-semibold leading-none text-[#334155] dark:text-[#D4D4D4] shadow-[0_1px_0_rgba(15,23,42,0.06)]">
                          T
                        </kbd>
                        <span>Theme</span>
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1">
                        <kbd className="rounded border border-[#CBD5E1] dark:border-[#2E2E2E] bg-white dark:bg-[#1A1A1A] px-1.5 py-0.5 font-mono text-[10px] font-semibold leading-none text-[#334155] dark:text-[#D4D4D4] shadow-[0_1px_0_rgba(15,23,42,0.06)]">
                          M
                        </kbd>
                        <span>Sound</span>
                      </span>
                    </p>
                  </div>

                  {/* Sign out footer */}
                  <div className="p-1.5">
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setProfileOpen(false);
                        onLogout?.();
                      }}
                      className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs font-semibold text-[#B91C1C] hover:bg-[#FEF2F2] dark:text-[#F87171] dark:hover:bg-[#2E1E1E] transition-colors"
                    >
                      <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>Sign out</span>
                    </button>
                  </div>
                </div>
              )}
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

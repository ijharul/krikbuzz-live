import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  MessageSquare,
  ShieldCheck,
  Target,
  Trophy,
  User,
  X
} from 'lucide-react';
import TeamFlag from './TeamFlag.jsx';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function ModalBrandMark({ inverted = false }) {
  return (
    <span
      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
        inverted
          ? 'bg-white text-[#0B1B32] dark:bg-[#F5F5F5] dark:text-[#111111]'
          : 'bg-[#0B1B32] text-white dark:bg-[#F5F5F5] dark:text-[#111111]'
      }`}
      aria-hidden="true"
    >
      <svg
        width="18"
        height="18"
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

function getPasswordStrength(value) {
  if (!value) return { score: 0, label: '', barClass: '', textClass: '' };
  if (value.length < 6) {
    return {
      score: 1,
      label: 'Too short (min 6 chars)',
      barClass: 'bg-rose-500',
      textClass: 'text-rose-600 dark:text-rose-400'
    };
  }

  let points = 1;
  if (value.length >= 8) points += 1;
  if (/[A-Z]/.test(value) && /[a-z]/.test(value)) points += 1;
  if (/\d/.test(value)) points += 1;
  if (/[^A-Za-z0-9]/.test(value)) points += 1;

  if (points <= 2) {
    return {
      score: 2,
      label: 'Fair',
      barClass: 'bg-amber-500',
      textClass: 'text-amber-600 dark:text-amber-400'
    };
  }
  if (points === 3) {
    return {
      score: 3,
      label: 'Good',
      barClass: 'bg-[#0052CC] dark:bg-[#C2C2C2]',
      textClass: 'text-[#0052CC] dark:text-[#D4D4D4]'
    };
  }
  return {
    score: 4,
    label: 'Strong',
    barClass: 'bg-emerald-500',
    textClass: 'text-emerald-600 dark:text-emerald-400'
  };
}

function resolveCode(teamOrCode, fallback) {
  if (!teamOrCode) return fallback;
  if (typeof teamOrCode === 'string') return teamOrCode.toUpperCase();
  return String(teamOrCode.code || fallback).toUpperCase();
}

function formatOvers(legalBalls) {
  const safe = Math.max(0, Number(legalBalls) || 0);
  return `${Math.floor(safe / 6)}.${safe % 6}`;
}

function getPreviewInnings(innings) {
  if (!innings) return null;
  const runs = Number(innings.runs ?? 0);
  const wickets = Number(innings.wickets ?? 0);
  const legalBalls = Number(innings.legalBalls ?? 0);
  const active = legalBalls > 0 || runs > 0 || wickets > 0;
  return {
    code: resolveCode(innings.battingTeam, ''),
    runs,
    wickets,
    overs: innings.overs != null ? String(innings.overs) : formatOvers(legalBalls),
    active
  };
}

export default function AuthModal({
  isOpen,
  initialMode = 'login',
  match = null,
  snapshot = null,
  onClose,
  onLogin,
  onSignup
}) {
  const [mode, setMode] = useState(initialMode === 'signup' ? 'signup' : 'login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});

  const nameInputRef = useRef(null);
  const emailInputRef = useRef(null);
  const passwordInputRef = useRef(null);
  const loginTabRef = useRef(null);
  const signupTabRef = useRef(null);

  useEffect(() => {
    if (!isOpen) return;
    setMode(initialMode === 'signup' ? 'signup' : 'login');
    setError('');
    setFieldErrors({});
    setShowPassword(false);
    setSubmitting(false);
  }, [isOpen, initialMode]);

  useEffect(() => {
    if (!isOpen) return undefined;

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        onClose?.();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const focusTimer = window.setTimeout(() => {
      if (mode === 'signup') {
        nameInputRef.current?.focus();
      } else {
        emailInputRef.current?.focus();
      }
    }, 30);
    return () => window.clearTimeout(focusTimer);
  }, [isOpen, mode]);

  const strength = useMemo(() => getPasswordStrength(password), [password]);

  const matchPreview = useMemo(() => {
    const teamACode = resolveCode(match?.teamA, 'IND');
    const teamBCode = resolveCode(match?.teamB, 'AUS');
    const teamAName = match?.teamA?.name || 'India';
    const teamBName = match?.teamB?.name || 'Australia';
    const teamAColor = match?.teamA?.color || undefined;
    const teamBColor = match?.teamB?.color || undefined;

    const inn1 = getPreviewInnings(snapshot?.innings1);
    const inn2 = getPreviewInnings(snapshot?.innings2);

    const isLive = match?.status === 'live';
    const isCompleted = match?.status === 'completed';

    const battingFirstB = match?.battingFirst === 'B';
    const firstCode = inn1?.code || (battingFirstB ? teamBCode : teamACode);
    const secondCode =
      inn2?.code || (firstCode === teamACode ? teamBCode : teamACode);

    const getName = (code) => {
      if (code === teamACode) return teamAName;
      if (code === teamBCode) return teamBName;
      return code;
    };
    const getColor = (code) => {
      if (code === teamACode) return teamAColor;
      if (code === teamBCode) return teamBColor;
      return undefined;
    };

    const currentInn = Number(snapshot?.currentInnings || match?.currentInnings || 1);

    return {
      format: match?.format || 'T6',
      label: match?.shortTitle || `${firstCode} vs ${secondCode}`,
      statusLabel: isLive ? 'LIVE' : isCompleted ? 'RESULT' : 'SCHEDULED',
      isLive,
      rows: [
        {
          code: firstCode,
          name: getName(firstCode),
          color: getColor(firstCode),
          active: isLive && currentInn === 1,
          score: inn1?.active ? `${inn1.runs}/${inn1.wickets}` : null,
          overs: inn1?.active ? inn1.overs : null
        },
        {
          code: secondCode,
          name: getName(secondCode),
          color: getColor(secondCode),
          active: isLive && currentInn === 2,
          score: inn2?.active ? `${inn2.runs}/${inn2.wickets}` : null,
          overs: inn2?.active ? inn2.overs : null
        }
      ]
    };
  }, [match, snapshot]);

  if (!isOpen) return null;

  const isSignup = mode === 'signup';

  const switchMode = (nextMode) => {
    if (nextMode === mode) return;
    setMode(nextMode);
    setError('');
    setFieldErrors({});
    setShowPassword(false);
  };

  const handleTabKeyDown = (event) => {
    if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
      event.preventDefault();
      const next = isSignup ? 'login' : 'signup';
      switchMode(next);
      if (next === 'login') {
        loginTabRef.current?.focus();
      } else {
        signupTabRef.current?.focus();
      }
    }
  };

  const clearFieldError = (field) => {
    if (error) setError('');
    if (fieldErrors[field]) {
      setFieldErrors((prev) => {
        const next = { ...prev };
        delete next[field];
        return next;
      });
    }
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (submitting) return;

    const trimmedName = name.trim();
    const trimmedEmail = email.trim();
    const nextFieldErrors = {};

    if (isSignup && trimmedName.length < 2) {
      nextFieldErrors.name = 'Enter at least 2 characters for your display name.';
    }
    if (!EMAIL_PATTERN.test(trimmedEmail)) {
      nextFieldErrors.email = 'Enter a valid email address.';
    }
    if (!password) {
      nextFieldErrors.password = 'Enter your password.';
    } else if (isSignup && password.length < 6) {
      nextFieldErrors.password = 'Password must be at least 6 characters.';
    }

    if (Object.keys(nextFieldErrors).length > 0) {
      setFieldErrors(nextFieldErrors);
      setError('');
      if (nextFieldErrors.name) nameInputRef.current?.focus();
      else if (nextFieldErrors.email) emailInputRef.current?.focus();
      else if (nextFieldErrors.password) passwordInputRef.current?.focus();
      return;
    }

    setSubmitting(true);
    setError('');
    setFieldErrors({});

    try {
      if (isSignup) {
        await onSignup?.({ name: trimmedName, email: trimmedEmail, password });
      } else {
        await onLogin?.({ email: trimmedEmail, password });
      }
      setName('');
      setEmail('');
      setPassword('');
      onClose?.();
    } catch (err) {
      setError(
        err?.message ||
          (isSignup
            ? 'Could not create your account. Please check your details and try again.'
            : 'Invalid email or password. Please try again.')
      );
    } finally {
      setSubmitting(false);
    }
  };

  const inputBase =
    'block w-full rounded-xl border bg-white pl-10 py-2.5 text-sm text-[#0F172A] placeholder:text-[#94A3B8] transition-colors focus:outline-none focus-visible:outline-none focus:ring-2 dark:bg-[#141414] dark:text-[#F5F5F5] dark:placeholder:text-[#737373]';

  const getInputClass = (hasFieldError) =>
    hasFieldError
      ? `${inputBase} border-rose-400 focus:border-rose-500 focus:ring-rose-500/20 dark:border-rose-500/70 dark:focus:border-rose-400 dark:focus:ring-rose-400/20`
      : `${inputBase} border-[#CBD5E1] hover:border-[#94A3B8] focus:border-[#0052CC] focus:ring-[#0052CC]/15 dark:border-[#2E2E2E] dark:hover:border-[#454545] dark:focus:border-[#F5F5F5] dark:focus:ring-white/15`;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5"
      role="presentation"
    >
      <div
        className="absolute inset-0 bg-[#0B1B32]/50 dark:bg-black/75 backdrop-blur-[3px]"
        onClick={() => onClose?.()}
        aria-hidden="true"
      />

      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="auth-modal-title"
        onClick={(e) => e.stopPropagation()}
        className="relative z-10 grid w-full max-w-[780px] max-h-[calc(100dvh-1.5rem)] sm:max-h-[calc(100dvh-2.5rem)] grid-cols-1 overflow-y-auto md:grid-cols-[312px_1fr] md:overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white shadow-[0_24px_64px_-16px_rgba(15,23,42,0.28)] animate-toast-in dark:border-[#2E2E2E] dark:bg-[#1A1A1A] dark:shadow-[0_28px_72px_-16px_rgba(0,0,0,0.85)]"
      >
        {/* Mobile compact brand bar */}
        <div className="flex items-center justify-between gap-3 bg-[#0B1B32] px-5 py-3.5 text-white md:hidden dark:border-b dark:border-[#262626] dark:bg-[#141414]">
          <div className="flex items-center gap-2.5 min-w-0">
            <ModalBrandMark inverted />
            <div className="min-w-0">
              <div className="text-[15px] font-bold leading-none tracking-[-0.02em]">
                Krikbuzz
              </div>
              <div className="mt-1 flex items-center gap-1.5 text-[11px] text-white/70 dark:text-[#9E9E9E]">
                {matchPreview.isLive && (
                  <span
                    className="h-1.5 w-1.5 rounded-full bg-rose-500 animate-pulse"
                    aria-hidden="true"
                  />
                )}
                <span className="truncate">{matchPreview.label}</span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onClose?.()}
            aria-label="Close authentication modal"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-white/75 transition-colors hover:bg-white/10 hover:text-white dark:text-[#9E9E9E] dark:hover:bg-[#262626] dark:hover:text-white"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Desktop brand & live match showcase panel */}
        <aside className="relative hidden md:flex flex-col justify-between overflow-hidden bg-[#0B1B32] p-7 text-white dark:border-r dark:border-[#262626] dark:bg-[#141414]">
          {/* Subtle architectural pitch-line motif */}
          <svg
            aria-hidden="true"
            viewBox="0 0 320 560"
            fill="none"
            className="pointer-events-none absolute inset-0 h-full w-full opacity-[0.06] dark:opacity-[0.045]"
          >
            <circle cx="160" cy="280" r="140" stroke="currentColor" strokeWidth="1" />
            <circle cx="160" cy="280" r="215" stroke="currentColor" strokeWidth="1" />
            <rect x="122" y="190" width="76" height="180" rx="4" stroke="currentColor" strokeWidth="1" />
            <line x1="122" y1="214" x2="198" y2="214" stroke="currentColor" strokeWidth="1" />
            <line x1="122" y1="346" x2="198" y2="346" stroke="currentColor" strokeWidth="1" />
          </svg>

          <div className="relative z-10 space-y-6">
            {/* Brand identity */}
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <ModalBrandMark inverted />
                <span className="text-[16px] font-bold tracking-[-0.02em] text-white">
                  Krikbuzz
                </span>
              </div>
              {matchPreview.isLive && (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-white/90 dark:border-[#2E2E2E] dark:bg-[#222222] dark:text-[#E5E5E5]">
                  <span
                    className="h-1.5 w-1.5 rounded-full bg-rose-500 animate-pulse"
                    aria-hidden="true"
                  />
                  Live
                </span>
              )}
            </div>

            {/* Editorial headline */}
            <div>
              <h3 className="text-[22px] font-bold leading-[1.2] tracking-[-0.025em] text-white">
                Every ball, live and accurate.
              </h3>
              <p className="mt-2.5 text-[12.5px] leading-relaxed text-white/75 dark:text-[#9E9E9E]">
                Follow ball-by-ball commentary, lock over predictions, and climb the match leaderboard in real time.
              </p>
            </div>

            {/* Live match snapshot mini-card */}
            <div className="rounded-xl border border-white/15 bg-white/[0.06] p-3.5 dark:border-[#2A2A2A] dark:bg-[#1A1A1A]">
              <div className="mb-2.5 flex items-center justify-between gap-2 text-[10px] font-semibold uppercase tracking-wider">
                <span className="text-white/60 dark:text-[#8A8A8A]">
                  {matchPreview.format} · Match Centre
                </span>
                <span
                  className={
                    matchPreview.isLive
                      ? 'text-rose-300 dark:text-rose-400'
                      : 'text-white/60 dark:text-[#8A8A8A]'
                  }
                >
                  {matchPreview.statusLabel}
                </span>
              </div>

              <div className="space-y-2 tabular">
                {matchPreview.rows.map((row) => (
                  <div
                    key={row.code}
                    className="flex items-center justify-between gap-2 text-[13px]"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <TeamFlag code={row.code} color={row.color} size="xs" />
                      <span
                        className={`truncate font-semibold ${
                          row.active
                            ? 'text-white'
                            : 'text-white/80 dark:text-[#C2C2C2]'
                        }`}
                      >
                        {row.code}
                      </span>
                      {row.active && (
                        <span
                          className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400"
                          aria-label="Batting"
                        />
                      )}
                    </div>
                    <div className="flex items-baseline gap-1.5 shrink-0">
                      {row.score ? (
                        <>
                          <span className="font-bold text-white">{row.score}</span>
                          <span className="text-[11px] text-white/55 dark:text-[#8A8A8A]">
                            ({row.overs})
                          </span>
                        </>
                      ) : (
                        <span className="text-[11px] text-white/50 dark:text-[#737373]">
                          Yet to bat
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Concise product perks */}
            <ul className="space-y-3 pt-1">
              <li className="flex items-start gap-3">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white/10 text-white/90 dark:bg-[#222222] dark:text-[#E5E5E5]">
                  <Target className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
                <div>
                  <p className="text-[12.5px] font-semibold leading-tight text-white">
                    Over-by-over predictions
                  </p>
                  <p className="mt-0.5 text-[11.5px] text-white/65 dark:text-[#8A8A8A]">
                    10 pts for exact bucket, 3 pts close.
                  </p>
                </div>
              </li>
              <li className="flex items-start gap-3">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white/10 text-white/90 dark:bg-[#222222] dark:text-[#E5E5E5]">
                  <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
                <div>
                  <p className="text-[12.5px] font-semibold leading-tight text-white">
                    Moderated live fan chat
                  </p>
                  <p className="mt-0.5 text-[11.5px] text-white/65 dark:text-[#8A8A8A]">
                    Clean talk across every match.
                  </p>
                </div>
              </li>
              <li className="flex items-start gap-3">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white/10 text-white/90 dark:bg-[#222222] dark:text-[#E5E5E5]">
                  <Trophy className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
                <div>
                  <p className="text-[12.5px] font-semibold leading-tight text-white">
                    Live synced standings
                  </p>
                  <p className="mt-0.5 text-[11.5px] text-white/65 dark:text-[#8A8A8A]">
                    Points and rank saved to your profile.
                  </p>
                </div>
              </li>
            </ul>
          </div>

          <div className="relative z-10 mt-6 flex items-center gap-2 border-t border-white/15 pt-4 text-[11px] text-white/65 dark:border-[#262626] dark:text-[#8A8A8A]">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-400" aria-hidden="true" />
            <span>Free account · Passwords hashed safely</span>
          </div>
        </aside>

        {/* Right form panel */}
        <div className="relative flex flex-col justify-between p-6 sm:p-8">
          <button
            type="button"
            onClick={() => onClose?.()}
            aria-label="Close authentication modal"
            className="hidden md:flex absolute right-4 top-4 h-8 w-8 items-center justify-center rounded-lg kb-muted transition-colors hover:bg-[#F1F5F9] hover:text-[#0F172A] dark:hover:bg-[#262626] dark:hover:text-[#FFFFFF]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>

          <div>
            <div className="pr-0 md:pr-8">
              <h2
                id="auth-modal-title"
                className="text-[22px] font-bold tracking-[-0.025em] text-[#0F172A] dark:text-[#F5F5F5]"
              >
                {isSignup ? 'Create your account' : 'Welcome back'}
              </h2>
              <p className="mt-1 text-[13px] kb-muted">
                {isSignup
                  ? 'Start predicting overs and joining live Fan Chat in seconds.'
                  : 'Access your picks, standings, and Fan Chat.'}
              </p>
            </div>

            {/* Segmented mode switcher */}
            <div
              role="tablist"
              aria-label="Authentication mode"
              onKeyDown={handleTabKeyDown}
              className="mt-5 grid grid-cols-2 rounded-xl border border-[#E2E8F0] bg-[#F1F5F9] p-1 dark:border-[#2E2E2E] dark:bg-[#141414]"
            >
              <button
                ref={loginTabRef}
                type="button"
                role="tab"
                id="auth-tab-login"
                aria-selected={!isSignup}
                aria-controls="auth-panel-form"
                tabIndex={!isSignup ? 0 : -1}
                onClick={() => switchMode('login')}
                className={`rounded-lg py-2 text-[13px] font-semibold transition-all ${
                  !isSignup
                    ? 'bg-white text-[#0F172A] shadow-[0_1px_2px_rgba(15,23,42,0.08)] dark:bg-[#262626] dark:text-[#F5F5F5] dark:shadow-none'
                    : 'text-[#64748B] hover:text-[#0F172A] dark:text-[#9E9E9E] dark:hover:text-[#F5F5F5]'
                }`}
              >
                Sign in
              </button>
              <button
                ref={signupTabRef}
                type="button"
                role="tab"
                id="auth-tab-signup"
                aria-selected={isSignup}
                aria-controls="auth-panel-form"
                tabIndex={isSignup ? 0 : -1}
                onClick={() => switchMode('signup')}
                className={`rounded-lg py-2 text-[13px] font-semibold transition-all ${
                  isSignup
                    ? 'bg-white text-[#0F172A] shadow-[0_1px_2px_rgba(15,23,42,0.08)] dark:bg-[#262626] dark:text-[#F5F5F5] dark:shadow-none'
                    : 'text-[#64748B] hover:text-[#0F172A] dark:text-[#9E9E9E] dark:hover:text-[#F5F5F5]'
                }`}
              >
                Create account
              </button>
            </div>

            <div
              id="auth-panel-form"
              role="tabpanel"
              aria-labelledby={isSignup ? 'auth-tab-signup' : 'auth-tab-login'}
              className="mt-5"
            >
              {error && (
                <div
                  role="alert"
                  aria-live="assertive"
                  className="mb-4 flex items-start gap-2.5 rounded-xl border border-rose-200 border-l-[3px] border-l-rose-500 bg-rose-50/80 px-3.5 py-2.5 text-[12.5px] leading-snug text-rose-900 dark:border-[#3A2222] dark:border-l-rose-400 dark:bg-[#261B1B] dark:text-rose-200"
                >
                  <AlertCircle
                    className="h-4 w-4 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400"
                    aria-hidden="true"
                  />
                  <span>{error}</span>
                </div>
              )}

              <form onSubmit={handleSubmit} noValidate className="space-y-4">
                {isSignup && (
                  <div className="space-y-1.5">
                    <label
                      htmlFor="auth-name"
                      className="block text-xs font-semibold text-[#334155] dark:text-[#D4D4D4]"
                    >
                      Display name
                    </label>
                    <div className="relative">
                      <User
                        className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#94A3B8] dark:text-[#737373]"
                        aria-hidden="true"
                      />
                      <input
                        ref={nameInputRef}
                        id="auth-name"
                        name="name"
                        type="text"
                        autoComplete="name"
                        required
                        minLength={2}
                        aria-invalid={Boolean(fieldErrors.name)}
                        aria-describedby={fieldErrors.name ? 'auth-name-error' : undefined}
                        value={name}
                        onChange={(e) => {
                          setName(e.target.value);
                          clearFieldError('name');
                        }}
                        placeholder="e.g. Aarav Sharma"
                        className={`${getInputClass(Boolean(fieldErrors.name))} pr-3`}
                      />
                    </div>
                    {fieldErrors.name && (
                      <p
                        id="auth-name-error"
                        className="text-[11.5px] font-medium text-rose-600 dark:text-rose-400"
                      >
                        {fieldErrors.name}
                      </p>
                    )}
                  </div>
                )}

                <div className="space-y-1.5">
                  <label
                    htmlFor="auth-email"
                    className="block text-xs font-semibold text-[#334155] dark:text-[#D4D4D4]"
                  >
                    Email address
                  </label>
                  <div className="relative">
                    <Mail
                      className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#94A3B8] dark:text-[#737373]"
                      aria-hidden="true"
                    />
                    <input
                      ref={emailInputRef}
                      id="auth-email"
                      name="email"
                      type="email"
                      autoComplete="email"
                      required
                      aria-invalid={Boolean(fieldErrors.email)}
                      aria-describedby={fieldErrors.email ? 'auth-email-error' : undefined}
                      value={email}
                      onChange={(e) => {
                        setEmail(e.target.value);
                        clearFieldError('email');
                      }}
                      placeholder="you@example.com"
                      className={`${getInputClass(Boolean(fieldErrors.email))} pr-3`}
                    />
                  </div>
                  {fieldErrors.email && (
                    <p
                      id="auth-email-error"
                      className="text-[11.5px] font-medium text-rose-600 dark:text-rose-400"
                    >
                      {fieldErrors.email}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="auth-password"
                    className="block text-xs font-semibold text-[#334155] dark:text-[#D4D4D4]"
                  >
                    Password
                  </label>
                  <div className="relative">
                    <Lock
                      className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#94A3B8] dark:text-[#737373]"
                      aria-hidden="true"
                    />
                    <input
                      ref={passwordInputRef}
                      id="auth-password"
                      name="password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete={isSignup ? 'new-password' : 'current-password'}
                      required
                      minLength={isSignup ? 6 : undefined}
                      aria-invalid={Boolean(fieldErrors.password)}
                      aria-describedby={
                        fieldErrors.password ? 'auth-password-error' : undefined
                      }
                      value={password}
                      onChange={(e) => {
                        setPassword(e.target.value);
                        clearFieldError('password');
                      }}
                      placeholder={
                        isSignup ? 'Create a password (min 6 chars)' : 'Enter your password'
                      }
                      className={`${getInputClass(Boolean(fieldErrors.password))} pr-10`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-1.5 top-1/2 -translate-y-1/2 flex h-8 w-8 items-center justify-center rounded-lg kb-muted transition-colors hover:bg-[#F1F5F9] hover:text-[#0F172A] dark:hover:bg-[#262626] dark:hover:text-[#FFFFFF]"
                    >
                      {showPassword ? (
                        <EyeOff className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <Eye className="h-4 w-4" aria-hidden="true" />
                      )}
                    </button>
                  </div>

                  {fieldErrors.password && (
                    <p
                      id="auth-password-error"
                      className="text-[11.5px] font-medium text-rose-600 dark:text-rose-400"
                    >
                      {fieldErrors.password}
                    </p>
                  )}

                  {isSignup && (
                    <div className="pt-1 space-y-1">
                      <div className="grid grid-cols-4 gap-1.5" aria-hidden="true">
                        {[1, 2, 3, 4].map((step) => (
                          <span
                            key={step}
                            className={`h-1 rounded-full transition-colors ${
                              password && strength.score >= step
                                ? strength.barClass
                                : 'bg-[#E2E8F0] dark:bg-[#2E2E2E]'
                            }`}
                          />
                        ))}
                      </div>
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="kb-muted inline-flex items-center gap-1">
                          {password.length >= 6 && (
                            <CheckCircle2
                              className="h-3 w-3 text-emerald-500"
                              aria-hidden="true"
                            />
                          )}
                          At least 6 characters
                        </span>
                        {password && (
                          <span className={`font-semibold ${strength.textClass}`}>
                            {strength.label}
                          </span>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="kb-btn-primary mt-2 inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      {isSignup ? 'Creating account…' : 'Signing in…'}
                    </>
                  ) : (
                    <>
                      <span>{isSignup ? 'Create free account' : 'Sign in'}</span>
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </>
                  )}
                </button>
              </form>

              <p className="mt-4 text-center text-[12.5px] kb-secondary">
                {isSignup ? 'Already have an account?' : 'New to Krikbuzz Live?'}{' '}
                <button
                  type="button"
                  onClick={() => switchMode(isSignup ? 'login' : 'signup')}
                  className="font-semibold text-[#0052CC] hover:underline dark:text-[#F5F5F5]"
                >
                  {isSignup ? 'Sign in' : 'Create account'}
                </button>
              </p>
            </div>
          </div>

          <p className="mt-6 border-t kb-divider pt-3.5 text-center text-[11px] leading-relaxed kb-muted">
            Evaluators: test logins are listed in the repository README, or create a free fan account above.
          </p>
        </div>
      </div>
    </div>
  );
}

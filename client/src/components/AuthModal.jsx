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
  User,
  X,
  Zap
} from 'lucide-react';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function ModalBrandMark() {
  return (
    <span
      className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-[#0B1B32] text-white shadow-sm dark:bg-[#F5F5F5] dark:text-[#111111]"
      aria-hidden="true"
    >
      <svg
        width="22"
        height="22"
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
      label: 'Too short',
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

export default function AuthModal({
  isOpen,
  initialMode = 'login',
  onClose,
  onLogin,
  onSignup,
  onDemoLogin
}) {
  const [mode, setMode] = useState(initialMode === 'signup' ? 'signup' : 'login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [demoSubmitting, setDemoSubmitting] = useState(false);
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
    setDemoSubmitting(false);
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
    if (submitting || demoSubmitting) return;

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

  const handleDemoLogin = async () => {
    if (submitting || demoSubmitting || !onDemoLogin) return;
    setDemoSubmitting(true);
    setError('');
    setFieldErrors({});
    try {
      await onDemoLogin();
      setName('');
      setEmail('');
      setPassword('');
      onClose?.();
    } catch (err) {
      setError(
        err?.message || 'Could not start demo session right now. Please try again.'
      );
    } finally {
      setDemoSubmitting(false);
    }
  };

  const inputBase =
    'block h-11 w-full rounded-xl border bg-white pl-10 text-sm text-[#0F172A] placeholder:text-[#94A3B8] transition-colors focus:outline-none focus-visible:outline-none focus:ring-2 dark:bg-[#141414] dark:text-[#F5F5F5] dark:placeholder:text-[#737373]';

  const getInputClass = (hasFieldError) =>
    hasFieldError
      ? `${inputBase} border-rose-400 focus:border-rose-500 focus:ring-rose-500/20 dark:border-rose-500/70 dark:focus:border-rose-400 dark:focus:ring-rose-400/20`
      : `${inputBase} border-[#CBD5E1] hover:border-[#94A3B8] focus:border-[#0052CC] focus:ring-[#0052CC]/15 dark:border-[#2E2E2E] dark:hover:border-[#454545] dark:focus:border-[#F5F5F5] dark:focus:ring-white/15`;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="presentation"
    >
      <div
        className="absolute inset-0 bg-[#0B1B32]/45 dark:bg-black/75 backdrop-blur-[3px]"
        onClick={() => onClose?.()}
        aria-hidden="true"
      />

      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="auth-modal-title"
        onClick={(e) => e.stopPropagation()}
        className="relative z-10 w-full max-w-[432px] max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-2xl border border-[#E2E8F0] bg-white p-7 sm:p-8 shadow-[0_24px_64px_-16px_rgba(15,23,42,0.24)] animate-toast-in dark:border-[#2E2E2E] dark:bg-[#1A1A1A] dark:shadow-[0_28px_72px_-16px_rgba(0,0,0,0.85)]"
      >
        <button
          type="button"
          onClick={() => onClose?.()}
          aria-label="Close authentication modal"
          className="absolute right-4 top-4 flex h-8 w-8 items-center justify-center rounded-lg kb-muted transition-colors hover:bg-[#F1F5F9] hover:text-[#0F172A] dark:hover:bg-[#262626] dark:hover:text-[#FFFFFF]"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>

        {/* Centered clean brand mark & heading */}
        <div className="text-center">
          <ModalBrandMark />
          <h2
            id="auth-modal-title"
            className="mt-4 text-[22px] font-bold tracking-[-0.025em] text-[#0F172A] dark:text-[#F5F5F5]"
          >
            {isSignup ? 'Create your account' : 'Welcome back'}
          </h2>
          <p className="mt-1 text-[13px] kb-muted">
            {isSignup
              ? 'Join Krikbuzz Live to predict overs and chat.'
              : 'Sign in to your Krikbuzz Live account.'}
          </p>
        </div>

        {/* Segmented mode switcher */}
        <div
          role="tablist"
          aria-label="Authentication mode"
          onKeyDown={handleTabKeyDown}
          className="mt-6 grid grid-cols-2 rounded-xl border border-[#E2E8F0] bg-[#F1F5F9] p-1 dark:border-[#2E2E2E] dark:bg-[#141414]"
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
              className="mb-4 flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50/80 px-3.5 py-2.5 text-[12.5px] leading-snug text-rose-900 dark:border-[#4A2525] dark:bg-[#261B1B] dark:text-rose-200"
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
                    className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#94A3B8] dark:text-[#737373]"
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
                    className={`${getInputClass(Boolean(fieldErrors.name))} pr-3.5`}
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
                  className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#94A3B8] dark:text-[#737373]"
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
                  className={`${getInputClass(Boolean(fieldErrors.email))} pr-3.5`}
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
                  className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#94A3B8] dark:text-[#737373]"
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
                  aria-describedby={fieldErrors.password ? 'auth-password-error' : undefined}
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
                      Minimum 6 characters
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
              disabled={submitting || demoSubmitting}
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

          {onDemoLogin && (
            <div className="mt-4">
              <div className="relative flex items-center py-1" aria-hidden="true">
                <div className="flex-1 border-t kb-divider" />
                <span className="px-3 text-[11px] font-medium uppercase tracking-[0.08em] kb-muted">
                  or
                </span>
                <div className="flex-1 border-t kb-divider" />
              </div>
              <button
                type="button"
                onClick={handleDemoLogin}
                disabled={submitting || demoSubmitting}
                className="mt-2 inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-[#CBD5E1] bg-white px-4 text-sm font-semibold text-[#0F172A] transition-colors hover:border-[#94A3B8] hover:bg-[#F8FAFC] disabled:cursor-not-allowed disabled:opacity-60 dark:border-[#2E2E2E] dark:bg-[#141414] dark:text-[#F5F5F5] dark:hover:border-[#454545] dark:hover:bg-[#222222]"
              >
                {demoSubmitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    <span>Signing in as Demo Fan…</span>
                  </>
                ) : (
                  <>
                    <Zap className="h-4 w-4 text-[#0052CC] dark:text-[#F5F5F5]" aria-hidden="true" />
                    <span>Try as Demo Fan</span>
                  </>
                )}
              </button>
              <p className="mt-1.5 text-center text-[11px] kb-muted">
                Instant fan access · no password needed
              </p>
            </div>
          )}

          <p className="mt-5 text-center text-[12.5px] kb-secondary">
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

        <p className="mt-6 border-t kb-divider pt-3.5 text-center text-[11px] kb-muted">
          Test logins are listed in the repository README.
        </p>
      </div>
    </div>
  );
}

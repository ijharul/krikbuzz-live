import { useEffect, useRef, useState } from 'react';
import { X, Eye, EyeOff, Loader2, AlertCircle } from 'lucide-react';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function AuthModal({
  isOpen,
  initialMode = 'login',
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

  const nameInputRef = useRef(null);
  const emailInputRef = useRef(null);
  const loginTabRef = useRef(null);
  const signupTabRef = useRef(null);

  useEffect(() => {
    if (!isOpen) return;
    setMode(initialMode === 'signup' ? 'signup' : 'login');
    setError('');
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
    }, 20);
    return () => window.clearTimeout(focusTimer);
  }, [isOpen, mode]);

  if (!isOpen) return null;

  const isSignup = mode === 'signup';

  const switchMode = (nextMode) => {
    if (nextMode === mode) return;
    setMode(nextMode);
    setError('');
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

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (submitting) return;

    const trimmedName = name.trim();
    const trimmedEmail = email.trim();

    if (isSignup && trimmedName.length < 2) {
      setError('Please enter your display name (at least 2 characters).');
      nameInputRef.current?.focus();
      return;
    }

    if (!EMAIL_PATTERN.test(trimmedEmail)) {
      setError('Please enter a valid email address.');
      emailInputRef.current?.focus();
      return;
    }

    if (!password) {
      setError('Please enter your password.');
      return;
    }

    if (isSignup && password.length < 6) {
      setError('Password must be at least 6 characters long.');
      return;
    }

    setSubmitting(true);
    setError('');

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

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="presentation"
    >
      <div
        className="absolute inset-0 bg-[#0B1B32]/45 dark:bg-[#050A14]/70 backdrop-blur-[3px]"
        onClick={() => onClose?.()}
        aria-hidden="true"
      />

      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="auth-modal-title"
        onClick={(e) => e.stopPropagation()}
        className="relative z-10 w-full max-w-md overflow-hidden rounded-xl border border-[#E2E8F0] bg-white shadow-2xl shadow-slate-900/15 animate-toast-in dark:border-[#233048] dark:bg-[#131C2E] dark:shadow-black/50"
      >
        <div className="h-[3px] w-full bg-[#0052CC] dark:bg-[#5B9BFF]" aria-hidden="true" />

        <div className="flex items-start justify-between gap-3 px-6 pt-5 pb-3">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#0052CC] dark:text-[#5B9BFF]">
              Krikbuzz Live
            </p>
            <h2
              id="auth-modal-title"
              className="mt-1 text-lg font-bold tracking-[-0.02em] text-[#0F172A] dark:text-[#EEF2F6]"
            >
              {isSignup ? 'Create account' : 'Sign in'}
            </h2>
            <p className="mt-0.5 text-xs kb-muted">
              {isSignup
                ? 'Join free to predict overs and post in Fan Chat.'
                : 'Access your predictions, standings, and Fan Chat.'}
            </p>
          </div>

          <button
            type="button"
            onClick={() => onClose?.()}
            aria-label="Close authentication modal"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg kb-muted transition-colors hover:bg-[#F4F6FA] hover:text-[#0F172A] dark:hover:bg-[#1A253B] dark:hover:text-[#EEF2F6]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div
          role="tablist"
          aria-label="Authentication mode"
          onKeyDown={handleTabKeyDown}
          className="flex gap-6 border-b kb-divider px-6"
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
            className={`-mb-px border-b-2 py-2.5 text-[13px] font-semibold transition-colors ${
              !isSignup
                ? 'border-[#0052CC] text-[#0052CC] dark:border-[#5B9BFF] dark:text-[#EEF2F6]'
                : 'border-transparent kb-muted hover:text-[#0F172A] dark:hover:text-[#EEF2F6]'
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
            className={`-mb-px border-b-2 py-2.5 text-[13px] font-semibold transition-colors ${
              isSignup
                ? 'border-[#0052CC] text-[#0052CC] dark:border-[#5B9BFF] dark:text-[#EEF2F6]'
                : 'border-transparent kb-muted hover:text-[#0F172A] dark:hover:text-[#EEF2F6]'
            }`}
          >
            Create account
          </button>
        </div>

        <div
          id="auth-panel-form"
          role="tabpanel"
          aria-labelledby={isSignup ? 'auth-tab-signup' : 'auth-tab-login'}
          className="p-6 space-y-4"
        >
          {error && (
            <div
              role="alert"
              aria-live="assertive"
              className="flex items-start gap-2 rounded-lg border border-rose-200 border-l-[3px] border-l-rose-500 bg-rose-50/75 px-3 py-2.5 text-xs leading-snug text-rose-900 dark:border-[#233048] dark:border-l-rose-400 dark:bg-[#1A253B] dark:text-rose-200"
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
                  className="block text-xs font-medium text-[#334155] dark:text-[#CBD5E1]"
                >
                  Display name
                </label>
                <input
                  ref={nameInputRef}
                  id="auth-name"
                  name="name"
                  type="text"
                  autoComplete="name"
                  required
                  minLength={2}
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    if (error) setError('');
                  }}
                  placeholder="Your name"
                  className="block w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2.5 text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:border-[#0052CC] focus:outline-none focus:ring-1 focus:ring-[#0052CC]/25 dark:border-[#233048] dark:bg-[#0F1729] dark:text-[#EEF2F6] dark:placeholder:text-[#64748B] dark:focus:border-[#5B9BFF] dark:focus:ring-[#5B9BFF]/25"
                />
              </div>
            )}

            <div className="space-y-1.5">
              <label
                htmlFor="auth-email"
                className="block text-xs font-medium text-[#334155] dark:text-[#CBD5E1]"
              >
                Email address
              </label>
              <input
                ref={emailInputRef}
                id="auth-email"
                name="email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (error) setError('');
                }}
                placeholder="you@example.com"
                className="block w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2.5 text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:border-[#0052CC] focus:outline-none focus:ring-1 focus:ring-[#0052CC]/25 dark:border-[#233048] dark:bg-[#0F1729] dark:text-[#EEF2F6] dark:placeholder:text-[#64748B] dark:focus:border-[#5B9BFF] dark:focus:ring-[#5B9BFF]/25"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="auth-password"
                className="block text-xs font-medium text-[#334155] dark:text-[#CBD5E1]"
              >
                Password
              </label>
              <div className="relative">
                <input
                  id="auth-password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete={isSignup ? 'new-password' : 'current-password'}
                  required
                  minLength={isSignup ? 6 : undefined}
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (error) setError('');
                  }}
                  placeholder={isSignup ? 'At least 6 characters' : 'Enter your password'}
                  className="block w-full rounded-lg border border-[#CBD5E1] bg-white pl-3 pr-10 py-2.5 text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:border-[#0052CC] focus:outline-none focus:ring-1 focus:ring-[#0052CC]/25 dark:border-[#233048] dark:bg-[#0F1729] dark:text-[#EEF2F6] dark:placeholder:text-[#64748B] dark:focus:border-[#5B9BFF] dark:focus:ring-[#5B9BFF]/25"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 flex h-7 w-7 items-center justify-center rounded-md kb-muted transition-colors hover:bg-[#F4F6FA] hover:text-[#0F172A] dark:hover:bg-[#1A253B] dark:hover:text-[#EEF2F6]"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Eye className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              </div>
              {isSignup && (
                <p className="text-[11px] kb-muted">
                  Minimum 6 characters.
                </p>
              )}
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="kb-btn-primary mt-1 inline-flex w-full items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-60"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  {isSignup ? 'Creating account…' : 'Signing in…'}
                </>
              ) : isSignup ? (
                'Create account'
              ) : (
                'Sign in'
              )}
            </button>
          </form>

          <p className="border-t kb-divider pt-3.5 text-center text-[11px] leading-relaxed kb-muted">
            Evaluators: see the README for test logins, or create a free fan account to predict and chat.
          </p>
        </div>
      </div>
    </div>
  );
}

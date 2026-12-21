import { useEffect, useRef, useState } from 'react';
import {
  MessageSquare,
  Send,
  ShieldCheck,
  ShieldAlert,
  AlertTriangle,
  Clock,
  ChevronDown,
  LogIn,
  Loader2,
  Users
} from 'lucide-react';

const MAX_LENGTH = 400;
const NEAR_BOTTOM_PX = 96;

function getInitials(name) {
  const parts = String(name || 'Fan')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'FN';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function formatTime(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
}

function getConnectionDot(status) {
  if (status === 'live' || status === 'connected' || status === 'open') {
    return { color: 'bg-emerald-400', label: 'Live feed', pulse: true };
  }
  if (status === 'reconnecting' || status === 'connecting') {
    return { color: 'bg-amber-400', label: 'Reconnecting', pulse: true };
  }
  return { color: 'bg-slate-500', label: 'Offline', pulse: false };
}

export default function FanChat({
  messages = [],
  user,
  onOpenAuth,
  onSendMessage,
  loading = false,
  connectionStatus = 'live'
}) {
  const safeMessages = Array.isArray(messages) ? messages : [];
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [alert, setAlert] = useState(null);
  const [showJumpButton, setShowJumpButton] = useState(false);

  const feedRef = useRef(null);
  const isNearBottomRef = useRef(true);
  const prevCountRef = useRef(safeMessages.length);
  const textareaRef = useRef(null);

  const conn = getConnectionDot(connectionStatus);

  useEffect(() => {
    if (cooldown <= 0) return undefined;
    const timer = window.setInterval(() => {
      setCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldown]);

  useEffect(() => {
    const el = feedRef.current;
    if (!el) return;

    const grew = safeMessages.length > prevCountRef.current;
    prevCountRef.current = safeMessages.length;

    if (isNearBottomRef.current) {
      el.scrollTo({ top: el.scrollHeight, behavior: grew ? 'smooth' : 'auto' });
      setShowJumpButton(false);
    } else if (grew) {
      setShowJumpButton(true);
    }
  }, [safeMessages.length]);

  const handleScroll = () => {
    const el = feedRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const nearBottom = distanceFromBottom <= NEAR_BOTTOM_PX;
    isNearBottomRef.current = nearBottom;
    if (nearBottom) {
      setShowJumpButton(false);
    }
  };

  const scrollToBottom = () => {
    const el = feedRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
    isNearBottomRef.current = true;
    setShowJumpButton(false);
  };

  const handleSend = async (e) => {
    e?.preventDefault?.();
    if (!user) {
      onOpenAuth?.('login');
      return;
    }
    if (sending || cooldown > 0) return;

    const trimmed = text.trim();
    if (!trimmed) return;

    setSending(true);
    setAlert(null);

    try {
      await onSendMessage?.(trimmed);
      setText('');
      isNearBottomRef.current = true;
      setShowJumpButton(false);
      textareaRef.current?.focus();
    } catch (err) {
      const status = err?.status ?? err?.statusCode ?? err?.response?.status;
      if (status === 429) {
        const retryAfterRaw = Number(err?.retryAfter ?? err?.data?.retryAfter ?? 5);
        const seconds = Number.isFinite(retryAfterRaw) && retryAfterRaw > 0 ? Math.ceil(retryAfterRaw) : 5;
        setCooldown(seconds);
        setAlert({
          type: 'rate-limit',
          message: err?.message || 'Rate limit reached. Please wait a moment before sending again.'
        });
      } else if (status === 422) {
        setAlert({
          type: 'moderation',
          title: 'Message blocked by AI moderation',
          message:
            err?.message ||
            'Your message did not pass our community safety check. Please revise it and try again.'
        });
        textareaRef.current?.focus();
      } else if (status === 401) {
        setAlert({
          type: 'error',
          message: err?.message || 'Please sign in to post in the Fan Lounge.'
        });
        onOpenAuth?.('login');
      } else {
        setAlert({
          type: 'error',
          message: err?.message || 'Could not send message. Please try again.'
        });
      }
    } finally {
      setSending(false);
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  return (
    <section
      aria-label="Fan Lounge live chat"
      className="stadium-card flex flex-col h-[500px] lg:h-[560px] rounded-2xl border border-slate-800/80 shadow-xl overflow-hidden"
    >
      <div className="flex items-center justify-between gap-2 px-4 py-3.5 sm:px-5 border-b border-slate-800/80 bg-stadium-surface/85 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-indigo-500/15 border border-indigo-400/30 text-indigo-400">
            <MessageSquare className="h-4 w-4" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-semibold tracking-tight text-slate-100 truncate">
                Fan Lounge
              </h2>
              <span
                className="inline-flex items-center gap-1 rounded-full border border-slate-700/70 bg-slate-900/80 px-2 py-px text-[10px] font-medium text-slate-300"
                title={conn.label}
              >
                <span className="relative flex h-1.5 w-1.5" aria-hidden="true">
                  {conn.pulse && (
                    <span
                      className={`absolute inline-flex h-full w-full animate-ping rounded-full ${conn.color} opacity-75`}
                    />
                  )}
                  <span className={`relative inline-flex h-1.5 w-1.5 rounded-full ${conn.color}`} />
                </span>
                <span className="hidden sm:inline">{conn.label}</span>
              </span>
            </div>
            <p className="text-[11px] text-slate-400 truncate flex items-center gap-1">
              <ShieldCheck className="h-3 w-3 text-emerald-400/90 shrink-0" aria-hidden="true" />
              AI-moderated live stands
            </p>
          </div>
        </div>

        <span className="inline-flex items-center gap-1 rounded-full border border-slate-700/80 bg-slate-900/85 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-slate-200 tabular shrink-0">
          <Users className="h-3 w-3 text-slate-400" aria-hidden="true" />
          {safeMessages.length}
        </span>
      </div>

      <div className="relative flex-1 min-h-0">
        <div
          ref={feedRef}
          onScroll={handleScroll}
          role="log"
          aria-live="polite"
          aria-label="Chat messages"
          className="h-full overflow-y-auto scrollbar-thin px-4 py-3 space-y-3"
        >
          {loading && safeMessages.length === 0 ? (
            <div className="space-y-3" aria-busy="true" aria-label="Loading chat messages">
              {[0, 1, 2, 3, 4].map((idx) => (
                <div key={idx} className="flex items-start gap-2.5">
                  <div className="h-8 w-8 rounded-full skeleton-shimmer shrink-0" />
                  <div className="flex-1 space-y-1.5">
                    <div className="h-3 w-28 rounded skeleton-shimmer" />
                    <div className={`h-8 rounded-xl skeleton-shimmer ${idx % 2 === 0 ? 'w-4/5' : 'w-3/5'}`} />
                  </div>
                </div>
              ))}
            </div>
          ) : safeMessages.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center text-center px-4">
              <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border border-slate-800 bg-slate-900/80 text-indigo-400">
                <MessageSquare className="h-5 w-5" aria-hidden="true" />
              </div>
              <p className="text-sm font-medium text-slate-200">
                Be the first to cheer in the stands!
              </p>
              <p className="mt-1 text-xs text-slate-400 max-w-xs">
                React to every boundary, yorker, and wicket with fans watching live.
              </p>
            </div>
          ) : (
            safeMessages.map((msg, idx) => {
              const id = msg?.id || msg?._id || `msg-${idx}`;
              const author = msg?.userName || msg?.name || 'Fan';
              const authorId = msg?.userId ?? msg?.authorId ?? null;
              const isOwn =
                user?.id != null && authorId != null
                  ? String(user.id) === String(authorId)
                  : false;
              const timestamp = formatTime(msg?.createdAt || msg?.timestamp);
              const showShieldPill = Boolean(
                msg?.moderated || msg?.moderationStatus || msg?.filtered || msg?.flagged
              );

              return (
                <article
                  key={id}
                  className={`flex items-start gap-2.5 animate-ball-in ${
                    isOwn ? 'rounded-xl bg-emerald-500/[0.05] border border-emerald-500/20 p-2 -mx-1' : ''
                  }`}
                >
                  <div
                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full border font-mono text-[11px] font-bold ${
                      isOwn
                        ? 'border-emerald-400/40 bg-emerald-500/20 text-emerald-300'
                        : 'border-slate-700/80 bg-slate-800/90 text-slate-200'
                    }`}
                    aria-hidden="true"
                  >
                    {getInitials(author)}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span
                        className={`text-xs font-semibold truncate ${
                          isOwn ? 'text-emerald-300' : 'text-slate-200'
                        }`}
                      >
                        {author}
                      </span>
                      {isOwn && (
                        <span className="rounded-full bg-emerald-500/20 border border-emerald-400/30 px-1.5 py-px text-[9px] font-bold uppercase tracking-wider text-emerald-300">
                          YOU
                        </span>
                      )}
                      {timestamp && (
                        <time
                          dateTime={String(msg?.createdAt || msg?.timestamp || '')}
                          className="font-mono text-[10px] text-slate-500 tabular"
                        >
                          {timestamp}
                        </time>
                      )}
                      {showShieldPill && (
                        <span
                          className="inline-flex items-center gap-0.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-px text-[9px] font-medium text-emerald-300"
                          title="Checked by moderation"
                        >
                          <ShieldCheck className="h-2.5 w-2.5" aria-hidden="true" />
                          Verified
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-sm leading-relaxed text-slate-200/95 break-words whitespace-pre-wrap">
                      {msg?.text}
                    </p>
                  </div>
                </article>
              );
            })
          )}
        </div>

        {showJumpButton && (
          <button
            type="button"
            onClick={scrollToBottom}
            className="absolute bottom-3 left-1/2 -translate-x-1/2 inline-flex items-center gap-1.5 rounded-full border border-emerald-400/50 bg-stadium-elevated/95 px-3 py-1.5 text-xs font-semibold text-emerald-300 shadow-lg backdrop-blur-md transition hover:bg-emerald-500/20"
          >
            <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
            New messages
          </button>
        )}
      </div>

      <div className="shrink-0 border-t border-slate-800/80 bg-stadium-surface/90 p-3 sm:px-4 space-y-2.5">
        {cooldown > 0 && (
          <div
            role="status"
            aria-live="polite"
            className="flex items-center gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs font-medium text-amber-200"
          >
            <Clock className="h-3.5 w-3.5 shrink-0 text-amber-400" aria-hidden="true" />
            <span className="font-mono tabular">Slow down! Try again in {cooldown}s</span>
          </div>
        )}

        {alert && alert.type !== 'rate-limit' && (
          <div
            role="alert"
            aria-live="assertive"
            className={`flex items-start gap-2 rounded-xl border px-3 py-2 text-xs ${
              alert.type === 'moderation'
                ? 'border-red-500/45 bg-red-500/10 text-red-200'
                : 'border-amber-500/40 bg-amber-500/10 text-amber-200'
            }`}
          >
            {alert.type === 'moderation' ? (
              <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5 text-red-400" aria-hidden="true" />
            ) : (
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-amber-400" aria-hidden="true" />
            )}
            <div className="min-w-0 flex-1">
              {alert.title && <p className="font-semibold">{alert.title}</p>}
              <p className={alert.title ? 'mt-0.5 opacity-95' : ''}>{alert.message}</p>
            </div>
            <button
              type="button"
              onClick={() => setAlert(null)}
              aria-label="Dismiss alert"
              className="shrink-0 text-[11px] font-medium text-slate-300 underline-offset-2 hover:underline"
            >
              Dismiss
            </button>
          </div>
        )}

        {!user ? (
          <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900/70 px-3.5 py-2.5">
            <span className="text-xs text-slate-300 truncate">
              Join the conversation in the Fan Lounge
            </span>
            <button
              type="button"
              onClick={() => onOpenAuth?.('login')}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-emerald-500 px-3.5 py-1.5 text-xs font-semibold text-obsidian transition hover:bg-emerald-400 active:scale-[0.98]"
            >
              <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
              Sign In to Chat
            </button>
          </div>
        ) : (
          <form onSubmit={handleSend} className="space-y-1.5">
            <div className="flex items-end gap-2">
              <div className="relative flex-1 min-w-0">
                <label htmlFor="fan-chat-input" className="sr-only">
                  Send a message to the Fan Lounge
                </label>
                <textarea
                  ref={textareaRef}
                  id="fan-chat-input"
                  rows={1}
                  maxLength={MAX_LENGTH}
                  value={text}
                  onChange={(e) => {
                    setText(e.target.value);
                    if (alert?.type === 'error') setAlert(null);
                  }}
                  onKeyDown={handleKeyDown}
                  placeholder="Cheer on your team… (Enter to send)"
                  disabled={sending}
                  className="block w-full resize-none rounded-xl border border-slate-700/80 bg-slate-950/70 px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-emerald-500/70 focus:outline-none focus:ring-1 focus:ring-emerald-500/40 disabled:opacity-60 max-h-24 scrollbar-thin"
                />
              </div>

              <button
                type="submit"
                disabled={sending || cooldown > 0 || text.trim().length === 0}
                aria-label={cooldown > 0 ? `Wait ${cooldown} seconds to send` : 'Send message'}
                className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 text-xs font-semibold text-obsidian shadow-stadium-glow transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:bg-slate-800 disabled:text-slate-500 disabled:shadow-none active:scale-[0.98]"
              >
                {sending ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : cooldown > 0 ? (
                  <span className="font-mono tabular">{cooldown}s</span>
                ) : (
                  <>
                    <Send className="h-3.5 w-3.5" aria-hidden="true" />
                    <span className="hidden sm:inline">Send</span>
                  </>
                )}
              </button>
            </div>

            <div className="flex items-center justify-between px-1 text-[11px] text-slate-500">
              <span>Shift+Enter for new line</span>
              <span
                className={`font-mono tabular ${
                  text.length >= MAX_LENGTH - 30
                    ? text.length >= MAX_LENGTH
                      ? 'text-red-400'
                      : 'text-amber-400'
                    : 'text-slate-500'
                }`}
              >
                {text.length}/{MAX_LENGTH}
              </span>
            </div>
          </form>
        )}
      </div>
    </section>
  );
}

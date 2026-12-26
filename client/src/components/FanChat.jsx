import { useEffect, useRef, useState } from 'react';
import {
  Send,
  AlertTriangle,
  Clock,
  ChevronDown,
  LogIn,
  Loader2,
  Zap
} from 'lucide-react';

const MAX_LENGTH = 400;
const NEAR_BOTTOM_PX = 96;
const QUICK_CHEERS = ['SIX!', 'What a ball!', 'WICKET!', 'Great spell!'];

function getInitial(name) {
  const cleaned = String(name || 'F').trim();
  return cleaned ? cleaned[0].toUpperCase() : 'F';
}

function formatTime(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
}

function getConnectionDot(status) {
  if (status === 'live' || status === 'connected' || status === 'open') {
    return { color: 'bg-emerald-500 dark:bg-emerald-400', label: 'Live' };
  }
  if (status === 'replaying') {
    return { color: 'bg-amber-500 dark:bg-amber-400', label: 'Syncing' };
  }
  if (status === 'reconnecting' || status === 'connecting') {
    return { color: 'bg-amber-500 dark:bg-amber-400', label: 'Connecting' };
  }
  return { color: 'bg-[#94A3B8] dark:bg-[#64748B]', label: 'Offline' };
}

export default function FanChat({
  messages = [],
  user,
  onOpenAuth,
  onDemoLogin,
  onSendMessage,
  loading = false,
  connectionStatus = 'live'
}) {
  const safeMessages = Array.isArray(messages) ? messages : [];
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [demoBusy, setDemoBusy] = useState(false);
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

  const sendText = async (rawText, { clearInput = false } = {}) => {
    if (!user) {
      onOpenAuth?.('login');
      return;
    }
    if (sending || cooldown > 0) return;

    const trimmed = String(rawText ?? '').trim();
    if (!trimmed) return;

    setSending(true);
    setAlert(null);

    try {
      await onSendMessage?.(trimmed);
      if (clearInput) setText('');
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
          title: 'Message not posted',
          message:
            err?.message ||
            'Please edit your message to follow community guidelines and try again.'
        });
        textareaRef.current?.focus();
      } else if (status === 401) {
        setAlert({
          type: 'error',
          message: err?.message || 'Please sign in to post in Fan Chat.'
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

  const handleSend = async (e) => {
    e?.preventDefault?.();
    await sendText(text, { clearInput: true });
  };

  const handleDemoLogin = async () => {
    if (demoBusy || !onDemoLogin) return;
    setDemoBusy(true);
    setAlert(null);
    try {
      await onDemoLogin();
    } catch (err) {
      setAlert({
        type: 'error',
        message: err?.message || 'Could not start demo session right now. Please try again.'
      });
    } finally {
      setDemoBusy(false);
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
      aria-label="Fan Chat"
      className="kb-panel flex flex-col h-[500px] lg:h-[calc(100vh-156px)] min-h-[440px] max-h-[680px] overflow-hidden"
    >
      <div className="kb-header-row flex items-center justify-between gap-3 px-4 py-3 shrink-0">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h2 className="text-[13px] font-semibold tracking-[-0.01em] text-[#0F172A] dark:text-[#F5F5F5] truncate">
              Fan Chat
            </h2>
            <span
              className="inline-flex items-center gap-1.5 text-[11px] font-medium kb-muted"
              title={conn.label}
            >
              <span className={`h-1.5 w-1.5 rounded-full ${conn.color}`} aria-hidden="true" />
              <span className="sr-only">{conn.label}</span>
            </span>
          </div>
          <p className="text-[11px] kb-muted truncate">
            Live match discussion
          </p>
        </div>

        <span className="text-[11px] font-medium kb-muted tabular shrink-0">
          {safeMessages.length} {safeMessages.length === 1 ? 'msg' : 'msgs'}
        </span>
      </div>

      <div className="relative flex-1 min-h-0">
        <div
          ref={feedRef}
          onScroll={handleScroll}
          role="log"
          aria-live="polite"
          aria-label="Chat messages"
          className="h-full overflow-y-auto scrollbar-thin divide-y divide-[#EEF2F6] dark:divide-[#2E2E2E] px-4"
        >
          {loading && safeMessages.length === 0 ? (
            <div className="py-3 space-y-3" aria-busy="true" aria-label="Loading chat messages">
              {[0, 1, 2, 3, 4, 5].map((idx) => (
                <div key={idx} className="flex items-start gap-2.5 py-1.5">
                  <div className="h-7 w-7 rounded-full skeleton-shimmer shrink-0" />
                  <div className="flex-1 space-y-1.5">
                    <div className="h-3 w-24 rounded skeleton-shimmer" />
                    <div className={`h-3.5 rounded skeleton-shimmer ${idx % 2 === 0 ? 'w-4/5' : 'w-3/5'}`} />
                  </div>
                </div>
              ))}
            </div>
          ) : safeMessages.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center text-center px-4">
              <p className="text-[13px] font-semibold text-[#0F172A] dark:text-[#F5F5F5]">
                No messages yet
              </p>
              <p className="mt-1 text-xs leading-relaxed kb-muted max-w-xs">
                Share your take on the match with other fans watching live.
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

              return (
                <article
                  key={id}
                  className="flex items-start gap-2.5 py-2.5 animate-row-in"
                >
                  <span
                    className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[10px] font-semibold ${
                      isOwn
                        ? 'bg-[#EFF4FC] text-[#0052CC] border border-[#D4E2F7] dark:bg-[#222222] dark:text-[#F5F5F5] dark:border-[#363636]'
                        : 'bg-[#F4F6FA] text-[#475569] border border-[#E2E8F0] dark:bg-[#262626] dark:text-[#C2C2C2] dark:border-[#2E2E2E]'
                    }`}
                    aria-hidden="true"
                  >
                    {getInitial(author)}
                  </span>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline gap-2 min-w-0">
                      <span
                        className={`text-[12px] font-semibold truncate ${
                          isOwn
                            ? 'text-[#0052CC] dark:text-[#F5F5F5]'
                            : 'text-[#0F172A] dark:text-[#F5F5F5]'
                        }`}
                      >
                        {author}
                      </span>
                      {timestamp && (
                        <time
                          dateTime={String(msg?.createdAt || msg?.timestamp || '')}
                          className="shrink-0 text-[10px] kb-muted tabular"
                        >
                          {timestamp}
                        </time>
                      )}
                    </div>
                    <p className="mt-0.5 text-[13px] leading-relaxed text-[#334155] dark:text-[#D5DFEC] break-words whitespace-pre-wrap">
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
            className="kb-btn-primary absolute bottom-3 left-1/2 -translate-x-1/2 inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-semibold shadow-sm"
          >
            <span>New messages</span>
            <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        )}
      </div>

      <div className="shrink-0 border-t kb-divider bg-[#F8FAFC] dark:bg-[#1F1F1F] p-3.5 space-y-2.5">
        {cooldown > 0 && (
          <div
            role="status"
            aria-live="polite"
            className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50/75 px-3 py-2 text-xs text-amber-900 dark:border-[#4A3E20] dark:bg-[#241F15] dark:text-amber-200"
          >
            <Clock className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
            <span className="tabular">Slow down — wait {cooldown}s before posting again.</span>
          </div>
        )}

        {alert && alert.type !== 'rate-limit' && (
          <div
            role="alert"
            aria-live="assertive"
            className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-xs leading-snug ${
              alert.type === 'moderation'
                ? 'border-rose-200 bg-rose-50/75 text-rose-900 dark:border-[#4A2525] dark:bg-[#241818] dark:text-rose-200'
                : 'border-amber-200 bg-amber-50/75 text-amber-900 dark:border-[#4A3E20] dark:bg-[#241F15] dark:text-amber-200'
            }`}
          >
            <AlertTriangle
              className={`h-3.5 w-3.5 shrink-0 mt-0.5 ${
                alert.type === 'moderation'
                  ? 'text-rose-600 dark:text-rose-400'
                  : 'text-amber-600 dark:text-amber-400'
              }`}
              aria-hidden="true"
            />
            <div className="min-w-0 flex-1">
              {alert.title && <p className="font-semibold">{alert.title}</p>}
              <p className={alert.title ? 'mt-0.5' : ''}>{alert.message}</p>
            </div>
            <button
              type="button"
              onClick={() => setAlert(null)}
              aria-label="Dismiss alert"
              className="shrink-0 text-[11px] font-medium underline underline-offset-2 opacity-80 hover:opacity-100"
            >
              Dismiss
            </button>
          </div>
        )}

        {!user ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E2E8F0] bg-white px-3 py-2.5 dark:border-[#2E2E2E] dark:bg-[#1A1A1A]">
            <span className="text-xs kb-secondary">
              Sign in to join the conversation.
            </span>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => onOpenAuth?.('login')}
                className="kb-btn-primary inline-flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold"
              >
                <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
                Sign in
              </button>
              {onDemoLogin && (
                <button
                  type="button"
                  onClick={handleDemoLogin}
                  disabled={demoBusy}
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#0F172A] transition-colors hover:border-[#94A3B8] hover:bg-[#F4F6FA] disabled:cursor-not-allowed disabled:opacity-60 dark:border-[#2E2E2E] dark:bg-[#141414] dark:text-[#F5F5F5] dark:hover:border-[#454545] dark:hover:bg-[#262626]"
                >
                  {demoBusy ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Zap className="h-3 w-3 text-[#0052CC] dark:text-[#F5F5F5]" aria-hidden="true" />
                  )}
                  Try Demo Fan
                </button>
              )}
            </div>
          </div>
        ) : (
          <form onSubmit={handleSend} className="space-y-2">
            {cooldown <= 0 && (
              <div
                className="flex flex-wrap items-center gap-1.5"
                role="group"
                aria-label="Quick cheer messages"
              >
                {QUICK_CHEERS.map((cheer) => (
                  <button
                    key={cheer}
                    type="button"
                    disabled={sending}
                    onClick={() => sendText(cheer, { clearInput: false })}
                    className="rounded-full border border-[#CBD5E1] bg-white px-2.5 py-1 text-[11px] font-medium text-[#334155] transition-colors hover:border-[#0052CC] hover:bg-[#EFF4FC] hover:text-[#0052CC] disabled:cursor-not-allowed disabled:opacity-50 dark:border-[#2E2E2E] dark:bg-[#141414] dark:text-[#D4D4D4] dark:hover:border-[#525252] dark:hover:bg-[#262626] dark:hover:text-[#F5F5F5]"
                  >
                    {cheer}
                  </button>
                ))}
              </div>
            )}
            <div className="flex items-end gap-2">
              <div className="flex-1 min-w-0">
                <label htmlFor="fan-chat-input" className="sr-only">
                  Send a message to Fan Chat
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
                  placeholder="Write a message…"
                  disabled={sending}
                  className="block w-full resize-none rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-[13px] text-[#0F172A] placeholder:text-[#94A3B8] focus:border-[#0052CC] focus:outline-none focus:ring-1 focus:ring-[#0052CC]/25 disabled:opacity-60 max-h-24 scrollbar-thin dark:border-[#2E2E2E] dark:bg-[#141414] dark:text-[#F5F5F5] dark:placeholder:text-[#64748B] dark:focus:border-[#F5F5F5] dark:focus:ring-white/20"
                />
              </div>

              <button
                type="submit"
                disabled={sending || cooldown > 0 || text.trim().length === 0}
                aria-label={cooldown > 0 ? `Wait ${cooldown} seconds to send` : 'Send message'}
                className="kb-btn-primary inline-flex h-[38px] shrink-0 items-center justify-center gap-1.5 rounded-lg px-3.5 text-xs font-semibold disabled:cursor-not-allowed disabled:bg-[#E2E8F0] disabled:text-[#64748B] disabled:hover:bg-[#E2E8F0] dark:disabled:bg-[#242424] dark:disabled:text-[#64748B] dark:disabled:hover:bg-[#242424]"
              >
                {sending ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : cooldown > 0 ? (
                  <span className="tabular">{cooldown}s</span>
                ) : (
                  <>
                    <Send className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Send</span>
                  </>
                )}
              </button>
            </div>

            <div className="flex items-center justify-between px-0.5 text-[11px] kb-muted">
              <span>Enter to send · Shift+Enter for new line</span>
              <span
                className={`tabular ${
                  text.length >= MAX_LENGTH
                    ? 'text-rose-600 dark:text-rose-400 font-medium'
                    : text.length >= MAX_LENGTH - 30
                      ? 'text-amber-600 dark:text-amber-400 font-medium'
                      : ''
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

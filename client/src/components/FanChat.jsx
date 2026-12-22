import { useEffect, useRef, useState } from 'react';
import {
  Send,
  AlertTriangle,
  Clock,
  ChevronDown,
  LogIn,
  Loader2
} from 'lucide-react';

const MAX_LENGTH = 400;
const NEAR_BOTTOM_PX = 96;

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
    return { color: 'bg-[#2563EB]', label: 'Live' };
  }
  if (status === 'reconnecting' || status === 'connecting') {
    return { color: 'bg-amber-500', label: 'Connecting' };
  }
  return { color: 'bg-gray-400', label: 'Offline' };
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

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  return (
    <section
      aria-label="Fan Chat"
      className="cb-card flex flex-col h-[500px] lg:h-[560px] overflow-hidden"
    >
      <div className="cb-section-bar flex items-center justify-between gap-2 px-4 py-2.5 shrink-0">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h2 className="text-[13px] font-bold tracking-tight text-gray-900 dark:text-gray-100 truncate">
              Fan Chat
            </h2>
            <span
              className="inline-flex items-center gap-1 text-[10px] font-medium text-gray-500 dark:text-gray-400"
              title={conn.label}
            >
              <span className={`h-1.5 w-1.5 rounded-full ${conn.color}`} aria-hidden="true" />
              {conn.label}
            </span>
          </div>
          <p className="text-[11px] text-gray-500 dark:text-gray-400 truncate">
            Live match discussion
          </p>
        </div>

        <span className="text-[11px] font-medium text-gray-500 dark:text-gray-400 tabular shrink-0">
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
          className="h-full overflow-y-auto scrollbar-thin divide-y divide-gray-100 dark:divide-[#2D333B]/60 px-4"
        >
          {loading && safeMessages.length === 0 ? (
            <div className="py-3 space-y-3" aria-busy="true" aria-label="Loading chat messages">
              {[0, 1, 2, 3, 4].map((idx) => (
                <div key={idx} className="flex items-start gap-2.5 py-1">
                  <div className="h-6 w-6 rounded-full skeleton-shimmer shrink-0" />
                  <div className="flex-1 space-y-1.5">
                    <div className="h-3 w-24 rounded skeleton-shimmer" />
                    <div className={`h-3.5 rounded skeleton-shimmer ${idx % 2 === 0 ? 'w-4/5' : 'w-3/5'}`} />
                  </div>
                </div>
              ))}
            </div>
          ) : safeMessages.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center text-center px-4">
              <p className="text-[13px] font-semibold text-gray-800 dark:text-gray-200">
                No messages yet
              </p>
              <p className="mt-1 text-xs text-gray-500 dark:text-gray-400 max-w-xs">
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
                    className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[10px] font-bold ${
                      isOwn
                        ? 'bg-[#EFF6FF] text-[#1D4ED8] border border-[#BFDBFE] dark:bg-[#162235] dark:text-emerald-300 dark:border-[#263B59]'
                        : 'bg-gray-100 text-gray-600 dark:bg-[#232830] dark:text-gray-300'
                    }`}
                    aria-hidden="true"
                  >
                    {getInitial(author)}
                  </span>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline gap-1.5 min-w-0">
                      <span
                        className={`text-xs font-semibold truncate ${
                          isOwn
                            ? 'text-[#1D4ED8] dark:text-[#2563EB]'
                            : 'text-gray-900 dark:text-gray-100'
                        }`}
                      >
                        {author}
                      </span>
                      {timestamp && (
                        <time
                          dateTime={String(msg?.createdAt || msg?.timestamp || '')}
                          className="shrink-0 text-[10px] text-gray-400 dark:text-gray-500 tabular"
                        >
                          {timestamp}
                        </time>
                      )}
                    </div>
                    <p className="mt-0.5 text-[13px] leading-snug text-gray-800 dark:text-gray-200 break-words whitespace-pre-wrap">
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
            className="absolute bottom-3 left-1/2 -translate-x-1/2 inline-flex items-center gap-1 rounded-full bg-[#2563EB] px-3 py-1 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-[#1D4ED8]"
          >
            <span>New messages</span>
            <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        )}
      </div>

      <div className="shrink-0 border-t cb-divider bg-[#F7F9FA] dark:bg-[#1B1F24] p-3 space-y-2">
        {cooldown > 0 && (
          <div
            role="status"
            aria-live="polite"
            className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/35 dark:text-amber-200"
          >
            <Clock className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
            <span className="tabular">Slow down — wait {cooldown}s before posting again.</span>
          </div>
        )}

        {alert && alert.type !== 'rate-limit' && (
          <div
            role="alert"
            aria-live="assertive"
            className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-xs ${
              alert.type === 'moderation'
                ? 'border-red-200 bg-red-50 text-red-800 dark:border-red-800/60 dark:bg-red-950/35 dark:text-red-200'
                : 'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/35 dark:text-amber-200'
            }`}
          >
            <AlertTriangle
              className={`h-3.5 w-3.5 shrink-0 mt-0.5 ${
                alert.type === 'moderation'
                  ? 'text-red-600 dark:text-red-400'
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
          <div className="flex items-center justify-between gap-2.5 rounded-lg border border-gray-200 bg-white px-3 py-2 dark:border-[#2D333B] dark:bg-[#232830]">
            <span className="text-xs text-gray-600 dark:text-gray-300 truncate">
              Sign in to join the conversation.
            </span>
            <button
              type="button"
              onClick={() => onOpenAuth?.('login')}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-[#2563EB] px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#1D4ED8]"
            >
              <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
              Sign in
            </button>
          </div>
        ) : (
          <form onSubmit={handleSend} className="space-y-1.5">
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
                  className="block w-full resize-none rounded-lg border border-gray-300 bg-white px-3 py-2 text-[13px] text-gray-900 placeholder:text-gray-400 focus:border-[#2563EB] focus:outline-none focus:ring-1 focus:ring-[#2563EB]/30 disabled:opacity-60 max-h-24 scrollbar-thin dark:border-[#2D333B] dark:bg-[#121417] dark:text-gray-100 dark:placeholder:text-gray-500"
                />
              </div>

              <button
                type="submit"
                disabled={sending || cooldown > 0 || text.trim().length === 0}
                aria-label={cooldown > 0 ? `Wait ${cooldown} seconds to send` : 'Send message'}
                className="inline-flex h-[38px] shrink-0 items-center justify-center gap-1.5 rounded-lg bg-[#2563EB] px-3.5 text-xs font-semibold text-white transition-colors hover:bg-[#1D4ED8] disabled:cursor-not-allowed disabled:bg-gray-200 disabled:text-gray-500 dark:disabled:bg-[#232830] dark:disabled:text-gray-500"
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

            <div className="flex items-center justify-between px-0.5 text-[11px] text-gray-400 dark:text-gray-500">
              <span>Enter to send · Shift+Enter for new line</span>
              <span
                className={`tabular ${
                  text.length >= MAX_LENGTH
                    ? 'text-red-600 dark:text-red-400 font-medium'
                    : text.length >= MAX_LENGTH - 30
                      ? 'text-amber-600 dark:text-amber-400'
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

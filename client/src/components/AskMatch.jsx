import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Send,
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  AlertTriangle,
  RotateCcw,
  Info
} from 'lucide-react';

const SUGGESTIONS = [
  'Top scorer?',
  'Current run rate?',
  'Best bowler?',
  'Latest wicket?'
];

function getSpeechRecognitionCtor() {
  if (typeof window === 'undefined') return null;
  return window.SpeechRecognition || window.webkitSpeechRecognition || null;
}

function hasSpeechSynthesis() {
  return (
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    'SpeechSynthesisUtterance' in window
  );
}

export default function AskMatch({ matchId, onAsk, matchStatus }) {
  const [question, setQuestion] = useState('');
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [expandedFacts, setExpandedFacts] = useState({});

  const [listening, setListening] = useState(false);
  const [interimText, setInterimText] = useState('');
  const [autoSendVoice, setAutoSendVoice] = useState(true);
  const [voiceNotice, setVoiceNotice] = useState(null);
  const [speakingId, setSpeakingId] = useState(null);

  const recognitionRef = useRef(null);
  const logRef = useRef(null);
  const lastSubmittedQuestionRef = useRef('');
  const autoSendRef = useRef(autoSendVoice);
  const isMountedRef = useRef(true);

  const speechSupported = useMemo(() => Boolean(getSpeechRecognitionCtor()), []);
  const ttsSupported = useMemo(() => hasSpeechSynthesis(), []);

  useEffect(() => {
    autoSendRef.current = autoSendVoice;
  }, [autoSendVoice]);

  const stopSpeaking = useCallback(() => {
    if (hasSpeechSynthesis()) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore browser cancel errors
      }
    }
    setSpeakingId(null);
  }, []);

  const stopListening = useCallback(() => {
    const rec = recognitionRef.current;
    if (rec) {
      recognitionRef.current = null;
      try {
        rec.onresult = null;
        rec.onerror = null;
        rec.onend = null;
        rec.stop();
      } catch {
        // Already stopped
      }
    }
    setListening(false);
    setInterimText('');
  }, []);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      stopListening();
      stopSpeaking();
    };
  }, [stopListening, stopSpeaking]);

  useEffect(() => {
    stopListening();
    stopSpeaking();
    setItems([]);
    setQuestion('');
    setError(null);
    setExpandedFacts({});
    setVoiceNotice(null);
    lastSubmittedQuestionRef.current = '';
  }, [matchId, stopListening, stopSpeaking]);

  useEffect(() => {
    if (items.length === 0 && !loading && !error) return;
    const el = logRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
  }, [items.length, loading, error]);

  const submitQuestion = useCallback(
    async (rawText) => {
      const cleaned = String(rawText ?? '').trim();
      if (!cleaned || loading) return;

      lastSubmittedQuestionRef.current = cleaned;
      setQuestion('');
      setInterimText('');
      setError(null);
      setVoiceNotice(null);

      const userMsgId = `u-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const aiMsgId = `a-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

      setItems((prev) => [...prev, { id: userMsgId, role: 'user', text: cleaned }]);
      setLoading(true);

      try {
        const res = await onAsk?.(cleaned);
        if (!isMountedRef.current) return;

        const answerText =
          typeof res === 'string'
            ? res
            : res?.answer || res?.response || res?.text || 'No answer was returned for this question.';
        const refused = Boolean(res?.refused);
        const grounded = res?.grounded !== false && !refused;
        const factsUsed = Array.isArray(res?.factsUsed) ? res.factsUsed : [];

        setItems((prev) => [
          ...prev,
          {
            id: aiMsgId,
            role: 'ai',
            text: answerText,
            grounded,
            refused,
            factsUsed
          }
        ]);
      } catch (err) {
        if (!isMountedRef.current) return;
        setError({
          question: cleaned,
          message: err?.message || 'Unable to check match stats right now. Please try again.'
        });
      } finally {
        if (isMountedRef.current) {
          setLoading(false);
        }
      }
    },
    [loading, onAsk]
  );

  const handleToggleMic = () => {
    setVoiceNotice(null);

    if (listening) {
      stopListening();
      return;
    }

    const SpeechRecognition = getSpeechRecognitionCtor();
    if (!SpeechRecognition) {
      setVoiceNotice({
        type: 'info',
        text: "Voice input isn't supported in this browser. Try Chrome or Edge, or type your question below."
      });
      return;
    }

    stopSpeaking();

    try {
      const recognition = new SpeechRecognition();
      recognition.lang = 'en-US';
      recognition.interimResults = true;
      recognition.maxAlternatives = 1;
      recognition.continuous = false;

      let finalTranscript = '';

      recognition.onstart = () => {
        if (!isMountedRef.current) return;
        setListening(true);
        setInterimText('');
      };

      recognition.onresult = (event) => {
        if (!isMountedRef.current) return;
        let interim = '';
        let newlyFinal = '';
        for (let i = event.resultIndex; i < event.results.length; i += 1) {
          const chunk = event.results[i][0]?.transcript || '';
          if (event.results[i].isFinal) {
            newlyFinal += chunk;
          } else {
            interim += chunk;
          }
        }
        if (newlyFinal) {
          finalTranscript = `${finalTranscript} ${newlyFinal}`.trim();
          setQuestion(finalTranscript);
        }
        setInterimText(interim.trim());
        if (!newlyFinal && interim.trim()) {
          setQuestion(`${finalTranscript} ${interim}`.trim());
        }
      };

      recognition.onerror = (event) => {
        if (!isMountedRef.current) return;
        const code = event?.error;
        if (code === 'not-allowed' || code === 'service-not-allowed') {
          setVoiceNotice({
            type: 'warning',
            text: 'Microphone access was blocked. Allow microphone permission in your browser to use voice input.'
          });
        } else if (code === 'no-speech') {
          setVoiceNotice({
            type: 'info',
            text: 'No speech detected. Tap the mic and ask your question clearly.'
          });
        } else if (code !== 'aborted') {
          setVoiceNotice({
            type: 'warning',
            text: 'Voice capture ran into an issue. Try again or type below.'
          });
        }
        stopListening();
      };

      recognition.onend = () => {
        if (!isMountedRef.current) return;
        recognitionRef.current = null;
        setListening(false);
        setInterimText('');
        const captured = finalTranscript.trim();
        if (captured && autoSendRef.current) {
          submitQuestion(captured);
        }
      };

      recognitionRef.current = recognition;
      recognition.start();
    } catch {
      stopListening();
      setVoiceNotice({
        type: 'warning',
        text: 'Could not start voice recognition. Please type your question below.'
      });
    }
  };

  const handleSpeak = (item) => {
    if (!ttsSupported) {
      setVoiceNotice({
        type: 'info',
        text: 'Read-aloud audio is not supported in this browser.'
      });
      return;
    }

    if (speakingId === item.id) {
      stopSpeaking();
      return;
    }

    stopSpeaking();

    try {
      const utterance = new SpeechSynthesisUtterance(item.text);
      utterance.lang = 'en-US';
      utterance.rate = 1.02;
      utterance.onend = () => {
        if (isMountedRef.current) setSpeakingId(null);
      };
      utterance.onerror = () => {
        if (isMountedRef.current) setSpeakingId(null);
      };
      setSpeakingId(item.id);
      window.speechSynthesis.speak(utterance);
    } catch {
      setSpeakingId(null);
    }
  };

  const handleFormSubmit = (e) => {
    e.preventDefault();
    if (listening) stopListening();
    submitQuestion(question);
  };

  const toggleFacts = (id) => {
    setExpandedFacts((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <section
      aria-label="Ask the Match"
      data-match-status={matchStatus || undefined}
      className="kb-panel flex flex-col h-[500px] lg:h-[calc(100vh-156px)] min-h-[440px] max-h-[680px] overflow-hidden"
    >
      <div className="kb-header-row flex items-center justify-between gap-3 px-4 py-3 shrink-0">
        <div className="min-w-0">
          <h2 className="text-[13px] font-semibold tracking-[-0.01em] text-[#0F172A] dark:text-[#F5F5F5]">
            Ask the Match
          </h2>
          <p className="text-[11px] kb-muted">
            Stats from this match only
          </p>
        </div>

        <label
          title="Automatically send voice questions when you finish speaking"
          className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-[#E2E8F0] bg-white px-2.5 py-1 text-[11px] font-medium kb-secondary select-none dark:border-[#2E2E2E] dark:bg-[#262626]"
        >
          <input
            type="checkbox"
            checked={autoSendVoice}
            onChange={(e) => setAutoSendVoice(e.target.checked)}
            className="h-3 w-3 rounded border-[#CBD5E1] accent-[#0052CC] dark:accent-[#F5F5F5]"
          />
          <span>Auto-send</span>
        </label>
      </div>

      <div className="shrink-0 border-b kb-divider bg-white dark:bg-[#1A1A1A] px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          {SUGGESTIONS.map((chip) => (
            <button
              key={chip}
              type="button"
              disabled={loading}
              onClick={() => {
                if (listening) stopListening();
                submitQuestion(chip);
              }}
              className="rounded-full border border-[#E2E8F0] bg-[#F4F6FA] px-2.5 py-1 text-[11px] font-medium kb-secondary transition-colors hover:border-[#C7DAF5] hover:bg-[#EFF4FC] hover:text-[#0052CC] disabled:cursor-not-allowed disabled:opacity-50 dark:border-[#2E2E2E] dark:bg-[#262626] dark:hover:border-[#2F4A73] dark:hover:bg-[#17243B] dark:hover:text-[#FFFFFF]"
            >
              {chip}
            </button>
          ))}
        </div>
      </div>

      <div
        ref={logRef}
        role="log"
        aria-live="polite"
        aria-label="Match Q&A conversation"
        className="flex-1 min-h-0 overflow-y-auto scrollbar-thin px-4 py-4 space-y-3.5"
      >
        {items.length === 0 && !loading && !error ? (
          <div className="flex h-full min-h-[200px] flex-col items-center justify-center text-center px-4">
            <p className="text-[13px] font-semibold text-[#0F172A] dark:text-[#F5F5F5]">
              Ask about this match&apos;s scorecard
            </p>
            <p className="mt-1 text-xs leading-relaxed kb-muted max-w-xs">
              Check top scorers, run rate, bowling figures, or the latest wicket by typing or tapping the mic.
            </p>
          </div>
        ) : (
          items.map((item) => {
            if (item.role === 'user') {
              return (
                <div key={item.id} className="flex justify-end animate-row-in">
                  <div className="max-w-[85%] rounded-lg rounded-tr-sm border border-[#E2E8F0] bg-[#F4F6FA] px-3.5 py-2.5 text-[13px] leading-relaxed text-[#0F172A] dark:border-[#2E2E2E] dark:bg-[#262626] dark:text-[#F5F5F5]">
                    {item.text}
                  </div>
                </div>
              );
            }

            const facts = Array.isArray(item.factsUsed) ? item.factsUsed : [];
            const isFactsOpen = Boolean(expandedFacts[item.id]);
            const isSpeaking = speakingId === item.id;

            if (item.refused) {
              return (
                <div key={item.id} className="flex justify-start animate-row-in">
                  <div className="max-w-[92%] rounded-lg rounded-tl-sm border border-amber-200 border-l-[3px] border-l-amber-500 bg-amber-50/75 px-3.5 py-2.5 space-y-1.5 text-amber-950 dark:border-[#2E2E2E] dark:border-l-amber-400 dark:bg-[#262626] dark:text-amber-100">
                    <p className="text-[13px] leading-relaxed whitespace-pre-wrap break-words">
                      {item.text}
                    </p>
                    <p className="text-[11px] text-amber-800 dark:text-amber-300/90">
                      This Q&amp;A only answers from this match&apos;s recorded stats.
                    </p>
                  </div>
                </div>
              );
            }

            return (
              <div key={item.id} className="flex justify-start animate-row-in">
                <div className="max-w-[92%] rounded-lg rounded-tl-sm border border-[#D4E2F7] bg-[#EFF4FC] px-3.5 py-2.5 space-y-2.5 dark:border-[#363636] dark:bg-[#222222]">
                  <p className="text-[13px] leading-relaxed text-[#0F172A] dark:text-[#F5F5F5] whitespace-pre-wrap break-words">
                    {item.text}
                  </p>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-medium kb-secondary">
                      <CheckCircle2
                        className="h-3.5 w-3.5 shrink-0 text-[#0052CC] dark:text-[#F5F5F5]"
                        aria-hidden="true"
                      />
                      <span>Verified from scorecard</span>
                    </span>

                    <div className="flex items-center gap-2">
                      {facts.length > 0 && (
                        <button
                          type="button"
                          aria-expanded={isFactsOpen}
                          onClick={() => toggleFacts(item.id)}
                          className="inline-flex items-center gap-0.5 text-[11px] font-medium text-[#0052CC] hover:underline dark:text-[#F5F5F5]"
                        >
                          <span>Source stats</span>
                          {isFactsOpen ? (
                            <ChevronUp className="h-3 w-3" aria-hidden="true" />
                          ) : (
                            <ChevronDown className="h-3 w-3" aria-hidden="true" />
                          )}
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => handleSpeak(item)}
                        aria-label={isSpeaking ? 'Stop reading answer aloud' : 'Read answer aloud'}
                        title={
                          !ttsSupported
                            ? 'Read-aloud is unavailable in this browser'
                            : isSpeaking
                              ? 'Stop'
                              : 'Read aloud'
                        }
                        className={`inline-flex h-6 w-6 items-center justify-center rounded-md border transition-colors ${
                          isSpeaking
                            ? 'border-[#0052CC] bg-[#0052CC] text-white dark:border-[#F5F5F5] dark:bg-[#F5F5F5] dark:text-[#111111]'
                            : ttsSupported
                              ? 'border-[#D4E2F7] bg-white/90 kb-secondary hover:border-[#0052CC] hover:text-[#0052CC] dark:border-[#363636] dark:bg-[#1A1A1A] dark:hover:border-[#737373] dark:hover:text-[#FFFFFF]'
                              : 'border-[#E2E8F0] bg-white/50 text-[#94A3B8] dark:border-[#2E2E2E] dark:bg-[#1A1A1A]/50 dark:text-[#64748B]'
                        }`}
                      >
                        {isSpeaking ? (
                          <VolumeX className="h-3.5 w-3.5" aria-hidden="true" />
                        ) : (
                          <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                      </button>
                    </div>
                  </div>

                  {facts.length > 0 && isFactsOpen && (
                    <ul className="space-y-1.5 border-t border-[#D4E2F7] pt-2.5 text-[11px] kb-secondary dark:border-[#363636]">
                      {facts.map((fact, idx) => (
                        <li
                          key={`${item.id}-fact-${idx}`}
                          className="flex items-start gap-2 leading-snug"
                        >
                          <span
                            className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-[#0052CC] dark:bg-[#F5F5F5]"
                            aria-hidden="true"
                          />
                          <span className="tabular break-words">
                            {typeof fact === 'string'
                              ? fact
                              : fact?.label && fact?.value !== undefined
                                ? `${fact.label}: ${fact.value}`
                                : JSON.stringify(fact)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            );
          })
        )}

        {loading && (
          <div className="flex justify-start animate-row-in" aria-busy="true">
            <div className="inline-flex items-center gap-2 rounded-lg rounded-tl-sm border border-[#E2E8F0] bg-[#F4F6FA] px-3.5 py-2.5 text-xs kb-secondary dark:border-[#2E2E2E] dark:bg-[#262626]">
              <span className="flex items-center gap-1" aria-hidden="true">
                <span className="h-1.5 w-1.5 rounded-full bg-[#0052CC] dark:bg-[#F5F5F5] animate-bounce [animation-delay:-0.3s]" />
                <span className="h-1.5 w-1.5 rounded-full bg-[#0052CC] dark:bg-[#F5F5F5] animate-bounce [animation-delay:-0.15s]" />
                <span className="h-1.5 w-1.5 rounded-full bg-[#0052CC] dark:bg-[#F5F5F5] animate-bounce" />
              </span>
              <span>Checking scorecard…</span>
            </div>
          </div>
        )}

        {error && !loading && (
          <div
            role="alert"
            className="flex items-center justify-between gap-2.5 rounded-lg border border-rose-200 border-l-[3px] border-l-rose-500 bg-rose-50/75 px-3 py-2.5 text-xs text-rose-900 dark:border-[#2E2E2E] dark:border-l-rose-400 dark:bg-[#262626] dark:text-rose-200"
          >
            <div className="flex items-start gap-2 min-w-0 flex-1">
              <AlertTriangle
                className="h-3.5 w-3.5 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400"
                aria-hidden="true"
              />
              <span className="break-words leading-snug">{error.message}</span>
            </div>
            <button
              type="button"
              onClick={() => submitQuestion(error.question || lastSubmittedQuestionRef.current)}
              className="inline-flex shrink-0 items-center gap-1 rounded-md border border-rose-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-50 dark:border-[#334669] dark:bg-[#1A1A1A] dark:text-rose-200 dark:hover:bg-[#172136]"
            >
              <RotateCcw className="h-3 w-3" aria-hidden="true" />
              Retry
            </button>
          </div>
        )}
      </div>

      <div className="shrink-0 border-t kb-divider bg-[#F8FAFC] dark:bg-[#1F1F1F] p-3.5 space-y-2.5">
        {listening && (
          <div
            role="status"
            aria-live="polite"
            className="flex items-center justify-between gap-2 rounded-lg border border-rose-200 border-l-[3px] border-l-rose-500 bg-rose-50/75 px-3 py-2 text-xs text-rose-900 dark:border-[#2E2E2E] dark:border-l-rose-400 dark:bg-[#262626] dark:text-rose-200"
          >
            <div className="flex items-center gap-2 min-w-0">
              <span className="h-2 w-2 shrink-0 rounded-full bg-rose-500 animate-pulse" aria-hidden="true" />
              <span className="font-semibold shrink-0">Listening…</span>
              {interimText && (
                <span className="truncate italic opacity-90">&ldquo;{interimText}&rdquo;</span>
              )}
            </div>
            <button
              type="button"
              onClick={stopListening}
              className="shrink-0 text-[11px] font-semibold underline underline-offset-2"
            >
              Stop
            </button>
          </div>
        )}

        {voiceNotice && !listening && (
          <div
            role="status"
            aria-live="polite"
            className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-xs leading-snug ${
              voiceNotice.type === 'warning'
                ? 'border-amber-200 border-l-[3px] border-l-amber-500 bg-amber-50/75 text-amber-900 dark:border-[#2E2E2E] dark:border-l-amber-400 dark:bg-[#262626] dark:text-amber-200'
                : 'border-[#E2E8F0] bg-white kb-secondary dark:border-[#2E2E2E] dark:bg-[#1A1A1A]'
            }`}
          >
            <Info className="h-3.5 w-3.5 shrink-0 mt-0.5 opacity-80" aria-hidden="true" />
            <p className="flex-1">{voiceNotice.text}</p>
            <button
              type="button"
              onClick={() => setVoiceNotice(null)}
              aria-label="Dismiss voice notice"
              className="shrink-0 text-[11px] font-medium underline underline-offset-2 opacity-80 hover:opacity-100"
            >
              Close
            </button>
          </div>
        )}

        <form onSubmit={handleFormSubmit} className="flex items-center gap-2">
          <div className="relative flex-1 min-w-0">
            <label htmlFor="ask-match-input" className="sr-only">
              Ask a question about this match
            </label>
            <input
              id="ask-match-input"
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              disabled={loading}
              placeholder={
                listening ? 'Speak your question…' : 'Ask about runs, wickets, players…'
              }
              className="block w-full rounded-lg border border-[#CBD5E1] bg-white pl-3 pr-10 py-2 text-[13px] text-[#0F172A] placeholder:text-[#94A3B8] focus:border-[#0052CC] focus:outline-none focus:ring-1 focus:ring-[#0052CC]/25 disabled:opacity-60 dark:border-[#2E2E2E] dark:bg-[#141414] dark:text-[#F5F5F5] dark:placeholder:text-[#64748B] dark:focus:border-[#F5F5F5] dark:focus:ring-white/20"
            />
            <button
              type="button"
              onClick={handleToggleMic}
              aria-label={
                listening
                  ? 'Stop voice input'
                  : speechSupported
                    ? 'Ask with voice microphone'
                    : 'Voice input unsupported in this browser'
              }
              aria-pressed={listening}
              title={
                listening
                  ? 'Stop listening'
                  : speechSupported
                    ? 'Voice input'
                    : 'Voice input not supported in this browser'
              }
              className={`absolute right-1.5 top-1/2 -translate-y-1/2 flex h-7 w-7 items-center justify-center rounded-md border transition-colors ${
                listening
                  ? 'border-rose-300 bg-rose-50 text-rose-600 animate-pulse dark:border-rose-500/50 dark:bg-[#262626] dark:text-rose-300'
                  : speechSupported
                    ? 'border-transparent kb-muted hover:bg-[#F4F6FA] hover:text-[#0052CC] dark:hover:bg-[#262626] dark:hover:text-[#FFFFFF]'
                    : 'border-transparent text-[#94A3B8] hover:text-[#64748B] dark:text-[#64748B]'
              }`}
            >
              {listening ? (
                <MicOff className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Mic className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          </div>

          <button
            type="submit"
            disabled={loading || !question.trim()}
            aria-label="Ask match question"
            className="kb-btn-primary inline-flex h-[38px] shrink-0 items-center justify-center gap-1.5 rounded-lg px-3.5 text-xs font-semibold disabled:cursor-not-allowed disabled:bg-[#E2E8F0] disabled:text-[#64748B] disabled:hover:bg-[#E2E8F0] dark:disabled:bg-[#242424] dark:disabled:text-[#64748B] dark:disabled:hover:bg-[#242424]"
          >
            <Send className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Ask</span>
          </button>
        </form>
      </div>
    </section>
  );
}

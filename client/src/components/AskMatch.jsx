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
  const scrollEndRef = useRef(null);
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
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [items.length, loading]);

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
      className="cb-card flex flex-col min-h-[480px] max-h-[620px] overflow-hidden"
    >
      <div className="cb-section-bar flex items-center justify-between gap-2 px-4 py-2.5 shrink-0">
        <div className="min-w-0">
          <h2 className="text-[13px] font-bold tracking-tight text-gray-900 dark:text-gray-100">
            Ask the Match
          </h2>
          <p className="text-[11px] text-gray-500 dark:text-gray-400">
            Stats from this match only
          </p>
        </div>

        <label
          title="Automatically send voice questions when you finish speaking"
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-gray-200 bg-white px-2.5 py-1 text-[11px] font-medium text-gray-700 select-none dark:border-[#2D333B] dark:bg-[#1B1F24] dark:text-gray-300"
        >
          <input
            type="checkbox"
            checked={autoSendVoice}
            onChange={(e) => setAutoSendVoice(e.target.checked)}
            className="h-3 w-3 rounded border-gray-300 accent-[#2563EB]"
          />
          <span>Auto-send</span>
        </label>
      </div>

      <div className="shrink-0 border-b cb-divider bg-white dark:bg-[#1B1F24] px-4 py-2.5">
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
              className="rounded-full border border-gray-200 bg-[#F7F9FA] px-2.5 py-1 text-[11px] font-medium text-gray-700 transition-colors hover:border-[#2563EB] hover:bg-[#EFF6FF] hover:text-[#1E3A8A] disabled:cursor-not-allowed disabled:opacity-50 dark:border-[#2D333B] dark:bg-[#232830] dark:text-gray-300 dark:hover:border-[#2563EB] dark:hover:bg-[#162235] dark:hover:text-emerald-200"
            >
              {chip}
            </button>
          ))}
        </div>
      </div>

      <div
        role="log"
        aria-live="polite"
        aria-label="Match Q&A conversation"
        className="flex-1 min-h-0 overflow-y-auto scrollbar-thin px-4 py-4 space-y-3"
      >
        {items.length === 0 && !loading && !error ? (
          <div className="flex h-full min-h-[190px] flex-col items-center justify-center text-center px-4">
            <p className="text-[13px] font-semibold text-gray-800 dark:text-gray-200">
              Ask about this match&apos;s scorecard
            </p>
            <p className="mt-1 text-xs text-gray-500 dark:text-gray-400 max-w-xs leading-relaxed">
              Check top scorers, run rate, bowling figures, or the latest wicket by typing or tapping the mic.
            </p>
          </div>
        ) : (
          items.map((item) => {
            if (item.role === 'user') {
              return (
                <div key={item.id} className="flex justify-end animate-row-in">
                  <div className="max-w-[85%] rounded-lg rounded-tr-sm border border-gray-200 bg-[#F3F4F6] px-3 py-2 text-[13px] text-gray-900 dark:border-[#2D333B] dark:bg-[#232830] dark:text-gray-100">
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
                  <div className="max-w-[92%] rounded-lg rounded-tl-sm border border-amber-300 bg-amber-50/90 px-3.5 py-2.5 space-y-1.5 text-amber-950 dark:border-amber-800/70 dark:bg-amber-950/30 dark:text-amber-100">
                    <p className="text-[13px] leading-relaxed whitespace-pre-wrap break-words">
                      {item.text}
                    </p>
                    <p className="text-[11px] text-amber-800/90 dark:text-amber-300/90">
                      This Q&amp;A only answers from this match&apos;s recorded stats.
                    </p>
                  </div>
                </div>
              );
            }

            return (
              <div key={item.id} className="flex justify-start animate-row-in">
                <div className="max-w-[92%] rounded-lg rounded-tl-sm border border-[#BFDBFE] bg-[#EFF6FF] px-3.5 py-2.5 space-y-2 dark:border-[#263B59] dark:bg-[#162235]">
                  <p className="text-[13px] leading-relaxed text-gray-900 dark:text-gray-100 whitespace-pre-wrap break-words">
                    {item.text}
                  </p>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                    <span className="inline-flex items-center gap-1 text-[11px] text-gray-600 dark:text-gray-400">
                      <CheckCircle2
                        className="h-3.5 w-3.5 shrink-0 text-[#2563EB]"
                        aria-hidden="true"
                      />
                      <span>Verified from scorecard</span>
                    </span>

                    <div className="flex items-center gap-1.5">
                      {facts.length > 0 && (
                        <button
                          type="button"
                          aria-expanded={isFactsOpen}
                          onClick={() => toggleFacts(item.id)}
                          className="inline-flex items-center gap-0.5 text-[11px] font-medium text-[#1D4ED8] hover:underline dark:text-emerald-300"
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
                        className={`inline-flex h-6 w-6 items-center justify-center rounded border transition-colors ${
                          isSpeaking
                            ? 'border-[#2563EB] bg-[#2563EB] text-white'
                            : ttsSupported
                              ? 'border-[#BFDBFE] bg-white/80 text-gray-600 hover:border-[#2563EB] hover:text-[#1D4ED8] dark:border-[#263B59] dark:bg-[#1B1F24] dark:text-gray-300'
                              : 'border-gray-200 bg-white/40 text-gray-400 dark:border-[#2D333B] dark:bg-[#1B1F24]/50 dark:text-gray-500'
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
                    <ul className="space-y-1 border-t border-[#BFDBFE] pt-2 text-[11px] text-gray-700 dark:border-[#263B59] dark:text-gray-300">
                      {facts.map((fact, idx) => (
                        <li
                          key={`${item.id}-fact-${idx}`}
                          className="flex items-start gap-1.5 leading-snug"
                        >
                          <span
                            className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-[#2563EB]"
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
            <div className="inline-flex items-center gap-2 rounded-lg rounded-tl-sm border border-gray-200 bg-[#F3F4F6] px-3 py-2 text-xs text-gray-600 dark:border-[#2D333B] dark:bg-[#232830] dark:text-gray-300">
              <span className="flex items-center gap-1" aria-hidden="true">
                <span className="h-1.5 w-1.5 rounded-full bg-[#2563EB] animate-bounce [animation-delay:-0.3s]" />
                <span className="h-1.5 w-1.5 rounded-full bg-[#2563EB] animate-bounce [animation-delay:-0.15s]" />
                <span className="h-1.5 w-1.5 rounded-full bg-[#2563EB] animate-bounce" />
              </span>
              <span>Checking scorecard…</span>
            </div>
          </div>
        )}

        {error && !loading && (
          <div
            role="alert"
            className="flex items-center justify-between gap-2.5 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800 dark:border-red-800/60 dark:bg-red-950/35 dark:text-red-200"
          >
            <div className="flex items-start gap-2 min-w-0 flex-1">
              <AlertTriangle
                className="h-3.5 w-3.5 shrink-0 mt-0.5 text-red-600 dark:text-red-400"
                aria-hidden="true"
              />
              <span className="break-words">{error.message}</span>
            </div>
            <button
              type="button"
              onClick={() => submitQuestion(error.question || lastSubmittedQuestionRef.current)}
              className="inline-flex shrink-0 items-center gap-1 rounded border border-red-300 bg-white px-2 py-1 text-[11px] font-semibold text-red-700 hover:bg-red-100/60 dark:border-red-700 dark:bg-transparent dark:text-red-200 dark:hover:bg-red-900/40"
            >
              <RotateCcw className="h-3 w-3" aria-hidden="true" />
              Retry
            </button>
          </div>
        )}

        <div ref={scrollEndRef} />
      </div>

      <div className="shrink-0 border-t cb-divider bg-[#F7F9FA] dark:bg-[#1B1F24] p-3 space-y-2">
        {listening && (
          <div
            role="status"
            aria-live="polite"
            className="flex items-center justify-between gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs text-red-800 dark:border-red-800/60 dark:bg-red-950/40 dark:text-red-200"
          >
            <div className="flex items-center gap-2 min-w-0">
              <span className="h-2 w-2 shrink-0 rounded-full bg-red-500 animate-pulse" aria-hidden="true" />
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
            className={`flex items-start gap-2 rounded-lg border px-3 py-1.5 text-xs ${
              voiceNotice.type === 'warning'
                ? 'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/35 dark:text-amber-200'
                : 'border-gray-200 bg-white text-gray-600 dark:border-[#2D333B] dark:bg-[#232830] dark:text-gray-300'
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
              className="block w-full rounded-lg border border-gray-300 bg-white pl-3 pr-10 py-2 text-[13px] text-gray-900 placeholder:text-gray-400 focus:border-[#2563EB] focus:outline-none focus:ring-1 focus:ring-[#2563EB]/30 disabled:opacity-60 dark:border-[#2D333B] dark:bg-[#121417] dark:text-gray-100 dark:placeholder:text-gray-500"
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
              className={`absolute right-1 top-1/2 -translate-y-1/2 flex h-7 w-7 items-center justify-center rounded-md border transition-colors ${
                listening
                  ? 'border-red-400 bg-red-50 text-red-600 animate-pulse dark:border-red-500/70 dark:bg-red-950/60 dark:text-red-300'
                  : speechSupported
                    ? 'border-transparent text-gray-500 hover:bg-gray-100 hover:text-[#2563EB] dark:text-gray-400 dark:hover:bg-[#232830] dark:hover:text-emerald-300'
                    : 'border-transparent text-gray-400 hover:text-gray-500 dark:text-gray-500'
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
            className="inline-flex h-[38px] shrink-0 items-center justify-center gap-1.5 rounded-lg bg-[#2563EB] px-3.5 text-xs font-semibold text-white transition-colors hover:bg-[#1D4ED8] disabled:cursor-not-allowed disabled:bg-gray-200 disabled:text-gray-500 dark:disabled:bg-[#232830] dark:disabled:text-gray-500"
          >
            <Send className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Ask</span>
          </button>
        </form>
      </div>
    </section>
  );
}

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Sparkles,
  Send,
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  ShieldCheck,
  ShieldAlert,
  ChevronDown,
  ChevronUp,
  AlertTriangle,
  RotateCcw,
  Info,
  Bot,
  User
} from 'lucide-react';

const SUGGESTIONS = [
  'Who is the top scorer?',
  'What is the current run rate?',
  'Tell me about the latest wicket',
  'Best bowling figures so far?'
];

function getSpeechRecognitionCtor() {
  if (typeof window === 'undefined') return null;
  return window.SpeechRecognition || window.webkitSpeechRecognition || null;
}

function hasSpeechSynthesis() {
  return typeof window !== 'undefined' && 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;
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

      setItems((prev) => [
        ...prev,
        { id: userMsgId, role: 'user', text: cleaned }
      ]);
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
        const provider = res?.provider || null;

        setItems((prev) => [
          ...prev,
          {
            id: aiMsgId,
            role: 'ai',
            text: answerText,
            grounded,
            refused,
            factsUsed,
            provider
          }
        ]);
      } catch (err) {
        if (!isMountedRef.current) return;
        setError({
          question: cleaned,
          message: err?.message || 'Unable to reach match Q&A right now. Please try again.'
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
        text: "Voice input isn't supported in this browser. Try Chrome or Edge — or type your question below."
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
            text: 'Microphone access was blocked. Allow microphone permission in your browser to use voice Q&A.'
          });
        } else if (code === 'no-speech') {
          setVoiceNotice({
            type: 'info',
            text: 'No speech detected. Tap the microphone and ask your match question clearly.'
          });
        } else if (code !== 'aborted') {
          setVoiceNotice({
            type: 'warning',
            text: 'Voice capture encountered an issue. You can try again or type below.'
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
      aria-label="Ask the Match grounded AI Q&A"
      className="stadium-card flex flex-col min-h-[480px] max-h-[640px] rounded-2xl border border-slate-800/80 shadow-xl overflow-hidden"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3.5 sm:px-5 border-b border-slate-800/80 bg-stadium-surface/85 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 border border-emerald-400/30 text-emerald-400">
            <Sparkles className="h-4 w-4" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-sm font-semibold tracking-tight text-slate-100">
                Ask the Match
              </h2>
              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2 py-px text-[10px] font-semibold text-emerald-300">
                <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                Grounded AI
              </span>
            </div>
            <p className="text-[11px] text-slate-400">
              Grounded in verified match data
              <span className="hidden sm:inline">
                {matchStatus === 'completed' ? ' · Final ledger' : ' · Live ledger'}
              </span>
            </p>
          </div>
        </div>

        <button
          type="button"
          aria-pressed={autoSendVoice}
          onClick={() => setAutoSendVoice((prev) => !prev)}
          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
            autoSendVoice
              ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
              : 'border-slate-700/80 bg-slate-900/70 text-slate-400 hover:text-slate-200'
          }`}
          title="Automatically send voice queries when you finish speaking"
        >
          <span
            className={`h-1.5 w-1.5 rounded-full ${autoSendVoice ? 'bg-emerald-400' : 'bg-slate-500'}`}
            aria-hidden="true"
          />
          Auto-send
        </button>
      </div>

      <div className="shrink-0 border-b border-slate-800/60 bg-slate-950/35 px-4 py-2.5">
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
              className="rounded-full border border-slate-700/80 bg-slate-900/80 px-3 py-1 text-[11px] font-medium text-slate-300 transition hover:border-emerald-500/45 hover:bg-emerald-500/10 hover:text-emerald-200 disabled:opacity-50 disabled:cursor-not-allowed"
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
        className="flex-1 min-h-0 overflow-y-auto scrollbar-thin px-4 py-4 space-y-4"
      >
        {items.length === 0 && !loading && !error ? (
          <div className="flex h-full min-h-[200px] flex-col items-center justify-center text-center px-4">
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border border-emerald-500/25 bg-emerald-500/10 text-emerald-400 shadow-stadium-glow">
              <Sparkles className="h-5 w-5" aria-hidden="true" />
            </div>
            <p className="text-sm font-semibold text-slate-100">
              Instant, fact-checked cricket insights
            </p>
            <p className="mt-1 text-xs text-slate-400 max-w-sm leading-relaxed">
              Ask about top scorers, run rates, recent wickets, or bowling spells — or tap the mic to ask aloud. Out-of-scope questions are safely refused.
            </p>
          </div>
        ) : (
          items.map((item) => {
            if (item.role === 'user') {
              return (
                <div key={item.id} className="flex justify-end gap-2.5 animate-ball-in">
                  <div className="max-w-[85%] rounded-2xl rounded-tr-sm border border-indigo-500/35 bg-indigo-500/15 px-3.5 py-2.5 text-sm text-indigo-50">
                    {item.text}
                  </div>
                  <div
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-indigo-400/35 bg-indigo-500/20 text-indigo-200 mt-0.5"
                    aria-hidden="true"
                  >
                    <User className="h-3.5 w-3.5" />
                  </div>
                </div>
              );
            }

            const facts = Array.isArray(item.factsUsed) ? item.factsUsed : [];
            const isFactsOpen = Boolean(expandedFacts[item.id]);
            const isSpeaking = speakingId === item.id;

            return (
              <div key={item.id} className="flex items-start gap-2.5 animate-ball-in">
                <div
                  className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border mt-0.5 ${
                    item.refused
                      ? 'border-amber-400/40 bg-amber-500/15 text-amber-300'
                      : 'border-emerald-400/40 bg-emerald-500/15 text-emerald-300'
                  }`}
                  aria-hidden="true"
                >
                  <Bot className="h-3.5 w-3.5" />
                </div>

                <div
                  className={`max-w-[88%] flex-1 rounded-2xl rounded-tl-sm border p-3.5 space-y-2.5 ${
                    item.refused
                      ? 'border-amber-500/35 bg-amber-500/[0.07]'
                      : 'border-slate-700/80 bg-slate-900/80'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {item.refused ? (
                        <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-300">
                          <ShieldAlert className="h-3 w-3" aria-hidden="true" />
                          Out of Scope
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-emerald-300">
                          <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                          Grounded
                        </span>
                      )}

                      {item.provider && (
                        <span className="rounded-full border border-slate-700/80 bg-slate-800/80 px-2 py-0.5 font-mono text-[10px] text-slate-300">
                          {item.provider}
                        </span>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => handleSpeak(item)}
                      aria-label={isSpeaking ? 'Stop reading answer aloud' : 'Read answer aloud'}
                      title={
                        !ttsSupported
                          ? 'Speech output unavailable in this browser'
                          : isSpeaking
                            ? 'Stop speaking'
                            : 'Listen to answer'
                      }
                      className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-medium transition ${
                        isSpeaking
                          ? 'border-emerald-400/50 bg-emerald-500/20 text-emerald-200'
                          : ttsSupported
                            ? 'border-slate-700/80 bg-slate-800/70 text-slate-300 hover:border-slate-600 hover:text-slate-100'
                            : 'border-slate-800 bg-slate-900/50 text-slate-500'
                      }`}
                    >
                      {isSpeaking ? (
                        <>
                          <VolumeX className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Stop</span>
                        </>
                      ) : (
                        <>
                          <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                          <span className="sr-only sm:not-sr-only">Listen</span>
                        </>
                      )}
                    </button>
                  </div>

                  <p className="text-sm leading-relaxed text-slate-100 whitespace-pre-wrap break-words">
                    {item.text}
                  </p>

                  {facts.length > 0 && (
                    <div className="border-t border-slate-800/80 pt-2">
                      <button
                        type="button"
                        aria-expanded={isFactsOpen}
                        onClick={() => toggleFacts(item.id)}
                        className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-300/90 hover:text-emerald-200 transition"
                      >
                        {isFactsOpen ? (
                          <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                        ) : (
                          <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                        <span className="font-mono tabular">Facts used ({facts.length})</span>
                      </button>

                      {isFactsOpen && (
                        <ul className="mt-2 space-y-1.5 rounded-xl border border-slate-800/80 bg-slate-950/65 p-2.5">
                          {facts.map((fact, idx) => (
                            <li
                              key={`${item.id}-fact-${idx}`}
                              className="flex items-start gap-2 text-[11px] leading-relaxed text-slate-300"
                            >
                              <span
                                className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400/80"
                                aria-hidden="true"
                              />
                              <span className="font-mono text-[11px] break-words">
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
                  )}
                </div>
              </div>
            );
          })
        )}

        {loading && (
          <div className="flex items-start gap-2.5 animate-ball-in" aria-busy="true">
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-emerald-400/35 bg-emerald-500/15 text-emerald-300">
              <Bot className="h-3.5 w-3.5" aria-hidden="true" />
            </div>
            <div className="inline-flex items-center gap-2.5 rounded-2xl rounded-tl-sm border border-slate-700/80 bg-slate-900/80 px-3.5 py-2.5 text-xs text-slate-300">
              <span className="flex items-center gap-1" aria-hidden="true">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-bounce [animation-delay:-0.3s]" />
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-bounce [animation-delay:-0.15s]" />
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-bounce" />
              </span>
              <span>Checking live match ledger…</span>
            </div>
          </div>
        )}

        {error && !loading && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-500/40 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-200"
          >
            <div className="flex items-start gap-2 min-w-0 flex-1">
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-red-400" aria-hidden="true" />
              <span className="break-words">{error.message}</span>
            </div>
            <button
              type="button"
              onClick={() => submitQuestion(error.question || lastSubmittedQuestionRef.current)}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-red-400/40 bg-red-500/20 px-2.5 py-1 text-[11px] font-semibold text-red-100 hover:bg-red-500/30 transition"
            >
              <RotateCcw className="h-3 w-3" aria-hidden="true" />
              Retry
            </button>
          </div>
        )}

        <div ref={scrollEndRef} />
      </div>

      <div className="shrink-0 border-t border-slate-800/80 bg-stadium-surface/90 p-3 sm:px-4 space-y-2">
        {listening && (
          <div
            role="status"
            aria-live="polite"
            className="flex items-center justify-between gap-2 rounded-xl border border-red-500/45 bg-red-500/10 px-3 py-2 text-xs text-red-200"
          >
            <div className="flex items-center gap-2 min-w-0">
              <span className="relative flex h-2.5 w-2.5 shrink-0" aria-hidden="true">
                <span className="absolute inline-flex h-full w-full animate-pulse-ring rounded-full bg-red-400" />
                <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-red-500" />
              </span>
              <span className="font-semibold text-red-300 shrink-0">Listening…</span>
              {interimText && (
                <span className="truncate italic text-red-100/90">“{interimText}”</span>
              )}
            </div>
            <button
              type="button"
              onClick={stopListening}
              className="shrink-0 text-[11px] font-semibold text-red-200 underline underline-offset-2 hover:text-white"
            >
              Stop
            </button>
          </div>
        )}

        {voiceNotice && !listening && (
          <div
            role="status"
            aria-live="polite"
            className={`flex items-start gap-2 rounded-xl border px-3 py-2 text-xs ${
              voiceNotice.type === 'warning'
                ? 'border-amber-500/35 bg-amber-500/10 text-amber-200'
                : 'border-slate-700/80 bg-slate-900/80 text-slate-300'
            }`}
          >
            <Info className="h-3.5 w-3.5 shrink-0 mt-0.5 opacity-80" aria-hidden="true" />
            <p className="flex-1">{voiceNotice.text}</p>
            <button
              type="button"
              onClick={() => setVoiceNotice(null)}
              aria-label="Dismiss voice notice"
              className="shrink-0 text-[11px] font-medium opacity-80 hover:opacity-100 hover:underline"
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
              placeholder={listening ? 'Speak your match question…' : 'Ask about runs, wickets, players…'}
              className="block w-full rounded-xl border border-slate-700/80 bg-slate-950/75 pl-3.5 pr-11 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-emerald-500/70 focus:outline-none focus:ring-1 focus:ring-emerald-500/40 disabled:opacity-60"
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
                    ? 'Voice query'
                    : 'Voice input not supported in this browser'
              }
              className={`absolute right-1.5 top-1/2 -translate-y-1/2 flex h-8 w-8 items-center justify-center rounded-lg border transition ${
                listening
                  ? 'border-red-400/70 bg-red-500/25 text-red-200 shadow-wicket-glow'
                  : speechSupported
                    ? 'border-slate-700/70 bg-slate-800/80 text-slate-300 hover:border-emerald-500/50 hover:text-emerald-300'
                    : 'border-slate-800 bg-slate-900/70 text-slate-500 hover:text-slate-400'
              }`}
            >
              {listening && (
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 rounded-lg border border-red-400 animate-pulse-ring"
                />
              )}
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
            className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 text-xs font-semibold text-obsidian shadow-stadium-glow transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:bg-slate-800 disabled:text-slate-500 disabled:shadow-none active:scale-[0.98]"
          >
            <Send className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Ask</span>
          </button>
        </form>
      </div>
    </section>
  );
}

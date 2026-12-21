import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Bot,
  ClipboardList,
  MessageSquare,
  RefreshCw,
  Target,
  WifiOff,
  X
} from 'lucide-react';
import Header from './components/Header.jsx';
import Scoreboard from './components/Scoreboard.jsx';
import InningsSummaryCard from './components/InningsSummaryCard.jsx';
import BallFeed from './components/BallFeed.jsx';
import ScorecardTab from './components/ScorecardTab.jsx';
import PredictionsPanel from './components/PredictionsPanel.jsx';
import FanChat from './components/FanChat.jsx';
import AskMatch from './components/AskMatch.jsx';
import AdminBar from './components/AdminBar.jsx';
import AuthModal from './components/AuthModal.jsx';
import {
  askMatch,
  fetchBallsSince,
  fetchChat,
  fetchLeaderboard,
  fetchMatch,
  fetchMatches,
  fetchMe,
  fetchMyPredictions,
  login as apiLogin,
  postChat,
  signup as apiSignup,
  simulateMatch,
  submitPrediction
} from './lib/api.js';
import {
  clearToken,
  getCachedMatchState,
  getLastMatchId,
  getToken,
  saveCachedMatchState,
  saveLastMatchId,
  setToken
} from './lib/storage.js';
import { createMatchWsClient } from './lib/wsClient.js';
import {
  getCurrentPushStatus,
  subscribeToWicketPush,
  unsubscribeFromWicketPush
} from './lib/pushClient.js';

const MAX_BALLS = 200;
const MAX_CHAT = 120;

function mergeBallsBySeq(existing, incoming) {
  const map = new Map();
  for (const b of existing || []) {
    if (b && typeof b.seq === 'number') map.set(b.seq, b);
  }
  for (const b of incoming || []) {
    if (b && typeof b.seq === 'number') {
      const prev = map.get(b.seq);
      map.set(b.seq, prev ? { ...prev, ...b } : b);
    }
  }
  return Array.from(map.values())
    .sort((a, b) => b.seq - a.seq)
    .slice(0, MAX_BALLS);
}

function mergeChatById(existing, incoming) {
  const map = new Map();
  for (const m of existing || []) {
    const key = m?.id || m?._id || `${m?.userId}-${m?.createdAt}-${m?.text}`;
    map.set(key, m);
  }
  for (const m of incoming || []) {
    const key = m?.id || m?._id || `${m?.userId}-${m?.createdAt}-${m?.text}`;
    map.set(key, m);
  }
  return Array.from(map.values())
    .sort((a, b) => {
      const ta = new Date(a?.createdAt || a?.timestamp || 0).getTime();
      const tb = new Date(b?.createdAt || b?.timestamp || 0).getTime();
      return ta - tb;
    })
    .slice(-MAX_CHAT);
}

function upsertSummary(existing, summary) {
  if (!summary) return existing || [];
  const next = Array.isArray(existing) ? [...existing] : [];
  const idx = next.findIndex((s) => s.innings === summary.innings);
  if (idx >= 0) {
    next[idx] = { ...next[idx], ...summary };
  } else {
    next.push(summary);
  }
  return next.sort((a, b) => (a.innings || 0) - (b.innings || 0));
}

function computeNextPredictableOver(match, snapshot, lastBall) {
  if (!match || match.status === 'completed') return null;
  const oversLimit = Number(match.oversLimit || 6);
  const currentInnings = Number(lastBall?.innings || snapshot?.innings || match.currentInnings || 1);
  const legalBalls = Number(lastBall?.legalBalls ?? snapshot?.legalBalls ?? 0);
  const currentOverCompleted = Math.floor(legalBalls / 6);
  const targetOver = currentOverCompleted + 2;
  if (match.status === 'innings_break') {
    return { innings: Math.min(2, currentInnings + 1), over: 1, locked: false };
  }
  if (targetOver <= oversLimit) {
    return { innings: currentInnings, over: targetOver, locked: false };
  }
  if (currentInnings === 1) {
    return { innings: 2, over: 1, locked: false };
  }
  return { innings: currentInnings, over: oversLimit, locked: true, reason: 'Final over in progress' };
}

function ToastStack({ toasts, onDismiss }) {
  if (!toasts.length) return null;
  return (
    <div
      className="fixed top-16 right-3 sm:right-5 z-50 flex flex-col gap-2 w-[calc(100vw-1.5rem)] max-w-sm pointer-events-none"
      aria-live="polite"
      aria-atomic="false"
    >
      {toasts.map((toast) => {
        const toneClasses =
          toast.tone === 'error'
            ? 'border-red-500/50 bg-red-950/90 text-red-100'
            : toast.tone === 'warning'
              ? 'border-amber-500/50 bg-amber-950/90 text-amber-100'
              : toast.tone === 'wicket'
                ? 'border-red-500/70 bg-slate-950/95 text-red-200 shadow-wicket-glow'
                : toast.tone === 'six'
                  ? 'border-indigo-500/60 bg-slate-950/95 text-indigo-100 shadow-six-glow'
                  : 'border-emerald-500/50 bg-slate-950/95 text-emerald-100';
        return (
          <div
            key={toast.id}
            role="status"
            className={`pointer-events-auto animate-toast-in rounded-xl border px-3.5 py-2.5 shadow-2xl backdrop-blur-md flex items-start gap-2.5 text-sm ${toneClasses}`}
          >
            <span className="flex-1 leading-snug">{toast.message}</span>
            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              className="shrink-0 rounded-md p-0.5 text-slate-400 hover:text-white transition-colors"
              aria-label="Dismiss notification"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
}

const MOBILE_TABS = [
  { id: 'live', label: 'Live', icon: Activity },
  { id: 'scorecard', label: 'Scorecard', icon: ClipboardList },
  { id: 'predict', label: 'Predict', icon: Target },
  { id: 'chat', label: 'Chat', icon: MessageSquare },
  { id: 'ask', label: 'Ask', icon: Bot }
];

const DESKTOP_RAIL_TABS = [
  { id: 'predict', label: 'Predict', icon: Target },
  { id: 'chat', label: 'Chat', icon: MessageSquare },
  { id: 'ask', label: 'Ask AI', icon: Bot }
];

export default function App() {
  const [matches, setMatches] = useState([]);
  const [activeMatchId, setActiveMatchId] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('match') || getLastMatchId() || 'demo';
  });

  const [match, setMatch] = useState(null);
  const [scorecard, setScorecard] = useState(null);
  const [snapshot, setSnapshot] = useState(null);
  const [balls, setBalls] = useState([]);
  const [ballFilter, setBallFilter] = useState('all');
  const [inningsSummaries, setInningsSummaries] = useState([]);
  const [nextPredictableOver, setNextPredictableOver] = useState(null);
  const [leaderboard, setLeaderboard] = useState([]);
  const [myPredictions, setMyPredictions] = useState([]);
  const [chatMessages, setChatMessages] = useState([]);

  const [lastSeq, setLastSeq] = useState(0);
  const [wsStatus, setWsStatus] = useState(
    typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'connecting'
  );
  const [replayCount, setReplayCount] = useState(0);
  const [isOffline, setIsOffline] = useState(
    typeof navigator !== 'undefined' ? !navigator.onLine : false
  );
  const [lastSyncedAt, setLastSyncedAt] = useState(null);

  const [loadingMatch, setLoadingMatch] = useState(true);
  const [loadingLeaderboard, setLoadingLeaderboard] = useState(false);
  const [loadingChat, setLoadingChat] = useState(false);
  const [matchError, setMatchError] = useState(null);
  const [adminBusy, setAdminBusy] = useState(false);

  const [user, setUser] = useState(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalMode, setAuthModalMode] = useState('login');

  const [pushEnabled, setPushEnabled] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);

  const [mobileTab, setMobileTab] = useState('live');
  const [desktopLeftTab, setDesktopLeftTab] = useState('live');
  const [desktopRightTab, setDesktopRightTab] = useState('predict');

  const [toasts, setToasts] = useState([]);
  const wsClientRef = useRef(null);
  const replayBadgeTimerRef = useRef(null);
  const lastSeqRef = useRef(0);
  const latestStateRef = useRef({});

  lastSeqRef.current = lastSeq;
  latestStateRef.current = {
    match,
    scorecard,
    snapshot,
    balls,
    inningsSummaries,
    nextPredictableOver,
    lastSeq
  };

  const pushToast = useCallback((message, tone = 'info', durationMs = 4000) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev.slice(-3), { id, message, tone }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, durationMs);
  }, []);

  const dismissToast = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  // Track browser online / offline events
  useEffect(() => {
    const handleOnline = () => {
      setIsOffline(false);
      pushToast('Connection restored — syncing missed deliveries.', 'info', 3000);
    };
    const handleOffline = () => {
      setIsOffline(true);
      setWsStatus('offline');
      pushToast('You are offline — showing last synced scorecard.', 'warning', 4500);
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [pushToast]);

  // Restore auth session on mount
  useEffect(() => {
    const token = getToken();
    if (!token) return;
    let active = true;
    fetchMe()
      .then((res) => {
        if (!active) return;
        setUser(res?.user || res || null);
      })
      .catch((err) => {
        if (err?.status === 401 || err?.status === 403) {
          clearToken();
        }
      });
    return () => {
      active = false;
    };
  }, []);

  // Sync push subscription state on mount
  useEffect(() => {
    getCurrentPushStatus()
      .then((st) => {
        setPushEnabled(Boolean(st.subscribed && st.permission === 'granted'));
      })
      .catch(() => {});
  }, []);

  // Persist snapshot to localStorage for offline PWA scorecard
  useEffect(() => {
    if (!activeMatchId || (!match && !scorecard)) return;
    const timer = setTimeout(() => {
      saveCachedMatchState(activeMatchId, {
        match,
        scorecard,
        snapshot,
        balls: balls.slice(0, 60),
        inningsSummaries,
        nextPredictableOver,
        lastSeq
      });
    }, 500);
    return () => clearTimeout(timer);
  }, [activeMatchId, match, scorecard, snapshot, balls, inningsSummaries, nextPredictableOver, lastSeq]);

  const loadMyPredictions = useCallback(
    async (matchId) => {
      if (!getToken() || !matchId) {
        setMyPredictions([]);
        return;
      }
      try {
        const res = await fetchMyPredictions(matchId);
        setMyPredictions(Array.isArray(res?.predictions) ? res.predictions : []);
      } catch {
        // Keep existing silently
      }
    },
    []
  );

  const loadMatchData = useCallback(
    async (targetId, { silent = false } = {}) => {
      if (!silent) {
        setLoadingMatch(true);
        setMatchError(null);
      }

      // Immediately hydrate from localStorage cache if offline or cold loading
      const cached = getCachedMatchState(targetId);
      if (cached && !silent) {
        if (cached.match) setMatch(cached.match);
        if (cached.scorecard) setScorecard(cached.scorecard);
        if (cached.snapshot) setSnapshot(cached.snapshot);
        if (Array.isArray(cached.balls)) setBalls(cached.balls);
        if (Array.isArray(cached.inningsSummaries)) setInningsSummaries(cached.inningsSummaries);
        if (cached.nextPredictableOver) setNextPredictableOver(cached.nextPredictableOver);
        if (cached.lastSeq) setLastSeq(cached.lastSeq);
        if (cached.savedAt) setLastSyncedAt(cached.savedAt);
      }

      try {
        const [matchRes, ballsRes, lbRes, chatRes] = await Promise.all([
          fetchMatch(targetId),
          fetchBallsSince(targetId, 0).catch(() => ({ balls: [] })),
          fetchLeaderboard(targetId).catch(() => ({ leaderboard: [] })),
          fetchChat(targetId, 50).catch(() => ({ messages: [] }))
        ]);

        const incomingMatch = matchRes?.match || null;
        setMatch(incomingMatch);
        if (matchRes?.scorecard) setScorecard(matchRes.scorecard);
        if (matchRes?.snapshot) setSnapshot(matchRes.snapshot);
        if (Array.isArray(matchRes?.inningsSummaries)) {
          setInningsSummaries(matchRes.inningsSummaries);
        }
        if (matchRes?.nextPredictableOver !== undefined) {
          setNextPredictableOver(matchRes.nextPredictableOver);
        }
        const apiSeq = Number(matchRes?.lastSeq ?? matchRes?.snapshot?.lastSeq ?? 0);
        const fetchedBalls = Array.isArray(ballsRes?.balls) ? ballsRes.balls : [];
        if (fetchedBalls.length > 0) {
          setBalls(mergeBallsBySeq([], fetchedBalls));
          const maxBallSeq = Math.max(...fetchedBalls.map((b) => Number(b.seq || 0)));
          const effectiveSeq = Math.max(apiSeq, maxBallSeq);
          setLastSeq(effectiveSeq);
          wsClientRef.current?.setLastSeq(effectiveSeq);
        } else {
          setLastSeq(apiSeq);
          wsClientRef.current?.setLastSeq(apiSeq);
        }

        if (Array.isArray(lbRes?.leaderboard)) setLeaderboard(lbRes.leaderboard);
        if (Array.isArray(chatRes?.messages)) setChatMessages(mergeChatById([], chatRes.messages));

        setIsOffline(false);
        setMatchError(null);
        setLastSyncedAt(new Date().toISOString());
        saveLastMatchId(targetId);

        if (getToken()) {
          loadMyPredictions(targetId);
        }
      } catch (err) {
        if (cached) {
          setIsOffline(true);
          setMatchError(null);
        } else {
          setMatchError(err?.message || 'Unable to load match data right now.');
        }
      } finally {
        setLoadingMatch(false);
        setLoadingLeaderboard(false);
        setLoadingChat(false);
      }
    },
    [loadMyPredictions]
  );

  // Load match catalog on mount
  useEffect(() => {
    let active = true;
    fetchMatches()
      .then((res) => {
        if (!active) return;
        const list = Array.isArray(res?.matches) ? res.matches : [];
        setMatches(list);
        if (list.length > 0) {
          const exists = list.some((m) => (m.id || m.matchId) === activeMatchId);
          if (!exists) {
            const firstId = list[0].id || list[0].matchId;
            setActiveMatchId(firstId);
            saveLastMatchId(firstId);
          }
        }
      })
      .catch(() => {
        // Offline or server booting — continue with activeMatchId
      });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Load match details + open WebSocket whenever activeMatchId changes
  useEffect(() => {
    if (!activeMatchId) return;

    setLoadingLeaderboard(true);
    setLoadingChat(true);
    setBalls([]);
    setInningsSummaries([]);
    setChatMessages([]);
    setReplayCount(0);
    setLastSeq(0);

    loadMatchData(activeMatchId);

    const client = createMatchWsClient({
      matchId: activeMatchId,
      initialSeq: 0,
      onStatus: (nextStatus) => {
        setWsStatus(nextStatus);
        if (nextStatus === 'live') {
          setIsOffline(false);
        } else if (nextStatus === 'offline') {
          setIsOffline(true);
        }
      },
      onReplayComplete: (count) => {
        if (count > 0) {
          setReplayCount(count);
          pushToast(`Replayed ${count} missed ${count === 1 ? 'ball' : 'balls'} seamlessly.`, 'info', 4000);
          if (replayBadgeTimerRef.current) clearTimeout(replayBadgeTimerRef.current);
          replayBadgeTimerRef.current = setTimeout(() => {
            setReplayCount(0);
          }, 8000);
        }
      },
      onMessage: (payload) => {
        if (payload.type === 'snapshot') {
          const snapSeq = Number(payload.lastSeq ?? payload.snapshot?.lastSeq ?? 0);
          const isReset = snapSeq < lastSeqRef.current;
          if (isReset) {
            setBalls([]);
            setInningsSummaries([]);
          }
          setLastSeq(snapSeq);
          if (payload.match) setMatch(payload.match);
          if (payload.scorecard) setScorecard(payload.scorecard);
          if (payload.snapshot) setSnapshot(payload.snapshot);
          if (Array.isArray(payload.recentBalls)) {
            setBalls((prev) =>
              isReset
                ? mergeBallsBySeq([], payload.recentBalls)
                : mergeBallsBySeq(prev, payload.recentBalls)
            );
          }
          if (Array.isArray(payload.recentChat)) {
            setChatMessages((prev) => mergeChatById(prev, payload.recentChat));
          }
          if (Array.isArray(payload.leaderboard)) {
            setLeaderboard(payload.leaderboard);
          }
          if (Array.isArray(payload.inningsSummaries)) {
            setInningsSummaries(payload.inningsSummaries);
          }
          if (payload.nextPredictableOver !== undefined) {
            setNextPredictableOver(payload.nextPredictableOver);
          }
          setLastSyncedAt(new Date().toISOString());
          setIsOffline(false);
          setMatchError(null);
          return;
        }

        if (payload.type === 'ball') {
          const seq = Number(payload.seq);
          const isReset = Number.isFinite(seq) && seq === 1 && lastSeqRef.current > 5;
          if (Number.isFinite(seq)) {
            setLastSeq((prev) => (isReset ? seq : Math.max(prev, seq)));
          }
          setBalls((prev) => (isReset ? [payload] : mergeBallsBySeq(prev, [payload])));
          if (isReset) {
            setInningsSummaries([]);
          }
          if (payload.scorecard) {
            setScorecard(payload.scorecard);
          }
          const sc = payload.scorecard;
          const currentInnings = sc?.currentInnings ?? payload.innings;
          const currentRuns = sc?.runs ?? payload.teamRuns;
          const currentWickets = sc?.wickets ?? payload.teamWickets;
          const currentLegalBalls = sc?.legalBalls ?? payload.legalBalls;
          const currentOvers = sc?.overs ?? payload.oversText;
          const currentRunRate = sc?.runRate ?? payload.runRate;
          const currentBatTeam = sc?.battingTeam ?? payload.battingTeam;
          const currentBowlTeam = sc?.bowlingTeam ?? payload.bowlingTeam;
          const currentStriker = sc?.striker ?? payload.striker;
          const currentNonStriker = sc?.nonStriker ?? payload.nonStriker;
          const currentBowler = sc?.bowler ?? payload.bowler;
          const currentOverBalls = Array.isArray(sc?.currentOverBalls)
            ? sc.currentOverBalls
            : undefined;
          const prevSnap = latestStateRef.current.snapshot || {};
          const nextSnap = {
            ...prevSnap,
            currentInnings,
            innings: currentInnings,
            over: sc?.currentOver ?? payload.over,
            ballInOver: payload.ballInOver,
            battingTeam: currentBatTeam,
            bowlingTeam: currentBowlTeam,
            striker: currentStriker,
            nonStriker: currentNonStriker,
            bowler: currentBowler,
            runs: currentRuns,
            wickets: currentWickets,
            legalBalls: currentLegalBalls,
            oversText: currentOvers,
            overs: currentOvers,
            runRate: currentRunRate,
            target: sc?.target ?? (currentInnings === 2 ? prevSnap.target : null),
            requiredRuns: sc?.requiredRuns ?? null,
            remainingBalls: sc?.remainingBalls ?? null,
            requiredRunRate: sc?.requiredRunRate ?? null,
            currentOverBalls: currentOverBalls ?? prevSnap.currentOverBalls,
            thisOver: currentOverBalls ?? prevSnap.thisOver,
            innings1: sc?.innings1 ?? prevSnap.innings1,
            innings2: sc?.innings2 ?? prevSnap.innings2,
            status: sc?.status ?? prevSnap.status,
            winner: sc?.winner ?? null,
            resultText: sc?.resultText ?? null,
            lastSeq: payload.seq,
            current: {
              ...(prevSnap.current || {}),
              innings: currentInnings,
              battingTeam: currentBatTeam,
              bowlingTeam: currentBowlTeam,
              runs: currentRuns,
              wickets: currentWickets,
              legalBalls: currentLegalBalls,
              overs: currentOvers,
              runRate: currentRunRate,
              currentOver: sc?.currentOver ?? payload.over,
              target: sc?.target ?? (currentInnings === 2 ? prevSnap.current?.target : null),
              requiredRuns: sc?.requiredRuns ?? null,
              remainingBalls: sc?.remainingBalls ?? null,
              requiredRunRate: sc?.requiredRunRate ?? null,
              striker: currentStriker,
              nonStriker: currentNonStriker,
              bowler: currentBowler,
              ...(currentOverBalls ? { currentOverBalls } : {})
            }
          };
          setSnapshot(nextSnap);
          setMatch((prev) => {
            const updated = prev
              ? {
                  ...prev,
                  currentInnings: currentInnings || prev.currentInnings,
                  lastSeq: payload.seq,
                  winner: sc?.winner ?? prev.winner,
                  resultText: sc?.resultText ?? prev.resultText,
                  status:
                    sc?.status ||
                    (payload.eventTag === 'MATCH_END'
                      ? 'completed'
                      : payload.eventTag === 'INNINGS_END'
                        ? 'innings_break'
                        : 'live')
                }
              : prev;
            if (sc && sc.nextPredictableOver !== undefined) {
              setNextPredictableOver(sc.nextPredictableOver);
            } else {
              const computed = computeNextPredictableOver(updated, nextSnap, payload);
              if (computed) setNextPredictableOver(computed);
            }
            return updated;
          });
          setLastSyncedAt(new Date().toISOString());

          if (!payload.replay) {
            if (payload.isWicket) {
              pushToast(
                `WICKET! ${payload.dismissedPlayer || payload.striker} (${payload.wicketType || 'out'}) — ${payload.battingTeam} ${payload.teamRuns}/${payload.teamWickets}`,
                'wicket',
                4200
              );
            } else if (payload.eventTag === 'SIX') {
              pushToast(
                `SIX! ${payload.striker} launches ${payload.bowler} into the stands!`,
                'six',
                3000
              );
            }
          }
          return;
        }

        if (payload.type === 'commentary') {
          const seq = Number(payload.seq);
          setBalls((prev) =>
            prev.map((b) =>
              b.seq === seq
                ? {
                    ...b,
                    commentary: payload.commentary,
                    commentaryProvider: payload.provider || b.commentaryProvider,
                    commentaryStatus: payload.status || 'ready'
                  }
                : b
            )
          );
          return;
        }

        if (payload.type === 'chat' && payload.message) {
          setChatMessages((prev) => mergeChatById(prev, [payload.message]));
          return;
        }

        if (payload.type === 'leaderboard' && Array.isArray(payload.leaderboard)) {
          setLeaderboard(payload.leaderboard);
          return;
        }

        if (payload.type === 'over_scored') {
          const { innings, over, actualRuns, actualBucket } = payload;
          pushToast(
            `Inn ${innings} · Over ${over} scored: ${actualRuns} runs (${actualBucket})`,
            'info',
            3600
          );
          if (getToken()) {
            loadMyPredictions(activeMatchId);
          }
          return;
        }

        if (payload.type === 'innings_summary' && payload.summary) {
          setInningsSummaries((prev) => upsertSummary(prev, payload.summary));
          pushToast(
            `Innings ${payload.summary.innings} AI Summary ready!`,
            'info',
            4000
          );
        }
      }
    });

    wsClientRef.current = client;
    client.connect();

    return () => {
      if (replayBadgeTimerRef.current) clearTimeout(replayBadgeTimerRef.current);
      client.disconnect();
      wsClientRef.current = null;
    };
  }, [activeMatchId, loadMatchData, loadMyPredictions, pushToast]);

  // Reload personal predictions when auth user changes
  useEffect(() => {
    if (user && activeMatchId) {
      loadMyPredictions(activeMatchId);
    } else if (!user) {
      setMyPredictions([]);
    }
  }, [user, activeMatchId, loadMyPredictions]);

  const handleOpenAuth = useCallback((mode = 'login') => {
    setAuthModalMode(mode);
    setAuthModalOpen(true);
  }, []);

  const handleLogin = useCallback(
    async ({ email, password }) => {
      const res = await apiLogin({ email, password });
      if (res?.token) setToken(res.token);
      setUser(res?.user || null);
      setAuthModalOpen(false);
      pushToast(`Welcome back, ${res?.user?.name || 'Fan'}!`, 'info', 3000);
      loadMyPredictions(activeMatchId);
    },
    [activeMatchId, loadMyPredictions, pushToast]
  );

  const handleSignup = useCallback(
    async ({ email, password, name }) => {
      const res = await apiSignup({ email, password, name });
      if (res?.token) setToken(res.token);
      setUser(res?.user || null);
      setAuthModalOpen(false);
      pushToast(`Welcome to Krikbuzz Live, ${res?.user?.name || name}!`, 'info', 3500);
      loadMyPredictions(activeMatchId);
    },
    [activeMatchId, loadMyPredictions, pushToast]
  );

  const handleLogout = useCallback(() => {
    clearToken();
    setUser(null);
    setMyPredictions([]);
    pushToast('Signed out.', 'info', 2500);
  }, [pushToast]);

  const handleTogglePush = useCallback(async () => {
    if (pushBusy) return;
    setPushBusy(true);
    try {
      if (pushEnabled) {
        const res = await unsubscribeFromWicketPush();
        setPushEnabled(false);
        pushToast(res.message, 'info', 3500);
      } else {
        const res = await subscribeToWicketPush(activeMatchId);
        if (res.ok) {
          setPushEnabled(true);
          pushToast(res.message, 'info', 4000);
        } else {
          setPushEnabled(false);
          pushToast(res.message, 'warning', 5000);
        }
      }
    } finally {
      setPushBusy(false);
    }
  }, [activeMatchId, pushBusy, pushEnabled, pushToast]);

  const handleSendChat = useCallback(
    async (text) => {
      const res = await postChat(activeMatchId, text);
      if (res?.message) {
        setChatMessages((prev) => mergeChatById(prev, [res.message]));
      }
      return res;
    },
    [activeMatchId]
  );

  const handleSubmitPrediction = useCallback(
    async ({ innings, over, bucket }) => {
      const res = await submitPrediction(activeMatchId, { innings, over, bucket });
      const created = res?.prediction || {
        id: `${Date.now()}`,
        innings,
        over,
        bucket,
        status: 'open'
      };
      setMyPredictions((prev) => {
        const filtered = prev.filter(
          (p) => !(Number(p.innings) === Number(innings) && Number(p.over) === Number(over))
        );
        return [created, ...filtered];
      });
      pushToast(`Locked ${bucket} runs for Innings ${innings}, Over ${over}!`, 'info', 3200);
      return res;
    },
    [activeMatchId, pushToast]
  );

  const handleAsk = useCallback(
    async (question) => {
      return askMatch(activeMatchId, question);
    },
    [activeMatchId]
  );

  const handleSimulate = useCallback(
    async (payload) => {
      if (adminBusy) return;
      setAdminBusy(true);
      try {
        const res = await simulateMatch(activeMatchId, payload);
        if (payload?.action === 'reset') {
          wsClientRef.current?.resetState();
          setBalls([]);
          setInningsSummaries([]);
          setLastSeq(0);
          pushToast('Match reset! Starting fresh broadcast.', 'info', 3200);
          await loadMatchData(activeMatchId, { silent: true });
        } else if (payload?.action === 'pause') {
          setMatch((prev) => (prev ? { ...prev, simulatorPaused: true } : prev));
          pushToast('Auto-simulator paused.', 'warning', 2500);
        } else if (payload?.action === 'resume') {
          setMatch((prev) => (prev ? { ...prev, simulatorPaused: false } : prev));
          pushToast('Auto-simulator resumed.', 'info', 2500);
        } else if (res?.match) {
          setMatch(res.match);
        }
      } catch (err) {
        pushToast(err?.message || 'Admin action failed.', 'error', 4000);
      } finally {
        setAdminBusy(false);
      }
    },
    [activeMatchId, adminBusy, loadMatchData, pushToast]
  );

  const handleSelectMatch = useCallback((nextId) => {
    if (!nextId || nextId === activeMatchId) return;
    setActiveMatchId(nextId);
    saveLastMatchId(nextId);
    const url = new URL(window.location.href);
    url.searchParams.set('match', nextId);
    window.history.replaceState({}, '', url.toString());
  }, [activeMatchId]);

  const handleManualRefresh = useCallback(() => {
    loadMatchData(activeMatchId, { silent: true });
    wsClientRef.current?.reconnectNow();
    pushToast('Refreshing broadcast feed...', 'info', 1800);
  }, [activeMatchId, loadMatchData, pushToast]);

  const lastBall = useMemo(() => (balls.length > 0 ? balls[0] : null), [balls]);

  return (
    <div className="min-h-dvh flex flex-col bg-[#070B12] text-slate-100">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-lg focus:bg-emerald-500 focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-slate-950"
      >
        Skip to live scoreboard
      </a>

      <Header
        matches={matches}
        activeMatchId={activeMatchId}
        onSelectMatch={handleSelectMatch}
        wsStatus={wsStatus}
        lastSeq={lastSeq}
        replayCount={replayCount}
        isOffline={isOffline}
        user={user}
        onOpenAuth={handleOpenAuth}
        onLogout={handleLogout}
        pushEnabled={pushEnabled}
        pushBusy={pushBusy}
        onTogglePush={handleTogglePush}
        onRefresh={handleManualRefresh}
      />

      {/* Offline PWA Scorecard Banner */}
      {isOffline && (
        <div
          role="alert"
          className="border-b border-amber-500/40 bg-amber-950/75 text-amber-100"
        >
          <div className="max-w-7xl mx-auto px-3 sm:px-6 py-2 flex items-center justify-between gap-3 text-xs sm:text-sm">
            <div className="flex items-center gap-2 min-w-0">
              <WifiOff className="h-4 w-4 text-amber-400 shrink-0" />
              <span className="truncate">
                <strong className="font-semibold">Offline Mode</strong> — Showing last synced scorecard
                {lastSyncedAt
                  ? ` (${new Date(lastSyncedAt).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit'
                    })})`
                  : ''}
              </span>
            </div>
            <button
              type="button"
              onClick={handleManualRefresh}
              className="shrink-0 rounded-md border border-amber-400/40 bg-amber-500/10 px-2.5 py-1 text-xs font-medium text-amber-200 hover:bg-amber-500/20 transition-colors"
            >
              Retry
            </button>
          </div>
        </div>
      )}

      {/* Admin Broadcast Control Bar */}
      <AdminBar
        user={user}
        match={match}
        busy={adminBusy}
        onSimulate={handleSimulate}
      />

      <main
        id="main-content"
        className="flex-1 max-w-7xl w-full mx-auto px-3 sm:px-6 py-4 pb-24 lg:pb-8"
      >
        {/* Explicit Error State (when no cached data exists) */}
        {matchError && !match && !scorecard && (
          <div
            role="alert"
            className="mb-4 stadium-card rounded-2xl border-red-500/40 p-6 text-center"
          >
            <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-red-500/15 border border-red-500/30">
              <AlertTriangle className="h-5 w-5 text-red-400" />
            </div>
            <h2 className="text-base font-semibold text-white">Couldn&apos;t load match centre</h2>
            <p className="mt-1 text-sm text-slate-400 max-w-md mx-auto">{matchError}</p>
            <button
              type="button"
              onClick={() => loadMatchData(activeMatchId)}
              className="mt-4 inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-emerald-400 transition-colors"
            >
              <RefreshCw className="h-4 w-4" />
              Try again
            </button>
          </div>
        )}

        {/* Desktop Multi-Column Broadcast Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* LEFT COLUMN (8 cols desktop): Scoreboard + Innings Summary + Live Feed / Scorecard */}
          <div className="lg:col-span-7 xl:col-span-8 flex flex-col gap-4 min-w-0">
            {/* Hero Scoreboard always visible on desktop, visible on Live/Scorecard tabs on mobile */}
            <div className={`${mobileTab === 'live' || mobileTab === 'scorecard' ? 'block' : 'hidden'} lg:block`}>
              <Scoreboard
                match={match}
                scorecard={scorecard}
                snapshot={snapshot}
                lastBall={lastBall}
                loading={loadingMatch}
                onRefresh={handleManualRefresh}
              />
            </div>

            {/* G2 Innings Summary Card */}
            {inningsSummaries.length > 0 && (
              <div className={`${mobileTab === 'live' || mobileTab === 'scorecard' ? 'block' : 'hidden'} lg:block`}>
                <InningsSummaryCard summaries={inningsSummaries} />
              </div>
            )}

            {/* Desktop Switchable Feed / Scorecard Tabs */}
            <div className="hidden lg:flex items-center gap-1.5 border-b border-slate-800/80 pb-2" role="tablist" aria-label="Match views">
              <button
                type="button"
                role="tab"
                aria-selected={desktopLeftTab === 'live'}
                onClick={() => setDesktopLeftTab('live')}
                className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition-all ${
                  desktopLeftTab === 'live'
                    ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/40'
                    : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60 border border-transparent'
                }`}
              >
                <Activity className="h-4 w-4" />
                Ball-by-Ball
                {balls.length > 0 && (
                  <span className="font-mono tabular text-[11px] rounded-full bg-slate-800/90 px-2 py-0.5 text-slate-300">
                    {balls.length}
                  </span>
                )}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={desktopLeftTab === 'scorecard'}
                onClick={() => setDesktopLeftTab('scorecard')}
                className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition-all ${
                  desktopLeftTab === 'scorecard'
                    ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/40'
                    : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60 border border-transparent'
                }`}
              >
                <ClipboardList className="h-4 w-4" />
                Full Scorecard
              </button>
            </div>

            {/* Ball-by-Ball Feed */}
            <div className={`${mobileTab === 'live' ? 'block' : 'hidden'} ${desktopLeftTab === 'live' ? 'lg:block' : 'lg:hidden'}`}>
              <BallFeed
                balls={balls}
                loading={loadingMatch}
                filter={ballFilter}
                onFilterChange={setBallFilter}
              />
            </div>

            {/* Full Scorecard */}
            <div className={`${mobileTab === 'scorecard' ? 'block' : 'hidden'} ${desktopLeftTab === 'scorecard' ? 'lg:block' : 'lg:hidden'}`}>
              <ScorecardTab
                match={match}
                scorecard={scorecard}
                loading={loadingMatch}
                isOffline={isOffline}
                lastSyncedAt={lastSyncedAt}
              />
            </div>
          </div>

          {/* RIGHT COLUMN (4-5 cols desktop): Sticky Tabbed Rail (Predict / Chat / Ask AI) */}
          <aside className="lg:col-span-5 xl:col-span-4 lg:sticky lg:top-[76px] flex flex-col gap-3 min-w-0">
            <div
              className="hidden lg:grid grid-cols-3 gap-1 rounded-2xl border border-slate-800/80 bg-[#0F172A]/90 p-1"
              role="tablist"
              aria-label="Interactive broadcast rail"
            >
              {DESKTOP_RAIL_TABS.map(({ id, label, icon: Icon }) => {
                const active = desktopRightTab === id;
                return (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setDesktopRightTab(id)}
                    className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-2.5 py-2 text-xs font-semibold transition-all ${
                      active
                        ? 'bg-slate-800 text-white shadow-sm border border-slate-700/80'
                        : 'text-slate-400 hover:text-slate-200 border border-transparent'
                    }`}
                  >
                    <Icon className={`h-3.5 w-3.5 ${active ? 'text-emerald-400' : ''}`} />
                    {label}
                  </button>
                );
              })}
            </div>

            {/* Predict + Leaderboard */}
            <div className={`${mobileTab === 'predict' ? 'block' : 'hidden'} ${desktopRightTab === 'predict' ? 'lg:block' : 'lg:hidden'}`}>
              <PredictionsPanel
                match={match}
                matchId={activeMatchId}
                nextPredictableOver={nextPredictableOver}
                myPredictions={myPredictions}
                leaderboard={leaderboard}
                user={user}
                onOpenAuth={handleOpenAuth}
                onSubmitPrediction={handleSubmitPrediction}
                leaderboardLoading={loadingLeaderboard}
              />
            </div>

            {/* Fan Chat */}
            <div className={`${mobileTab === 'chat' ? 'block' : 'hidden'} ${desktopRightTab === 'chat' ? 'lg:block' : 'lg:hidden'}`}>
              <FanChat
                messages={chatMessages}
                user={user}
                onOpenAuth={handleOpenAuth}
                onSendMessage={handleSendChat}
                loading={loadingChat}
                connectionStatus={wsStatus}
              />
            </div>

            {/* Ask the Match (AI + Voice) */}
            <div className={`${mobileTab === 'ask' ? 'block' : 'hidden'} ${desktopRightTab === 'ask' ? 'lg:block' : 'lg:hidden'}`}>
              <AskMatch
                matchId={activeMatchId}
                onAsk={handleAsk}
                matchStatus={match?.status}
              />
            </div>
          </aside>
        </div>
      </main>

      {/* Mobile Bottom Navigation Bar (<1024px) */}
      <nav
        aria-label="Primary mobile navigation"
        className="lg:hidden fixed bottom-0 inset-x-0 z-40 stadium-glass border-t border-slate-800/90 safe-bottom"
      >
        <div className="grid grid-cols-5 h-14 max-w-lg mx-auto">
          {MOBILE_TABS.map(({ id, label, icon: Icon }) => {
            const active = mobileTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setMobileTab(id)}
                aria-current={active ? 'page' : undefined}
                className={`relative flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors ${
                  active ? 'text-emerald-400' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute top-0 h-0.5 w-8 rounded-full bg-emerald-400"
                  />
                )}
                <Icon className="h-[18px] w-[18px]" strokeWidth={active ? 2.4 : 1.9} />
                <span>{label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Auth Modal */}
      <AuthModal
        isOpen={authModalOpen}
        initialMode={authModalMode}
        onClose={() => setAuthModalOpen(false)}
        onLogin={handleLogin}
        onSignup={handleSignup}
      />

      {/* Toast Notifications */}
      <ToastStack toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}

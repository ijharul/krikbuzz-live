import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  RefreshCw,
  WifiOff,
  X
} from 'lucide-react';
import Header from './components/Header.jsx';
import SidebarNav from './components/SidebarNav.jsx';
import Scoreboard from './components/Scoreboard.jsx';
import CelebrationOverlay from './components/CelebrationOverlay.jsx';
import InningsSummaryCard from './components/InningsSummaryCard.jsx';
import BallFeed from './components/BallFeed.jsx';
import ScorecardTab from './components/ScorecardTab.jsx';
import MatchGraphs from './components/MatchGraphs.jsx';
import SquadsTab from './components/SquadsTab.jsx';
import PredictionsPanel from './components/PredictionsPanel.jsx';
import FanChat from './components/FanChat.jsx';
import AskMatch from './components/AskMatch.jsx';
import AdminBar from './components/AdminBar.jsx';
import AuthModal from './components/AuthModal.jsx';
import CreateMatchModal from './components/CreateMatchModal.jsx';
import {
  askMatch,
  createMatch,
  demoLogin as apiDemoLogin,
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
  sendLocalWicketNotification,
  subscribeToWicketPush,
  unsubscribeFromWicketPush
} from './lib/pushClient.js';
import {
  getSoundPref,
  playCricketSound,
  setSoundPref
} from './lib/soundEngine.js';

const MAX_BALLS = 200;
const MAX_CHAT = 120;
const THEME_KEY = 'krikbuzz_theme';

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
  if (match.status === 'scheduled') {
    return { innings: 1, over: 1, locked: false };
  }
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
      className="fixed top-16 lg:top-auto lg:bottom-5 right-3 sm:right-5 z-50 flex flex-col gap-2 w-[calc(100vw-1.5rem)] max-w-xs sm:max-w-sm pointer-events-none"
      aria-live="polite"
      aria-atomic="false"
    >
      {toasts.map((toast) => {
        const dotClass =
          toast.tone === 'error' || toast.tone === 'wicket'
            ? 'bg-[#DC2626] dark:bg-[#F87171]'
            : toast.tone === 'warning'
              ? 'bg-[#D97706] dark:bg-[#FBBF24]'
              : toast.tone === 'six'
                ? 'bg-[#5B4BC4] dark:bg-[#A78BFA]'
                : 'bg-[#0052CC] dark:bg-[#F5F5F5]';
        return (
          <div
            key={toast.id}
            role="status"
            className="pointer-events-auto animate-toast-in kb-panel px-3.5 py-2.5 shadow-lg flex items-start gap-2.5 text-xs sm:text-[13px] text-[#0F172A] dark:text-[#F5F5F5]"
          >
            <span
              aria-hidden="true"
              className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${dotClass}`}
            />
            <span className="flex-1 leading-snug">{toast.message}</span>
            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              className="shrink-0 rounded p-0.5 text-[#64748B] hover:text-[#0F172A] dark:text-[#9E9E9E] dark:hover:text-[#FFFFFF] transition-colors"
              aria-label="Dismiss notification"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}

const DESKTOP_MAIN_TABS = [
  { id: 'live', label: 'Commentary' },
  { id: 'scorecard', label: 'Scorecard' },
  { id: 'graphs', label: 'Graphs' },
  { id: 'squads', label: 'Squads' }
];

const DESKTOP_RAIL_TABS = [
  { id: 'predict', label: 'Predict' },
  { id: 'chat', label: 'Chat' },
  { id: 'ask', label: 'Ask' }
];

const MOBILE_ALL_TABS = [
  { id: 'live', label: 'Commentary' },
  { id: 'scorecard', label: 'Scorecard' },
  { id: 'graphs', label: 'Graphs' },
  { id: 'squads', label: 'Squads' },
  { id: 'predict', label: 'Predict' },
  { id: 'chat', label: 'Chat' },
  { id: 'ask', label: 'Ask' }
];

export default function App() {
  const [theme, setTheme] = useState(() => {
    try {
      return localStorage.getItem(THEME_KEY) === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });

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
  const [lastLatencyMs, setLastLatencyMs] = useState(null);
  const [disconnectCountdown, setDisconnectCountdown] = useState(0);
  const [isOffline, setIsOffline] = useState(
    typeof navigator !== 'undefined' ? !navigator.onLine : false
  );
  const [lastSyncedAt, setLastSyncedAt] = useState(null);

  const [loadingMatch, setLoadingMatch] = useState(true);
  const [loadingLeaderboard, setLoadingLeaderboard] = useState(true);
  const [loadingChat, setLoadingChat] = useState(true);
  const [matchError, setMatchError] = useState(null);
  const [adminBusy, setAdminBusy] = useState(false);

  const [user, setUser] = useState(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalMode, setAuthModalMode] = useState('login');
  const [createMatchOpen, setCreateMatchOpen] = useState(false);

  const [pushEnabled, setPushEnabled] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);
  const pushEnabledRef = useRef(false);
  const pushModeRef = useRef(null);
  pushEnabledRef.current = pushEnabled;
  const [soundEnabled, setSoundEnabled] = useState(() => getSoundPref());
  const soundEnabledRef = useRef(soundEnabled);
  soundEnabledRef.current = soundEnabled;

  const [mobileTab, setMobileTab] = useState('live');
  const [desktopLeftTab, setDesktopLeftTab] = useState('live');
  const [desktopRightTab, setDesktopRightTab] = useState('predict');

  const [toasts, setToasts] = useState([]);
  const wsClientRef = useRef(null);
  const replayBadgeTimerRef = useRef(null);
  const disconnectIntervalRef = useRef(null);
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

  useEffect(() => {
    const root = document.documentElement;
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (theme === 'dark') {
      root.classList.add('dark');
      if (metaTheme) metaTheme.setAttribute('content', '#111111');
    } else {
      root.classList.remove('dark');
      if (metaTheme) metaTheme.setAttribute('content', '#F5F7FA');
    }
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {
      // Ignore storage errors
    }
  }, [theme]);

  const handleToggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  const handleToggleSound = useCallback(() => {
    setSoundEnabled((prev) => {
      const next = !prev;
      setSoundPref(next);
      return next;
    });
  }, []);

  // Global keyboard shortcuts: 1-4 switch views, T toggles theme, M toggles sound
  useEffect(() => {
    const viewOrder = ['live', 'scorecard', 'graphs', 'squads'];
    const handleKeyDown = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target;
      const tag = target?.tagName?.toLowerCase();
      if (
        tag === 'input' ||
        tag === 'textarea' ||
        tag === 'select' ||
        target?.isContentEditable
      ) {
        return;
      }
      if (e.key >= '1' && e.key <= '4') {
        const nextView = viewOrder[Number(e.key) - 1];
        if (nextView) {
          setDesktopLeftTab(nextView);
          setMobileTab(nextView);
        }
        return;
      }
      const lower = e.key.toLowerCase();
      if (lower === 't') {
        setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
      } else if (lower === 'm') {
        setSoundEnabled((prev) => {
          const next = !prev;
          setSoundPref(next);
          return next;
        });
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const pushToast = useCallback((message, tone = 'info', durationMs = 3800) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev.slice(-2), { id, message, tone }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, durationMs);
  }, []);

  const dismissToast = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  useEffect(() => {
    const handleOnline = () => {
      setIsOffline(false);
      pushToast('Back online — syncing missed balls.', 'info', 3000);
    };
    const handleOffline = () => {
      setIsOffline(true);
      setWsStatus('offline');
      pushToast('You are offline — showing last saved scorecard.', 'warning', 4500);
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [pushToast]);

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

  useEffect(() => {
    getCurrentPushStatus()
      .then((st) => {
        const active = Boolean(st.subscribed && st.permission === 'granted');
        setPushEnabled(active);
        pushModeRef.current = active ? st.mode || 'webpush' : null;
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!activeMatchId || (!match && !scorecard)) return;
    const timer = setTimeout(() => {
      saveCachedMatchState(activeMatchId, {
        match,
        scorecard,
        snapshot,
        balls: balls.slice(0, 80),
        inningsSummaries,
        nextPredictableOver,
        lastSeq
      });
    }, 500);
    return () => clearTimeout(timer);
  }, [activeMatchId, match, scorecard, snapshot, balls, inningsSummaries, nextPredictableOver, lastSeq]);

  const loadMyPredictions = useCallback(async (matchId) => {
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
  }, []);

  const loadMatchData = useCallback(
    async (targetId, { silent = false } = {}) => {
      if (!silent) {
        setLoadingMatch(true);
        setMatchError(null);
      }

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
        const targetCycle = incomingMatch?.currentCycle;
        const fetchedBalls = Array.isArray(ballsRes?.balls) ? ballsRes.balls : [];
        if (fetchedBalls.length > 0) {
          setBalls((prev) => {
            const sameCyclePrev =
              targetCycle != null
                ? prev.filter((b) => b?.cycle == null || b.cycle === targetCycle)
                : prev;
            return mergeBallsBySeq(sameCyclePrev, fetchedBalls);
          });
          const maxBallSeq = Math.max(...fetchedBalls.map((b) => Number(b.seq || 0)));
          const effectiveSeq = Math.max(apiSeq, maxBallSeq, lastSeqRef.current || 0);
          setLastSeq(effectiveSeq);
          wsClientRef.current?.setLastSeq(effectiveSeq);
        } else {
          const effectiveSeq = Math.max(apiSeq, lastSeqRef.current || 0);
          setLastSeq(effectiveSeq);
          wsClientRef.current?.setLastSeq(effectiveSeq);
        }

        if (Array.isArray(lbRes?.leaderboard)) setLeaderboard(lbRes.leaderboard);
        if (Array.isArray(chatRes?.messages)) setChatMessages((prev) => mergeChatById(prev, chatRes.messages));

        const isOfflineCache =
          matchRes?.__offlineCache === true || ballsRes?.__offlineCache === true;
        setIsOffline(isOfflineCache);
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
      .catch(() => {});
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!activeMatchId) return;

    setLoadingLeaderboard(true);
    setLoadingChat(true);
    setBalls([]);
    setInningsSummaries([]);
    setChatMessages([]);
    setReplayCount(0);
    setLastSeq(0);
    setLastLatencyMs(null);
    setDisconnectCountdown(0);
    if (disconnectIntervalRef.current) {
      clearInterval(disconnectIntervalRef.current);
      disconnectIntervalRef.current = null;
    }

    loadMatchData(activeMatchId);

    const client = createMatchWsClient({
      matchId: activeMatchId,
      initialSeq: 0,
      onTelemetry: ({ lastLatencyMs: ms } = {}) => {
        if (typeof ms === 'number' && Number.isFinite(ms)) {
          setLastLatencyMs(ms);
        }
      },
      onStatus: (nextStatus) => {
        setWsStatus(nextStatus);
        if (nextStatus === 'live') {
          setIsOffline(false);
        } else if (nextStatus === 'offline') {
          setIsOffline(true);
        }
      },
      onReplayComplete: ({ replayedCount, lastSeq: syncedSeq, truncated }) => {
        if (typeof syncedSeq === 'number' && syncedSeq >= lastSeqRef.current) {
          setLastSeq(syncedSeq);
        }
        if (replayedCount > 0) {
          setReplayCount(replayedCount);
          if (replayBadgeTimerRef.current) clearTimeout(replayBadgeTimerRef.current);
          replayBadgeTimerRef.current = setTimeout(() => setReplayCount(0), 6000);
        }
        if (truncated) {
          void loadMatchData(activeMatchId, { silent: true });
          pushToast(
            'Reconnected after a long gap — refreshed full match scorecard.',
            'info',
            4000
          );
        } else if (replayedCount > 0) {
          pushToast(
            `Caught up: ${replayedCount} missed ${replayedCount === 1 ? 'ball' : 'balls'} replayed.`,
            'info',
            3200
          );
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

        if (payload.type === 'cycle_reset') {
          setBalls([]);
          setInningsSummaries([]);
          if (payload.scorecard) {
            setScorecard(payload.scorecard);
            setMatches((prev) =>
              prev.map((m) =>
                (m.id || m.matchId) === activeMatchId
                  ? {
                      ...m,
                      status: 'live',
                      currentInnings: 1,
                      currentCycle: payload.currentCycle ?? m.currentCycle + 1,
                      scorecard: { ...payload.scorecard, innings2: null }
                    }
                  : m
              )
            );
            setSnapshot((prev) => ({
              ...(prev || {}),
              ...payload.scorecard,
              innings: 1,
              innings1: payload.scorecard.innings1 ?? null,
              innings2: null,
              target: null,
              requiredRuns: null,
              remainingBalls: null,
              requiredRunRate: null,
              currentOverBalls: [],
              thisOver: [],
              current: {
                ...(payload.scorecard.current || {}),
                innings: 1,
                battingTeam: payload.scorecard.battingTeam,
                bowlingTeam: payload.scorecard.bowlingTeam,
                runs: payload.scorecard.runs ?? 0,
                wickets: payload.scorecard.wickets ?? 0,
                legalBalls: payload.scorecard.legalBalls ?? 0,
                overs: payload.scorecard.overs ?? '0.0',
                runRate: payload.scorecard.runRate ?? 0,
                currentOver: 1,
                target: null,
                requiredRuns: null,
                remainingBalls: null,
                requiredRunRate: null,
                currentOverBalls: []
              }
            }));
          }
          setMatch((prev) =>
            prev
              ? {
                  ...prev,
                  currentCycle: payload.currentCycle ?? prev.currentCycle + 1,
                  currentInnings: 1,
                  status: 'live',
                  winner: null,
                  resultText: null
                }
              : prev
          );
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
          const sc = payload.scorecard;
          const prevScorecard = latestStateRef.current.scorecard;
          const prevSnap = latestStateRef.current.snapshot || {};
          const mergedInn1 = sc?.innings1
            ? !sc.innings1.batting && (prevScorecard?.innings1?.batting || prevSnap.innings1?.batting)
              ? { ...(prevScorecard?.innings1 || prevSnap.innings1), ...sc.innings1 }
              : sc.innings1
            : sc
              ? sc.innings1
              : prevSnap.innings1;
          if (sc) {
            const mergedSc = mergedInn1 && sc.innings1 ? { ...sc, innings1: mergedInn1 } : sc;
            setScorecard(mergedSc);
            // Keep SidebarNav match quote cards live without extra fetches
            setMatches((prev) =>
              prev.map((m) =>
                (m.id || m.matchId) === activeMatchId
                  ? {
                      ...m,
                      status: sc.status || m.status,
                      currentInnings: sc.currentInnings || m.currentInnings,
                      scorecard: mergedSc
                    }
                  : m
              )
            );
          }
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
            innings1: mergedInn1,
            innings2: sc ? sc.innings2 : prevSnap.innings2,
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
                  currentCycle: sc?.currentCycle ?? prev.currentCycle,
                  currentInnings: currentInnings || prev.currentInnings,
                  lastSeq: payload.seq,
                  winner: sc?.winner ?? prev.winner,
                  resultText: sc?.resultText ?? prev.resultText,
                  nextTransitionAt: payload.nextTransitionAt ?? sc?.nextTransitionAt ?? prev.nextTransitionAt ?? null,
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
              if (soundEnabledRef.current) playCricketSound('wicket');
              const wicketTitle = `Wicket update · ${payload.battingTeam}`;
              const wicketBody = `${payload.dismissedPlayer || payload.striker} (${payload.wicketType || 'out'}) — ${payload.battingTeam} ${payload.teamRuns}/${payload.teamWickets}`;
              pushToast(
                `Wicket! ${payload.dismissedPlayer || payload.striker} (${payload.wicketType || 'out'}) — ${payload.battingTeam} ${payload.teamRuns}/${payload.teamWickets}`,
                'wicket',
                4200
              );
              if (pushEnabledRef.current && pushModeRef.current === 'local') {
                sendLocalWicketNotification(
                  wicketTitle,
                  wicketBody,
                  `wicket-${activeMatchId}-${payload.seq}`
                );
              }
            } else if (payload.eventTag === 'SIX') {
              if (soundEnabledRef.current) playCricketSound('six');
              pushToast(
                `Six! ${payload.striker} off ${payload.bowler}`,
                'six',
                2800
              );
            } else if (payload.eventTag === 'FOUR') {
              if (soundEnabledRef.current) playCricketSound('four');
            }
            if (payload.eventTag === 'MATCH_END' && soundEnabledRef.current) {
              playCricketSound('win');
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
            3400
          );
          if (getToken()) {
            loadMyPredictions(activeMatchId);
          }
          return;
        }

        if (payload.type === 'innings_summary' && payload.summary) {
          setInningsSummaries((prev) => upsertSummary(prev, payload.summary));
        }
      }
    });

    wsClientRef.current = client;
    client.connect();

    return () => {
      if (replayBadgeTimerRef.current) clearTimeout(replayBadgeTimerRef.current);
      if (disconnectIntervalRef.current) {
        clearInterval(disconnectIntervalRef.current);
        disconnectIntervalRef.current = null;
      }
      client.disconnect();
      wsClientRef.current = null;
    };
  }, [activeMatchId, loadMatchData, loadMyPredictions, pushToast]);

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
      pushToast(`Signed in as ${res?.user?.name || 'Fan'}.`, 'info', 2800);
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
      pushToast(`Welcome, ${res?.user?.name || name}!`, 'info', 3000);
      loadMyPredictions(activeMatchId);
    },
    [activeMatchId, loadMyPredictions, pushToast]
  );

  const handleDemoLogin = useCallback(async () => {
    const res = await apiDemoLogin();
    if (res?.token) setToken(res.token);
    setUser(res?.user || null);
    setAuthModalOpen(false);
    pushToast(`Signed in as ${res?.user?.name || 'Demo Fan'} (Demo Fan)`, 'info', 3000);
    loadMyPredictions(activeMatchId);
    return res;
  }, [activeMatchId, loadMyPredictions, pushToast]);

  const handleSimulateDisconnect = useCallback(() => {
    if (!wsClientRef.current) return;
    if (disconnectIntervalRef.current) {
      clearInterval(disconnectIntervalRef.current);
      disconnectIntervalRef.current = null;
    }
    wsClientRef.current.simulateDisconnect?.(5000);
    setDisconnectCountdown(5);
    pushToast('Simulating 5s disconnect — catching up via ?since=…', 'info', 3500);
    disconnectIntervalRef.current = setInterval(() => {
      setDisconnectCountdown((prev) => {
        if (prev <= 1) {
          if (disconnectIntervalRef.current) {
            clearInterval(disconnectIntervalRef.current);
            disconnectIntervalRef.current = null;
          }
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
  }, [pushToast]);

  const handleLogout = useCallback(() => {
    clearToken();
    setUser(null);
    setMyPredictions([]);
    pushToast('Signed out.', 'info', 2400);
  }, [pushToast]);

  const handleTogglePush = useCallback(async () => {
    if (pushBusy) return;
    setPushBusy(true);
    try {
      if (pushEnabled) {
        const res = await unsubscribeFromWicketPush();
        setPushEnabled(false);
        pushModeRef.current = null;
        pushToast(res.message, 'info', 3500);
      } else {
        const res = await subscribeToWicketPush(activeMatchId);
        if (res.ok) {
          setPushEnabled(true);
          pushModeRef.current = res.mode || 'webpush';
          pushToast(res.message, 'info', 4000);
        } else {
          setPushEnabled(false);
          pushModeRef.current = null;
          pushToast(res.message, 'warning', 4500);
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
      pushToast(`Locked ${bucket} runs for Inn ${innings}, Over ${over}.`, 'info', 3000);
      return res;
    },
    [activeMatchId, pushToast]
  );

  const handleAsk = useCallback(
    async (question) => askMatch(activeMatchId, question),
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
          pushToast('Match reset.', 'info', 2800);
          await loadMatchData(activeMatchId, { silent: true });
        } else if (payload?.action === 'pause') {
          setMatch((prev) => (prev ? { ...prev, simulatorPaused: true } : prev));
          pushToast('Auto-simulator paused.', 'warning', 2500);
        } else if (payload?.action === 'resume') {
          setMatch((prev) => (prev ? { ...prev, simulatorPaused: false } : prev));
          pushToast('Auto-simulator resumed.', 'info', 2500);
        } else if (
          (payload?.action === 'ball' || payload?.action === 'step') &&
          !res?.ball &&
          res?.skipped
        ) {
          pushToast('Match is completed — reset match to continue.', 'info', 3000);
        } else if (res?.match) {
          setMatch(res.match);
        }
      } catch (err) {
        pushToast(err?.message || 'Action failed.', 'error', 4000);
      } finally {
        setAdminBusy(false);
      }
    },
    [activeMatchId, adminBusy, loadMatchData, pushToast]
  );

  const handleSelectMatch = useCallback(
    (nextId) => {
      if (!nextId || nextId === activeMatchId) return;
      setActiveMatchId(nextId);
      saveLastMatchId(nextId);
      const url = new URL(window.location.href);
      url.searchParams.set('match', nextId);
      window.history.replaceState({}, '', url.toString());
    },
    [activeMatchId]
  );

  const handleManualRefresh = useCallback(() => {
    loadMatchData(activeMatchId, { silent: true });
    wsClientRef.current?.reconnectNow();
    pushToast('Refreshing live feed…', 'info', 1800);
  }, [activeMatchId, loadMatchData, pushToast]);

  const handleShareScore = useCallback(
    async (text) => {
      if (!navigator?.clipboard?.writeText) {
        pushToast('Could not copy automatically — select the score text to share.', 'warning', 3200);
        return;
      }
      try {
        await navigator.clipboard.writeText(text);
        pushToast('Live score copied to clipboard!', 'info', 2500);
      } catch {
        pushToast('Could not copy automatically — select the score text to share.', 'warning', 3200);
      }
    },
    [pushToast]
  );

  // Dynamic Cricbuzz-style live browser tab title
  useEffect(() => {
    const defaultTitle = 'Krikbuzz — Live Cricket Match Centre';
    if (!match) {
      document.title = defaultTitle;
      return;
    }
    if (match.status === 'completed' && match.winner && match.winner !== 'TIE') {
      document.title = `${match.winner} won! · Krikbuzz Live`;
      return;
    }
    const runs = scorecard?.runs ?? snapshot?.runs;
    const wickets = scorecard?.wickets ?? snapshot?.wickets;
    const overs = scorecard?.overs ?? snapshot?.overs;
    const batTeam = scorecard?.battingTeam ?? snapshot?.battingTeam;
    if (batTeam && runs !== undefined && wickets !== undefined) {
      const code = typeof batTeam === 'object' ? batTeam.code : batTeam;
      document.title = `${code} ${runs}/${wickets}${overs ? ` (${overs})` : ''} · Krikbuzz Live`;
      return;
    }
    document.title = `${match.shortTitle || match.title} · Krikbuzz Live`;
  }, [match, scorecard, snapshot]);

  const handleCreateMatch = useCallback(
    async (payload) => {
      const res = await createMatch(payload);
      const created = res?.match;
      const newId = created?.id || created?.matchId;
      const listRes = await fetchMatches().catch(() => null);
      if (Array.isArray(listRes?.matches)) {
        setMatches(listRes.matches);
      } else if (created) {
        setMatches((prev) => [...prev, created]);
      }
      setCreateMatchOpen(false);
      if (newId) {
        setActiveMatchId(newId);
        saveLastMatchId(newId);
        const url = new URL(window.location.href);
        url.searchParams.set('match', newId);
        window.history.replaceState({}, '', url.toString());
      }
      pushToast(`Created live match: ${created?.shortTitle || payload.shortTitle}`, 'info', 3500);
      return res;
    },
    [pushToast]
  );

  const userStats = useMemo(() => {
    if (!user?.id || !Array.isArray(leaderboard)) return null;
    const entry = leaderboard.find(
      (row) => String(row?.userId || row?.id) === String(user.id)
    );
    return entry || {
      rank: null,
      points: 0,
      exactHits: 0,
      adjacentHits: 0,
      totalPredictions: 0,
      scoredPredictions: 0
    };
  }, [user, leaderboard]);

  const lastBall = useMemo(() => {
    if (balls.length === 0) return null;
    const candidate = balls[0];
    if (
      match?.currentCycle &&
      candidate?.cycle &&
      Number(candidate.cycle) !== Number(match.currentCycle)
    ) {
      return null;
    }
    return candidate;
  }, [balls, match?.currentCycle]);

  return (
    <div className="min-h-dvh flex flex-col bg-[#F5F7FA] dark:bg-[#111111] text-[#0F172A] dark:text-[#F5F5F5]">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-lg kb-btn-primary focus:px-4 focus:py-2 focus:text-sm focus:font-semibold"
      >
        Skip to live scoreboard
      </a>

      {/* Single Authoritative 56px Top Bar */}
      <Header
        matches={matches}
        activeMatchId={activeMatchId}
        onSelectMatch={handleSelectMatch}
        wsStatus={wsStatus}
        lastSeq={lastSeq}
        replayCount={replayCount}
        isOffline={isOffline}
        user={user}
        userStats={userStats}
        onOpenAuth={handleOpenAuth}
        onLogout={handleLogout}
        onOpenCreateMatch={() => setCreateMatchOpen(true)}
        pushEnabled={pushEnabled}
        pushBusy={pushBusy}
        onTogglePush={handleTogglePush}
        soundEnabled={soundEnabled}
        onToggleSound={handleToggleSound}
        onRefresh={handleManualRefresh}
        theme={theme}
        onToggleTheme={handleToggleTheme}
      />

      {/* Offline PWA Banner */}
      {isOffline && (
        <div
          role="alert"
          className="border-b border-[#F5D08A] dark:border-[#3A3A3A] bg-[#FEF3C7] dark:bg-[#1F1F1F] text-[#92400E] dark:text-[#E9C46A]"
        >
          <div className="w-full px-4 sm:px-6 lg:px-8 py-2 flex items-center justify-between gap-3 text-xs sm:text-[13px]">
            <div className="flex items-center gap-2 min-w-0">
              <WifiOff className="h-4 w-4 shrink-0" />
              <span className="truncate">
                <strong>Offline mode</strong> — showing last saved scorecard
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
              className="shrink-0 rounded-md border border-[#E5B869] dark:border-[#444444] bg-white/80 dark:bg-transparent px-2.5 py-1 text-xs font-medium hover:bg-white dark:hover:bg-white/5 transition-colors"
            >
              Retry
            </button>
          </div>
        </div>
      )}

      {/* Admin Controls Strip */}
      <AdminBar
        user={user}
        match={match}
        busy={adminBusy}
        onSimulate={handleSimulate}
        onOpenCreateMatch={() => setCreateMatchOpen(true)}
      />

      {/* Main 3-column layout on desktop */}
      <main
        id="main-content"
        className="flex-1 w-full px-4 sm:px-6 lg:px-8 py-5 lg:py-6 pb-12"
      >
        {/* Explicit Error State */}
        {matchError && !match && !scorecard && (
          <div
            role="alert"
            className="mb-5 kb-panel p-6 text-center"
          >
            <AlertTriangle className="h-6 w-6 text-[#DC2626] dark:text-[#F87171] mx-auto mb-2" />
            <h2 className="text-base font-bold text-[#0F172A] dark:text-[#F5F5F5]">
              Could not load match
            </h2>
            <p className="mt-1 text-sm kb-secondary max-w-md mx-auto">
              {matchError}
            </p>
            <button
              type="button"
              onClick={() => loadMatchData(activeMatchId)}
              className="mt-4 inline-flex items-center gap-2 rounded-lg kb-btn-primary px-4 py-2 text-sm font-semibold"
            >
              <RefreshCw className="h-4 w-4" />
              Try again
            </button>
          </div>
        )}

        <div className="flex flex-col lg:flex-row items-start gap-6">
          {/* LEFT WORKSPACE SIDEBAR (Desktop only) */}
          <div className="hidden lg:block w-[232px] xl:w-[248px] shrink-0 sticky top-[80px]">
            <SidebarNav
              matches={matches}
              activeMatchId={activeMatchId}
              onSelectMatch={handleSelectMatch}
              activeTab={desktopLeftTab}
              onSelectTab={setDesktopLeftTab}
              snapshot={snapshot}
              scorecard={scorecard}
              match={match}
              balls={balls}
              wsStatus={wsStatus}
              lastSeq={lastSeq}
              lastLatencyMs={lastLatencyMs}
              replayCount={replayCount}
              disconnectCountdown={disconnectCountdown}
              onSimulateDisconnect={handleSimulateDisconnect}
            />
          </div>

          {/* CENTER MATCH STAGE */}
          <div className="flex-1 min-w-0 w-full flex flex-col gap-5">
            <Scoreboard
              match={match}
              scorecard={scorecard}
              snapshot={snapshot}
              balls={balls}
              lastBall={lastBall}
              loading={loadingMatch}
              onRefresh={handleManualRefresh}
              onShareScore={handleShareScore}
            />

            {/* Mobile Scrollable Tab Strip (right below Scoreboard) */}
            <nav
              role="tablist"
              aria-label="Match sections"
              className="lg:hidden flex items-center gap-1 overflow-x-auto no-scrollbar border-b kb-divider -mx-1 px-1"
            >
              {MOBILE_ALL_TABS.map(({ id, label }) => {
                const active = mobileTab === id;
                return (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setMobileTab(id)}
                    className={`relative px-3.5 py-2.5 text-[13px] font-semibold whitespace-nowrap transition-colors ${
                      active
                        ? 'text-[#0052CC] dark:text-[#F5F5F5]'
                        : 'text-[#64748B] dark:text-[#9E9E9E] hover:text-[#0F172A] dark:hover:text-[#FFFFFF]'
                    }`}
                  >
                    {label}
                    {active && (
                      <span
                        aria-hidden="true"
                        className="absolute inset-x-2 bottom-0 h-[2px] bg-[#0052CC] dark:bg-[#F5F5F5]"
                      />
                    )}
                  </button>
                );
              })}
            </nav>

            {/* Collapsible Innings Summary Strip */}
            {inningsSummaries.length > 0 && (
              <div
                className={`${mobileTab === 'live' || mobileTab === 'scorecard' ? 'block' : 'hidden'} ${
                  desktopLeftTab === 'live' || desktopLeftTab === 'scorecard' ? 'lg:block' : 'lg:hidden'
                }`}
              >
                <InningsSummaryCard summaries={inningsSummaries} matchStatus={match?.status} />
              </div>
            )}

            {/* Commentary Feed */}
            <div
              className={`${mobileTab === 'live' ? 'block' : 'hidden'} ${
                desktopLeftTab === 'live' ? 'lg:block' : 'lg:hidden'
              }`}
            >
              <BallFeed
                balls={balls}
                match={match}
                filter={ballFilter}
                onFilterChange={setBallFilter}
                loading={loadingMatch && balls.length === 0}
              />
            </div>

            {/* Full Scorecard Table */}
            <div
              className={`${mobileTab === 'scorecard' ? 'block' : 'hidden'} ${
                desktopLeftTab === 'scorecard' ? 'lg:block' : 'lg:hidden'
              }`}
            >
              <ScorecardTab
                match={match}
                scorecard={scorecard}
                loading={loadingMatch}
                isOffline={isOffline}
                lastSyncedAt={lastSyncedAt}
              />
            </div>

            {/* Match Graphs */}
            <div
              className={`${mobileTab === 'graphs' ? 'block' : 'hidden'} ${
                desktopLeftTab === 'graphs' ? 'lg:block' : 'lg:hidden'
              }`}
            >
              <MatchGraphs balls={balls} match={match} scorecard={scorecard} />
            </div>

            {/* Squads & Match Info */}
            <div
              className={`${mobileTab === 'squads' ? 'block' : 'hidden'} ${
                desktopLeftTab === 'squads' ? 'lg:block' : 'lg:hidden'
              }`}
            >
              <SquadsTab match={match} />
            </div>
          </div>

          {/* RIGHT STICKY ENGAGEMENT RAIL */}
          <aside className="w-full lg:w-[344px] xl:w-[376px] shrink-0 lg:sticky lg:top-[80px] flex flex-col gap-4 min-w-0">
            {/* Clean Segmented Rail Switcher (Desktop only) */}
            <div
              role="tablist"
              aria-label="Fan features"
              className="hidden lg:grid grid-cols-3 p-1 rounded-xl bg-[#E9EDF3] dark:bg-[#1A1A1A] border border-[#E2E8F0] dark:border-[#2E2E2E]"
            >
              {DESKTOP_RAIL_TABS.map(({ id, label }) => {
                const active = desktopRightTab === id;
                return (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setDesktopRightTab(id)}
                    className={`py-2 rounded-lg text-xs font-semibold transition-all ${
                      active
                        ? 'bg-white dark:bg-[#2A2A2A] text-[#0F172A] dark:text-[#F5F5F5] shadow-[0_1px_2px_rgba(15,23,42,0.08)] dark:shadow-none'
                        : 'text-[#64748B] dark:text-[#9E9E9E] hover:text-[#0F172A] dark:hover:text-[#FFFFFF]'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>

            {/* Predictions + Leaderboard */}
            <div
              className={`${mobileTab === 'predict' ? 'block' : 'hidden'} ${
                desktopRightTab === 'predict' ? 'lg:block' : 'lg:hidden'
              }`}
            >
              <PredictionsPanel
                match={match}
                matchId={activeMatchId}
                nextPredictableOver={nextPredictableOver}
                myPredictions={myPredictions}
                leaderboard={leaderboard}
                user={user}
                onOpenAuth={handleOpenAuth}
                onDemoLogin={handleDemoLogin}
                onSubmitPrediction={handleSubmitPrediction}
                leaderboardLoading={loadingLeaderboard}
              />
            </div>

            {/* Fan Chat */}
            <div
              className={`${mobileTab === 'chat' ? 'block' : 'hidden'} ${
                desktopRightTab === 'chat' ? 'lg:block' : 'lg:hidden'
              }`}
            >
              <FanChat
                messages={chatMessages}
                user={user}
                onOpenAuth={handleOpenAuth}
                onDemoLogin={handleDemoLogin}
                onSendMessage={handleSendChat}
                loading={loadingChat}
                connectionStatus={wsStatus}
              />
            </div>

            {/* Ask the Match */}
            <div
              className={`${mobileTab === 'ask' ? 'block' : 'hidden'} ${
                desktopRightTab === 'ask' ? 'lg:block' : 'lg:hidden'
              }`}
            >
              <AskMatch
                matchId={activeMatchId}
                onAsk={handleAsk}
                matchStatus={match?.status}
              />
            </div>
          </aside>
        </div>
      </main>

      {/* Footer */}
      <footer className="border-t kb-divider bg-white dark:bg-[#111111] py-4 px-6 text-center text-xs kb-muted">
        Krikbuzz Live · Independent demo cricket simulator (not affiliated with Cricbuzz or ESPNcricinfo)
      </footer>

      <AuthModal
        isOpen={authModalOpen}
        initialMode={authModalMode}
        onClose={() => setAuthModalOpen(false)}
        onLogin={handleLogin}
        onSignup={handleSignup}
        onDemoLogin={handleDemoLogin}
      />

      <CreateMatchModal
        isOpen={createMatchOpen}
        onClose={() => setCreateMatchOpen(false)}
        onCreate={handleCreateMatch}
      />

      <ToastStack toasts={toasts} onDismiss={dismissToast} />

      <CelebrationOverlay
        active={match?.status === 'completed' && Boolean(match?.winner && match.winner !== 'TIE')}
        triggerKey={
          match?.status === 'completed'
            ? `${activeMatchId}-${match?.currentCycle || 1}-${match?.winner}`
            : null
        }
        teamCode={match?.winner}
      />
    </div>
  );
}

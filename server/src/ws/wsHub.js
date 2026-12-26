import { WebSocket, WebSocketServer } from 'ws';
import { env } from '../config/env.js';
import { Ball, ChatMessage, InningsSummary, Match } from '../db/models.js';
import { buildCompactScorecard } from '../services/ballSimulator.js';
import { computeMatchSnapshot } from '../services/cricketEngine.js';
import { getLeaderboard } from '../services/predictionService.js';
import { subscribeMatchEvents } from '../services/pubsub.js';

const MAX_NON_BALL_BUFFER = 500;
const MAX_LIVE_BALL_BUFFER = 1000;
const REPLAY_BATCH_SIZE = 500;
const MAX_REPLAY_BATCHES = 20;
const SNAPSHOT_CACHE_TTL_MS = 1000;
const MATCH_CACHE_TTL_MS = 5000;

/** @type {Map<string, Set<object>>} */
const rooms = new Map();
/** @type {Map<string, { expiresAt: number, lastSeq: number, serialized: string }>} */
const snapshotCache = new Map();
/** @type {Map<string, Promise<{ lastSeq: number, serialized: string } | null>>} */
const snapshotInFlight = new Map();
/** @type {Map<string, number>} */
const matchCacheEpoch = new Map();
/** @type {Map<string, { expiresAt: number, match: object }>} */
const matchLookupCache = new Map();

function invalidateMatchCache(matchId) {
  matchCacheEpoch.set(matchId, (matchCacheEpoch.get(matchId) || 0) + 1);
  snapshotCache.delete(matchId);
  snapshotInFlight.delete(matchId);
}

let wss = null;
let attachedServer = null;
let upgradeListener = null;
let heartbeatTimer = null;
let pubsubSubscribed = false;
let pubsubUnsubscribe = null;

function serializeBall(doc) {
  if (!doc) return null;
  const { _id, __v, ...rest } = doc;
  return rest;
}

function serializeChat(doc) {
  return {
    id: String(doc._id || doc.id),
    matchId: doc.matchId,
    userId: String(doc.userId),
    userName: doc.userName,
    text: doc.text,
    moderationProvider: doc.moderationProvider || 'deterministic',
    createdAt: doc.createdAt
  };
}

function serializeSummary(doc) {
  const { _id, __v, ...rest } = doc;
  return {
    ...rest,
    id: String(_id || doc.id)
  };
}

function safeSend(client, payloadStr) {
  if (client.closed || client.ws.readyState !== WebSocket.OPEN) {
    return false;
  }
  if (client.ws.bufferedAmount > env.wsMaxBufferedBytes) {
    cleanupClient(client);
    try {
      client.ws.close(1013, 'Slow consumer');
    } catch {
      // ignore
    }
    return false;
  }
  try {
    client.ws.send(payloadStr);
    return true;
  } catch {
    cleanupClient(client);
    return false;
  }
}

function addClientToRoom(client) {
  let room = rooms.get(client.matchId);
  if (!room) {
    room = new Set();
    rooms.set(client.matchId, room);
  }
  room.add(client);
}

function cleanupClient(client) {
  if (client.closed) return;
  client.closed = true;
  client.liveBuffer = [];
  client.nonBallBuffer = [];

  const room = rooms.get(client.matchId);
  if (room) {
    room.delete(client);
    if (room.size === 0) {
      rooms.delete(client.matchId);
    }
  }
}

function drainBuffersAndGoLive(client) {
  if (client.closed || client.ws.readyState !== WebSocket.OPEN) {
    return;
  }

  // Synchronous drain + mode flip guarantees zero gap and zero duplicate balls
  client.liveBuffer.sort((a, b) => a.seq - b.seq);
  for (const item of client.liveBuffer) {
    if (client.closed || client.ws.readyState !== WebSocket.OPEN) break;
    if (item.seq > client.highestSentSeq) {
      if (safeSend(client, item.serialized)) {
        client.highestSentSeq = item.seq;
      }
    }
  }
  client.liveBuffer = [];
  client.mode = 'live';

  const queuedEvents = client.nonBallBuffer;
  client.nonBallBuffer = [];
  for (const item of queuedEvents) {
    if (client.closed || client.ws.readyState !== WebSocket.OPEN) break;
    safeSend(client, item.serialized);
  }
}

async function replayMissedBalls(client, since) {
  let cursor = since;
  let replayedCount = 0;
  let batches = 0;
  let truncated = false;
  let earliestAvailableSeq = null;

  while (batches < MAX_REPLAY_BATCHES) {
    if (client.closed || client.ws.readyState !== WebSocket.OPEN) {
      return;
    }

    const batch = await Ball.find({ matchId: client.matchId, seq: { $gt: cursor } })
      .sort({ seq: 1 })
      .limit(REPLAY_BATCH_SIZE)
      .lean();

    if (client.closed || client.ws.readyState !== WebSocket.OPEN) {
      return;
    }

    if (batches === 0 && since > 0 && batch.length > 0 && batch[0].seq > since + 1) {
      truncated = true;
      earliestAvailableSeq = batch[0].seq;
    }

    for (const doc of batch) {
      if (client.closed || client.ws.readyState !== WebSocket.OPEN) break;
      const clean = serializeBall(doc);
      if (!clean || clean.seq <= client.highestSentSeq) continue;

      const payload = {
        type: 'ball',
        ...clean,
        matchId: client.matchId,
        seq: clean.seq,
        replay: true
      };
      if (safeSend(client, JSON.stringify(payload))) {
        client.highestSentSeq = clean.seq;
        replayedCount += 1;
      }
    }

    if (batch.length > 0) {
      cursor = batch[batch.length - 1].seq;
    }
    batches += 1;

    if (batch.length < REPLAY_BATCH_SIZE) {
      break;
    }
    if (batches >= MAX_REPLAY_BATCHES) {
      truncated = true;
    }
  }

  if (client.closed || client.ws.readyState !== WebSocket.OPEN) {
    return;
  }

  const lastSeq = Math.max(since, client.highestSentSeq);

  safeSend(
    client,
    JSON.stringify({
      type: 'replay_complete',
      matchId: client.matchId,
      replayedCount,
      lastSeq,
      truncated,
      ...(earliestAvailableSeq !== null ? { earliestAvailableSeq } : {})
    })
  );

  drainBuffersAndGoLive(client);
}

function stripHeavyInningsFields(inn) {
  if (!inn) return null;
  const { overByOver, recentBalls, currentOverBalls, ...rest } = inn;
  return rest;
}

function serializeSnapshotForWs(snapshot) {
  if (!snapshot) return null;
  return {
    ...snapshot,
    innings1: stripHeavyInningsFields(snapshot.innings1),
    innings2: stripHeavyInningsFields(snapshot.innings2),
    current: snapshot.current
      ? {
          ...stripHeavyInningsFields(snapshot.current),
          currentOverBalls: (snapshot.current.currentOverBalls || []).map((b) => ({
            seq: b.seq,
            innings: b.innings,
            over: b.over,
            ballInOver: b.ballInOver,
            oversText: b.oversText,
            runsBat: b.runsBat,
            extras: b.extras,
            extraType: b.extraType,
            totalRuns: b.totalRuns,
            isWicket: b.isWicket,
            eventTag: b.eventTag,
            label: b.label
          }))
        }
      : null
  };
}

async function buildSerializedSnapshot(matchId) {
  const now = Date.now();
  const cached = snapshotCache.get(matchId);
  if (cached && cached.expiresAt > now) {
    return cached;
  }

  let pending = snapshotInFlight.get(matchId);
  if (!pending) {
    const startEpoch = matchCacheEpoch.get(matchId) || 0;
    pending = (async () => {
      const freshMatch = await Match.findOne({ matchId }).lean();
      if (!freshMatch) return null;

      const [cycleBalls, summaryDocs, recentChatDocs, leaderboard, latestBall] = await Promise.all([
        Ball.find({ matchId, cycle: freshMatch.currentCycle }).sort({ seq: 1 }).lean(),
        InningsSummary.find({ matchId, cycle: freshMatch.currentCycle }).sort({ innings: 1 }).lean(),
        ChatMessage.find({ matchId }).sort({ createdAt: -1, _id: -1 }).limit(50).lean(),
        getLeaderboard(matchId),
        Ball.findOne({ matchId }).sort({ seq: -1 }).select('seq').lean()
      ]);

      const inningsSummaries = summaryDocs.map(serializeSummary);
      const snapshot = computeMatchSnapshot(freshMatch, cycleBalls, inningsSummaries);
      const scorecard = buildCompactScorecard(snapshot);
      const recentBalls = cycleBalls.slice(-30).map(serializeBall);
      const recentChat = recentChatDocs.reverse().map(serializeChat);

      const highestCycleSeq = cycleBalls.length ? cycleBalls[cycleBalls.length - 1].seq : 0;
      const lastSeq = cycleBalls.length ? highestCycleSeq : (latestBall?.seq ?? 0);

      const entry = {
        expiresAt: Date.now() + SNAPSHOT_CACHE_TTL_MS,
        lastSeq,
        serialized: JSON.stringify({
          type: 'snapshot',
          matchId,
          lastSeq,
          scorecard,
          snapshot: serializeSnapshotForWs(snapshot),
          recentBalls,
          recentChat,
          leaderboard: Array.isArray(leaderboard) ? leaderboard : [],
          inningsSummaries
        })
      };
      if ((matchCacheEpoch.get(matchId) || 0) === startEpoch) {
        snapshotCache.set(matchId, entry);
      }
      return entry;
    })().finally(() => {
      if (snapshotInFlight.get(matchId) === pending) {
        snapshotInFlight.delete(matchId);
      }
    });
    snapshotInFlight.set(matchId, pending);
  }

  return pending;
}

async function sendInitialSnapshot(client) {
  const entry = await buildSerializedSnapshot(client.matchId);
  if (!entry || client.closed || client.ws.readyState !== WebSocket.OPEN) {
    return;
  }

  client.highestSentSeq = entry.lastSeq;
  safeSend(client, entry.serialized);
  drainBuffersAndGoLive(client);
}

function handlePubSubEvent(arg1, arg2) {
  const isTwoArg = typeof arg1 === 'string' && arg2 && typeof arg2 === 'object';
  const event = isTwoArg ? arg2 : arg1;
  if (!event || typeof event !== 'object') return;

  const matchId = String((isTwoArg ? arg1 : event.matchId) || '').trim().toLowerCase();
  if (!matchId) return;

  // Keep coalesced initial snapshots fresh on every match mutation
  invalidateMatchCache(matchId);

  const room = rooms.get(matchId);
  if (!room || room.size === 0) return;

  const normalizedEvent = event.matchId ? event : { ...event, matchId };
  // Pre-serialize ONCE per broadcast across all sockets in the room
  const serialized = JSON.stringify(normalizedEvent);
  const ballSeq =
    normalizedEvent.type === 'ball'
      ? Number.isInteger(normalizedEvent.seq)
        ? normalizedEvent.seq
        : Number.isInteger(normalizedEvent.ball?.seq)
          ? normalizedEvent.ball.seq
          : null
      : null;
  const isBall = ballSeq !== null;

  for (const client of room) {
    if (client.closed || client.ws.readyState !== WebSocket.OPEN) continue;

    if (client.mode === 'replaying') {
      if (isBall) {
        if (client.liveBuffer.length < MAX_LIVE_BALL_BUFFER) {
          client.liveBuffer.push({ seq: ballSeq, serialized });
        }
      } else if (client.nonBallBuffer.length < MAX_NON_BALL_BUFFER) {
        client.nonBallBuffer.push({ serialized });
      }
      continue;
    }

    // Live mode
    if (isBall) {
      if (ballSeq <= client.highestSentSeq) continue;
      if (safeSend(client, serialized)) {
        client.highestSentSeq = ballSeq;
      }
    } else {
      safeSend(client, serialized);
    }
  }
}

async function handleClientMessage(client, rawData) {
  let msg;
  try {
    const text = typeof rawData === 'string' ? rawData : rawData.toString('utf8');
    msg = JSON.parse(text);
  } catch {
    return;
  }

  if (!msg || typeof msg !== 'object') return;

  if (msg.type === 'ping') {
    safeSend(client, JSON.stringify({ type: 'pong', ts: Date.now() }));
    return;
  }

  if (msg.type === 'resync') {
    const since = msg.since;
    if (!Number.isInteger(since) || since < 0) {
      safeSend(
        client,
        JSON.stringify({ type: 'error', error: 'resync requires a non-negative integer "since"' })
      );
      return;
    }
    if (client.resyncInFlight || client.mode === 'replaying' || client.closed) {
      return;
    }

    client.resyncInFlight = true;
    client.mode = 'replaying';
    client.liveBuffer = [];
    client.nonBallBuffer = [];
    client.highestSentSeq = since;

    try {
      await replayMissedBalls(client, since);
    } catch (err) {
      console.error(`[ws] resync failed for ${client.matchId}:`, err?.message);
      if (!client.closed && client.ws.readyState === WebSocket.OPEN) {
        drainBuffersAndGoLive(client);
      }
    } finally {
      client.resyncInFlight = false;
    }
  }
}

async function handleConnection(ws, _req, url) {
  const matchId = (url.searchParams.get('matchId') || '').trim().toLowerCase();
  if (!matchId) {
    ws.close(1008, 'Missing matchId');
    return;
  }

  const sinceRaw = url.searchParams.get('since');
  let hasSince = false;
  let since = null;
  if (sinceRaw !== null && sinceRaw !== '') {
    if (!/^\d+$/.test(sinceRaw)) {
      ws.close(1008, 'Invalid since parameter');
      return;
    }
    since = Number.parseInt(sinceRaw, 10);
    if (!Number.isSafeInteger(since) || since < 0) {
      ws.close(1008, 'Invalid since parameter');
      return;
    }
    hasSince = true;
  }

  let match;
  try {
    const cachedMatch = matchLookupCache.get(matchId);
    if (cachedMatch && cachedMatch.expiresAt > Date.now()) {
      match = cachedMatch.match;
    } else {
      match = await Match.findOne({ matchId }).select('matchId currentCycle lastSeq').lean();
      if (match) {
        matchLookupCache.set(matchId, { expiresAt: Date.now() + MATCH_CACHE_TTL_MS, match });
      }
    }
  } catch (err) {
    console.error(`[ws] Match lookup failed for ${matchId}:`, err?.message);
    if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
      ws.close(1011, 'Database error');
    }
    return;
  }

  if (!match) {
    if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
      ws.close(1008, 'Unknown matchId');
    }
    return;
  }

  if (ws.readyState !== WebSocket.OPEN) {
    return;
  }

  // Step 1: Register client in room in 'replaying' mode synchronously BEFORE any async replay query
  const client = {
    ws,
    matchId,
    mode: 'replaying',
    liveBuffer: [],
    nonBallBuffer: [],
    highestSentSeq: hasSince ? since : -1,
    isAlive: true,
    closed: false,
    resyncInFlight: false
  };

  addClientToRoom(client);

  ws.on('pong', () => {
    client.isAlive = true;
  });

  ws.on('message', (data) => {
    void handleClientMessage(client, data);
  });

  ws.on('close', () => {
    cleanupClient(client);
  });

  ws.on('error', () => {
    cleanupClient(client);
  });

  try {
    if (hasSince) {
      await replayMissedBalls(client, since);
    } else {
      await sendInitialSnapshot(client);
    }
  } catch (err) {
    console.error(`[ws] Initial sync failed for ${matchId}:`, err?.message);
    if (!client.closed && ws.readyState === WebSocket.OPEN) {
      ws.close(1011, 'Sync failed');
    }
    cleanupClient(client);
  }
}

export function attachWsHub(httpServer) {
  if (wss) {
    return wss;
  }

  wss = new WebSocketServer({
    noServer: true,
    maxPayload: 64 * 1024
  });

  attachedServer = httpServer;

  wss.on('connection', (ws, req, url) => {
    void handleConnection(ws, req, url);
  });

  wss.on('error', (err) => {
    console.error('[ws] WebSocketServer error:', err?.message);
  });

  upgradeListener = (req, socket, head) => {
    socket.on('error', () => {
      // Ignore abruptly aborted client sockets during HTTP->WS upgrade
    });

    let url;
    try {
      url = new URL(req.url || '/', 'http://localhost');
    } catch {
      socket.destroy();
      return;
    }

    if (url.pathname !== '/ws') {
      socket.destroy();
      return;
    }

    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit('connection', ws, req, url);
    });
  };

  httpServer.on('upgrade', upgradeListener);

  if (!pubsubSubscribed) {
    const maybeUnsub = subscribeMatchEvents(handlePubSubEvent);
    pubsubUnsubscribe = typeof maybeUnsub === 'function' ? maybeUnsub : null;
    pubsubSubscribed = true;
  }

  heartbeatTimer = setInterval(() => {
    for (const room of rooms.values()) {
      for (const client of Array.from(room)) {
        if (client.closed || client.ws.readyState !== WebSocket.OPEN) {
          cleanupClient(client);
          continue;
        }
        if (!client.isAlive) {
          cleanupClient(client);
          try {
            client.ws.terminate();
          } catch {
            // ignore
          }
          continue;
        }
        client.isAlive = false;
        try {
          client.ws.ping();
        } catch {
          cleanupClient(client);
        }
      }
    }
  }, env.wsHeartbeatMs);

  if (typeof heartbeatTimer.unref === 'function') {
    heartbeatTimer.unref();
  }

  return wss;
}

export async function closeWsHub() {
  if (heartbeatTimer) {
    clearInterval(heartbeatTimer);
    heartbeatTimer = null;
  }

  if (attachedServer && upgradeListener) {
    attachedServer.off('upgrade', upgradeListener);
  }
  attachedServer = null;
  upgradeListener = null;

  if (pubsubUnsubscribe) {
    try {
      pubsubUnsubscribe();
    } catch {
      // ignore
    }
    pubsubUnsubscribe = null;
    pubsubSubscribed = false;
  }

  for (const room of rooms.values()) {
    for (const client of Array.from(room)) {
      cleanupClient(client);
      try {
        client.ws.close(1001, 'Server shutting down');
      } catch {
        try {
          client.ws.terminate();
        } catch {
          // ignore
        }
      }
    }
  }
  rooms.clear();
  snapshotCache.clear();
  snapshotInFlight.clear();
  matchCacheEpoch.clear();
  matchLookupCache.clear();

  if (wss) {
    const serverToClose = wss;
    wss = null;
    await new Promise((resolve) => {
      serverToClose.close(() => resolve());
    });
  }
}

export function getWsStats() {
  let totalClients = 0;
  const roomCounts = {};
  for (const [matchId, room] of rooms.entries()) {
    roomCounts[matchId] = room.size;
    totalClients += room.size;
  }
  return {
    totalClients,
    matches: rooms.size,
    rooms: roomCounts
  };
}

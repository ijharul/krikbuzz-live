#!/usr/bin/env node
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import Redis from 'ioredis';
import { MongoMemoryServer } from 'mongodb-memory-server';
import WebSocket from 'ws';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SERVER_DIR = path.resolve(__dirname, '../..');
const SERVER_ENTRY = path.join(SERVER_DIR, 'src', 'index.js');

const DEFAULT_REDIS_URL = 'redis://127.0.0.1:6379';
const JWT_SECRET = 'redis-test-secret-at-least-32-chars-long';
const CHAT_RATE_LIMIT_MAX = 5;
const CHAT_RATE_LIMIT_WINDOW_MS = 10000;
const APP1_PORT = 4101;
const APP2_PORT = 4102;
const APP1_ID = 'app-1';
const APP2_ID = 'app-2';
const REQUIRED_BALLS = 3;
const MATCH_ID = 'demo';

const HEALTH_TIMEOUT_MS = 20000;
const WS_CONNECT_TIMEOUT_MS = 10000;
const BALL_WAIT_TIMEOUT_MS = 25000;
const CHAT_WAIT_TIMEOUT_MS = 10000;
const MAX_CAPTURED_LOGS = 40;

const args = new Set(process.argv.slice(2));
const SKIP_IF_NO_REDIS = args.has('--skip-if-no-redis');

if (args.has('--help') || args.has('-h')) {
  console.log('Usage: node server/tests/integration/redis-two-instances.js [--skip-if-no-redis]');
  console.log('Env:   REDIS_URL (default: redis://127.0.0.1:6379)');
  process.exit(0);
}

function redactRedisUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.password) {
      parsed.password = '***';
    }
    return parsed.toString();
  } catch {
    return '<invalid-redis-url>';
  }
}

async function createRedisClient(redisUrl) {
  const client = new Redis(redisUrl, {
    lazyConnect: true,
    connectTimeout: 3000,
    maxRetriesPerRequest: 0,
    enableReadyCheck: true,
    retryStrategy: () => null
  });
  let lastError = null;
  // Prevent unhandled error event crashes during connection probes
  client.on('error', (err) => {
    lastError = err;
  });

  let timer;
  try {
    await Promise.race([
      (async () => {
        await client.connect();
        const pong = await client.ping();
        if (pong !== 'PONG') {
          throw new Error(`Unexpected Redis PING response: ${pong}`);
        }
      })(),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('Redis PING timed out after 3500ms')), 3500);
      })
    ]);
    return client;
  } catch (err) {
    client.disconnect();
    throw lastError || err;
  } finally {
    clearTimeout(timer);
  }
}

async function scanKeys(redis, pattern) {
  const keys = [];
  let cursor = '0';
  do {
    const [nextCursor, batch] = await redis.scan(cursor, 'MATCH', pattern, 'COUNT', 100);
    cursor = nextCursor;
    for (const key of batch) {
      keys.push(key);
    }
  } while (cursor !== '0');
  return keys;
}

async function closeRedis(client) {
  if (!client) return;
  try {
    if (client.status === 'ready' || client.status === 'connect') {
      await client.quit();
      return;
    }
  } catch {
    // Fall back to hard disconnect below
  }
  try {
    client.disconnect();
  } catch {
    // ignore
  }
}

function captureStreamLines(stream, buffer, prefix) {
  let remainder = '';
  stream.setEncoding('utf8');
  stream.on('data', (chunk) => {
    const lines = (remainder + chunk).split(/\r?\n/);
    remainder = lines.pop() ?? '';
    for (const line of lines) {
      if (!line) continue;
      buffer.push(`${prefix} ${line}`);
      if (buffer.length > MAX_CAPTURED_LOGS) {
        buffer.shift();
      }
    }
  });
  stream.on('end', () => {
    if (remainder) {
      buffer.push(`${prefix} ${remainder}`);
      if (buffer.length > MAX_CAPTURED_LOGS) {
        buffer.shift();
      }
      remainder = '';
    }
  });
}

function spawnServerInstance({ port, instanceId, enableSimulator, mongoUri, redisUrl }) {
  const logs = [];
  const child = spawn(process.execPath, [SERVER_ENTRY], {
    cwd: SERVER_DIR,
    env: {
      ...process.env,
      NODE_ENV: 'test',
      PORT: String(port),
      INSTANCE_ID: instanceId,
      ENABLE_SIMULATOR: String(enableSimulator),
      DEMO_BALL_INTERVAL_MS: '1000',
      REDIS_URL: redisUrl,
      MONGODB_URI: mongoUri,
      USE_IN_MEMORY_MONGO: 'false',
      JWT_SECRET,
      CHAT_RATE_LIMIT_MAX: String(CHAT_RATE_LIMIT_MAX),
      CHAT_RATE_LIMIT_WINDOW_MS: String(CHAT_RATE_LIMIT_WINDOW_MS),
      LLM_PROVIDER: 'fallback'
    },
    stdio: ['ignore', 'pipe', 'pipe']
  });

  captureStreamLines(child.stdout, logs, `[${instanceId}:out]`);
  captureStreamLines(child.stderr, logs, `[${instanceId}:err]`);

  return { child, logs, instanceId, port };
}

function formatChildLogs(proc) {
  if (!proc?.logs?.length) return '(no output captured)';
  return proc.logs.join('\n');
}

async function stopChild(proc) {
  const child = proc?.child;
  if (!child || child.exitCode !== null || child.signalCode !== null) {
    return;
  }

  await new Promise((resolve) => {
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      clearTimeout(killTimer);
      clearTimeout(forceResolveTimer);
      resolve();
    };

    child.once('exit', done);

    const killTimer = setTimeout(() => {
      try {
        child.kill('SIGKILL');
      } catch {
        // ignore
      }
    }, 3000);
    if (typeof killTimer.unref === 'function') killTimer.unref();

    const forceResolveTimer = setTimeout(done, 5000);
    if (typeof forceResolveTimer.unref === 'function') forceResolveTimer.unref();

    try {
      child.kill('SIGTERM');
    } catch {
      done();
    }
  });
}

async function waitForHealth(proc, expectedInstanceId, expectedSimulatorEnabled, timeoutMs = HEALTH_TIMEOUT_MS) {
  const url = `http://127.0.0.1:${proc.port}/api/health`;
  const deadline = Date.now() + timeoutMs;
  let lastError = 'no response yet';

  while (Date.now() < deadline) {
    if (proc.child.exitCode !== null || proc.child.signalCode !== null) {
      throw new Error(
        `${proc.instanceId} exited prematurely (code=${proc.child.exitCode}, signal=${proc.child.signalCode}).\n${formatChildLogs(proc)}`
      );
    }

    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(2000) });
      const text = await res.text();
      if (res.status === 200) {
        const body = JSON.parse(text);
        assert.equal(body.status, 'ok', `${proc.instanceId} health status must be "ok", got "${body.status}"`);
        assert.equal(body.db, 'connected', `${proc.instanceId} db must be "connected", got "${body.db}"`);
        assert.equal(body.redis, 'connected', `${proc.instanceId} redis must be "connected", got "${body.redis}"`);
        assert.equal(body.pubsubMode, 'redis', `${proc.instanceId} pubsubMode must be "redis", got "${body.pubsubMode}"`);
        assert.equal(
          body.instanceId,
          expectedInstanceId,
          `${proc.instanceId} instanceId must be "${expectedInstanceId}", got "${body.instanceId}"`
        );
        assert.equal(
          body.simulator?.enabled,
          expectedSimulatorEnabled,
          `${proc.instanceId} simulator.enabled must be ${expectedSimulatorEnabled}, got ${body.simulator?.enabled}`
        );
        return body;
      }
      lastError = `HTTP ${res.status}: ${text}`;
    } catch (err) {
      // Surface assertion failures immediately once /api/health returns 200 with invalid fields
      if (err?.code === 'ERR_ASSERTION') {
        throw err;
      }
      lastError = err?.message || String(err);
    }

    await sleep(250);
  }

  throw new Error(
    `Timed out after ${timeoutMs}ms waiting for ${proc.instanceId} (${url}): ${lastError}\n${formatChildLogs(proc)}`
  );
}

function closeSocket(ws) {
  return new Promise((resolve) => {
    if (!ws || ws.readyState === WebSocket.CLOSED) return resolve();
    const timer = setTimeout(() => {
      try {
        ws.terminate();
      } catch {
        // ignore
      }
      resolve();
    }, 1000);
    if (typeof timer.unref === 'function') timer.unref();
    ws.once('close', () => {
      clearTimeout(timer);
      resolve();
    });
    try {
      ws.close();
    } catch {
      clearTimeout(timer);
      resolve();
    }
  });
}

function openTrackedWsClient(label, wsUrl, timeoutMs = WS_CONNECT_TIMEOUT_MS) {
  const ws = new WebSocket(wsUrl);
  const state = {
    label,
    ws,
    snapshotSeq: null,
    ballsBySeq: new Map(),
    receivedBallSeqs: [],
    duplicateBallSeqs: [],
    chatsById: new Map(),
    chatWaiters: [],
    ballListeners: new Set(),
    errors: []
  };

  const ready = new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`WS ${label} snapshot timeout after ${timeoutMs}ms (${wsUrl})`));
    }, timeoutMs);

    ws.on('message', (raw) => {
      let msg;
      try {
        msg = JSON.parse(raw.toString('utf8'));
      } catch {
        return;
      }

      if (msg.type === 'snapshot') {
        if (state.snapshotSeq === null) {
          state.snapshotSeq = Number.isInteger(msg.lastSeq) ? msg.lastSeq : 0;
          clearTimeout(timer);
          resolve(state);
        }
        return;
      }

      if (msg.type === 'ball' && Number.isInteger(msg.seq) && !msg.replay) {
        if (state.ballsBySeq.has(msg.seq)) {
          state.duplicateBallSeqs.push(msg.seq);
        } else {
          state.ballsBySeq.set(msg.seq, msg);
          state.receivedBallSeqs.push(msg.seq);
        }
        for (const fn of state.ballListeners) {
          fn(msg);
        }
        return;
      }

      if (msg.type === 'chat' && msg.message?.id) {
        state.chatsById.set(String(msg.message.id), msg);
        const remainingWaiters = [];
        for (const waiter of state.chatWaiters) {
          if (waiter.id === String(msg.message.id)) {
            waiter.resolve(msg);
          } else {
            remainingWaiters.push(waiter);
          }
        }
        state.chatWaiters = remainingWaiters;
      }
    });

    ws.once('error', (err) => {
      state.errors.push(err);
      if (state.snapshotSeq === null) {
        clearTimeout(timer);
        reject(new Error(`WS ${label} error: ${err.message}`));
      }
    });

    ws.once('close', (code, reason) => {
      if (state.snapshotSeq === null) {
        clearTimeout(timer);
        reject(new Error(`WS ${label} closed before snapshot (${code}): ${reason?.toString() || ''}`));
      }
    });
  });

  return { state, ready };
}

function waitForChatEvent(clientState, messageId, timeoutMs = CHAT_WAIT_TIMEOUT_MS) {
  const id = String(messageId);
  if (clientState.chatsById.has(id)) {
    return Promise.resolve(clientState.chatsById.get(id));
  }

  return new Promise((resolve, reject) => {
    const waiter = {
      id,
      resolve: (event) => {
        clearTimeout(timer);
        resolve(event);
      }
    };
    const timer = setTimeout(() => {
      clientState.chatWaiters = clientState.chatWaiters.filter((w) => w !== waiter);
      reject(
        new Error(
          `Timed out after ${timeoutMs}ms waiting for chat message ${id} on WS ${clientState.label}`
        )
      );
    }, timeoutMs);
    clientState.chatWaiters.push(waiter);
  });
}

async function waitForCommonLiveBalls(client1, client2, startAfterSeq, requiredCount, timeoutMs = BALL_WAIT_TIMEOUT_MS) {
  const getCommonSeqs = () =>
    client1.receivedBallSeqs
      .filter((seq) => seq > startAfterSeq && client2.ballsBySeq.has(seq))
      .sort((a, b) => a - b);

  if (getCommonSeqs().length >= requiredCount) {
    return getCommonSeqs();
  }

  await new Promise((resolve, reject) => {
    const check = () => {
      if (getCommonSeqs().length >= requiredCount) {
        cleanup();
        resolve();
      }
    };
    const timer = setTimeout(() => {
      cleanup();
      reject(
        new Error(
          `Timed out after ${timeoutMs}ms waiting for ${requiredCount} common live balls (> seq ${startAfterSeq}). ` +
            `app-1=[${client1.receivedBallSeqs.join(',')}], app-2=[${client2.receivedBallSeqs.join(',')}]`
        )
      );
    }, timeoutMs);

    const cleanup = () => {
      clearTimeout(timer);
      client1.ballListeners.delete(check);
      client2.ballListeners.delete(check);
    };

    client1.ballListeners.add(check);
    client2.ballListeners.add(check);
    check();
  });

  // Brief grace window to catch any spurious duplicate broadcast
  await sleep(150);
  return getCommonSeqs();
}

function assertMonotonicNoGaps(seqs, duplicateSeqs, label) {
  assert.equal(
    duplicateSeqs.length,
    0,
    `${label} received duplicate ball seq(s): [${duplicateSeqs.join(', ')}]`
  );
  for (let i = 1; i < seqs.length; i += 1) {
    assert.equal(
      seqs[i],
      seqs[i - 1] + 1,
      `${label} ball seq gap/order violation: [${seqs.join(', ')}] (expected ${seqs[i - 1] + 1}, got ${seqs[i]})`
    );
  }
}

async function postJson(url, body, token = null) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  const res = await fetch(url, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(5000)
  });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }
  return { status: res.status, headers: res.headers, json, text };
}

async function main() {
  const redisUrl = process.env.REDIS_URL || DEFAULT_REDIS_URL;
  const displayRedisUrl = redactRedisUrl(redisUrl);

  let redisClient = null;
  let mongod = null;
  let app1 = null;
  let app2 = null;
  let ws1 = null;
  let ws2 = null;
  let testUserId = null;
  let preExistingSignupKeys = new Set();
  let cleanedUp = false;

  const cleanup = async () => {
    if (cleanedUp) return;
    cleanedUp = true;

    await Promise.allSettled([closeSocket(ws1?.ws), closeSocket(ws2?.ws)]);
    await Promise.allSettled([stopChild(app1), stopChild(app2)]);

    if (redisClient) {
      try {
        const keysToDelete = [];
        if (testUserId) {
          keysToDelete.push(`krikbuzz:rl:chat:${testUserId}`);
        }
        const currentSignupKeys = await scanKeys(redisClient, 'krikbuzz:rl:auth:signup:ip:*');
        for (const key of currentSignupKeys) {
          if (!preExistingSignupKeys.has(key)) {
            keysToDelete.push(key);
          }
        }
        if (keysToDelete.length > 0) {
          await redisClient.del(...keysToDelete);
        }
      } catch {
        // Best-effort cleanup of test rate-limit keys
      }
      await closeRedis(redisClient);
    }

    if (mongod) {
      try {
        await mongod.stop();
      } catch {
        // ignore
      }
    }
  };

  const onSignal = (signal) => {
    console.error(`\n[redis-two-instances] Received ${signal}, cleaning up...`);
    void cleanup().finally(() => process.exit(1));
  };
  process.once('SIGINT', onSignal);
  process.once('SIGTERM', onSignal);

  try {
    // 1. Verify Redis connectivity first
    try {
      redisClient = await createRedisClient(redisUrl);
    } catch (err) {
      const msg =
        `Redis is unreachable at ${displayRedisUrl}: ${err?.message || err}\n` +
        'Start Redis (e.g. `docker run -p 6379:6379 redis:7-alpine`) or pass --skip-if-no-redis to skip.';
      if (SKIP_IF_NO_REDIS) {
        console.log(`[SKIP] ${msg}`);
        process.exitCode = 0;
        return;
      }
      console.error(`[FAIL] ${msg}`);
      process.exitCode = 1;
      return;
    }

    preExistingSignupKeys = new Set(await scanKeys(redisClient, 'krikbuzz:rl:auth:signup:ip:*'));

    // 2. Start shared MongoMemoryServer
    mongod = await MongoMemoryServer.create();
    const mongoUri = mongod.getUri();

    // 3. Spawn app-1 first so seedDatabase() finishes before app-2 connects (avoids seed user race)
    app1 = spawnServerInstance({
      port: APP1_PORT,
      instanceId: APP1_ID,
      enableSimulator: true,
      mongoUri,
      redisUrl
    });
    const health1 = await waitForHealth(app1, APP1_ID, true);

    app2 = spawnServerInstance({
      port: APP2_PORT,
      instanceId: APP2_ID,
      enableSimulator: false,
      mongoUri,
      redisUrl
    });
    const health2 = await waitForHealth(app2, APP2_ID, false);

    assert.notEqual(
      health1.instanceId,
      health2.instanceId,
      `Expected distinct instanceId values, both reported "${health1.instanceId}"`
    );

    // 4. Cross-instance WS ball fan-out test (app-1 simulator -> Redis Pub/Sub -> app-2 WS client)
    const conn1 = openTrackedWsClient(APP1_ID, `ws://127.0.0.1:${APP1_PORT}/ws?matchId=${MATCH_ID}`);
    const conn2 = openTrackedWsClient(APP2_ID, `ws://127.0.0.1:${APP2_PORT}/ws?matchId=${MATCH_ID}`);
    [ws1, ws2] = await Promise.all([conn1.ready, conn2.ready]);

    const startAfterSeq = Math.max(ws1.snapshotSeq, ws2.snapshotSeq);
    const commonSeqs = await waitForCommonLiveBalls(ws1, ws2, startAfterSeq, REQUIRED_BALLS);

    assert.ok(
      commonSeqs.length >= REQUIRED_BALLS,
      `Expected at least ${REQUIRED_BALLS} common live balls, got ${commonSeqs.length}`
    );
    assertMonotonicNoGaps(ws1.receivedBallSeqs, ws1.duplicateBallSeqs, APP1_ID);
    assertMonotonicNoGaps(ws2.receivedBallSeqs, ws2.duplicateBallSeqs, APP2_ID);

    const verifiedSeqs = commonSeqs.slice(0, REQUIRED_BALLS);
    for (const seq of verifiedSeqs) {
      const ball1 = ws1.ballsBySeq.get(seq);
      const ball2 = ws2.ballsBySeq.get(seq);
      assert.ok(ball1, `Missing ball seq=${seq} on ${APP1_ID}`);
      assert.ok(ball2, `Missing ball seq=${seq} on ${APP2_ID}`);
      assert.equal(
        ball1.instanceId,
        APP1_ID,
        `Ball seq=${seq} on ${APP1_ID} should originate from ${APP1_ID}, got ${ball1.instanceId}`
      );
      assert.equal(
        ball2.instanceId,
        APP1_ID,
        `Ball seq=${seq} on ${APP2_ID} should originate from ${APP1_ID}, got ${ball2.instanceId}`
      );
      assert.deepStrictEqual(
        ball2,
        ball1,
        `Ball seq=${seq} payload mismatch between ${APP1_ID} and ${APP2_ID}`
      );
    }

    // Also verify all extra common balls received during the grace window match strictly
    for (const seq of commonSeqs.slice(REQUIRED_BALLS)) {
      assert.deepStrictEqual(
        ws2.ballsBySeq.get(seq),
        ws1.ballsBySeq.get(seq),
        `Extra ball seq=${seq} payload mismatch between ${APP1_ID} and ${APP2_ID}`
      );
    }

    // 5. Cross-instance chat fan-out + distributed Redis rate limit test
    const uniqueSuffix = `${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
    const signupRes = await postJson(`http://127.0.0.1:${APP1_PORT}/api/auth/signup`, {
      email: `redis-verify-${uniqueSuffix}@krikbuzz.test`,
      password: 'TestPassword@123',
      name: 'Redis Verifier'
    });
    assert.equal(
      signupRes.status,
      201,
      `Signup on ${APP1_ID} expected HTTP 201, got ${signupRes.status}: ${signupRes.text}`
    );
    const token = signupRes.json?.token;
    testUserId = signupRes.json?.user?.id;
    assert.ok(token && testUserId, 'Signup response must include token and user.id');

    const rateLimitWindowStart = Date.now();
    const app1MessageIds = [];
    for (let i = 1; i <= 3; i += 1) {
      const res = await postJson(
        `http://127.0.0.1:${APP1_PORT}/api/matches/${MATCH_ID}/chat`,
        { text: `Cross-instance chat check from app-1 #${i}` },
        token
      );
      assert.equal(
        res.status,
        201,
        `Chat #${i} on ${APP1_ID} expected HTTP 201, got ${res.status}: ${res.text}`
      );
      assert.ok(res.json?.message?.id, `Chat #${i} on ${APP1_ID} missing message.id`);
      app1MessageIds.push(res.json.message.id);
    }

    const app2MessageIds = [];
    const app2Texts = [];
    for (let i = 1; i <= 2; i += 1) {
      const text = `Cross-instance chat check from app-2 #${i}`;
      const res = await postJson(
        `http://127.0.0.1:${APP2_PORT}/api/matches/${MATCH_ID}/chat`,
        { text },
        token
      );
      assert.equal(
        res.status,
        201,
        `Chat #${i} on ${APP2_ID} expected HTTP 201, got ${res.status}: ${res.text}`
      );
      assert.ok(res.json?.message?.id, `Chat #${i} on ${APP2_ID} missing message.id`);
      app2MessageIds.push(res.json.message.id);
      app2Texts.push(text);
    }

    // Post 6th message on app-1 inside the 10s rate limit window -> must return HTTP 429 + Retry-After
    const elapsedMs = Date.now() - rateLimitWindowStart;
    assert.ok(
      elapsedMs < CHAT_RATE_LIMIT_WINDOW_MS,
      `Elapsed time (${elapsedMs}ms) exceeded ${CHAT_RATE_LIMIT_WINDOW_MS}ms rate limit window before 6th POST`
    );

    const sixthRes = await postJson(
      `http://127.0.0.1:${APP1_PORT}/api/matches/${MATCH_ID}/chat`,
      { text: 'Sixth message that must hit distributed Redis 429' },
      token
    );
    assert.equal(
      sixthRes.status,
      429,
      `6th chat POST on ${APP1_ID} expected HTTP 429 (shared Redis limit across ${APP1_ID}+${APP2_ID}), got ${sixthRes.status}: ${sixthRes.text}`
    );
    const retryAfterHeader = sixthRes.headers.get('retry-after');
    assert.ok(retryAfterHeader, 'HTTP 429 response must include Retry-After header');
    const retryAfterSec = Number(retryAfterHeader);
    assert.ok(
      Number.isFinite(retryAfterSec) && retryAfterSec > 0,
      `Retry-After header must be a positive number, got "${retryAfterHeader}"`
    );

    // Confirm Redis sorted set holds exactly 5 entries for this user
    const rlKey = `krikbuzz:rl:chat:${testUserId}`;
    const rlCount = await redisClient.zcard(rlKey);
    const rlTtlMs = await redisClient.pttl(rlKey);
    assert.equal(
      rlCount,
      CHAT_RATE_LIMIT_MAX,
      `Redis sorted set ${rlKey} expected cardinality ${CHAT_RATE_LIMIT_MAX}, got ${rlCount}`
    );
    assert.ok(
      rlTtlMs > 0 && rlTtlMs <= CHAT_RATE_LIMIT_WINDOW_MS,
      `Redis key ${rlKey} expected TTL in (0, ${CHAT_RATE_LIMIT_WINDOW_MS}]ms, got ${rlTtlMs}ms`
    );

    // Assert messages posted on app-2 arrived live over WS on app-1 via Redis Pub/Sub
    for (let i = 0; i < app2MessageIds.length; i += 1) {
      const event = await waitForChatEvent(ws1, app2MessageIds[i]);
      assert.equal(
        event.instanceId,
        APP2_ID,
        `Chat ${app2MessageIds[i]} on ${APP1_ID} WS should originate from ${APP2_ID}, got ${event.instanceId}`
      );
      assert.equal(
        event.message?.text,
        app2Texts[i],
        `Chat ${app2MessageIds[i]} text mismatch on ${APP1_ID} WS`
      );
    }

    // Also confirm messages posted on app-1 arrived live over WS on app-2 via Redis Pub/Sub
    for (const id of app1MessageIds) {
      const event = await waitForChatEvent(ws2, id);
      assert.equal(
        event.instanceId,
        APP1_ID,
        `Chat ${id} on ${APP2_ID} WS should originate from ${APP1_ID}, got ${event.instanceId}`
      );
    }

    console.log('');
    console.log('=== Krikbuzz Live G1: Two-Instance Redis Pub/Sub & Rate-Limit Verification ===');
    console.log(`Redis:       PASS  (${displayRedisUrl})`);
    console.log(
      `Health 1:    PASS  (instanceId=${health1.instanceId}, pubsubMode=${health1.pubsubMode}, redis=${health1.redis}, simulator.enabled=${health1.simulator.enabled})`
    );
    console.log(
      `Health 2:    PASS  (instanceId=${health2.instanceId}, pubsubMode=${health2.pubsubMode}, redis=${health2.redis}, simulator.enabled=${health2.simulator.enabled})`
    );
    console.log(
      `Ball Fanout: PASS  (${verifiedSeqs.length} identical live balls [${verifiedSeqs.join(',')}], origin=${APP1_ID} -> ${APP2_ID}, duplicates=0, gaps=0)`
    );
    console.log(
      `Chat Fanout: PASS  (${APP1_ID} 3x201 -> ${APP2_ID} WS, ${APP2_ID} 2x201 -> ${APP1_ID} WS via Redis)`
    );
    console.log(
      `Rate Limit:  PASS  (6th POST on ${APP1_ID} -> HTTP 429, Retry-After=${retryAfterHeader}, redis ZCARD=${rlCount}, PTTL=${rlTtlMs}ms, elapsed=${elapsedMs}ms)`
    );
    console.log('RESULT: PASS');
    process.exitCode = 0;
  } catch (err) {
    console.error(`\n[FAIL] ${err?.stack || err?.message || err}`);
    if (app1?.logs?.length) {
      console.error(`\n--- Recent ${APP1_ID} logs ---\n${formatChildLogs(app1)}`);
    }
    if (app2?.logs?.length) {
      console.error(`\n--- Recent ${APP2_ID} logs ---\n${formatChildLogs(app2)}`);
    }
    console.error('RESULT: FAIL');
    process.exitCode = 1;
  } finally {
    process.off('SIGINT', onSignal);
    process.off('SIGTERM', onSignal);
    await cleanup();
  }
}

void main();

import Redis from 'ioredis';
import { env } from '../config/env.js';

const CHANNEL_PREFIX = 'krikbuzz:match:';
const CHANNEL_PATTERN = `${CHANNEL_PREFIX}*`;

let pubClient = null;
let subClient = null;
let pubReady = false;
let subReady = false;
let psubscribed = false;
let subscribePromise = null;
let initialized = false;
const handlers = new Set();

function ensureSubscribed(client) {
  if (!client || client !== subClient || psubscribed) {
    return Promise.resolve();
  }
  if (subscribePromise) {
    return subscribePromise;
  }
  subscribePromise = client
    .psubscribe(CHANNEL_PATTERN)
    .then(() => {
      if (client === subClient && client.status === 'ready') {
        psubscribed = true;
      }
    })
    .catch((err) => {
      if (client === subClient) {
        psubscribed = false;
      }
      console.warn('[pubsub] Redis psubscribe failed (will retry on reconnect):', err?.message || err);
    })
    .finally(() => {
      if (client === subClient) {
        subscribePromise = null;
      }
    });
  return subscribePromise;
}

function syncHandlers(matchId, eventObj) {
  for (const handler of handlers) {
    try {
      handler(matchId, eventObj);
    } catch (err) {
      console.error('[pubsub] Handler error:', err?.message || err);
    }
  }
}

export function isRedisReady() {
  return Boolean(pubClient && subClient && pubReady && subReady);
}

export function getPubSubMode() {
  return isRedisReady() ? 'redis' : 'local';
}

export function getRedisClient() {
  return isRedisReady() ? pubClient : null;
}

export async function initPubSub() {
  if (initialized) return getPubSubMode();
  initialized = true;

  if (!env.redisUrl) {
    console.log('[pubsub] REDIS_URL not set; running in local in-process mode');
    return 'local';
  }

  const options = {
    lazyConnect: true,
    maxRetriesPerRequest: 2,
    enableReadyCheck: true,
    retryStrategy(times) {
      return Math.min(times * 500, 5000);
    }
  };

  pubClient = new Redis(env.redisUrl, options);
  subClient = new Redis(env.redisUrl, options);

  pubClient.on('ready', () => {
    pubReady = true;
    console.log('[pubsub] Redis publisher connected');
  });
  pubClient.on('close', () => {
    pubReady = false;
  });
  pubClient.on('end', () => {
    pubReady = false;
  });
  pubClient.on('error', (err) => {
    pubReady = false;
    console.warn('[pubsub] Redis publisher error (degrading cleanly):', err?.message || err);
  });

  subClient.on('ready', () => {
    subReady = true;
    console.log('[pubsub] Redis subscriber connected');
    void ensureSubscribed(subClient);
  });
  subClient.on('close', () => {
    subReady = false;
    psubscribed = false;
  });
  subClient.on('end', () => {
    subReady = false;
    psubscribed = false;
  });
  subClient.on('error', (err) => {
    subReady = false;
    console.warn('[pubsub] Redis subscriber error (degrading cleanly):', err?.message || err);
  });

  subClient.on('pmessage', (_pattern, channel, rawMessage) => {
    const matchId = channel.startsWith(CHANNEL_PREFIX)
      ? channel.slice(CHANNEL_PREFIX.length)
      : 'demo';
    try {
      const eventObj = JSON.parse(rawMessage);
      syncHandlers(matchId, eventObj);
    } catch (err) {
      console.error('[pubsub] Failed to parse Redis message:', err?.message || err);
    }
  });

  try {
    await Promise.all([pubClient.connect(), subClient.connect()]);
    await ensureSubscribed(subClient);
    pubReady = pubClient.status === 'ready';
    subReady = subClient.status === 'ready';
  } catch (err) {
    pubReady = false;
    subReady = false;
    console.warn('[pubsub] Initial Redis connect failed; using local fallback:', err?.message || err);
  }

  return getPubSubMode();
}

export async function closePubSub() {
  pubReady = false;
  subReady = false;
  psubscribed = false;
  subscribePromise = null;
  initialized = false;

  const toClose = [pubClient, subClient].filter(Boolean);
  pubClient = null;
  subClient = null;

  await Promise.allSettled(
    toClose.map(async (client) => {
      try {
        await client.quit();
      } catch {
        client.disconnect();
      }
    })
  );
}

export async function publishMatchEvent(matchId, eventObj) {
  const normalizedMatchId = String(matchId || 'demo').toLowerCase();
  const payloadObj = {
    ...eventObj,
    matchId: normalizedMatchId,
    instanceId: env.instanceId
  };

  if (isRedisReady()) {
    try {
      await pubClient.publish(`${CHANNEL_PREFIX}${normalizedMatchId}`, JSON.stringify(payloadObj));
      return true;
    } catch (err) {
      console.warn('[pubsub] Redis publish failed; dispatching locally:', err?.message || err);
    }
  }

  syncHandlers(normalizedMatchId, payloadObj);
  return true;
}

export function subscribeMatchEvents(handler) {
  if (typeof handler !== 'function') {
    throw new TypeError('subscribeMatchEvents expects a function handler');
  }
  handlers.add(handler);
  return () => {
    handlers.delete(handler);
  };
}

import crypto from 'node:crypto';
import { getRedisClient, isRedisReady } from './pubsub.js';

const KEY_PREFIX = 'krikbuzz:rl:';
const localBuckets = new Map();

export function resetLocalRateLimits() {
  localBuckets.clear();
}

function checkLocalRateLimit(key, maxRequests, windowMs, now) {
  const windowStart = now - windowMs;
  const existing = localBuckets.get(key) || [];
  const active = existing.filter((ts) => ts > windowStart);

  if (active.length >= maxRequests) {
    localBuckets.set(key, active);
    const retryAfterMs = Math.max(100, active[0] + windowMs - now);
    return {
      allowed: false,
      remaining: 0,
      retryAfterMs,
      limit: maxRequests
    };
  }

  active.push(now);
  localBuckets.set(key, active);

  // Opportunistic cleanup so stale keys do not accumulate indefinitely
  if (localBuckets.size > 500) {
    for (const [bucketKey, timestamps] of localBuckets.entries()) {
      const pruned = timestamps.filter((ts) => ts > windowStart);
      if (pruned.length === 0) {
        localBuckets.delete(bucketKey);
      } else {
        localBuckets.set(bucketKey, pruned);
      }
    }
  }

  return {
    allowed: true,
    remaining: Math.max(0, maxRequests - active.length),
    retryAfterMs: 0,
    limit: maxRequests
  };
}

export async function checkRateLimit(key, maxRequests, windowMs) {
  const limit = Math.max(1, Number(maxRequests) || 1);
  const windowSize = Math.max(1000, Number(windowMs) || 60000);
  const now = Date.now();
  const windowStart = now - windowSize;

  const redis = getRedisClient();
  if (redis && isRedisReady()) {
    const redisKey = `${KEY_PREFIX}${key}`;
    try {
      const multiRes = await redis
        .multi()
        .zremrangebyscore(redisKey, 0, windowStart)
        .zcard(redisKey)
        .exec();

      const count = Number(multiRes?.[1]?.[1] ?? 0);
      if (count >= limit) {
        const oldest = await redis.zrange(redisKey, 0, 0, 'WITHSCORES');
        const oldestTs = oldest?.length >= 2 ? Number(oldest[1]) : now;
        const retryAfterMs = Math.max(100, oldestTs + windowSize - now);
        return {
          allowed: false,
          remaining: 0,
          retryAfterMs,
          limit
        };
      }

      const member = `${now}-${crypto.randomUUID()}`;
      await redis
        .multi()
        .zadd(redisKey, now, member)
        .pexpire(redisKey, windowSize)
        .exec();

      return {
        allowed: true,
        remaining: Math.max(0, limit - (count + 1)),
        retryAfterMs: 0,
        limit
      };
    } catch {
      // Fall back to in-memory sliding window if Redis command fails transiently
    }
  }

  return checkLocalRateLimit(key, limit, windowSize, now);
}

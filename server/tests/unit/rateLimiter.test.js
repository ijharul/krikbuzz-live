import { beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';
import { checkRateLimit, resetLocalRateLimits } from '../../src/services/rateLimiter.js';

describe('rateLimiter unit tests', () => {
  beforeEach(() => {
    resetLocalRateLimits();
  });

  it('allows exactly 5 calls within a 10s window and rejects the 6th with positive retryAfterMs', async () => {
    const key = 'chat:user-1';
    for (let i = 1; i <= 5; i += 1) {
      const res = await checkRateLimit(key, 5, 10_000);
      assert.equal(res.allowed, true, `Call ${i} should be allowed`);
      assert.equal(res.remaining, 5 - i);
      assert.equal(res.retryAfterMs, 0);
      assert.equal(res.limit, 5);
    }

    const blocked = await checkRateLimit(key, 5, 10_000);
    assert.equal(blocked.allowed, false);
    assert.equal(blocked.remaining, 0);
    assert.ok(blocked.retryAfterMs > 0, `Expected positive retryAfterMs, got ${blocked.retryAfterMs}`);
    assert.equal(blocked.limit, 5);
  });

  it('isolates rate limits across distinct keys (user A vs user B)', async () => {
    for (let i = 0; i < 5; i += 1) {
      const res = await checkRateLimit('chat:user-a', 5, 10_000);
      assert.equal(res.allowed, true);
    }

    const userABlocked = await checkRateLimit('chat:user-a', 5, 10_000);
    assert.equal(userABlocked.allowed, false);

    const userBAllowed = await checkRateLimit('chat:user-b', 5, 10_000);
    assert.equal(userBAllowed.allowed, true);
    assert.equal(userBAllowed.remaining, 4);
  });

  it('resets cleanly after the window expires', async () => {
    // Note: rateLimiter.js clamps windowSize to a minimum of 1000ms (Math.max(1000, windowMs)).
    const windowMs = 1000;
    const key = 'chat:user-reset';

    for (let i = 0; i < 5; i += 1) {
      const res = await checkRateLimit(key, 5, windowMs);
      assert.equal(res.allowed, true);
    }

    const blockedBeforeExpiry = await checkRateLimit(key, 5, windowMs);
    assert.equal(blockedBeforeExpiry.allowed, false);
    assert.ok(blockedBeforeExpiry.retryAfterMs > 0);

    await sleep(1100);

    const afterExpiry = await checkRateLimit(key, 5, windowMs);
    assert.equal(afterExpiry.allowed, true);
    assert.equal(afterExpiry.remaining, 4);
    assert.equal(afterExpiry.retryAfterMs, 0);
  });
});

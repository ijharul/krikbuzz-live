import { Router } from 'express';
import { z } from 'zod';
import { Match } from '../db/models.js';
import { optionalAuth } from '../middleware/auth.js';
import {
  getVapidPublicKey,
  isPushEnabled,
  removeSubscription,
  saveSubscription
} from '../services/pushService.js';
import { checkRateLimit } from '../services/rateLimiter.js';

const router = Router();

const ALLOWED_PUSH_HOSTS = new Set([
  'fcm.googleapis.com',
  'android.googleapis.com',
  'updates.push.services.mozilla.com',
  'push.services.mozilla.com'
]);

const ALLOWED_PUSH_SUFFIXES = [
  '.push.services.mozilla.com',
  '.push.apple.com',
  '.notify.windows.com',
  '.windowsphone.com'
];

function isSafePushEndpoint(rawUrl) {
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'https:') return false;
  if (parsed.username || parsed.password) return false;
  if (parsed.port && parsed.port !== '443') return false;
  const host = parsed.hostname.toLowerCase();
  return (
    ALLOWED_PUSH_HOSTS.has(host) ||
    ALLOWED_PUSH_SUFFIXES.some((suffix) => host.length > suffix.length && host.endsWith(suffix))
  );
}

const subscribeSchema = z.object({
  endpoint: z
    .string({ required_error: 'Push endpoint is required' })
    .trim()
    .url('Valid push endpoint URL is required')
    .max(2048)
    .refine((val) => isSafePushEndpoint(val), {
      message: 'Push endpoint must be an HTTPS URL on a supported push service'
    }),
  keys: z.object({
    p256dh: z.string({ required_error: 'keys.p256dh is required' }).trim().min(1).max(512),
    auth: z.string({ required_error: 'keys.auth is required' }).trim().min(1).max(256)
  }),
  matchId: z
    .string()
    .trim()
    .toLowerCase()
    .min(1)
    .max(64)
    .optional()
});

const unsubscribeSchema = z.object({
  endpoint: z.string({ required_error: 'Push endpoint is required' }).trim().min(1).max(2048)
});

router.get('/public-key', (_req, res) => {
  return res.status(200).json({
    enabled: isPushEnabled(),
    publicKey: getVapidPublicKey() || null
  });
});

router.post('/subscribe', optionalAuth, async (req, res, next) => {
  try {
    const rateKey = req.user?.id
      ? `push:sub:user:${req.user.id}`
      : `push:sub:ip:${req.ip || req.socket?.remoteAddress || 'unknown'}`;
    const rl = await checkRateLimit(rateKey, 10, 60_000);
    if (!rl.allowed) {
      const retryAfterSec = Math.max(1, Math.ceil((rl.retryAfterMs || 1000) / 1000));
      res.set('Retry-After', String(retryAfterSec));
      return res.status(429).json({
        error: 'Rate limit exceeded. Please wait before updating push subscriptions.',
        retryAfterMs: rl.retryAfterMs,
        limit: rl.limit
      });
    }

    const parsed = subscribeSchema.safeParse(req.body || {});
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Invalid push subscription payload',
        issues: parsed.error.issues
      });
    }

    const { endpoint, keys, matchId } = parsed.data;
    const normalizedMatchId = matchId ? String(matchId).trim().toLowerCase() : undefined;
    if (normalizedMatchId) {
      const match = await Match.findOne({ matchId: normalizedMatchId }).select('matchId').lean();
      if (!match) {
        return res.status(404).json({ error: 'Match not found' });
      }
    }

    await saveSubscription({
      endpoint,
      keys,
      matchId: normalizedMatchId || 'demo',
      userId: req.user?.id || null
    });

    return res.status(201).json({ ok: true });
  } catch (err) {
    return next(err);
  }
});

router.post('/unsubscribe', async (req, res, next) => {
  try {
    const parsed = unsubscribeSchema.safeParse(req.body || {});
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Invalid unsubscribe payload',
        issues: parsed.error.issues
      });
    }

    await removeSubscription(parsed.data.endpoint);
    return res.status(200).json({ ok: true });
  } catch (err) {
    return next(err);
  }
});

export default router;

import { Router } from 'express';
import { z } from 'zod';
import { optionalAuth } from '../middleware/auth.js';
import {
  getVapidPublicKey,
  isPushEnabled,
  removeSubscription,
  saveSubscription
} from '../services/pushService.js';

const router = Router();

const subscribeSchema = z.object({
  endpoint: z
    .string({ required_error: 'Push endpoint is required' })
    .trim()
    .url('Valid push endpoint URL is required')
    .max(2048)
    .refine((val) => val.startsWith('https://') || val.startsWith('http://'), {
      message: 'Push endpoint must use HTTP or HTTPS'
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
    const parsed = subscribeSchema.safeParse(req.body || {});
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Invalid push subscription payload',
        issues: parsed.error.issues
      });
    }

    const { endpoint, keys, matchId } = parsed.data;
    await saveSubscription({
      endpoint,
      keys,
      matchId: matchId || 'demo',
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

import crypto from 'node:crypto';
import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { env } from '../config/env.js';
import { User } from '../db/models.js';
import { formatUser, requireAuth, signToken } from '../middleware/auth.js';
import { checkRateLimit } from '../services/rateLimiter.js';

const router = Router();

const signupSchema = z.object({
  email: z
    .string({ required_error: 'Email is required' })
    .trim()
    .email('Valid email is required')
    .max(160)
    .transform((v) => v.toLowerCase()),
  password: z
    .string({ required_error: 'Password is required' })
    .min(6, 'Password must be at least 6 characters')
    .max(128, 'Password is too long'),
  name: z
    .string({ required_error: 'Name is required' })
    .trim()
    .min(2, 'Name must be at least 2 characters')
    .max(80, 'Name must be at most 80 characters')
});

const loginSchema = z.object({
  email: z
    .string({ required_error: 'Email is required' })
    .trim()
    .email('Valid email is required')
    .transform((v) => v.toLowerCase()),
  password: z.string({ required_error: 'Password is required' }).min(1, 'Password is required')
});

router.post('/signup', async (req, res, next) => {
  try {
    const ip = req.ip || req.socket?.remoteAddress || 'unknown';
    const rl = await checkRateLimit(`auth:signup:ip:${ip}`, 10, 60_000);
    if (!rl.allowed) {
      const retryAfterSec = Math.max(1, Math.ceil((rl.retryAfterMs || 1000) / 1000));
      res.set('Retry-After', String(retryAfterSec));
      return res.status(429).json({
        error: 'Too many signup attempts. Please wait before trying again.',
        retryAfterMs: rl.retryAfterMs,
        limit: rl.limit
      });
    }

    const parsed = signupSchema.safeParse(req.body || {});
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Invalid signup payload',
        issues: parsed.error.issues
      });
    }

    const { email, password, name } = parsed.data;

    const existing = await User.findOne({ email }).select('_id').lean();
    if (existing) {
      return res.status(409).json({ error: 'Email is already registered' });
    }

    const passwordHash = await bcrypt.hash(password, 10);

    // Always hardcode role to 'fan' regardless of any role supplied in req.body
    const userDoc = await User.create({
      email,
      passwordHash,
      name,
      role: 'fan'
    });

    const user = formatUser(userDoc);
    const token = signToken(user);

    return res.status(201).json({ token, user });
  } catch (err) {
    if (err?.code === 11000) {
      return res.status(409).json({ error: 'Email is already registered' });
    }
    return next(err);
  }
});

router.post('/login', async (req, res, next) => {
  try {
    const ip = req.ip || req.socket?.remoteAddress || 'unknown';
    const rl = await checkRateLimit(`auth:login:ip:${ip}`, 20, 60_000);
    if (!rl.allowed) {
      const retryAfterSec = Math.max(1, Math.ceil((rl.retryAfterMs || 1000) / 1000));
      res.set('Retry-After', String(retryAfterSec));
      return res.status(429).json({
        error: 'Too many login attempts. Please wait before trying again.',
        retryAfterMs: rl.retryAfterMs,
        limit: rl.limit
      });
    }

    const parsed = loginSchema.safeParse(req.body || {});
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Invalid login payload',
        issues: parsed.error.issues
      });
    }

    const { email, password } = parsed.data;
    const userDoc = await User.findOne({ email }).lean();
    if (!userDoc) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    const match = await bcrypt.compare(password, userDoc.passwordHash);
    if (!match) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    const user = formatUser(userDoc);
    const token = signToken(user);

    return res.status(200).json({ token, user });
  } catch (err) {
    return next(err);
  }
});

router.post('/demo', async (req, res, next) => {
  try {
    const ip = req.ip || req.socket?.remoteAddress || 'unknown';
    const rl = await checkRateLimit(`auth:demo:ip:${ip}`, 10, 60_000);
    if (!rl.allowed) {
      const retryAfterSec = Math.max(1, Math.ceil((rl.retryAfterMs || 1000) / 1000));
      res.set('Retry-After', String(retryAfterSec));
      return res.status(429).json({
        error: 'Too many demo login attempts. Please wait before trying again.',
        retryAfterMs: rl.retryAfterMs,
        limit: rl.limit
      });
    }

    const demoEmail = env.seedFanEmail;
    let userDoc = await User.findOne({ email: demoEmail }).lean();

    if (userDoc && userDoc.role !== 'fan') {
      return res.status(403).json({ error: 'Demo fan account is unavailable' });
    }

    if (!userDoc) {
      const passwordHash = await bcrypt.hash(crypto.randomBytes(32).toString('hex'), 10);
      try {
        userDoc = await User.create({
          email: demoEmail,
          name: env.seedFanName || 'Arjun Fan',
          role: 'fan',
          passwordHash
        });
      } catch (createErr) {
        if (createErr?.code === 11000) {
          userDoc = await User.findOne({ email: demoEmail }).lean();
        } else {
          throw createErr;
        }
      }
    }

    if (!userDoc || userDoc.role !== 'fan') {
      return res.status(403).json({ error: 'Demo fan account is unavailable' });
    }

    const user = formatUser(userDoc);
    const token = signToken(user);

    return res.status(200).json({ token, user });
  } catch (err) {
    return next(err);
  }
});

router.get('/me', requireAuth, (req, res) => {
  return res.status(200).json({ user: req.user });
});

export default router;

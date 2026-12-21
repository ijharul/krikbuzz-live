import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { User } from '../db/models.js';
import { formatUser, requireAuth, signToken } from '../middleware/auth.js';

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

router.get('/me', requireAuth, (req, res) => {
  return res.status(200).json({ user: req.user });
});

export default router;

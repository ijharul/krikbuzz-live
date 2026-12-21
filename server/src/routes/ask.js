import { Router } from 'express';
import { z } from 'zod';
import { env } from '../config/env.js';
import { Ball, InningsSummary, Match } from '../db/models.js';
import { optionalAuth } from '../middleware/auth.js';
import { askTheMatch } from '../services/aiService.js';
import { computeMatchSnapshot } from '../services/cricketEngine.js';
import { checkRateLimit } from '../services/rateLimiter.js';

const router = Router();

const askBodySchema = z.object({
  question: z
    .string({ required_error: 'Question is required' })
    .trim()
    .min(2, 'Please enter a slightly longer question')
    .max(500, 'Question must be 500 characters or less')
});

function normalizeMatchId(raw) {
  return String(raw || '').trim().toLowerCase();
}

router.post('/:id/ask', optionalAuth, async (req, res, next) => {
  try {
    const rateKey = req.user?.id
      ? `ask:user:${req.user.id}`
      : `ask:ip:${req.ip || req.socket?.remoteAddress || 'unknown'}`;

    const rl = await checkRateLimit(rateKey, env.askRateLimitMax, env.askRateLimitWindowMs);
    if (!rl.allowed) {
      const retryAfterSec = Math.max(1, Math.ceil((rl.retryAfterMs || 1000) / 1000));
      res.set('Retry-After', String(retryAfterSec));
      return res.status(429).json({
        error: 'Rate limit exceeded. Please wait before asking another question.',
        retryAfterMs: rl.retryAfterMs,
        limit: rl.limit
      });
    }

    const parsed = askBodySchema.safeParse(req.body || {});
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Invalid question payload',
        issues: parsed.error.issues
      });
    }

    const matchId = normalizeMatchId(req.params.id);
    const match = await Match.findOne({ matchId }).lean();
    if (!match) {
      return res.status(404).json({ error: 'Match not found' });
    }

    const [cycleBalls, inningsSummaries] = await Promise.all([
      Ball.find({ matchId, cycle: match.currentCycle }).sort({ seq: 1 }).lean(),
      InningsSummary.find({ matchId, cycle: match.currentCycle }).sort({ innings: 1 }).lean()
    ]);

    const snapshot = computeMatchSnapshot(match, cycleBalls, inningsSummaries);
    const result = await askTheMatch(parsed.data.question, snapshot, cycleBalls);

    return res.status(200).json({
      answer: result?.answer || '',
      refused: Boolean(result?.refused),
      grounded: Boolean(result?.grounded),
      factsUsed: Array.isArray(result?.factsUsed) ? result.factsUsed : [],
      provider: result?.provider || 'deterministic'
    });
  } catch (err) {
    return next(err);
  }
});

export default router;

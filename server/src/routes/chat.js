import { Router } from 'express';
import { z } from 'zod';
import { env } from '../config/env.js';
import { ChatMessage, Match } from '../db/models.js';
import { requireAuth } from '../middleware/auth.js';
import { moderateChatMessage } from '../services/aiService.js';
import { publishMatchEvent } from '../services/pubsub.js';
import { checkRateLimit } from '../services/rateLimiter.js';

const router = Router();

const chatBodySchema = z.object({
  text: z
    .string({ required_error: 'Message text is required' })
    .trim()
    .min(1, 'Message cannot be empty')
    .max(400, 'Message must be 400 characters or less')
});

function normalizeMatchId(raw) {
  return String(raw || '').trim().toLowerCase();
}

function serializeChatMessage(doc) {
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

router.get('/:id/chat', async (req, res, next) => {
  try {
    const matchId = normalizeMatchId(req.params.id);
    const match = await Match.findOne({ matchId }).select('matchId').lean();
    if (!match) {
      return res.status(404).json({ error: 'Match not found' });
    }

    const rawLimit = req.query.limit;
    let limit = 50;
    if (rawLimit !== undefined && rawLimit !== '') {
      const parsedLimit = Number.parseInt(String(rawLimit), 10);
      if (!Number.isFinite(parsedLimit) || parsedLimit < 1) {
        return res.status(400).json({ error: 'Query parameter "limit" must be a positive integer' });
      }
      limit = Math.min(100, parsedLimit);
    }

    const docs = await ChatMessage.find({ matchId })
      .sort({ createdAt: -1, _id: -1 })
      .limit(limit)
      .lean();

    // Reverse to oldest-to-newest chronological order for UI display
    const messages = docs.reverse().map(serializeChatMessage);
    return res.status(200).json({ messages });
  } catch (err) {
    return next(err);
  }
});

router.post('/:id/chat', requireAuth, async (req, res, next) => {
  try {
    // 1. Check rate limit per authenticated user
    const rl = await checkRateLimit(
      `chat:${req.user.id}`,
      env.chatRateLimitMax,
      env.chatRateLimitWindowMs
    );
    if (!rl.allowed) {
      const retryAfterSec = Math.max(1, Math.ceil((rl.retryAfterMs || 1000) / 1000));
      res.set('Retry-After', String(retryAfterSec));
      return res.status(429).json({
        error: 'Rate limit exceeded. Please wait before sending another message.',
        retryAfterMs: rl.retryAfterMs,
        limit: rl.limit
      });
    }

    // 2. Validate match and text
    const matchId = normalizeMatchId(req.params.id);
    const match = await Match.findOne({ matchId }).select('matchId').lean();
    if (!match) {
      return res.status(404).json({ error: 'Match not found' });
    }

    const parsed = chatBodySchema.safeParse(req.body || {});
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Invalid chat message',
        issues: parsed.error.issues
      });
    }

    const { text } = parsed.data;

    // 3. Moderate message before persisting or broadcasting
    const moderation = await moderateChatMessage(text);
    if (!moderation?.allowed) {
      return res.status(422).json({
        error: 'Message blocked by moderation',
        reason: moderation?.reason || 'Message violates community guidelines',
        provider: moderation?.provider || 'deterministic'
      });
    }

    // 4. Persist and publish realtime event
    const doc = await ChatMessage.create({
      matchId,
      userId: req.user.id,
      userName: req.user.name,
      text,
      moderationProvider: moderation?.provider || 'deterministic'
    });

    const message = serializeChatMessage(doc.toJSON());

    try {
      await publishMatchEvent(matchId, { type: 'chat', matchId, message });
    } catch (pubErr) {
      console.warn(`[chat] Failed to publish chat event for ${matchId}:`, pubErr?.message);
    }

    return res.status(201).json({ message });
  } catch (err) {
    return next(err);
  }
});

export default router;

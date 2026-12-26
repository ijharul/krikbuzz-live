import { Router } from 'express';
import { z } from 'zod';
import { Ball, InningsSummary, Match } from '../db/models.js';
import { requireAuth } from '../middleware/auth.js';
import { withMatchLock } from '../services/ballSimulator.js';
import { computeMatchSnapshot } from '../services/cricketEngine.js';
import {
  getLeaderboard,
  getUserPredictions,
  submitPrediction,
  VALID_BUCKETS
} from '../services/predictionService.js';

const router = Router();

const ALLOWED_BUCKETS =
  Array.isArray(VALID_BUCKETS) && VALID_BUCKETS.length >= 3
    ? VALID_BUCKETS
    : ['0-5', '6-10', '11+'];

const predictionBodySchema = z.object({
  innings: z.coerce
    .number({ required_error: 'innings is required' })
    .int('innings must be 1 or 2')
    .refine((val) => val === 1 || val === 2, { message: 'innings must be 1 or 2' }),
  over: z.coerce
    .number({ required_error: 'over is required' })
    .int('over must be a positive integer')
    .min(1, 'over must be at least 1')
    .max(50, 'over must be 50 or less'),
  bucket: z
    .string({ required_error: 'bucket is required' })
    .trim()
    .refine((val) => ALLOWED_BUCKETS.includes(val), {
      message: `bucket must be one of: ${ALLOWED_BUCKETS.join(', ')}`
    })
});

function normalizeMatchId(raw) {
  return String(raw || '').trim().toLowerCase();
}

router.post('/:id/predictions', requireAuth, async (req, res, next) => {
  try {
    const matchId = normalizeMatchId(req.params.id);
    const parsed = predictionBodySchema.safeParse(req.body || {});
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Invalid prediction payload',
        issues: parsed.error.issues
      });
    }

    const result = await withMatchLock(matchId, async () => {
      const match = await Match.findOne({ matchId }).lean();
      if (!match) {
        return { notFound: true };
      }

      const [cycleBalls, inningsSummaries] = await Promise.all([
        Ball.find({ matchId, cycle: match.currentCycle }).sort({ seq: 1 }).lean(),
        InningsSummary.find({ matchId, cycle: match.currentCycle }).sort({ innings: 1 }).lean()
      ]);

      const snapshot = computeMatchSnapshot(match, cycleBalls, inningsSummaries);
      const { innings, over, bucket } = parsed.data;

      const prediction = await submitPrediction({
        match,
        snapshot,
        user: req.user,
        innings,
        over,
        bucket
      });

      const payload =
        prediction && typeof prediction.toJSON === 'function' ? prediction.toJSON() : prediction;

      return { payload };
    });

    if (result.notFound) {
      return res.status(404).json({ error: 'Match not found' });
    }

    return res.status(201).json({ prediction: result.payload });
  } catch (err) {
    if (err?.code === 11000) {
      return res.status(409).json({ error: 'You already submitted a prediction for this over' });
    }
    const status = err?.status || err?.statusCode;
    if (Number.isInteger(status) && status >= 400 && status < 500) {
      return res.status(status).json({ error: err.message });
    }
    return next(err);
  }
});

router.get('/:id/predictions/me', requireAuth, async (req, res, next) => {
  try {
    const matchId = normalizeMatchId(req.params.id);
    const match = await Match.findOne({ matchId }).select('matchId currentCycle').lean();
    if (!match) {
      return res.status(404).json({ error: 'Match not found' });
    }

    const predictions = await getUserPredictions(match.matchId, req.user.id, match.currentCycle);
    return res.status(200).json({ predictions: Array.isArray(predictions) ? predictions : [] });
  } catch (err) {
    return next(err);
  }
});

router.get('/:id/leaderboard', async (req, res, next) => {
  try {
    const matchId = normalizeMatchId(req.params.id);
    const match = await Match.findOne({ matchId }).select('matchId').lean();
    if (!match) {
      return res.status(404).json({ error: 'Match not found' });
    }

    const leaderboard = await getLeaderboard(match.matchId);
    return res.status(200).json({ leaderboard: Array.isArray(leaderboard) ? leaderboard : [] });
  } catch (err) {
    return next(err);
  }
});

export default router;

import { Router } from 'express';
import { z } from 'zod';
import { env } from '../config/env.js';
import { Ball, InningsSummary, Match } from '../db/models.js';
import { requireAdmin, requireAuth } from '../middleware/auth.js';
import {
  buildCompactScorecard,
  controlMatchSimulator,
  generateAndBroadcastBall
} from '../services/ballSimulator.js';
import { computeMatchSnapshot } from '../services/cricketEngine.js';

const router = Router();

const teamInputSchema = z.object({
  code: z
    .string({ required_error: 'Team code is required' })
    .trim()
    .min(2, 'Team code must be 2-5 characters')
    .max(5, 'Team code must be 2-5 characters')
    .transform((v) => v.toUpperCase()),
  name: z
    .string({ required_error: 'Team name is required' })
    .trim()
    .min(2, 'Team name is required')
    .max(60),
  color: z.string().trim().max(24).optional().default('#10B981'),
  players: z.array(z.string().trim().min(1).max(60)).max(15).optional().default([]),
  bowlers: z.array(z.string().trim().min(1).max(60)).max(15).optional().default([])
});

const createMatchSchema = z.object({
  matchId: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9][a-z0-9-]{1,47}$/, 'matchId must be lowercase alphanumeric/hyphens (2-48 chars)')
    .optional(),
  title: z.string({ required_error: 'Title is required' }).trim().min(3).max(120),
  shortTitle: z.string().trim().min(3).max(40).optional(),
  format: z.string().trim().min(2).max(20).optional().default('T6'),
  venue: z.string().trim().min(2).max(120).optional().default('Wankhede Stadium, Mumbai'),
  oversLimit: z.coerce.number().int().min(1).max(50).optional().default(env.demoOversLimit),
  maxWickets: z.coerce.number().int().min(1).max(10).optional().default(10),
  teamA: teamInputSchema,
  teamB: teamInputSchema,
  battingFirst: z.enum(['A', 'B']).optional().default('A'),
  status: z.enum(['scheduled', 'live']).optional().default('live'),
  simulatorEnabled: z.boolean().optional().default(false),
  simulatorPaused: z.boolean().optional().default(false),
  isLooping: z.boolean().optional().default(false),
  ballIntervalMs: z.coerce.number().int().min(500).max(60000).optional().default(env.demoBallIntervalMs)
});

const simulateSchema = z.object({
  action: z.enum(['ball', 'step', 'pause', 'resume', 'reset']).optional().default('ball'),
  forcedOutcome: z.union([z.string(), z.record(z.unknown())]).optional(),
  count: z.number().int().min(1).max(12).optional()
});

function normalizeMatchId(raw) {
  return String(raw || '').trim().toLowerCase();
}

function serializeMatch(doc) {
  const { _id, __v, ...rest } = doc;
  return {
    ...rest,
    id: doc.matchId || doc.id
  };
}

function serializeBall(doc) {
  if (!doc) return null;
  const plain = typeof doc.toJSON === 'function' ? doc.toJSON() : { ...doc };
  delete plain._id;
  delete plain.__v;
  return plain;
}

function serializeSummary(doc) {
  const { _id, __v, ...rest } = doc;
  return {
    ...rest,
    id: String(_id || doc.id)
  };
}

function deriveNextPredictableOver(match, snapshot) {
  if (snapshot && snapshot.nextPredictableOver !== undefined) {
    return snapshot.nextPredictableOver;
  }
  if (!match || match.status === 'completed') return null;
  const innings = snapshot?.innings ?? snapshot?.currentInnings ?? match.currentInnings ?? 1;
  const legalBalls = snapshot?.legalBalls ?? 0;
  const currentOver = Math.floor(legalBalls / 6) + 1;
  if (match.status === 'innings_break') {
    return { innings: 2, over: 1 };
  }
  if (currentOver + 1 <= match.oversLimit) {
    return { innings, over: currentOver + 1 };
  }
  if (innings === 1) {
    return { innings: 2, over: 1 };
  }
  return null;
}

function slugifyMatchId(source) {
  const base = String(source || 'match')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 36);
  const suffix = Date.now().toString(36).slice(-5);
  return `${base || 'match'}-${suffix}`;
}

async function buildMatchPayload(matchDoc) {
  const match = serializeMatch(matchDoc);
  const [cycleBalls, summaryDocs] = await Promise.all([
    Ball.find({ matchId: match.matchId, cycle: match.currentCycle }).sort({ seq: 1 }).lean(),
    InningsSummary.find({ matchId: match.matchId, cycle: match.currentCycle })
      .sort({ innings: 1 })
      .lean()
  ]);

  const inningsSummaries = summaryDocs.map(serializeSummary);
  const snapshot = computeMatchSnapshot(match, cycleBalls, inningsSummaries);
  const scorecard = buildCompactScorecard(snapshot);
  const nextPredictableOver = deriveNextPredictableOver(match, snapshot);
  const highestCycleSeq = cycleBalls.length ? cycleBalls[cycleBalls.length - 1].seq : 0;
  const lastSeq = Math.max(match.lastSeq ?? 0, highestCycleSeq);

  return { match, scorecard, snapshot, nextPredictableOver, inningsSummaries, lastSeq };
}

router.get('/', async (_req, res, next) => {
  try {
    const matchDocs = await Match.find({}).sort({ createdAt: 1 }).lean();
    const matches = await Promise.all(
      matchDocs.map(async (doc) => {
        const state = await buildMatchPayload(doc);
        return {
          ...state.match,
          scorecard: state.scorecard,
          nextPredictableOver: state.nextPredictableOver,
          inningsSummaries: state.inningsSummaries,
          lastSeq: state.lastSeq
        };
      })
    );

    return res.status(200).json({ matches });
  } catch (err) {
    return next(err);
  }
});

router.post('/', requireAuth, requireAdmin, async (req, res, next) => {
  try {
    const parsed = createMatchSchema.safeParse(req.body || {});
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Invalid match payload',
        issues: parsed.error.issues
      });
    }

    const data = parsed.data;
    const matchId = data.matchId || slugifyMatchId(`${data.teamA.code}-${data.teamB.code}`);
    const existing = await Match.findOne({ matchId }).select('_id').lean();
    if (existing) {
      return res.status(409).json({ error: 'Match ID already exists' });
    }

    const doc = await Match.create({
      matchId,
      title: data.title,
      shortTitle: data.shortTitle || `${data.teamA.code} vs ${data.teamB.code}`,
      format: data.format,
      venue: data.venue,
      oversLimit: data.oversLimit,
      maxWickets: data.maxWickets,
      teamA: data.teamA,
      teamB: data.teamB,
      battingFirst: data.battingFirst,
      status: data.status,
      currentCycle: 1,
      currentInnings: 1,
      lastSeq: 0,
      simulatorEnabled: data.simulatorEnabled,
      simulatorPaused: data.simulatorPaused,
      ballIntervalMs: data.ballIntervalMs,
      isLooping: data.isLooping
    });

    return res.status(201).json({ match: doc.toJSON() });
  } catch (err) {
    if (err?.code === 11000) {
      return res.status(409).json({ error: 'Match ID already exists' });
    }
    return next(err);
  }
});

router.get('/:id', async (req, res, next) => {
  try {
    const matchId = normalizeMatchId(req.params.id);
    const matchDoc = await Match.findOne({ matchId }).lean();
    if (!matchDoc) {
      return res.status(404).json({ error: 'Match not found' });
    }

    const payload = await buildMatchPayload(matchDoc);
    return res.status(200).json(payload);
  } catch (err) {
    return next(err);
  }
});

router.get('/:id/balls', async (req, res, next) => {
  try {
    const matchId = normalizeMatchId(req.params.id);
    const rawSince = req.query.since;
    let since = 0;

    if (rawSince !== undefined && rawSince !== '') {
      if (typeof rawSince !== 'string' || !/^\d+$/.test(rawSince)) {
        return res
          .status(400)
          .json({ error: 'Query parameter "since" must be a non-negative integer' });
      }
      since = Number.parseInt(rawSince, 10);
      if (!Number.isSafeInteger(since) || since < 0) {
        return res
          .status(400)
          .json({ error: 'Query parameter "since" must be a non-negative integer' });
      }
    }

    const match = await Match.findOne({ matchId }).select('matchId').lean();
    if (!match) {
      return res.status(404).json({ error: 'Match not found' });
    }

    const docs = await Ball.find({ matchId, seq: { $gt: since } }).sort({ seq: 1 }).lean();
    return res.status(200).json({ balls: docs.map(serializeBall) });
  } catch (err) {
    return next(err);
  }
});

router.get('/:id/summaries', async (req, res, next) => {
  try {
    const matchId = normalizeMatchId(req.params.id);
    const match = await Match.findOne({ matchId }).select('matchId currentCycle').lean();
    if (!match) {
      return res.status(404).json({ error: 'Match not found' });
    }

    const docs = await InningsSummary.find({ matchId })
      .sort({ cycle: -1, innings: 1 })
      .lean();

    // Ensure current cycle is always placed first even if non-monotonic cycles ever existed
    const summaries = docs
      .sort((a, b) => {
        const aCurrent = a.cycle === match.currentCycle ? 1 : 0;
        const bCurrent = b.cycle === match.currentCycle ? 1 : 0;
        if (aCurrent !== bCurrent) return bCurrent - aCurrent;
        if (a.cycle !== b.cycle) return b.cycle - a.cycle;
        return a.innings - b.innings;
      })
      .map(serializeSummary);

    return res.status(200).json({ summaries });
  } catch (err) {
    return next(err);
  }
});

router.post('/:id/simulate', requireAuth, requireAdmin, async (req, res, next) => {
  try {
    const matchId = normalizeMatchId(req.params.id);
    const match = await Match.findOne({ matchId }).select('matchId').lean();
    if (!match) {
      return res.status(404).json({ error: 'Match not found' });
    }

    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const parsed = simulateSchema.safeParse(body);
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Invalid simulation payload',
        issues: parsed.error.issues
      });
    }

    const { action, forcedOutcome, count } = parsed.data;

    if (action === 'pause' || action === 'resume' || action === 'reset') {
      const result = await controlMatchSimulator(matchId, action);
      return res.status(200).json({
        ok: true,
        action,
        ...(result && typeof result === 'object' ? result : {})
      });
    }

    const ballCount = count ?? 1;
    const balls = [];
    let lastResult = null;

    for (let i = 0; i < ballCount; i += 1) {
      lastResult = await generateAndBroadcastBall({
        matchId,
        forcedOutcome
      });
      const cleanBall = serializeBall(lastResult?.ball);
      if (cleanBall) {
        balls.push(cleanBall);
      } else if (lastResult?.skipped || lastResult?.reason) {
        break;
      }
    }

    const lastBall = balls.length ? balls[balls.length - 1] : null;
    const scorecard = lastResult?.scorecard ?? null;
    const skippedMeta =
      !lastBall && (lastResult?.skipped || lastResult?.reason)
        ? {
            skipped: Boolean(lastResult?.skipped),
            ...(lastResult?.reason ? { reason: lastResult.reason } : {})
          }
        : {};

    if (count !== undefined) {
      return res.status(200).json({
        ok: true,
        ball: lastBall,
        balls,
        scorecard,
        ...skippedMeta
      });
    }

    return res.status(200).json({
      ok: true,
      ball: lastBall,
      scorecard,
      ...skippedMeta
    });
  } catch (err) {
    return next(err);
  }
});

export default router;

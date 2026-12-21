import { Prediction } from '../db/models.js';
import {
  computeOverRuns,
  getBucketForRuns,
  scorePredictionBucket
} from './cricketEngine.js';

export const VALID_BUCKETS = ['0-5', '6-10', '11+'];

function httpError(statusCode, message) {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
}

export async function submitPrediction({ match, snapshot, user, innings, over, bucket }) {
  if (!match || !user) {
    throw httpError(400, 'Match and user are required');
  }
  if (!VALID_BUCKETS.includes(bucket)) {
    throw httpError(400, `Bucket must be one of: ${VALID_BUCKETS.join(', ')}`);
  }

  const inn = Number(innings);
  const ov = Number(over);
  if (inn !== 1 && inn !== 2) {
    throw httpError(400, 'Innings must be 1 or 2');
  }
  if (!Number.isInteger(ov) || ov < 1 || ov > match.oversLimit) {
    throw httpError(400, `Over must be an integer between 1 and ${match.oversLimit}`);
  }

  if (match.status === 'completed') {
    throw httpError(409, 'Match is already completed; predictions are locked');
  }
  if (inn === 1 && (match.status === 'innings_break' || Number(match.currentInnings) === 2)) {
    throw httpError(409, 'Innings 1 is already completed; predictions are locked');
  }

  const startedOver = Number(snapshot?.startedOvers?.[inn] || 0);
  if (ov <= startedOver) {
    throw httpError(409, `Over ${ov} of innings ${inn} has already started and is locked`);
  }

  const alreadyCompleted = (snapshot?.completedOvers || []).some(
    (item) => Number(item.innings) === inn && Number(item.over) === ov
  );
  if (alreadyCompleted) {
    throw httpError(409, `Over ${ov} of innings ${inn} is already completed`);
  }

  try {
    const doc = await Prediction.create({
      matchId: String(match.matchId).toLowerCase(),
      cycle: Number(match.currentCycle) || 1,
      userId: user._id || user.id,
      userName: user.name,
      innings: inn,
      over: ov,
      bucket,
      status: 'open'
    });
    return doc.toJSON();
  } catch (err) {
    if (err?.code === 11000) {
      throw httpError(409, 'You already predicted this over');
    }
    throw err;
  }
}

export async function scoreCompletedOver(matchId, cycle, innings, over, cycleBalls = []) {
  const normalizedMatchId = String(matchId).toLowerCase();
  const inn = Number(innings);
  const ov = Number(over);
  const { runs } = computeOverRuns(cycleBalls, inn, ov);
  const actualBucket = getBucketForRuns(runs);

  const openPredictions = await Prediction.find({
    matchId: normalizedMatchId,
    cycle: Number(cycle),
    innings: inn,
    over: ov,
    status: 'open'
  });

  if (openPredictions.length === 0) {
    return { scoredCount: 0, actualRuns: runs, actualBucket };
  }

  const scoredAt = new Date();
  const ops = openPredictions.map((pred) => {
    const points = scorePredictionBucket(pred.bucket, actualBucket);
    return {
      updateOne: {
        filter: { _id: pred._id, status: 'open' },
        update: {
          $set: {
            actualRuns: runs,
            actualBucket,
            points,
            status: 'scored',
            scoredAt
          }
        }
      }
    };
  });

  await Prediction.bulkWrite(ops);

  return {
    scoredCount: openPredictions.length,
    actualRuns: runs,
    actualBucket
  };
}

export async function getLeaderboard(matchId) {
  const normalizedMatchId = String(matchId).toLowerCase();

  const rows = await Prediction.aggregate([
    { $match: { matchId: normalizedMatchId } },
    { $sort: { updatedAt: 1 } },
    {
      $group: {
        _id: '$userId',
        name: { $last: '$userName' },
        totalPredictions: { $sum: 1 },
        scoredPredictions: {
          $sum: { $cond: [{ $eq: ['$status', 'scored'] }, 1, 0] }
        },
        points: {
          $sum: { $cond: [{ $eq: ['$status', 'scored'] }, '$points', 0] }
        },
        exactHits: {
          $sum: {
            $cond: [
              { $and: [{ $eq: ['$status', 'scored'] }, { $eq: ['$points', 10] }] },
              1,
              0
            ]
          }
        },
        adjacentHits: {
          $sum: {
            $cond: [
              { $and: [{ $eq: ['$status', 'scored'] }, { $eq: ['$points', 3] }] },
              1,
              0
            ]
          }
        }
      }
    },
    { $sort: { points: -1, exactHits: -1, adjacentHits: -1, name: 1 } }
  ]);

  return rows.map((row, index) => ({
    rank: index + 1,
    userId: String(row._id),
    name: row.name,
    points: row.points,
    exactHits: row.exactHits,
    adjacentHits: row.adjacentHits,
    totalPredictions: row.totalPredictions,
    scoredPredictions: row.scoredPredictions
  }));
}

export async function getUserPredictions(matchId, userId, cycle) {
  const query = {
    matchId: String(matchId).toLowerCase(),
    userId
  };
  if (cycle !== undefined && cycle !== null) {
    query.cycle = Number(cycle);
  }

  const docs = await Prediction.find(query).sort({ cycle: -1, innings: 1, over: 1 });
  return docs.map((d) => d.toJSON());
}

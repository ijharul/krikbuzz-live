import { Router } from 'express';
import { env } from '../config/env.js';
import { isMongoReady } from '../db/mongo.js';
import { getPubSubMode, isRedisReady } from '../services/pubsub.js';
import { getActiveProvider } from '../services/llmAdapter.js';
import { isPushEnabled } from '../services/pushService.js';
import { getSimulatorStatus } from '../services/ballSimulator.js';
import { getWsStats } from '../ws/wsHub.js';

const router = Router();

router.get('/', (_req, res) => {
  const dbReady = isMongoReady();
  const wsStats = getWsStats();

  const payload = {
    status: dbReady ? 'ok' : 'degraded',
    instanceId: env.instanceId,
    uptime: Math.floor(process.uptime()),
    db: dbReady ? 'connected' : 'disconnected',
    redis: isRedisReady() ? 'connected' : 'disconnected',
    pubsubMode: getPubSubMode(),
    wsClients: wsStats.totalClients,
    llmProvider: getActiveProvider(),
    pushEnabled: isPushEnabled(),
    simulator: getSimulatorStatus()
  };

  return res.status(dbReady ? 200 : 503).json(payload);
});

export default router;

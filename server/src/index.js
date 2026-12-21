import http from 'node:http';
import { createApp } from './app.js';
import { env, validateProdEnv } from './config/env.js';
import { connectMongo, disconnectMongo } from './db/mongo.js';
import { seedDatabase } from './db/seed.js';
import { startSimulatorLoop, stopSimulatorLoop } from './services/ballSimulator.js';
import { closePubSub, initPubSub } from './services/pubsub.js';
import { initPush } from './services/pushService.js';
import { attachWsHub, closeWsHub } from './ws/wsHub.js';

let server = null;
let shuttingDown = false;

async function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[server] Received ${signal}. Starting graceful shutdown...`);

  const forceTimer = setTimeout(() => {
    console.error('[server] Graceful shutdown timed out. Forcing exit.');
    process.exit(1);
  }, 10000);
  if (typeof forceTimer.unref === 'function') {
    forceTimer.unref();
  }

  try {
    stopSimulatorLoop();
  } catch (err) {
    console.warn('[server] Error stopping simulator:', err?.message);
  }

  try {
    await closeWsHub();
  } catch (err) {
    console.warn('[server] Error closing WebSocket hub:', err?.message);
  }

  if (server) {
    await new Promise((resolve) => {
      server.close(() => resolve());
    });
  }

  try {
    await closePubSub();
  } catch (err) {
    console.warn('[server] Error closing pub/sub:', err?.message);
  }

  try {
    await disconnectMongo();
  } catch (err) {
    console.warn('[server] Error disconnecting MongoDB:', err?.message);
  }

  clearTimeout(forceTimer);
  console.log('[server] Shutdown complete.');
  process.exit(0);
}

async function start() {
  validateProdEnv();

  await connectMongo();
  await seedDatabase();
  await initPubSub();
  initPush();

  const app = createApp();
  server = http.createServer(app);
  attachWsHub(server);

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(env.port, '0.0.0.0', () => {
      server.off('error', reject);
      resolve();
    });
  });

  if (env.enableSimulator) {
    startSimulatorLoop();
  }

  console.log(
    `[server] Krikbuzz Live listening on http://0.0.0.0:${env.port} (env=${env.nodeEnv}, instance=${env.instanceId}, simulator=${env.enableSimulator})`
  );

  process.once('SIGINT', () => {
    void shutdown('SIGINT');
  });
  process.once('SIGTERM', () => {
    void shutdown('SIGTERM');
  });
}

start().catch((err) => {
  console.error('[server] Fatal startup error:', err);
  process.exit(1);
});

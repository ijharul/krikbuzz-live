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
let shutdownHooksInstalled = false;

async function shutdown(signal, exitCode = 0) {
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
    if (typeof server.closeIdleConnections === 'function') {
      server.closeIdleConnections();
    }
    await new Promise((resolve) => {
      server.close(() => resolve());
      if (typeof server.closeAllConnections === 'function') {
        const drainTimer = setTimeout(() => server.closeAllConnections(), 2000);
        if (typeof drainTimer.unref === 'function') drainTimer.unref();
      }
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
  process.exit(exitCode);
}

function installProcessGuards() {
  if (shutdownHooksInstalled) return;
  shutdownHooksInstalled = true;

  process.on('unhandledRejection', (reason) => {
    console.error('[server] Unhandled promise rejection:', reason);
  });

  process.on('uncaughtException', (err) => {
    console.error('[server] Uncaught exception:', err);
    void shutdown('uncaughtException', 1);
  });
}

async function start() {
  installProcessGuards();
  validateProdEnv();

  await connectMongo();
  await seedDatabase();
  await initPubSub();
  initPush();

  const app = createApp();
  server = http.createServer(app);
  // Keep sockets open longer than Render's reverse proxy idle timeout to avoid 502 race errors
  server.keepAliveTimeout = 120000;
  server.headersTimeout = 121000;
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

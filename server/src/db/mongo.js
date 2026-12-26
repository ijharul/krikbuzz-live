import mongoose from 'mongoose';
import { env } from '../config/env.js';

let memoryServer = null;
let connectionListenersAttached = false;

function attachConnectionListeners() {
  if (connectionListenersAttached) return;
  connectionListenersAttached = true;

  mongoose.connection.on('error', (err) => {
    console.error('[mongo] Connection error:', err?.message || err);
  });
  mongoose.connection.on('disconnected', () => {
    console.warn('[mongo] Disconnected from MongoDB');
  });
  mongoose.connection.on('reconnected', () => {
    console.log('[mongo] Reconnected to MongoDB');
  });
}

export async function connectMongo(uriOverride) {
  let uri = uriOverride || env.mongodbUri;

  if (!uriOverride && env.useInMemoryMongo && !env.isProd) {
    const { MongoMemoryServer } = await import('mongodb-memory-server');
    memoryServer = await MongoMemoryServer.create();
    uri = memoryServer.getUri('krikbuzz_live');
    console.log('[mongo] Started in-memory MongoDB for local development');
  }

  attachConnectionListeners();
  mongoose.set('strictQuery', true);
  await mongoose.connect(uri, {
    autoIndex: true,
    maxPoolSize: 10,
    connectTimeoutMS: 10000,
    socketTimeoutMS: 30000,
    serverSelectionTimeoutMS: 10000
  });

  return mongoose.connection;
}

export async function disconnectMongo() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
  if (memoryServer) {
    await memoryServer.stop();
    memoryServer = null;
  }
}

export function isMongoReady() {
  return mongoose.connection.readyState === 1;
}

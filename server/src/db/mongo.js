import mongoose from 'mongoose';
import { env } from '../config/env.js';

let memoryServer = null;

export async function connectMongo(uriOverride) {
  let uri = uriOverride || env.mongodbUri;

  if (!uriOverride && env.useInMemoryMongo && !env.isProd) {
    const { MongoMemoryServer } = await import('mongodb-memory-server');
    memoryServer = await MongoMemoryServer.create();
    uri = memoryServer.getUri('krikbuzz_live');
    console.log('[mongo] Started in-memory MongoDB for local development');
  }

  mongoose.set('strictQuery', true);
  await mongoose.connect(uri, {
    autoIndex: true,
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

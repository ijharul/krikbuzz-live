import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// Load root .env if present (never overrides already-exported env vars)
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });
dotenv.config();

const parseBool = (val, fallback = false) => {
  if (val === undefined || val === null || val === '') return fallback;
  return String(val).toLowerCase() === 'true' || val === '1';
};

const parseIntEnv = (val, fallback) => {
  const n = Number.parseInt(val, 10);
  return Number.isFinite(n) ? n : fallback;
};

const nodeEnv = process.env.NODE_ENV || 'development';

export const env = {
  nodeEnv,
  isProd: nodeEnv === 'production',
  isTest: nodeEnv === 'test',
  port: parseIntEnv(process.env.PORT, 4000),
  instanceId: process.env.INSTANCE_ID || `node-${process.pid}`,
  corsOrigin: process.env.CORS_ORIGIN || '*',
  clientDistDir: process.env.CLIENT_DIST_DIR || path.resolve(__dirname, '../../../client/dist'),

  mongodbUri: process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/krikbuzz_live',
  useInMemoryMongo: parseBool(process.env.USE_IN_MEMORY_MONGO, false),

  jwtSecret: process.env.JWT_SECRET || (nodeEnv === 'production' ? '' : 'dev-only-insecure-krikbuzz-secret-change-me'),
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',

  seedAdminEmail: (process.env.SEED_ADMIN_EMAIL || 'admin@krikbuzz.live').toLowerCase(),
  seedAdminPassword: process.env.SEED_ADMIN_PASSWORD || (nodeEnv === 'production' ? '' : 'Admin@12345'),
  seedAdminName: process.env.SEED_ADMIN_NAME || 'Match Referee',
  seedFanEmail: (process.env.SEED_FAN_EMAIL || 'fan@krikbuzz.live').toLowerCase(),
  seedFanPassword: process.env.SEED_FAN_PASSWORD || (nodeEnv === 'production' ? '' : 'Fan@12345'),
  seedFanName: process.env.SEED_FAN_NAME || 'Arjun Fan',

  enableSimulator: parseBool(process.env.ENABLE_SIMULATOR, true),
  demoBallIntervalMs: Math.max(500, parseIntEnv(process.env.DEMO_BALL_INTERVAL_MS, 2500)),
  demoOversLimit: Math.min(20, Math.max(2, parseIntEnv(process.env.DEMO_OVERS_LIMIT, 6))),
  demoInningsBreakMs: Math.max(1000, parseIntEnv(process.env.DEMO_INNINGS_BREAK_MS, 6000)),
  demoCycleResetMs: Math.max(1000, parseIntEnv(process.env.DEMO_CYCLE_RESET_MS, 8000)),

  redisUrl: process.env.REDIS_URL || '',

  llmProvider: (process.env.LLM_PROVIDER || 'auto').toLowerCase(),
  geminiApiKey: process.env.GEMINI_API_KEY || '',
  geminiModel: process.env.GEMINI_MODEL || 'gemini-2.5-flash',
  groqApiKey: process.env.GROQ_API_KEY || '',
  groqModel: process.env.GROQ_MODEL || 'llama-3.3-70b-versatile',
  openrouterApiKey: process.env.OPENROUTER_API_KEY || '',
  openrouterModel: process.env.OPENROUTER_MODEL || 'google/gemini-2.0-flash-001',
  llmTimeoutMs: parseIntEnv(process.env.LLM_TIMEOUT_MS, 4000),
  llmModerationTimeoutMs: parseIntEnv(process.env.LLM_MODERATION_TIMEOUT_MS, 2500),
  llmCommentaryTimeoutMs: parseIntEnv(process.env.LLM_COMMENTARY_TIMEOUT_MS, 6000),

  vapidPublicKey: process.env.VAPID_PUBLIC_KEY || '',
  vapidPrivateKey: process.env.VAPID_PRIVATE_KEY || '',
  vapidSubject: process.env.VAPID_SUBJECT || 'mailto:admin@krikbuzz.live',

  chatRateLimitMax: parseIntEnv(process.env.CHAT_RATE_LIMIT_MAX, 5),
  chatRateLimitWindowMs: parseIntEnv(process.env.CHAT_RATE_LIMIT_WINDOW_MS, 10000),
  askRateLimitMax: parseIntEnv(process.env.ASK_RATE_LIMIT_MAX, 20),
  askRateLimitWindowMs: parseIntEnv(process.env.ASK_RATE_LIMIT_WINDOW_MS, 60000),

  wsHeartbeatMs: parseIntEnv(process.env.WS_HEARTBEAT_MS, 25000),
  wsMaxBufferedBytes: parseIntEnv(process.env.WS_MAX_BUFFERED_BYTES, 1024 * 1024),
  retainCycles: Math.max(2, parseIntEnv(process.env.RETAIN_CYCLES, 3))
};

export function validateProdEnv() {
  if (env.isProd && (!env.jwtSecret || env.jwtSecret.length < 16)) {
    throw new Error('JWT_SECRET must be set to a strong secret (>=16 chars) in production.');
  }
}

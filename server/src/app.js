import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import fs from 'node:fs';
import path from 'node:path';
import { env } from './config/env.js';
import askRouter from './routes/ask.js';
import authRouter from './routes/auth.js';
import chatRouter from './routes/chat.js';
import healthRouter from './routes/health.js';
import matchesRouter from './routes/matches.js';
import predictionsRouter from './routes/predictions.js';
import pushRouter from './routes/push.js';

export function createApp() {
  const app = express();

  app.set('trust proxy', 1);

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'", "'unsafe-inline'"],
          styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
          fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
          imgSrc: ["'self'", 'data:', 'blob:'],
          connectSrc: ["'self'", 'ws:', 'wss:'],
          workerSrc: ["'self'"],
          manifestSrc: ["'self'"],
          objectSrc: ["'none'"],
          baseUri: ["'self'"],
          formAction: ["'self'"],
          frameAncestors: ["'none'"]
        }
      },
      referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
      crossOriginEmbedderPolicy: false
    })
  );

  app.use((_req, res, next) => {
    res.setHeader(
      'Permissions-Policy',
      'camera=(), geolocation=(), payment=(), usb=(), microphone=(self)'
    );
    next();
  });

  const corsOrigin =
    env.corsOrigin === '*'
      ? '*'
      : env.corsOrigin
          .split(',')
          .map((origin) => origin.trim())
          .filter(Boolean);

  app.use(cors({ origin: corsOrigin }));
  app.use(express.json({ limit: '256kb' }));

  // API Routes
  app.use('/api/health', healthRouter);
  app.use('/api/auth', authRouter);
  app.use('/api/matches', matchesRouter);
  app.use('/api/matches', predictionsRouter);
  app.use('/api/matches', chatRouter);
  app.use('/api/matches', askRouter);
  app.use('/api/push', pushRouter);

  // Unknown API route JSON 404
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found' });
  });

  // Serve built React SPA if available
  const clientDistDir = env.clientDistDir;
  if (clientDistDir && fs.existsSync(clientDistDir)) {
    const assetsDir = path.join(clientDistDir, 'assets');
    if (fs.existsSync(assetsDir)) {
      app.use(
        '/assets',
        express.static(assetsDir, {
          immutable: true,
          maxAge: '1y'
        })
      );
    }

    app.use(
      express.static(clientDistDir, {
        index: false,
        setHeaders(res, filePath) {
          const base = path.basename(filePath).toLowerCase();
          if (base === 'index.html' || base === 'sw.js') {
            res.setHeader('Cache-Control', 'no-cache');
          }
        }
      })
    );

    const indexHtmlPath = path.join(clientDistDir, 'index.html');
    app.get('*', (req, res, next) => {
      if (
        req.path === '/api' ||
        req.path.startsWith('/api/') ||
        req.path === '/ws' ||
        req.path.startsWith('/ws/')
      ) {
        return next();
      }
      if (!fs.existsSync(indexHtmlPath)) {
        return next();
      }
      res.setHeader('Cache-Control', 'no-cache');
      return res.sendFile(indexHtmlPath);
    });
  }

  // Global Express error handler
  app.use((err, _req, res, next) => {
    if (res.headersSent) {
      return next(err);
    }
    if (err?.type === 'entity.parse.failed' || (err instanceof SyntaxError && err?.status === 400)) {
      return res.status(400).json({ error: 'Invalid JSON payload' });
    }
    if (err?.type === 'entity.too.large' || err?.status === 413) {
      return res.status(413).json({ error: 'Request payload too large' });
    }
    if (err?.code === 11000) {
      return res.status(409).json({ error: 'Duplicate resource conflict' });
    }
    if (err?.name === 'CastError') {
      return res.status(400).json({ error: 'Invalid identifier format' });
    }
    if (err?.name === 'ValidationError') {
      return res.status(400).json({ error: err.message || 'Validation failed' });
    }

    const status = Number.isInteger(err?.status)
      ? err.status
      : Number.isInteger(err?.statusCode)
        ? err.statusCode
        : 500;

    if (status >= 500) {
      console.error('[server] Unhandled error:', err);
    }

    const message =
      status >= 500 && env.isProd
        ? 'Internal server error'
        : err?.message || 'Internal server error';

    return res.status(status).json({ error: message });
  });

  return app;
}

export const app = createApp();
export default app;

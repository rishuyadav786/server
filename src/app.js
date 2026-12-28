import express from 'express';
import cors from 'cors';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import conversationsRouter from './routes/conversations.js';
import chatRouter from './routes/chat.js';
import modelsRouter from './routes/models.js';
import uploadsRouter from './routes/uploads.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const uploadsDir = process.env.UPLOADS_DIR || path.join(__dirname, '..', 'uploads');
fs.mkdirSync(uploadsDir, { recursive: true });

const allowedOrigins = new Set([
  'https://rishubot.amplify.app',
  'http://localhost:4200',
  ...(process.env.CORS_ORIGIN ?? '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),
]);

export function createApp() {
  const app = express();

  app.use(
    cors({
      origin(origin, callback) {
        callback(null, origin && allowedOrigins.has(origin) ? origin : false);
      },
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization'],
    }),
  );
  app.use(express.json({ limit: '2mb' }));
  app.use('/uploads', express.static(uploadsDir));

  app.get('/', (_req, res) => res.json({ ok: true, service: 'rishubot-server' }));
  app.get('/api/health', (_req, res) => res.json({ ok: true }));
  app.use('/api/conversations', conversationsRouter);
  app.use('/api/chat', chatRouter);
  app.use('/api/models', modelsRouter);
  app.use('/api/uploads', uploadsRouter);

  app.use((req, res) => {
    res.status(404).json({ error: `Not found: ${req.method} ${req.path}` });
  });

  // eslint-disable-next-line no-unused-vars
  app.use((err, _req, res, _next) => {
    console.error('[rishubot-server] unhandled error:', err);
    if (!res.headersSent) res.status(500).json({ error: 'Internal server error' });
  });

  return app;
}

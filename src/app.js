import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import morgan from 'morgan';
import { env } from './config/env.js';
import { errorHandler, notFoundHandler } from './middlewares/errorHandler.js';
import { apiGeneralLimiter } from './middlewares/rateLimiter.js';
import { sanitizeRequest } from './middlewares/sanitize.js';
import v1Routes from './routes/v1/index.js';

export function createApp() {
  const app = express();

  // Required behind reverse proxies (Render, Railway, Nginx)
  app.set('trust proxy', 1);

  app.use(helmet());

  const allowedOrigins = env.ALLOWED_ORIGIN.split(',')
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter(Boolean);

  app.use(
    cors({
      origin(origin, callback) {
        const normalizedOrigin = origin?.replace(/\/+$/, '');
        if (
          !origin ||
          allowedOrigins.includes('*') ||
          allowedOrigins.includes(normalizedOrigin)
        ) {
          return callback(null, true);
        }
        return callback(new Error(`Origin not allowed by CORS: ${origin}`));
      },
      credentials: true,
    })
  );

  if (env.NODE_ENV !== 'test') {
    app.use(morgan(env.NODE_ENV === 'production' ? 'combined' : 'dev'));
  }

  app.use(express.json({ limit: '5mb' }));
  app.use(express.urlencoded({ extended: true, limit: '5mb' }));
  app.use(cookieParser());
  app.use(sanitizeRequest);

  app.get('/', (_req, res) => {
    res.status(200).json({
      ok: true,
      name: 'Tahoun — All in One Store API',
      version: '1.0.0',
      health: '/api/v1/health',
      docs: 'See README.md and ../BACKEND_REQUIREMENTS.md',
    });
  });

  app.use('/api/v1', apiGeneralLimiter, v1Routes);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

const app = createApp();
export default app;

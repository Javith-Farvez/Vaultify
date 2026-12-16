import express, { Express } from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import { env } from './config/environment.js';
import { apiRateLimiter } from './middleware/rateLimit.middleware.js';
import { centralErrorMiddleware } from './middleware/error.middleware.js';
import { ForbiddenError } from './utils/errors.js';
import apiRouter from './routes/index.js';

export const createApp = (): Express => {
  const app = express();

  // Trust single reverse proxy hop in production (Render / Railway / Nginx) for TLS & rate limiting
  if (env.NODE_ENV === 'production') {
    app.set('trust proxy', 1);
    app.use((req, res, next) => {
      if (req.path === '/api/health') {
        next();
        return;
      }
      const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
      if (!isHttps) {
        res.status(403).json({
          success: false,
          error: {
            code: 'HTTPS_REQUIRED',
            message: 'Encrypted HTTPS connection is required in production.',
          },
        });
        return;
      }
      next();
    });
  }

  const allowedOrigins = [
    ...env.FRONTEND_URL.split(','),
    ...env.EXTENSION_ORIGINS.split(','),
  ]
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter(Boolean);

  // 1. Defense-in-Depth Security Headers with Helmet
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          imgSrc: ["'self'", 'data:', 'blob:'],
          connectSrc: ["'self'", ...allowedOrigins],
          fontSrc: ["'self'"],
          objectSrc: ["'none'"],
          mediaSrc: ["'self'"],
          frameSrc: ["'none'"],
        },
      },
      crossOriginEmbedderPolicy: false,
      crossOriginResourcePolicy: { policy: 'same-site' },
      dnsPrefetchControl: { allow: false },
      frameguard: { action: 'deny' },
      hsts: {
        maxAge: 31536000,
        includeSubDomains: true,
        preload: true,
      },
      noSniff: true,
      referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
      xssFilter: true,
    })
  );

  // 2. Strict CORS Configuration
  app.use(
    cors({
      origin: (origin, callback) => {
        const normalizedOrigin = origin?.replace(/\/+$/, '');
        if (
          !normalizedOrigin ||
          allowedOrigins.includes(normalizedOrigin) ||
          env.NODE_ENV === 'development' ||
          env.NODE_ENV === 'test'
        ) {
          callback(null, true);
        } else {
          callback(new ForbiddenError('Blocked by CORS policy'));
        }
      },
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'X-Device-Id', 'X-Vaultify-Client'],
      exposedHeaders: ['X-RateLimit-Limit', 'X-RateLimit-Remaining', 'X-RateLimit-Reset'],
      maxAge: 86400,
    })
  );

  // 3. Body parsers with defensive size constraints (2MB max for encrypted vault blobs)
  app.use(express.json({ limit: '2mb' }));
  app.use(express.urlencoded({ extended: true, limit: '2mb' }));
  app.use(cookieParser());

  // 4. Global Rate Limiter
  app.use('/api', apiRateLimiter);

  // 5. Mount API Routes under /api
  app.use('/api', apiRouter);

  // 6. Centralized Error Handler
  app.use(centralErrorMiddleware);

  return app;
};

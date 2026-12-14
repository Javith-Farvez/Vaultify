import rateLimit from 'express-rate-limit';
import { env } from '../config/environment.js';
import { sendError } from '../utils/responses.js';

/**
 * Standard API rate limiter (general endpoints)
 */
export const apiRateLimiter = rateLimit({
  windowMs: env.RATE_LIMIT_WINDOW_MS,
  max: env.NODE_ENV === 'test' ? 1000 : env.RATE_LIMIT_MAX,
  // Exempt load-balancer / Render health probes from global API IP throttling
  skip: (req) => req.path === '/health' || req.originalUrl === '/api/health',
  standardHeaders: true,
  legacyHeaders: false,
  handler: (_req, res) => {
    sendError(
      res,
      'RATE_LIMIT_EXCEEDED',
      'Too many requests. Please slow down and try again later.',
      429
    );
  },
});

/**
 * Strict authentication rate limiter (credential stuffing defense)
 */
export const authRateLimiter = rateLimit({
  windowMs: env.NODE_ENV === 'test' ? 1000 : 15 * 60 * 1000, // 15 mins
  max: env.NODE_ENV === 'test' ? 100 : env.AUTH_RATE_LIMIT_MAX,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (_req, res) => {
    sendError(
      res,
      'AUTH_RATE_LIMIT_EXCEEDED',
      'Too many authentication requests. Access is temporarily throttled for security.',
      429
    );
  },
});


import rateLimit from 'express-rate-limit';
import { env } from '../config/env.js';
import { sendError } from '../utils/response.js';

/**
 * Standard API Rate Limiter
 * Applied globally to regular endpoints to prevent volumetric resource exhaustion.
 */
export const apiRateLimiter = rateLimit({
  windowMs: env.RATE_LIMIT_WINDOW_MS,
  max: env.RATE_LIMIT_MAX,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (_req, res) => {
    sendError(
      res,
      'RATE_LIMIT_EXCEEDED',
      'Too many requests from this IP address. Please try again later.',
      429
    );
  },
});

/**
 * Strict Rate Limiter for Authentication and Cryptographic endpoints
 * Applied to login, pre-login, and registration to thwart credential stuffing and brute-forcing.
 */
export const authRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: env.AUTH_RATE_LIMIT_MAX,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (_req, res) => {
    sendError(
      res,
      'AUTH_RATE_LIMIT_EXCEEDED',
      'Too many authentication attempts. Account access is temporarily throttled for security.',
      429
    );
  },
});


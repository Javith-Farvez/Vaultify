import { Request, Response, NextFunction } from 'express';
import { AppError } from '../utils/errors.js';
import { sendError } from '../utils/responses.js';
import { env } from '../config/environment.js';
import { logger } from '../utils/logger.js';

const isDatabaseUnavailableError = (err: unknown): boolean => {
  if (!err || typeof err !== 'object') return false;
  const anyErr = err as { name?: string; code?: string; message?: string };
  if (anyErr.name === 'PrismaClientInitializationError') return true;
  if (anyErr.code === 'P1001' || anyErr.code === 'P1002' || anyErr.code === 'P1008' || anyErr.code === 'P1017') {
    return true;
  }
  const msg = String(anyErr.message || '').toLowerCase();
  return (
    msg.includes("can't reach database server") ||
    msg.includes('connection refused') ||
    msg.includes('econnrefused')
  );
};

/**
 * Central Error Handling Middleware
 * Guarantees zero internal stack trace leakage in non-development modes
 * and provides consistent JSON envelopes.
 */
export const centralErrorMiddleware = (
  err: Error | AppError,
  req: Request,
  res: Response,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  _next: NextFunction
): void => {
  // Operational errors (trusted known domain exceptions)
  if (err instanceof AppError && err.isOperational) {
    sendError(res, err.code, err.message, err.statusCode, err.details);
    return;
  }

  // Prisma / PostgreSQL unavailability (never expose internal DB host/port like localhost:5432)
  if (isDatabaseUnavailableError(err)) {
    logger.error('Database connectivity error during API request', {
      url: req.originalUrl,
      method: req.method,
      code: (err as any)?.code || 'DATABASE_UNAVAILABLE',
    });
    sendError(
      res,
      'DATABASE_UNAVAILABLE',
      'Vaultify server database is temporarily unreachable. Start PostgreSQL and retry sync.',
      503
    );
    return;
  }

  // SyntaxError from body-parser
  if ('type' in err && err.type === 'entity.parse.failed') {
    sendError(res, 'INVALID_JSON', 'Malformed JSON payload provided', 400);
    return;
  }

  // Payload too large
  if ('type' in err && err.type === 'entity.too.large') {
    sendError(res, 'PAYLOAD_TOO_LARGE', 'Payload size exceeds server limits', 413);
    return;
  }

  // Unhandled / system errors
  const isDev = env.NODE_ENV === 'development';
  logger.error('Unhandled server error', {
    message: err.message,
    url: req.originalUrl,
    method: req.method,
    stack: isDev ? err.stack : undefined,
  });

  sendError(
    res,
    'INTERNAL_SERVER_ERROR',
    isDev ? err.message : 'An unexpected error occurred. The incident has been recorded securely.',
    500
  );
};


import { Request, Response, NextFunction } from 'express';
import { AppError } from '../utils/errors.js';
import { sendError } from '../utils/responses.js';
import { env } from '../config/environment.js';
import { logger } from '../utils/logger.js';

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


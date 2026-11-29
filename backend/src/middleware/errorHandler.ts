import { Request, Response, NextFunction } from 'express';
import { AppError } from '../utils/errors.js';
import { sendError } from '../utils/response.js';
import { env } from '../config/env.js';

/**
 * Central Error Handler Middleware
 * Normalizes all uncaught errors, prevents stack trace leakage in non-development modes,
 * and maintains consistent JSON error responses.
 */
export const centralErrorHandler = (
  err: Error | AppError,
  req: Request,
  res: Response,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  _next: NextFunction
): void => {
  // Operational errors (trusted known application exceptions)
  if (err instanceof AppError && err.isOperational) {
    sendError(res, err.code, err.message, err.statusCode, err.details);
    return;
  }

  // SyntaxError from body-parser
  if ('type' in err && err.type === 'entity.parse.failed') {
    sendError(res, 'INVALID_JSON', 'Malformed JSON payload provided', 400);
    return;
  }

  // Unhandled / programmer errors
  const isDev = env.NODE_ENV === 'development';
  console.error('💥 Unhandled Application Error:', {
    message: err.message,
    stack: isDev ? err.stack : undefined,
    url: req.originalUrl,
    method: req.method,
  });

  sendError(
    res,
    'INTERNAL_SERVER_ERROR',
    isDev ? err.message : 'An unexpected security-handled error occurred on the server',
    500,
    isDev ? { stack: err.stack } : undefined
  );
};


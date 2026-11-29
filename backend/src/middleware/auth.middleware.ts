import { Request, Response, NextFunction } from 'express';
import { SessionService, SESSION_COOKIE_NAME } from '../services/session.service.js';
import { UnauthorizedError } from '../utils/errors.js';

/**
 * Authentication Middleware
 * Enforces authenticated session validation via secure HttpOnly cookie or Bearer token.
 * Populates req.user and req.sessionId upon valid unexpired session.
 */
export const requireAuth = async (
  req: Request,
  _res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    let token = req.cookies?.[SESSION_COOKIE_NAME];

    // Fallback to Bearer token for programmatic API clients / automated testing
    if (!token && req.headers.authorization?.startsWith('Bearer ')) {
      token = req.headers.authorization.substring(7);
    }

    if (!token) {
      throw new UnauthorizedError('Authentication session required');
    }

    const session = await SessionService.validateSession(token);
    if (!session) {
      throw new UnauthorizedError('Authentication session expired or invalid');
    }

    req.user = session.user;
    req.sessionId = session.id;
    next();
  } catch (err) {
    next(err);
  }
};


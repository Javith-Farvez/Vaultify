import { Request, Response, NextFunction } from 'express';
import { AuthService } from '../services/auth.service.js';
import { SessionService, SESSION_COOKIE_NAME } from '../services/session.service.js';
import { sendSuccess } from '../utils/responses.js';
import { env } from '../config/environment.js';
import { UnauthorizedError } from '../utils/errors.js';

export const getCookieOptions = (expiresAt?: Date) => ({
  httpOnly: true,
  secure: env.NODE_ENV === 'production' || env.COOKIE_SAME_SITE === 'none',
  sameSite: env.COOKIE_SAME_SITE,
  ...(expiresAt ? { expires: expiresAt } : {}),
  path: '/',
});

export class AuthController {
  /**
   * POST /api/auth/register
   */
  public static async register(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const user = await AuthService.register(req.body);
      sendSuccess(res, user, 201, 'User account created successfully');
    } catch (err) {
      next(err);
    }
  }

  /**
   * POST /api/auth/challenge
   */
  public static async challenge(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const challengeData = await AuthService.requestChallenge(req.body.email);
      sendSuccess(res, challengeData, 200, 'Authentication challenge issued');
    } catch (err) {
      next(err);
    }
  }

  /**
   * POST /api/auth/login
   */
  public static async login(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const user = await AuthService.login(req.body);

      // Create session
      const { rawToken, expiresAt, sessionId } = await SessionService.createSession(
        user.id,
        req.headers['user-agent'],
        req.ip
      );

      // Set HttpOnly session cookie
      res.cookie(SESSION_COOKIE_NAME, rawToken, getCookieOptions(expiresAt));

      const clientType = req.headers['x-vaultify-client'];
      const isTokenClient = clientType === 'browser-extension' || clientType === 'mobile-app';

      sendSuccess(
        res,
        {
          user,
          session: {
            id: sessionId,
            expiresAt: expiresAt.toISOString(),
          },
          ...(isTokenClient ? { token: rawToken } : {}),
        },
        200,
        'Authentication successful'
      );
    } catch (err) {
      next(err);
    }
  }

  /**
   * POST /api/auth/logout
   */
  public static async logout(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      let rawToken = req.cookies?.[SESSION_COOKIE_NAME];
      if (!rawToken && req.headers.authorization?.startsWith('Bearer ')) {
        rawToken = req.headers.authorization.substring(7);
      }
      if (rawToken) {
        const session = await SessionService.validateSession(rawToken);
        if (session) {
          await SessionService.revokeSession(session.id);
        }
      }

      res.clearCookie(SESSION_COOKIE_NAME, getCookieOptions());

      sendSuccess(res, null, 200, 'Logged out successfully');
    } catch (err) {
      next(err);
    }
  }

  /**
   * POST /api/auth/refresh
   */
  public static async refresh(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      let rawToken = req.cookies?.[SESSION_COOKIE_NAME];
      if (!rawToken && req.headers.authorization?.startsWith('Bearer ')) {
        rawToken = req.headers.authorization.substring(7);
      }
      if (!rawToken) {
        throw new UnauthorizedError('No active session token provided');
      }

      const session = await SessionService.validateSession(rawToken);
      if (!session) {
        res.clearCookie(SESSION_COOKIE_NAME, getCookieOptions());
        throw new UnauthorizedError('Session has expired or is invalid');
      }

      // Rotate session token
      const { rawToken: newToken, expiresAt } = await SessionService.rotateSession(session.id);
      res.cookie(SESSION_COOKIE_NAME, newToken, getCookieOptions(expiresAt));
      const clientType = req.headers['x-vaultify-client'];
      const isTokenClient = clientType === 'browser-extension' || clientType === 'mobile-app';

      sendSuccess(
        res,
        {
          sessionId: session.id,
          expiresAt: expiresAt.toISOString(),
          user: session.user,
          ...(isTokenClient ? { token: newToken } : {}),
        },
        200,
        'Session rotated successfully'
      );
    } catch (err) {
      next(err);
    }
  }

  /**
   * GET /api/auth/me
   */
  public static async me(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) {
        throw new UnauthorizedError('Unauthorized');
      }
      sendSuccess(res, req.user, 200);
    } catch (err) {
      next(err);
    }
  }

  /**
   * POST /api/auth/change-password
   */
  public static async changePassword(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) {
        throw new UnauthorizedError('Authentication required');
      }
      const data = await AuthService.changeMasterPassword(
        req.user.id,
        req.sessionId,
        req.body
      );
      sendSuccess(res, data, 200, 'Master Password updated and vault re-encrypted atomically');
    } catch (err) {
      next(err);
    }
  }
}

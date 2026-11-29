import { Request, Response, NextFunction } from 'express';
import { SecurityService } from '../services/security.service.js';
import { sendSuccess } from '../utils/responses.js';
import { UnauthorizedError } from '../utils/errors.js';

export class SecurityController {
  /**
   * GET /api/security/sessions
   * Lists all active sessions for current user.
   */
  public static async getSessions(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) {
        throw new UnauthorizedError('Authentication required');
      }
      const sessions = await SecurityService.getUserSessions(req.user.id, req.sessionId);
      sendSuccess(res, sessions, 200);
    } catch (err) {
      next(err);
    }
  }

  /**
   * DELETE /api/security/sessions/:id
   * Revokes a specific session belonging to current user.
   */
  public static async revokeSession(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) {
        throw new UnauthorizedError('Authentication required');
      }
      const targetId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
      const result = await SecurityService.revokeUserSession(req.user.id, targetId);
      sendSuccess(res, result, 200, 'Session revoked');
    } catch (err) {
      next(err);
    }
  }

  /**
   * GET /api/security/events
   * Returns security event audit logs for current user.
   */
  public static async getSecurityEvents(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) {
        throw new UnauthorizedError('Authentication required');
      }
      const events = await SecurityService.getUserSecurityEvents(req.user.id);
      sendSuccess(res, events, 200);
    } catch (err) {
      next(err);
    }
  }
}

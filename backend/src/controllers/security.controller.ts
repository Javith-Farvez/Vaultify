import { Request, Response, NextFunction } from 'express';
import { SecurityService } from '../services/security.service.js';
import { sendSuccess } from '../utils/responses.js';
import { UnauthorizedError, ValidationError } from '../utils/errors.js';
import { uuidSchema } from '../validators/common.validator.js';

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
      const parsedId = uuidSchema.safeParse(targetId);
      if (!parsedId.success) {
        throw new ValidationError('Invalid session UUID format');
      }
      const result = await SecurityService.revokeUserSession(req.user.id, parsedId.data);
      sendSuccess(res, result, 200, 'Session revoked');
    } catch (err) {
      next(err);
    }
  }

  /**
   * DELETE /api/security/sessions
   * Revokes all other active sessions for the current user.
   */
  public static async revokeAllOtherSessions(
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      if (!req.user) {
        throw new UnauthorizedError('Authentication required');
      }
      const result = await SecurityService.revokeAllOtherSessions(req.user.id, req.sessionId);
      sendSuccess(res, result, 200, result.message);
    } catch (err) {
      next(err);
    }
  }

  /**
   * POST /api/security/events/vault-locked
   * Records a vault lock event.
   */
  public static async recordVaultLocked(
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      if (!req.user) {
        throw new UnauthorizedError('Authentication required');
      }
      const reason = req.body?.reason === 'auto_lock' ? 'auto_lock' : 'manual';
      const result = await SecurityService.recordVaultLockedEvent(req.user.id, reason);
      sendSuccess(res, result, 200);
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

import { Request, Response, NextFunction } from 'express';
import { EmergencyService } from '../services/emergency.service.js';
import { sendSuccess } from '../utils/responses.js';
import { UnauthorizedError } from '../utils/errors.js';

export class EmergencyController {
  public static async invite(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) throw new UnauthorizedError('Authentication required');
      const data = await EmergencyService.inviteContact(req.user.id, req.body);
      sendSuccess(res, data, 201, 'Emergency contact invited');
    } catch (err) {
      next(err);
    }
  }

  public static async listOwned(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) throw new UnauthorizedError('Authentication required');
      const data = await EmergencyService.listOwnedGrants(req.user.id);
      sendSuccess(res, data, 200);
    } catch (err) {
      next(err);
    }
  }

  public static async listReceived(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) throw new UnauthorizedError('Authentication required');
      const data = await EmergencyService.listContactGrants(req.user.id);
      sendSuccess(res, data, 200);
    } catch (err) {
      next(err);
    }
  }

  public static async accept(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) throw new UnauthorizedError('Authentication required');
      const data = await EmergencyService.acceptInvitation(req.user.id, String(req.params.id));
      sendSuccess(res, data, 200, 'Emergency invitation accepted');
    } catch (err) {
      next(err);
    }
  }

  public static async confirm(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) throw new UnauthorizedError('Authentication required');
      const data = await EmergencyService.confirmAndArmGrant(
        req.user.id,
        String(req.params.id),
        req.body
      );
      sendSuccess(res, data, 200, 'Emergency vault material encrypted and authorized');
    } catch (err) {
      next(err);
    }
  }

  public static async requestAccess(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) throw new UnauthorizedError('Authentication required');
      const data = await EmergencyService.requestAccess(req.user.id, String(req.params.id));
      sendSuccess(res, data, 200, 'Emergency access waiting period started');
    } catch (err) {
      next(err);
    }
  }

  public static async approve(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) throw new UnauthorizedError('Authentication required');
      const data = await EmergencyService.approveRequest(req.user.id, String(req.params.id));
      sendSuccess(res, data, 200, 'Emergency access granted');
    } catch (err) {
      next(err);
    }
  }

  public static async reject(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) throw new UnauthorizedError('Authentication required');
      const data = await EmergencyService.rejectRequest(req.user.id, String(req.params.id));
      sendSuccess(res, data, 200, 'Emergency access request cancelled');
    } catch (err) {
      next(err);
    }
  }

  public static async revoke(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) throw new UnauthorizedError('Authentication required');
      const data = await EmergencyService.revokeGrant(req.user.id, String(req.params.id));
      sendSuccess(res, data, 200, 'Emergency grant revoked');
    } catch (err) {
      next(err);
    }
  }

  public static async fetchPayload(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) throw new UnauthorizedError('Authentication required');
      const data = await EmergencyService.fetchAuthorizedPayload(
        req.user.id,
        String(req.params.id)
      );
      sendSuccess(res, data, 200);
    } catch (err) {
      next(err);
    }
  }
}


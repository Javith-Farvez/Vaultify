import { Request, Response, NextFunction } from 'express';
import { SharingService } from '../services/sharing.service.js';
import { sendSuccess } from '../utils/responses.js';
import { UnauthorizedError } from '../utils/errors.js';

export class SharingController {
  public static async getMyKeys(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) throw new UnauthorizedError('Authentication required');
      const data = await SharingService.getMyKeys(req.user.id);
      sendSuccess(res, data, 200);
    } catch (err) {
      next(err);
    }
  }

  public static async saveMyKeys(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) throw new UnauthorizedError('Authentication required');
      const data = await SharingService.saveMyKeys(req.user.id, req.body);
      sendSuccess(res, data, 200, 'Sharing keypair registered');
    } catch (err) {
      next(err);
    }
  }

  public static async getRecipientKey(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) throw new UnauthorizedError('Authentication required');
      const email = String(req.query.email || '');
      const data = await SharingService.getRecipientPublicKey(req.user.id, email);
      sendSuccess(res, data, 200);
    } catch (err) {
      next(err);
    }
  }

  public static async createShare(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) throw new UnauthorizedError('Authentication required');
      const data = await SharingService.createShare(req.user.id, req.body);
      sendSuccess(res, data, 201, 'Credential shared zero-knowledge');
    } catch (err) {
      next(err);
    }
  }

  public static async listSent(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) throw new UnauthorizedError('Authentication required');
      const data = await SharingService.listSentShares(req.user.id);
      sendSuccess(res, data, 200);
    } catch (err) {
      next(err);
    }
  }

  public static async listReceived(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) throw new UnauthorizedError('Authentication required');
      const data = await SharingService.listReceivedShares(req.user.id);
      sendSuccess(res, data, 200);
    } catch (err) {
      next(err);
    }
  }

  public static async revokeShare(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) throw new UnauthorizedError('Authentication required');
      const data = await SharingService.revokeShare(req.user.id, String(req.params.id));
      sendSuccess(res, data, 200, 'Credential share revoked');
    } catch (err) {
      next(err);
    }
  }
}


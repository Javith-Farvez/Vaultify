import { Request, Response, NextFunction } from 'express';
import { AttachmentService } from '../services/attachment.service.js';
import { sendSuccess } from '../utils/responses.js';
import { UnauthorizedError } from '../utils/errors.js';

export class AttachmentController {
  public static async create(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) throw new UnauthorizedError('Authentication required');
      const data = await AttachmentService.createAttachment(req.user.id, req.body);
      sendSuccess(res, data, 201, 'Encrypted file attachment stored');
    } catch (err) {
      next(err);
    }
  }

  public static async listByItem(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) throw new UnauthorizedError('Authentication required');
      const data = await AttachmentService.listByItem(
        req.user.id,
        String(req.params.vaultItemId)
      );
      sendSuccess(res, data, 200);
    } catch (err) {
      next(err);
    }
  }

  public static async download(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) throw new UnauthorizedError('Authentication required');
      const data = await AttachmentService.downloadAttachment(req.user.id, String(req.params.id));
      sendSuccess(res, data, 200);
    } catch (err) {
      next(err);
    }
  }

  public static async remove(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) throw new UnauthorizedError('Authentication required');
      const data = await AttachmentService.deleteAttachment(req.user.id, String(req.params.id));
      sendSuccess(res, data, 200, 'Attachment deleted');
    } catch (err) {
      next(err);
    }
  }
}


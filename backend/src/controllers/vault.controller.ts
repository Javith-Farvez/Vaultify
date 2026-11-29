import { Request, Response, NextFunction } from 'express';
import { VaultService } from '../services/vault.service.js';
import { sendSuccess } from '../utils/responses.js';
import { UnauthorizedError } from '../utils/errors.js';

export class VaultController {
  /**
   * GET /api/vault
   * Retrieves user's encrypted vault blob without decrypting.
   */
  public static async getVault(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) {
        throw new UnauthorizedError('Authentication required');
      }
      const vault = await VaultService.getVault(req.user.id);
      sendSuccess(res, vault, 200, 'Encrypted vault retrieved');
    } catch (err) {
      next(err);
    }
  }

  /**
   * PUT /api/vault
   * Updates encrypted vault blob with version concurrency validation.
   */
  public static async updateVault(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) {
        throw new UnauthorizedError('Authentication required');
      }
      const updated = await VaultService.updateVault(req.user.id, req.body);
      sendSuccess(res, updated, 200, 'Encrypted vault updated successfully');
    } catch (err) {
      next(err);
    }
  }

  /**
   * POST /api/vault
   * Initializes vault for user.
   */
  public static async initializeVault(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) {
        throw new UnauthorizedError('Authentication required');
      }
      const vault = await VaultService.initializeVault(req.user.id, req.body.initialPayload);
      sendSuccess(res, vault, 201, 'Vault initialized');
    } catch (err) {
      next(err);
    }
  }
}


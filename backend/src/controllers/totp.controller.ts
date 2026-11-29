import { Request, Response, NextFunction } from 'express';
import { TotpService } from '../services/totp.service.js';
import { sendSuccess } from '../utils/responses.js';
import { UnauthorizedError, ValidationError } from '../utils/errors.js';

export class TotpController {
  /**
   * POST /api/auth/2fa/setup
   * Initiates 2FA setup, returning secret, otpAuthUrl, and recovery codes.
   */
  public static async setup(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) throw new UnauthorizedError('Authentication required');
      const data = await TotpService.setup2FA(req.user.id);
      sendSuccess(res, data, 200, '2FA setup initiated');
    } catch (err) {
      next(err);
    }
  }

  /**
   * POST /api/auth/2fa/enable
   * Verifies initial 6-digit TOTP code and activates 2FA.
   */
  public static async enable(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) throw new UnauthorizedError('Authentication required');
      const { code } = req.body;
      if (!code || typeof code !== 'string') {
        throw new ValidationError('6-digit code is required');
      }
      const result = await TotpService.enable2FA(req.user.id, code.trim());
      sendSuccess(res, result, 200, '2FA activated successfully');
    } catch (err) {
      next(err);
    }
  }

  /**
   * POST /api/auth/2fa/disable
   * Deactivates 2FA after code or recovery code verification.
   */
  public static async disable(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) throw new UnauthorizedError('Authentication required');
      const { code } = req.body;
      if (!code || typeof code !== 'string') {
        throw new ValidationError('Verification code is required');
      }
      const result = await TotpService.disable2FA(req.user.id, code.trim());
      sendSuccess(res, result, 200, '2FA disabled');
    } catch (err) {
      next(err);
    }
  }
}


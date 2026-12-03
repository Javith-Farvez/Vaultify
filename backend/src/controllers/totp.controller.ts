import { Request, Response, NextFunction } from 'express';
import { TotpService } from '../services/totp.service.js';
import { AuthService } from '../services/auth.service.js';
import { SessionService, SESSION_COOKIE_NAME } from '../services/session.service.js';
import { getCookieOptions } from './auth.controller.js';
import { sendSuccess } from '../utils/responses.js';
import { UnauthorizedError, ValidationError } from '../utils/errors.js';

export class TotpController {
  /**
   * POST /api/2fa/setup (and /api/auth/2fa/setup)
   * Initiates 2FA setup, returning secret, otpAuthUrl, qrCodeDataUrl, and 10 recovery codes.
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
   * POST /api/2fa/verify (and /api/auth/2fa/enable)
   * Supports:
   * 1) Authenticated enrollment verification: { code } -> activates 2FA
   * 2) Two-step login completion: { twoFactorToken, code } -> issues full session
   */
  public static async verify(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { twoFactorToken, code } = req.body;
      if (!code || typeof code !== 'string') {
        throw new ValidationError('6-digit code is required');
      }

      if (twoFactorToken && typeof twoFactorToken === 'string') {
        const user = await AuthService.completeTwoFactorLogin(twoFactorToken, code.trim(), 'totp');
        const userAgent = req.headers['user-agent'];
        const ipAddress = req.ip || req.socket.remoteAddress;
        const { rawToken, sessionId, expiresAt } = await SessionService.createSession(
          user.id,
          userAgent,
          ipAddress
        );
        res.cookie(SESSION_COOKIE_NAME, rawToken, getCookieOptions(expiresAt));
        const clientType = req.headers['x-vaultify-client'];
        const isTokenClient = clientType === 'browser-extension' || clientType === 'mobile-app';
        sendSuccess(
          res,
          {
            user,
            session: { id: sessionId, expiresAt: expiresAt.toISOString() },
            ...(isTokenClient ? { token: rawToken } : {}),
          },
          200,
          '2FA verification successful'
        );
        return;
      }

      if (!req.user) throw new UnauthorizedError('Authentication required');
      const result = await TotpService.enable2FA(req.user.id, code.trim());
      sendSuccess(res, result, 200, '2FA activated successfully');
    } catch (err) {
      next(err);
    }
  }

  /**
   * Alias for /api/auth/2fa/enable
   */
  public static async enable(req: Request, res: Response, next: NextFunction): Promise<void> {
    return TotpController.verify(req, res, next);
  }

  /**
   * POST /api/2fa/disable (and /api/auth/2fa/disable)
   * Deactivates 2FA after reauthentication (code, recovery code, or ZK challenge-response).
   */
  public static async disable(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) throw new UnauthorizedError('Authentication required');
      const { code, challenge, clientResponse } = req.body;
      if ((!code || typeof code !== 'string') && (!challenge || !clientResponse)) {
        throw new ValidationError('Reauthentication code or challenge-response is required');
      }
      const result = await TotpService.disable2FA(req.user.id, {
        code: typeof code === 'string' ? code.trim() : undefined,
        challenge: typeof challenge === 'string' ? challenge : undefined,
        clientResponse: typeof clientResponse === 'string' ? clientResponse : undefined,
      });
      sendSuccess(res, result, 200, '2FA disabled');
    } catch (err) {
      next(err);
    }
  }

  /**
   * POST /api/2fa/recovery/verify
   * Verifies a single-use recovery code for 2-step login or authenticated check.
   */
  public static async verifyRecovery(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { twoFactorToken, recoveryCode, code } = req.body;
      const rawCode = recoveryCode || code;
      if (!rawCode || typeof rawCode !== 'string') {
        throw new ValidationError('Recovery code is required');
      }

      if (twoFactorToken && typeof twoFactorToken === 'string') {
        const user = await AuthService.completeTwoFactorLogin(
          twoFactorToken,
          rawCode.trim(),
          'recovery'
        );
        const userAgent = req.headers['user-agent'];
        const ipAddress = req.ip || req.socket.remoteAddress;
        const { rawToken, sessionId, expiresAt } = await SessionService.createSession(
          user.id,
          userAgent,
          ipAddress
        );
        res.cookie(SESSION_COOKIE_NAME, rawToken, getCookieOptions(expiresAt));
        const clientType = req.headers['x-vaultify-client'];
        const isTokenClient = clientType === 'browser-extension' || clientType === 'mobile-app';
        sendSuccess(
          res,
          {
            user,
            session: { id: sessionId, expiresAt: expiresAt.toISOString() },
            ...(isTokenClient ? { token: rawToken } : {}),
          },
          200,
          'Recovery code verified'
        );
        return;
      }

      if (!req.user) throw new UnauthorizedError('Authentication required');
      const ok = await TotpService.consumeRecoveryCode(req.user.id, rawCode.trim());
      if (!ok) {
        throw new UnauthorizedError('Invalid or already used recovery code');
      }
      sendSuccess(res, { verified: true }, 200, 'Recovery code verified');
    } catch (err) {
      next(err);
    }
  }

  /**
   * POST /api/2fa/recovery/regenerate (and /api/auth/2fa/recovery/regenerate)
   * Regenerates 10 new single-use recovery codes after reauthentication.
   */
  public static async regenerateRecovery(
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      if (!req.user) throw new UnauthorizedError('Authentication required');
      const { code, challenge, clientResponse } = req.body;
      if ((!code || typeof code !== 'string') && (!challenge || !clientResponse)) {
        throw new ValidationError('Reauthentication code or challenge-response is required');
      }
      const data = await TotpService.regenerateRecoveryCodes(req.user.id, {
        code: typeof code === 'string' ? code.trim() : undefined,
        challenge: typeof challenge === 'string' ? challenge : undefined,
        clientResponse: typeof clientResponse === 'string' ? clientResponse : undefined,
      });
      sendSuccess(res, data, 200, 'Recovery codes regenerated');
    } catch (err) {
      next(err);
    }
  }
}

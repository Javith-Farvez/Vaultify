import { afterEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import prisma from '../config/database.js';
import { createApp } from '../app.js';
import { env } from '../config/environment.js';
import { SessionService } from '../services/session.service.js';
import { AuthService } from '../services/auth.service.js';
import { TotpService } from '../services/totp.service.js';
import { getCookieOptions } from '../controllers/auth.controller.js';

describe('Phase 2F Process 2 – Auth Cleanup, Cookie Security & 2FA API Contracts', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('SessionService.cleanupExpiredSessions deletes only expired sessions using lt cutoff', async () => {
    const cutoff = new Date('2026-12-14T00:00:00.000Z');
    const deleteManySpy = vi
      .spyOn(prisma.session, 'deleteMany')
      .mockResolvedValueOnce({ count: 4 } as any);

    const deletedCount = await SessionService.cleanupExpiredSessions(cutoff);

    expect(deletedCount).toBe(4);
    expect(deleteManySpy).toHaveBeenCalledWith({
      where: {
        expiresAt: { lt: cutoff },
      },
    });
  });

  it('AuthService.cleanupExpiredChallenges deletes only expired challenges using lt cutoff', async () => {
    const cutoff = new Date('2026-12-14T00:00:00.000Z');
    const deleteManySpy = vi
      .spyOn(prisma.authChallenge, 'deleteMany')
      .mockResolvedValueOnce({ count: 7 } as any);

    const deletedCount = await AuthService.cleanupExpiredChallenges(cutoff);

    expect(deletedCount).toBe(7);
    expect(deleteManySpy).toHaveBeenCalledWith({
      where: {
        expiresAt: { lt: cutoff },
      },
    });
  });

  it('TotpService setup2FA, enable2FA, and disable2FA preserve web fields and expose mobile-compatible aliases', async () => {
    vi.spyOn(prisma.user, 'findUnique')
      .mockResolvedValueOnce({
        id: 'u-1',
        email: 'user@example.invalid',
        twoFactorEnabled: false,
        encryptedTotpSecret: null,
      } as any);
    vi.spyOn(prisma.user, 'update').mockResolvedValue({} as any);
    vi.spyOn(prisma.recoveryCode, 'deleteMany').mockResolvedValue({ count: 0 } as any);
    vi.spyOn(prisma.recoveryCode, 'createMany').mockResolvedValue({ count: 10 } as any);

    const setupResult = await TotpService.setup2FA('u-1');
    expect(setupResult.secret).toBeTruthy();
    expect(setupResult.otpAuthUrl).toContain('otpauth://totp/Vaultify:');
    expect(setupResult.otpauthUrl).toBe(setupResult.otpAuthUrl);
    expect(setupResult.qrCodeDataUrl).toContain('data:image/png;base64,');
    expect(setupResult.qrDataUrl).toBe(setupResult.qrCodeDataUrl);
    expect(setupResult.recoveryCodes).toHaveLength(10);

    const encryptedSecret = TotpService.encryptTotpSecret(setupResult.secret);
    const validCode = TotpService.computeCode(setupResult.secret, Math.floor(Date.now() / 1000 / 30));

    vi.spyOn(prisma.user, 'findUnique')
      .mockResolvedValueOnce({
        id: 'u-1',
        encryptedTotpSecret: encryptedSecret,
        lastTotpStep: null,
        twoFactorEnabled: false,
      } as any)
      .mockResolvedValueOnce({
        id: 'u-1',
        encryptedTotpSecret: encryptedSecret,
        lastTotpStep: null,
        twoFactorEnabled: false,
      } as any);
    vi.spyOn(prisma.securityEvent, 'create').mockResolvedValue({} as any);

    const enableResult = await TotpService.enable2FA('u-1', validCode);
    expect(enableResult.success).toBe(true);
    expect(enableResult.enabled).toBe(true);

    const disableCode = TotpService.computeCode(
      setupResult.secret,
      Math.floor(Date.now() / 1000 / 30) + 1
    );
    vi.spyOn(prisma.user, 'findUnique')
      .mockResolvedValueOnce({
        id: 'u-1',
        twoFactorEnabled: true,
        encryptedTotpSecret: encryptedSecret,
        lastTotpStep: null,
      } as any)
      .mockResolvedValueOnce({
        id: 'u-1',
        twoFactorEnabled: true,
        encryptedTotpSecret: encryptedSecret,
        lastTotpStep: null,
      } as any)
      .mockResolvedValueOnce({
        id: 'u-1',
        twoFactorEnabled: true,
        encryptedTotpSecret: encryptedSecret,
        lastTotpStep: null,
      } as any);

    const disableResult = await TotpService.disable2FA('u-1', { code: disableCode });
    expect(disableResult.success).toBe(true);
    expect(disableResult.enabled).toBe(false);
  });

  it('getCookieOptions sets HttpOnly and enforces Secure when SameSite=None', () => {
    const opts = getCookieOptions(new Date('2026-12-21T00:00:00.000Z'));
    expect(opts.httpOnly).toBe(true);
    expect(opts.path).toBe('/');
    if (opts.sameSite === 'none') {
      expect(opts.secure).toBe(true);
    }
  });

  it('rejects unlisted CORS origins with HTTP 403 Forbidden instead of 500 Internal Server Error in production', async () => {
    const prevNodeEnv = env.NODE_ENV;
    (env as { NODE_ENV: string }).NODE_ENV = 'production';
    try {
      const app = createApp();
      const res = await request(app)
        .options('/api/auth/login')
        .set('Origin', 'https://unlisted.example.invalid')
        .set('Access-Control-Request-Method', 'POST')
        .set('X-Forwarded-Proto', 'https');

      expect(res.status).toBe(403);
      expect(res.body?.error?.code).toBe('FORBIDDEN');
    } finally {
      (env as { NODE_ENV: string }).NODE_ENV = prevNodeEnv;
    }
  });
});


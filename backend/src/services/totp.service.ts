import crypto from 'crypto';
import { generateSecret, generateSync, generateURI } from 'otplib';
import QRCode from 'qrcode';
import prisma from '../config/database.js';
import { env } from '../config/environment.js';
import { UnauthorizedError, ValidationError } from '../utils/errors.js';
import { logger } from '../utils/logger.js';

export interface ReauthInput {
  code?: string;
  challenge?: string;
  clientResponse?: string;
}

export class TotpService {
  /**
   * Generates a cryptographically random 20-byte Base32 secret using otplib.
   */
  public static generateSecret(): string {
    return generateSecret({ length: 20 });
  }

  /**
   * Computes the 6-digit TOTP code for a secret at a specific 30s counter step.
   */
  public static computeCode(secretBase32: string, counter: number): string {
    return generateSync({
      secret: secretBase32,
      epoch: counter * 30,
      period: 30,
      digits: 6,
    });
  }

  /**
   * Verifies a 6-digit TOTP code against a secret with +/- 1 step drift tolerance.
   * Returns the matching counter step if valid, or null if invalid.
   */
  public static verifyCodeWithStep(secretBase32: string, code: string): number | null {
    if (!code || !/^\d{6}$/.test(code)) return null;
    const currentCounter = Math.floor(Date.now() / 1000 / 30);

    for (const delta of [0, -1, 1]) {
      const step = currentCounter + delta;
      const expected = this.computeCode(secretBase32, step);
      const expectedBuf = Buffer.from(expected, 'utf8');
      const actualBuf = Buffer.from(code, 'utf8');
      if (
        expectedBuf.length === actualBuf.length &&
        crypto.timingSafeEqual(expectedBuf, actualBuf)
      ) {
        return step;
      }
    }
    return null;
  }

  /**
   * Verifies a 6-digit TOTP code against a secret with +/- 1 step drift tolerance.
   */
  public static verifyCode(secretBase32: string, code: string): boolean {
    return this.verifyCodeWithStep(secretBase32, code) !== null;
  }

  /**
   * Verifies a user's TOTP code with OTP replay protection (rejects reuse of the same or older step).
   */
  public static async verifyUserTotp(
    userId: string,
    code: string,
    options: { enforceReplayProtection?: boolean } = { enforceReplayProtection: true }
  ): Promise<boolean> {
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user || !user.encryptedTotpSecret) return false;

    const secret = this.decryptTotpSecret(user.encryptedTotpSecret);
    const matchedStep = this.verifyCodeWithStep(secret, code.trim());
    if (matchedStep === null) return false;

    if (
      options.enforceReplayProtection !== false &&
      user.lastTotpStep !== null &&
      matchedStep <= user.lastTotpStep
    ) {
      await prisma.securityEvent.create({
        data: {
          userId,
          eventType: 'TWO_FACTOR_REPLAY_BLOCKED',
          metadata: JSON.stringify({ step: matchedStep }),
        },
      });
      logger.security('Blocked TOTP replay attempt', { userId });
      return false;
    }

    await prisma.user.update({
      where: { id: userId },
      data: { lastTotpStep: matchedStep },
    });

    return true;
  }

  /**
   * Encrypts the raw TOTP secret using the server's TOTP_ENCRYPTION_KEY (AES-256-GCM).
   */
  public static encryptTotpSecret(secret: string): string {
    const iv = crypto.randomBytes(12);
    const key = crypto.createHash('sha256').update(env.TOTP_ENCRYPTION_KEY).digest();
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    let encrypted = cipher.update(secret, 'utf8', 'hex');
    encrypted += cipher.final('hex');
    const tag = cipher.getAuthTag();
    return `${iv.toString('hex')}:${tag.toString('hex')}:${encrypted}`;
  }

  /**
   * Decrypts the stored TOTP secret using the server's TOTP_ENCRYPTION_KEY.
   */
  public static decryptTotpSecret(envelope: string): string {
    const parts = envelope.split(':');
    if (parts.length !== 3) throw new Error('Malformed encrypted TOTP envelope');
    const [ivHex, tagHex, cipherHex] = parts;
    const iv = Buffer.from(ivHex, 'hex');
    const tag = Buffer.from(tagHex, 'hex');
    const key = crypto.createHash('sha256').update(env.TOTP_ENCRYPTION_KEY).digest();
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    let decrypted = decipher.update(cipherHex, 'hex', 'utf8');
    decrypted += decipher.final('utf8');
    return decrypted;
  }

  /**
   * Generates 10 cryptographically random recovery codes and stores only SHA-256 hashes.
   */
  private static async createRecoveryCodesForUser(userId: string): Promise<string[]> {
    const rawRecoveryCodes: string[] = [];
    const recoveryCodeHashes: { userId: string; codeHash: string }[] = [];

    for (let i = 0; i < 10; i++) {
      const code = `${crypto.randomBytes(4).toString('hex')}-${crypto.randomBytes(4).toString('hex')}`.toUpperCase();
      rawRecoveryCodes.push(code);
      const codeHash = crypto.createHash('sha256').update(code).digest('hex');
      recoveryCodeHashes.push({ userId, codeHash });
    }

    await prisma.recoveryCode.deleteMany({ where: { userId } });
    await prisma.recoveryCode.createMany({ data: recoveryCodeHashes });

    return rawRecoveryCodes;
  }

  /**
   * Decrypts the user's stored auth verifier (matching AuthService AES-256-GCM envelope).
   */
  private static decryptVerifier(envelope: string): string {
    const parts = envelope.split(':');
    if (parts.length !== 3) throw new Error('Invalid verifier envelope');
    const [ivHex, tagHex, cipherHex] = parts;
    const iv = Buffer.from(ivHex, 'hex');
    const tag = Buffer.from(tagHex, 'hex');
    const key = crypto.createHash('sha256').update(env.AUTH_PROTOCOL_SECRET).digest();
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    let decrypted = decipher.update(cipherHex, 'hex', 'utf8');
    decrypted += decipher.final('utf8');
    return decrypted;
  }

  /**
   * Verifies reauthentication via TOTP code, unused recovery code, or ZK challenge-response.
   */
  private static async verifyReauthentication(userId: string, reauth: ReauthInput): Promise<boolean> {
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) return false;

    if (reauth.challenge && reauth.clientResponse) {
      const now = new Date();
      const activeChallenge = await prisma.authChallenge.findUnique({
        where: { challenge: reauth.challenge },
      });
      const claimed = activeChallenge
        ? await prisma.authChallenge.updateMany({
            where: {
              id: activeChallenge.id,
              userId: user.id,
              usedAt: null,
              expiresAt: { gt: now },
            },
            data: { usedAt: now },
          })
        : { count: 0 };
      if (!activeChallenge || claimed.count !== 1) {
        return false;
      }

      const rawVerifier = this.decryptVerifier(user.authVerifier);
      const expected = crypto
        .createHmac('sha256', rawVerifier)
        .update(reauth.challenge)
        .digest('hex');
      const actualBuf = Buffer.from(reauth.clientResponse, 'utf8');
      const expectedBuf = Buffer.from(expected, 'utf8');
      if (actualBuf.length === expectedBuf.length && crypto.timingSafeEqual(actualBuf, expectedBuf)) {
        return true;
      }
    }

    if (reauth.code) {
      const trimmed = reauth.code.trim();
      if (/^\d{6}$/.test(trimmed)) {
        const ok = await this.verifyUserTotp(userId, trimmed);
        if (ok) return true;
      }
      const recOk = await this.consumeRecoveryCode(userId, trimmed);
      if (recOk) return true;
    }

    return false;
  }

  /**
   * Verifies and consumes a single-use recovery code.
   */
  public static async consumeRecoveryCode(userId: string, rawCode: string): Promise<boolean> {
    if (!rawCode) return false;
    const normalized = rawCode.trim().toUpperCase();
    const codeHash = crypto.createHash('sha256').update(normalized).digest('hex');

    const rec = await prisma.recoveryCode.findFirst({
      where: { userId, codeHash, usedAt: null },
    });
    if (!rec) return false;

    const claimed = await prisma.recoveryCode.updateMany({
      where: { id: rec.id, usedAt: null },
      data: { usedAt: new Date() },
    });
    if (claimed.count !== 1) return false;

    await prisma.securityEvent.create({
      data: {
        userId,
        eventType: 'RECOVERY_CODE_USED',
      },
    });

    logger.security('Recovery code consumed', { userId });
    return true;
  }

  /**
   * Initiates TOTP 2FA setup for the authenticated user.
   * Generates secret, otpauth:// URI, QR code Data URL, and 10 single-use recovery codes.
   */
  public static async setup2FA(userId: string) {
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new UnauthorizedError('User not found');
    if (user.twoFactorEnabled) {
      throw new ValidationError(
        'Two-Factor Authentication is already enabled. Disable 2FA with reauthentication before setting up a new secret.'
      );
    }

    const secret = this.generateSecret();
    const encryptedSecret = this.encryptTotpSecret(secret);

    await prisma.user.update({
      where: { id: userId },
      data: {
        encryptedTotpSecret: encryptedSecret,
        lastTotpStep: null,
      },
    });

    const recoveryCodes = await this.createRecoveryCodesForUser(userId);
    const otpAuthUrl = generateURI({
      issuer: 'Vaultify',
      label: user.email,
      secret,
      period: 30,
      digits: 6,
    });
    const qrCodeDataUrl = await QRCode.toDataURL(otpAuthUrl, {
      width: 220,
      margin: 2,
      color: {
        dark: '#101713',
        light: '#F5F7F5',
      },
    });

    return {
      secret,
      otpAuthUrl,
      otpauthUrl: otpAuthUrl,
      qrCodeDataUrl,
      qrDataUrl: qrCodeDataUrl,
      recoveryCodes,
    };
  }

  /**
   * Verifies the initial TOTP code and permanently activates 2FA for the account.
   */
  public static async enable2FA(userId: string, code: string) {
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user || !user.encryptedTotpSecret) {
      throw new ValidationError('2FA setup was not initiated');
    }

    const isValid = await this.verifyUserTotp(userId, code, { enforceReplayProtection: true });
    if (!isValid) {
      throw new ValidationError('Invalid 6-digit verification code. Please check your authenticator app.');
    }

    await prisma.user.update({
      where: { id: userId },
      data: { twoFactorEnabled: true },
    });

    await prisma.securityEvent.create({
      data: {
        userId,
        eventType: 'TWO_FACTOR_ENABLED',
      },
    });

    logger.security('Two-factor authentication enabled', { userId });
    return {
      success: true,
      enabled: true,
      message: 'Two-Factor Authentication is now active',
    };
  }

  /**
   * Disables 2FA after reauthentication (TOTP code, recovery code, or ZK challenge-response).
   */
  public static async disable2FA(userId: string, reauth: ReauthInput | string) {
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user || !user.twoFactorEnabled || !user.encryptedTotpSecret) {
      throw new ValidationError('Two-Factor Authentication is not enabled');
    }

    const input: ReauthInput = typeof reauth === 'string' ? { code: reauth } : reauth;
    const verified = await this.verifyReauthentication(userId, input);
    if (!verified) {
      throw new UnauthorizedError('Reauthentication required: invalid verification or recovery code');
    }

    await prisma.user.update({
      where: { id: userId },
      data: {
        twoFactorEnabled: false,
        encryptedTotpSecret: null,
        lastTotpStep: null,
      },
    });

    await prisma.recoveryCode.deleteMany({ where: { userId } });

    await prisma.securityEvent.create({
      data: {
        userId,
        eventType: 'TWO_FACTOR_DISABLED',
      },
    });

    logger.security('Two-factor authentication disabled', { userId });
    return {
      success: true,
      enabled: false,
      message: 'Two-Factor Authentication has been disabled',
    };
  }

  /**
   * Regenerates 10 new single-use recovery codes after reauthentication,
   * invalidating all previously generated codes.
   */
  public static async regenerateRecoveryCodes(userId: string, reauth: ReauthInput) {
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user || !user.twoFactorEnabled) {
      throw new ValidationError('Two-Factor Authentication must be enabled to regenerate recovery codes');
    }

    const verified = await this.verifyReauthentication(userId, reauth);
    if (!verified) {
      throw new UnauthorizedError('Reauthentication failed');
    }

    const recoveryCodes = await this.createRecoveryCodesForUser(userId);

    await prisma.securityEvent.create({
      data: {
        userId,
        eventType: 'RECOVERY_CODES_REGENERATED',
      },
    });

    logger.security('Recovery codes regenerated', { userId });
    return { recoveryCodes };
  }
}

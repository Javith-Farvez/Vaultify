import crypto from 'crypto';
import prisma from '../config/database.js';
import { env } from '../config/environment.js';
import { UnauthorizedError, ValidationError } from '../utils/errors.js';
import { logger } from '../utils/logger.js';

// Base32 RFC 4648 alphabet
const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function base32Decode(base32: string): Buffer {
  const clean = base32.toUpperCase().replace(/=+$/, '').replace(/\s+/g, '');
  let bits = '';
  for (let i = 0; i < clean.length; i++) {
    const val = BASE32_ALPHABET.indexOf(clean.charAt(i));
    if (val === -1) {
      throw new Error('Invalid Base32 character in TOTP secret');
    }
    bits += val.toString(2).padStart(5, '0');
  }
  const bytes: number[] = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) {
    bytes.push(parseInt(bits.substring(i, i + 8), 2));
  }
  return Buffer.from(bytes);
}

function base32Encode(buffer: Buffer): string {
  let bits = '';
  for (let i = 0; i < buffer.length; i++) {
    bits += buffer[i].toString(2).padStart(8, '0');
  }
  let base32 = '';
  for (let i = 0; i < bits.length; i += 5) {
    const chunk = bits.substring(i, i + 5);
    if (chunk.length < 5) {
      base32 += BASE32_ALPHABET[parseInt(chunk.padEnd(5, '0'), 2)];
    } else {
      base32 += BASE32_ALPHABET[parseInt(chunk, 2)];
    }
  }
  return base32;
}

export class TotpService {
  /**
   * Generates a random 20-byte Base32 secret for TOTP (RFC 6238).
   */
  public static generateSecret(): string {
    const randomBytes = crypto.randomBytes(20);
    return base32Encode(randomBytes);
  }

  /**
   * Computes the 6-digit TOTP code for a secret at a given counter step.
   */
  public static computeCode(secretBase32: string, counter: number): string {
    const key = base32Decode(secretBase32);
    const counterBuffer = Buffer.alloc(8);
    counterBuffer.writeBigInt64BE(BigInt(counter), 0);

    const hmac = crypto.createHmac('sha1', key).update(counterBuffer).digest();
    const offset = hmac[hmac.length - 1] & 0x0f;
    const binary =
      ((hmac[offset] & 0x7f) << 24) |
      ((hmac[offset + 1] & 0xff) << 16) |
      ((hmac[offset + 2] & 0xff) << 8) |
      (hmac[offset + 3] & 0xff);

    const code = (binary % 1000000).toString().padStart(6, '0');
    return code;
  }

  /**
   * Verifies a 6-digit TOTP code against a secret with +/- 1 step drift tolerance.
   */
  public static verifyCode(secretBase32: string, code: string): boolean {
    if (!code || code.length !== 6) return false;
    const currentCounter = Math.floor(Date.now() / 1000 / 30);

    // Check steps: current, previous, and next (to tolerate client/server clock skew)
    for (const step of [currentCounter, currentCounter - 1, currentCounter + 1]) {
      const expected = this.computeCode(secretBase32, step);
      if (crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(code))) {
        return true;
      }
    }
    return false;
  }

  /**
   * Encrypts the raw TOTP secret using the server's TOTP_ENCRYPTION_KEY.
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
   * Initiates TOTP 2FA setup for the authenticated user.
   * Generates secret, otpauth:// URI, and 8 single-use recovery codes.
   */
  public static async setup2FA(userId: string) {
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new UnauthorizedError('User not found');

    const secret = this.generateSecret();
    const encryptedSecret = this.encryptTotpSecret(secret);

    // Generate 8 high-entropy alphanumeric recovery codes
    const rawRecoveryCodes: string[] = [];
    const recoveryCodeHashes: { userId: string; codeHash: string }[] = [];

    for (let i = 0; i < 8; i++) {
      const code = `${crypto.randomBytes(4).toString('hex')}-${crypto.randomBytes(4).toString('hex')}`.toUpperCase();
      rawRecoveryCodes.push(code);
      const codeHash = crypto.createHash('sha256').update(code).digest('hex');
      recoveryCodeHashes.push({ userId, codeHash });
    }

    // Temporarily save encrypted secret (pending verification)
    await prisma.user.update({
      where: { id: userId },
      data: { encryptedTotpSecret: encryptedSecret },
    });

    // Replace recovery codes
    await prisma.recoveryCode.deleteMany({ where: { userId } });
    await prisma.recoveryCode.createMany({ data: recoveryCodeHashes });

    const otpAuthUrl = `otpauth://totp/Vaultify:${encodeURIComponent(user.email)}?secret=${secret}&issuer=Vaultify`;

    return {
      secret,
      otpAuthUrl,
      recoveryCodes: rawRecoveryCodes,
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

    const secret = this.decryptTotpSecret(user.encryptedTotpSecret);
    const isValid = this.verifyCode(secret, code);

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
    return { success: true, message: 'Two-Factor Authentication is now active' };
  }

  /**
   * Disables 2FA after verifying a code or recovery code.
   */
  public static async disable2FA(userId: string, codeOrRecoveryCode: string) {
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user || !user.twoFactorEnabled || !user.encryptedTotpSecret) {
      throw new ValidationError('Two-Factor Authentication is not enabled');
    }

    let verified = false;

    // 1. Try TOTP code
    if (codeOrRecoveryCode.length === 6) {
      const secret = this.decryptTotpSecret(user.encryptedTotpSecret);
      verified = this.verifyCode(secret, codeOrRecoveryCode);
    }

    // 2. Try recovery code
    if (!verified) {
      const codeHash = crypto.createHash('sha256').update(codeOrRecoveryCode.trim().toUpperCase()).digest('hex');
      const rec = await prisma.recoveryCode.findFirst({
        where: { userId, codeHash, usedAt: null },
      });
      if (rec) {
        verified = true;
        await prisma.recoveryCode.update({
          where: { id: rec.id },
          data: { usedAt: new Date() },
        });
      }
    }

    if (!verified) {
      throw new UnauthorizedError('Invalid TOTP verification or recovery code');
    }

    await prisma.user.update({
      where: { id: userId },
      data: {
        twoFactorEnabled: false,
        encryptedTotpSecret: null,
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
    return { success: true, message: 'Two-Factor Authentication has been disabled' };
  }
}


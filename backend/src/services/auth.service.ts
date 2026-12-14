import crypto from 'crypto';
import prisma from '../config/database.js';
import { env } from '../config/environment.js';
import { ConflictError, NotFoundError, UnauthorizedError, ValidationError } from '../utils/errors.js';
import {
  RegisterInput,
  LoginInput,
  ChangeMasterPasswordInput,
} from '../validators/auth.validator.js';
import { MAX_VAULT_PAYLOAD_BYTES } from '../validators/vault.validator.js';
import { TotpService } from './totp.service.js';
import { logger } from '../utils/logger.js';

const CHALLENGE_CLEANUP_INTERVAL_MS = 15 * 60 * 1000;
let lastChallengeCleanupAt = 0;

export class AuthService {
  /**
   * Purges only expired authentication challenges so stale rows do not accumulate.
   */
  public static async cleanupExpiredChallenges(now: Date = new Date()): Promise<number> {
    const result = await prisma.authChallenge.deleteMany({
      where: {
        expiresAt: { lt: now },
      },
    });
    return result.count;
  }

  /**
   * Encrypts the client's auth proof verifier at rest using the server's AUTH_PROTOCOL_SECRET.
   * Note: Legacy format `iv:tag:ciphertext` uses raw SHA-256(AUTH_PROTOCOL_SECRET); any future
   * rotation to HKDF should introduce a versioned prefix (e.g. `v2:`) and dual-read migration.
   */
  private static encryptVerifier(verifier: string): string {
    const iv = crypto.randomBytes(12);
    const key = crypto.createHash('sha256').update(env.AUTH_PROTOCOL_SECRET).digest();
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    let encrypted = cipher.update(verifier, 'utf8', 'hex');
    encrypted += cipher.final('hex');
    const tag = cipher.getAuthTag();
    // Format: iv:tag:ciphertext
    return `${iv.toString('hex')}:${tag.toString('hex')}:${encrypted}`;
  }

  /**
   * Decrypts the stored auth verifier using the server's AUTH_PROTOCOL_SECRET.
   */
  private static decryptVerifier(encryptedEnvelope: string): string {
    const parts = encryptedEnvelope.split(':');
    if (parts.length !== 3) {
      throw new Error('Malformed encrypted verifier');
    }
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
   * Registers a new user with zero-knowledge cryptographic parameters.
   * Initializes their primary empty vault.
   */
  public static async register(input: RegisterInput) {
    const existing = await prisma.user.findUnique({
      where: { email: input.email },
    });

    if (existing) {
      throw new ConflictError('An account with this email address already exists');
    }

    const encryptedVerifier = this.encryptVerifier(input.authVerifier);

    try {
      const user = await prisma.$transaction(async (tx) => {
        const createdUser = await tx.user.create({
          data: {
            name: input.name,
            email: input.email,
            authSalt: input.authSalt,
            authVerifier: encryptedVerifier,
            twoFactorEnabled: false,
          },
          select: {
            id: true,
            name: true,
            email: true,
            twoFactorEnabled: true,
            createdAt: true,
          },
        });

        // Automatically create empty vault structure atomically with the user
        await tx.vault.create({
          data: {
            userId: createdUser.id,
            version: 1,
            encryptedBlob: JSON.stringify({
              version: 1,
              algorithm: 'AES-256-GCM',
              initialized: true,
              empty: true,
              updatedAt: new Date().toISOString(),
            }),
          },
        });

        await tx.securityEvent.create({
          data: {
            userId: createdUser.id,
            eventType: 'USER_REGISTERED',
            metadata: JSON.stringify({ email: createdUser.email }),
          },
        });

        return createdUser;
      });

      logger.security('User registered successfully', { userId: user.id });
      return user;
    } catch (err: any) {
      if (err?.code === 'P2002') {
        throw new ConflictError('An account with this email address already exists');
      }
      throw err;
    }
  }

  /**
   * Generates a single-use, 2-minute cryptographic challenge for the user.
   */
  public static async requestChallenge(email: string) {
    const user = await prisma.user.findUnique({
      where: { email },
      select: { id: true, authSalt: true, twoFactorEnabled: true },
    });

    if (!user) {
      if (env.NODE_ENV === 'development') {
        logger.info('[Auth:Challenge] No matching user row; issuing synthetic anti-enumeration challenge', {
          accountFound: false,
          authSaltByteLength: 32,
        });
      }
      // Generate deterministic synthetic salt (prevents 2-request existence oracle) and synthetic challenge
      const syntheticSalt = crypto
        .createHmac('sha256', env.AUTH_PROTOCOL_SECRET)
        .update(`synthetic-salt:${email}`)
        .digest()
        .toString('base64');
      const syntheticChallenge = crypto.randomBytes(32).toString('hex');
      return {
        challenge: syntheticChallenge,
        authSalt: syntheticSalt,
        twoFactorRequired: false,
      };
    }

    if (env.NODE_ENV === 'development') {
      logger.info('[Auth:Challenge] Matched user account; issuing single-use challenge', {
        userId: user.id,
        accountFound: true,
        twoFactorRequired: user.twoFactorEnabled,
        authSaltCharLength: user.authSalt.length,
      });
    }

    // Invalidate any existing unused challenges for this user
    await prisma.authChallenge.deleteMany({
      where: { userId: user.id, usedAt: null },
    });

    const challenge = crypto.randomBytes(32).toString('hex');
    const expiresAt = new Date(Date.now() + 2 * 60 * 1000); // 2 minutes

    await prisma.authChallenge.create({
      data: {
        userId: user.id,
        challenge,
        expiresAt,
      },
    });

    const nowMs = Date.now();
    if (env.NODE_ENV !== 'test' && nowMs - lastChallengeCleanupAt > CHALLENGE_CLEANUP_INTERVAL_MS) {
      lastChallengeCleanupAt = nowMs;
      void this.cleanupExpiredChallenges(new Date(nowMs)).catch(() => {});
    }

    return {
      challenge,
      authSalt: user.authSalt,
      twoFactorRequired: user.twoFactorEnabled,
    };
  }

  /**
   * Verifies the client's single-use challenge response.
   * Protects against replay, timing, and dictionary attacks.
   */
  public static async login(input: LoginInput) {
    const user = await prisma.user.findUnique({
      where: { email: input.email },
    });

    if (!user) {
      if (env.NODE_ENV === 'development') {
        logger.warn('[Auth:Login] Rejected login: no user account matches email in database', {
          accountFound: false,
          reason: 'USER_NOT_FOUND',
        });
      }
      throw new UnauthorizedError('Invalid authentication credentials');
    }

    // Retrieve and atomically claim active challenge (prevents TOCTOU concurrent replay)
    const now = new Date();
    const activeChallenge = await prisma.authChallenge.findUnique({
      where: { challenge: input.challenge },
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
      await prisma.securityEvent.create({
        data: {
          userId: user.id,
          eventType: 'AUTH_CHALLENGE_EXPIRED_OR_REPLAY',
          metadata: JSON.stringify({ email: input.email }),
        },
      });
      if (env.NODE_ENV === 'development') {
        logger.warn('[Auth:Login] Rejected login: challenge expired, replayed, or missing', {
          userId: user.id,
          accountFound: true,
          reason: 'CHALLENGE_INVALID',
          hasChallengeRecord: Boolean(activeChallenge),
          claimedCount: claimed.count,
        });
      }
      throw new UnauthorizedError('Authentication challenge expired or invalid');
    }

    // Decrypt stored verifier
    let rawVerifier: string;
    try {
      rawVerifier = this.decryptVerifier(user.authVerifier);
    } catch {
      if (env.NODE_ENV === 'development') {
        logger.warn('[Auth:Login] Rejected login: stored auth_verifier decryption failed', {
          userId: user.id,
          accountFound: true,
          reason: 'VERIFIER_DECRYPT_FAILED',
        });
      }
      throw new UnauthorizedError('Invalid authentication credentials');
    }

    // Expected client response: HMAC-SHA256(rawVerifier, challenge)
    const expectedResponse = crypto
      .createHmac('sha256', rawVerifier)
      .update(input.challenge)
      .digest('hex');

    // Constant-time comparison
    const clientResponseBuf = Buffer.from(input.clientResponse, 'utf8');
    const expectedResponseBuf = Buffer.from(expectedResponse, 'utf8');

    if (
      clientResponseBuf.length !== expectedResponseBuf.length ||
      !crypto.timingSafeEqual(clientResponseBuf, expectedResponseBuf)
    ) {
      await prisma.securityEvent.create({
        data: {
          userId: user.id,
          eventType: 'AUTH_LOGIN_FAILED',
          metadata: JSON.stringify({ email: input.email }),
        },
      });
      logger.security('Authentication failure: response verification failed', {
        userId: user.id,
        accountFound: true,
        reason: 'RESPONSE_MISMATCH',
        clientResponseLength: clientResponseBuf.length,
        expectedResponseLength: expectedResponseBuf.length,
      });
      throw new UnauthorizedError('Invalid authentication credentials');
    }

    // Verify Two-Factor Authentication if enabled
    if (user.twoFactorEnabled) {
      if (!input.totpCode) {
        // Issue short-lived, restricted 2FA challenge token (5 min) without creating a session
        const twoFactorToken = `2fa:${crypto.randomBytes(32).toString('hex')}`;
        await prisma.authChallenge.create({
          data: {
            userId: user.id,
            challenge: twoFactorToken,
            expiresAt: new Date(Date.now() + 5 * 60 * 1000),
          },
        });
        const err = new UnauthorizedError('Two-factor authentication code is required');
        (err as any).details = { twoFactorToken };
        throw err;
      }

      const codeOrRec = input.totpCode.trim();
      let twoFactorVerified = false;

      if (/^\d{6}$/.test(codeOrRec) && user.encryptedTotpSecret) {
        try {
          twoFactorVerified = await TotpService.verifyUserTotp(user.id, codeOrRec);
        } catch {
          twoFactorVerified = false;
        }
      }

      if (!twoFactorVerified) {
        twoFactorVerified = await TotpService.consumeRecoveryCode(user.id, codeOrRec);
      }

      if (!twoFactorVerified) {
        await prisma.securityEvent.create({
          data: {
            userId: user.id,
            eventType: 'AUTH_2FA_FAILED',
            metadata: JSON.stringify({ email: input.email }),
          },
        });
        logger.security('Authentication failure: 2FA verification failed', { userId: user.id });
        throw new UnauthorizedError('Invalid Two-Factor Authentication or Recovery Code');
      }
    }

    await prisma.securityEvent.create({
      data: {
        userId: user.id,
        eventType: 'AUTH_LOGIN_SUCCESS',
        metadata: JSON.stringify({ email: user.email }),
      },
    });

    logger.security('User authenticated successfully', { userId: user.id });

    return {
      id: user.id,
      name: user.name,
      email: user.email,
      twoFactorEnabled: user.twoFactorEnabled,
    };
  }

  /**
   * Completes a 2-step login using a restricted twoFactorToken and either a TOTP or recovery code.
   */
  public static async completeTwoFactorLogin(
    twoFactorToken: string,
    code: string,
    mode: 'totp' | 'recovery' = 'totp'
  ) {
    if (!twoFactorToken || !twoFactorToken.startsWith('2fa:')) {
      throw new UnauthorizedError('Invalid two-factor authentication token');
    }

    const challengeRecord = await prisma.authChallenge.findUnique({
      where: { challenge: twoFactorToken },
      include: { user: true },
    });

    if (
      !challengeRecord ||
      challengeRecord.usedAt !== null ||
      new Date() > challengeRecord.expiresAt
    ) {
      throw new UnauthorizedError('Two-factor authentication challenge expired or invalid');
    }

    const user = challengeRecord.user;
    if (!user.twoFactorEnabled) {
      throw new UnauthorizedError('Two-factor authentication is not enabled for this user');
    }

    const trimmed = code.trim();
    const verified =
      mode === 'recovery'
        ? await TotpService.consumeRecoveryCode(user.id, trimmed)
        : await TotpService.verifyUserTotp(user.id, trimmed);

    if (!verified) {
      await prisma.securityEvent.create({
        data: {
          userId: user.id,
          eventType: 'AUTH_2FA_FAILED',
          metadata: JSON.stringify({ mode }),
        },
      });
      throw new UnauthorizedError('Invalid Two-Factor Authentication or Recovery Code');
    }

    // Atomically claim restricted 2FA challenge token so concurrent requests cannot double-issue sessions
    const now = new Date();
    const claimed = await prisma.authChallenge.updateMany({
      where: {
        id: challengeRecord.id,
        usedAt: null,
        expiresAt: { gt: now },
      },
      data: { usedAt: now },
    });

    if (claimed.count !== 1) {
      throw new UnauthorizedError('Two-factor authentication challenge expired or invalid');
    }

    await prisma.securityEvent.create({
      data: {
        userId: user.id,
        eventType: 'AUTH_LOGIN_SUCCESS',
        metadata: JSON.stringify({ email: user.email, twoFactorMode: mode }),
      },
    });

    return {
      id: user.id,
      name: user.name,
      email: user.email,
      twoFactorEnabled: user.twoFactorEnabled,
    };
  }

  /**
   * Zero-Knowledge Master Password Rotation:
   * 1. Atomically claims a single-use challenge and verifies current proof via HMAC.
   * 2. Verifies vault OCC version to prevent concurrent overwrite.
   * 3. Atomically updates authSalt, authVerifier, encryptedVault, optional ECDH private key,
   *    and revokes all other active sessions.
   */
  public static async changeMasterPassword(
    userId: string,
    currentSessionId: string | undefined,
    input: ChangeMasterPasswordInput
  ) {
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundError('User not found');

    const serializedVault = JSON.stringify(input.newEncryptedVault);
    if (Buffer.byteLength(serializedVault, 'utf8') > MAX_VAULT_PAYLOAD_BYTES) {
      throw new ValidationError('Encrypted vault payload exceeds maximum allowed size');
    }

    const now = new Date();
    const challengeRecord = await prisma.authChallenge.findUnique({
      where: { challenge: input.challenge },
    });
    const claimed = challengeRecord
      ? await prisma.authChallenge.updateMany({
          where: {
            id: challengeRecord.id,
            userId,
            usedAt: null,
            expiresAt: { gt: now },
          },
          data: { usedAt: now },
        })
      : { count: 0 };

    if (!challengeRecord || claimed.count !== 1) {
      if (env.NODE_ENV === 'development') {
        logger.warn('[Auth:ChangePassword] Rejected password rotation: challenge expired, replayed, or missing', {
          userId: user.id,
          reason: 'CHALLENGE_INVALID',
          hasChallengeRecord: Boolean(challengeRecord),
          claimedCount: claimed.count,
        });
      }
      throw new UnauthorizedError('Authentication challenge expired or invalid');
    }

    const rawVerifier = this.decryptVerifier(user.authVerifier);
    const expectedResponse = crypto
      .createHmac('sha256', rawVerifier)
      .update(input.challenge)
      .digest('hex');

    const providedBuf = Buffer.from(input.currentClientResponse, 'utf8');
    const expectedBuf = Buffer.from(expectedResponse, 'utf8');
    if (
      providedBuf.length !== expectedBuf.length ||
      !crypto.timingSafeEqual(providedBuf, expectedBuf)
    ) {
      await prisma.securityEvent.create({
        data: {
          userId,
          eventType: 'MASTER_PASSWORD_CHANGE_FAILED',
          metadata: JSON.stringify({ reason: 'Invalid current password proof' }),
        },
      });
      throw new UnauthorizedError('Current Master Password verification failed');
    }

    const encryptedNewVerifier = this.encryptVerifier(input.newAuthVerifier);

    const txResult = await prisma.$transaction(async (tx) => {
      const vault = await tx.vault.findUnique({ where: { userId } });
      if (!vault) throw new NotFoundError('Vault not found');
      if (vault.version !== input.expectedVaultVersion) {
        throw new ConflictError(
          `Vault version mismatch: expected ${input.expectedVaultVersion}, server is at ${vault.version}`
        );
      }

      const updatedVault = await tx.vault.update({
        where: { userId },
        data: {
          encryptedBlob: serializedVault,
          version: vault.version + 1,
        },
        select: { id: true, version: true, updatedAt: true },
      });

      await tx.user.update({
        where: { id: userId },
        data: {
          authSalt: input.newAuthSalt,
          authVerifier: encryptedNewVerifier,
          ...(input.newEncryptedEcdhPrivateKey
            ? { encryptedEcdhPrivateKey: input.newEncryptedEcdhPrivateKey }
            : {}),
        },
      });

      const revoked = await tx.session.deleteMany({
        where: {
          userId,
          ...(currentSessionId ? { id: { not: currentSessionId } } : {}),
        },
      });

      await tx.securityEvent.create({
        data: {
          userId,
          eventType: 'MASTER_PASSWORD_CHANGED',
          metadata: JSON.stringify({
            revokedOtherSessions: revoked.count,
            newVaultVersion: updatedVault.version,
          }),
        },
      });

      return {
        vaultVersion: updatedVault.version,
        updatedAt: updatedVault.updatedAt,
        revokedOtherSessions: revoked.count,
      };
    });

    logger.security('Master password rotated zero-knowledge', { userId });
    return txResult;
  }
}

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import nodeCrypto from 'node:crypto';
import {
  base64ToBytes,
  bytesToBase64,
  computeChallengeResponse,
  CRYPTO_CONSTANTS,
  deriveAuthenticationCredential,
  ephemeralKeyManager,
} from '../lib/crypto';
import { useAuthStore } from '../store/useAuthStore';

interface StoredRecord {
  id: string;
  name: string;
  email: string;
  authSalt: string;
  authVerifier: string;
  twoFactorEnabled: boolean;
}

/**
 * Mirrors backend AuthService.requestChallenge / AuthService.login + Zod email normalization
 * in backend/src/validators/auth.validator.ts & backend/src/services/auth.service.ts.
 */
function createBackendAuthMirror() {
  const users = new Map<string, StoredRecord>();
  const challenges = new Map<string, { userId: string; expiresAt: number; used: boolean }>();

  const normalizeEmail = (raw: string) => raw.trim().toLowerCase();

  const registerFromMobileOrNode = (input: {
    name: string;
    email: string;
    masterPassword: string;
    iterations?: number;
  }) => {
    const email = normalizeEmail(input.email);
    const rawSalt = nodeCrypto.randomBytes(32);
    const authSalt = rawSalt.toString('base64');

    const domainSalt = nodeCrypto
      .createHash('sha256')
      .update(Buffer.concat([rawSalt, Buffer.from(CRYPTO_CONSTANTS.DOMAIN_AUTHENTICATION, 'utf8')]))
      .digest();

    const authKey = nodeCrypto.pbkdf2Sync(
      Buffer.from(input.masterPassword, 'utf8'),
      domainSalt,
      input.iterations ?? CRYPTO_CONSTANTS.DEFAULT_PBKDF2_ITERATIONS,
      32,
      'sha256'
    );

    const authVerifier = nodeCrypto
      .createHash('sha256')
      .update(Buffer.concat([Buffer.from(CRYPTO_CONSTANTS.DOMAIN_AUTH_HASH_PREFIX, 'utf8'), authKey]))
      .digest('hex');

    const record: StoredRecord = {
      id: `user-${users.size + 1}`,
      name: input.name.trim(),
      email,
      authSalt,
      authVerifier,
      twoFactorEnabled: false,
    };
    users.set(email, record);
    return record;
  };

  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const body = typeof init?.body === 'string' && init.body ? JSON.parse(init.body) : {};
    const json = (status: number, payload: unknown) =>
      new Response(JSON.stringify(payload), {
        status,
        headers: { 'Content-Type': 'application/json' },
      });

    if (url.endsWith('/auth/challenge')) {
      const email = normalizeEmail(String(body.email || ''));
      const user = users.get(email);
      const challenge = nodeCrypto.randomBytes(32).toString('hex');
      if (!user) {
        return json(200, {
          success: true,
          message: 'Authentication challenge issued',
          data: {
            challenge,
            authSalt: nodeCrypto.randomBytes(32).toString('base64'),
            twoFactorRequired: false,
          },
        });
      }
      challenges.set(challenge, {
        userId: user.id,
        expiresAt: Date.now() + 2 * 60 * 1000,
        used: false,
      });
      return json(200, {
        success: true,
        message: 'Authentication challenge issued',
        data: {
          challenge,
          authSalt: user.authSalt,
          twoFactorRequired: user.twoFactorEnabled,
        },
      });
    }

    if (url.endsWith('/auth/login')) {
      const email = normalizeEmail(String(body.email || ''));
      const user = users.get(email);
      const chal = challenges.get(String(body.challenge || ''));
      if (!user || !chal || chal.userId !== user.id || chal.used || Date.now() > chal.expiresAt) {
        return json(401, {
          success: false,
          error: { code: 'UNAUTHORIZED', message: 'Authentication challenge expired or invalid' },
        });
      }
      chal.used = true;

      const expectedResponse = nodeCrypto
        .createHmac('sha256', user.authVerifier)
        .update(String(body.challenge))
        .digest('hex');

      const clientBuf = Buffer.from(String(body.clientResponse || ''), 'utf8');
      const expectedBuf = Buffer.from(expectedResponse, 'utf8');
      if (
        clientBuf.length !== expectedBuf.length ||
        !nodeCrypto.timingSafeEqual(clientBuf, expectedBuf)
      ) {
        return json(401, {
          success: false,
          error: { code: 'UNAUTHORIZED', message: 'Invalid authentication credentials' },
        });
      }

      return json(200, {
        success: true,
        message: 'Authentication successful',
        data: {
          user: {
            id: user.id,
            name: user.name,
            email: user.email,
            twoFactorEnabled: user.twoFactorEnabled,
          },
          session: {
            id: 'sess-recovery-parity',
            expiresAt: new Date(Date.now() + 3600_000).toISOString(),
          },
        },
      });
    }

    return json(200, { success: true, data: { initialized: false } });
  });

  return { registerFromMobileOrNode, fetchMock };
}

describe('Cross-Client Auth Challenge-Response Parity (Mobile/Node Registration -> Browser Login)', () => {
  beforeEach(() => {
    ephemeralKeyManager.lockVault();
    useAuthStore.setState({
      user: null,
      isAuthenticated: false,
      isVaultUnlocked: false,
      authSalt: null,
      isInitializing: false,
      isLoading: false,
      error: null,
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    ephemeralKeyManager.lockVault();
  });

  it(
    'authenticates in browser useAuthStore.login at 600,000 PBKDF2 iterations for an account registered by mobile/Node',
    async () => {
      const server = createBackendAuthMirror();
      vi.stubGlobal('fetch', server.fetchMock);

      const email = 'Original.Mobile.Account@Vaultify.Test';
      const masterPassword = 'Correct-Mobile-Password-2026!';
      const registered = server.registerFromMobileOrNode({
        name: 'Original Account',
        email,
        masterPassword,
      });

      // Wrong password must fail cleanly with RESPONSE_MISMATCH (401)
      await expect(
        useAuthStore.getState().login(email, 'Wrong-Password-Attempt-2026!')
      ).rejects.toThrow('Invalid authentication credentials');
      expect(useAuthStore.getState().isAuthenticated).toBe(false);
      expect(useAuthStore.getState().isVaultUnlocked).toBe(false);

      // Matching email (with mixed case/whitespace like user typing) & Master Password must succeed
      await useAuthStore.getState().login(`  ${email} `, masterPassword);

      const state = useAuthStore.getState();
      expect(state.isAuthenticated).toBe(true);
      expect(state.isVaultUnlocked).toBe(true);
      expect(state.authSalt).toBe(registered.authSalt);
      expect(state.user?.email).toBe(registered.email);
      expect(ephemeralKeyManager.isUnlocked()).toBe(true);
    },
    30_000
  );

  it('produces identical authVerifier and challenge HMAC for non-ASCII UTF-8 passwords and arbitrary 32-byte salts', async () => {
    const salt = new Uint8Array(32).map((_, i) => (i * 29 + 13) & 0xff);
    const saltB64 = bytesToBase64(salt);
    const roundTripped = base64ToBytes(saltB64);
    expect(Buffer.from(roundTripped).toString('base64')).toBe(
      Buffer.from(salt).toString('base64')
    );

    const password = 'Pässwörd-🔐-2026!';
    const challenge = nodeCrypto.randomBytes(32).toString('hex');

    const webCred = await deriveAuthenticationCredential(password, roundTripped, 10_000);
    const webResponse = await computeChallengeResponse(webCred.authProofHashHex, challenge);

    const domainSalt = nodeCrypto
      .createHash('sha256')
      .update(Buffer.concat([Buffer.from(salt), Buffer.from(CRYPTO_CONSTANTS.DOMAIN_AUTHENTICATION, 'utf8')]))
      .digest();
    const nodeAuthKey = nodeCrypto.pbkdf2Sync(Buffer.from(password, 'utf8'), domainSalt, 10_000, 32, 'sha256');
    const nodeVerifier = nodeCrypto
      .createHash('sha256')
      .update(Buffer.concat([Buffer.from(CRYPTO_CONSTANTS.DOMAIN_AUTH_HASH_PREFIX, 'utf8'), nodeAuthKey]))
      .digest('hex');
    const nodeExpectedResponse = nodeCrypto.createHmac('sha256', nodeVerifier).update(challenge).digest('hex');

    expect(webCred.authProofHashHex).toBe(nodeVerifier);
    expect(webResponse).toBe(nodeExpectedResponse);
  });
});


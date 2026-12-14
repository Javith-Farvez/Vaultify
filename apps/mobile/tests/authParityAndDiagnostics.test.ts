import { describe, expect, it } from 'vitest';
import crypto from 'node:crypto';
import {
  base64ToBytes,
  bytesToBase64,
  bytesToHex,
  computeChallengeResponse,
  concatBytes,
  CRYPTO_CONSTANTS,
  deriveAuthenticationCredential,
  deriveEncryptionKeyBytes,
  derivePbkdf2Sha256ChunkedJs,
  utf8ToBytes,
} from '../src/lib/crypto/core';
import {
  logAuthStage,
  sanitizeStageMeta,
  setDevStageLogSink,
} from '../src/lib/diagnostics/devLogger';
import { createMobileStore } from '../src/store/useAppStore';
import { MobileApiClient } from '../src/services/api';
import {
  LocalAuthAdapter,
  MobileSecureStorage,
  SecureStoreAdapter,
} from '../src/lib/storage/secureVaultStorage';

class MemoryStore implements SecureStoreAdapter {
  public data = new Map<string, string>();
  async getItemAsync(k: string) {
    return this.data.get(k) ?? null;
  }
  async setItemAsync(k: string, v: string) {
    this.data.set(k, v);
  }
  async deleteItemAsync(k: string) {
    this.data.delete(k);
  }
}

class StubBiometrics implements LocalAuthAdapter {
  async hasHardwareAsync() {
    return false;
  }
  async isEnrolledAsync() {
    return false;
  }
  async supportedAuthenticationTypesAsync() {
    return [];
  }
  async authenticateAsync() {
    return { success: false, error: 'unavailable' };
  }
}

function createZeroKnowledgeAuthServer() {
  const users = new Map<
    string,
    {
      id: string;
      name: string;
      email: string;
      authSalt: string;
      authVerifier: string;
      vaultVersion: number;
      encryptedPayload: unknown;
    }
  >();
  const challenges = new Map<string, string>();
  const sessions = new Map<string, string>();

  const fetchMock = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const body = typeof init?.body === 'string' && init.body ? JSON.parse(init.body) : {};
    const authHeader = (init?.headers as Record<string, string> | undefined)?.Authorization;
    const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : null;

    const json = (status: number, payload: unknown) =>
      new Response(JSON.stringify(payload), {
        status,
        headers: { 'Content-Type': 'application/json' },
      });

    if (url.endsWith('/auth/register')) {
      const id = `user-${users.size + 1}`;
      users.set(body.email, {
        id,
        name: body.name,
        email: body.email,
        authSalt: body.authSalt,
        authVerifier: body.authVerifier,
        vaultVersion: 1,
        encryptedPayload: { version: 1, algorithm: 'AES-256-GCM', initialized: true, empty: true },
      });
      return json(201, { data: { id, name: body.name, email: body.email } });
    }

    if (url.endsWith('/auth/challenge')) {
      const user = users.get(body.email);
      const challenge = crypto.randomBytes(32).toString('hex');
      if (!user) {
        // Mirror backend anti-enumeration synthetic salt
        const syntheticSalt = crypto
          .createHmac('sha256', 'test-protocol-secret')
          .update(`synthetic-salt:${body.email}`)
          .digest()
          .toString('base64');
        return json(200, {
          data: {
            challenge,
            authSalt: syntheticSalt,
            twoFactorRequired: false,
            expiresAt: new Date(Date.now() + 120_000).toISOString(),
          },
        });
      }
      challenges.set(challenge, user.email);
      return json(200, {
        data: {
          challenge,
          authSalt: user.authSalt,
          twoFactorRequired: false,
          expiresAt: new Date(Date.now() + 120_000).toISOString(),
        },
      });
    }

    if (url.endsWith('/auth/login')) {
      const user = users.get(body.email);
      const challengeEmail = challenges.get(body.challenge);
      if (!user || challengeEmail !== user.email) {
        return json(401, {
          success: false,
          error: { code: 'UNAUTHORIZED', message: 'Invalid authentication credentials' },
        });
      }
      challenges.delete(body.challenge);

      const expected = crypto
        .createHmac('sha256', user.authVerifier)
        .update(body.challenge)
        .digest('hex');

      const expectedBuf = Buffer.from(expected, 'utf8');
      const actualBuf = Buffer.from(String(body.clientResponse || ''), 'utf8');
      if (
        expectedBuf.length !== actualBuf.length ||
        !crypto.timingSafeEqual(expectedBuf, actualBuf)
      ) {
        return json(401, {
          success: false,
          error: { code: 'UNAUTHORIZED', message: 'Invalid authentication credentials' },
        });
      }

      const issuedToken = `tok-${crypto.randomBytes(16).toString('hex')}`;
      sessions.set(issuedToken, user.email);
      return json(200, {
        data: {
          token: issuedToken,
          user: { id: user.id, name: user.name, email: user.email, twoFactorEnabled: false },
          session: { id: 'sess-1', expiresAt: new Date(Date.now() + 3600_000).toISOString() },
        },
      });
    }

    if (url.endsWith('/vault')) {
      const sessionEmail = token ? sessions.get(token) : undefined;
      const user = sessionEmail ? users.get(sessionEmail) : undefined;
      if (!user) {
        return json(401, { message: 'Authentication session expired or invalid' });
      }
      if ((init?.method || 'GET').toUpperCase() === 'PUT') {
        user.vaultVersion += 1;
        user.encryptedPayload = body.encryptedPayload;
      }
      return json(200, {
        data: {
          id: `vault-${user.id}`,
          userId: user.id,
          version: user.vaultVersion,
          encryptedPayload: user.encryptedPayload,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
      });
    }

    return json(404, { message: 'Not found' });
  }) as typeof fetch;

  return { fetchMock, users };
}

describe('Cross-Runtime PBKDF2 & Authentication Credential Parity', () => {
  it('matches Android 14 BouncyCastle SecretKeyFactory/HmacSHA256, WebCrypto subtle, Node crypto, and pure-JS chunked PBKDF2 bit-for-bit', async () => {
    const subtle = globalThis.crypto.subtle;
    const asBufferSource = (u: Uint8Array): BufferSource => u as unknown as BufferSource;

    // Ground-truth vector verified on OPPO A3x 5G Android 14 ART (SecretKeyFactory PBKDF2WithHmacSHA256 + Mac HmacSHA256)
    const asciiPassword = 'Correct-Horse-Battery-Staple-2026!';
    const rawSaltB64 = '8D7t2y/26bG8o3y12vL9vW1v2y/26bG8o3y12vL9vW0=';
    const expectedAndroidAscii600kB64 = 'UMhzXq0UCq+OTd5GpNccSV8brYpF1zAk+gxz7H/00wM=';

    const rawSalt = base64ToBytes(rawSaltB64);
    const jsDerivedAscii = await derivePbkdf2Sha256ChunkedJs(
      utf8ToBytes(asciiPassword),
      rawSalt,
      600000,
      32,
      50
    );
    const webKeyAscii = await subtle.importKey(
      'raw',
      asBufferSource(utf8ToBytes(asciiPassword)),
      'PBKDF2',
      false,
      ['deriveBits']
    );
    const webDerivedAscii = new Uint8Array(
      await subtle.deriveBits(
        { name: 'PBKDF2', hash: 'SHA-256', salt: asBufferSource(rawSalt), iterations: 600000 },
        webKeyAscii,
        256
      )
    );

    expect(bytesToBase64(jsDerivedAscii)).toBe(expectedAndroidAscii600kB64);
    expect(bytesToBase64(webDerivedAscii)).toBe(expectedAndroidAscii600kB64);

    // Ground-truth non-ASCII UTF-8 vector verified on OPPO A3x 5G Android 14 HmacSHA256 fallback path
    const utf8Password = 'Pässwörd😐2026!';
    const expectedAndroidUtf810kB64 = 'OPh1HwYQoU6a1hzToVNSN+q5K43bDhpqb94jYNoVAO4=';
    const jsDerivedUtf8 = await derivePbkdf2Sha256ChunkedJs(
      utf8ToBytes(utf8Password),
      rawSalt,
      10000
    );
    const webKeyUtf8 = await subtle.importKey(
      'raw',
      asBufferSource(utf8ToBytes(utf8Password)),
      'PBKDF2',
      false,
      ['deriveBits']
    );
    const webDerivedUtf8 = new Uint8Array(
      await subtle.deriveBits(
        { name: 'PBKDF2', hash: 'SHA-256', salt: asBufferSource(rawSalt), iterations: 10000 },
        webKeyUtf8,
        256
      )
    );

    expect(bytesToBase64(jsDerivedUtf8)).toBe(expectedAndroidUtf810kB64);
    expect(bytesToBase64(webDerivedUtf8)).toBe(expectedAndroidUtf810kB64);
  });

  it('produces identical authProofHashHex and challenge HMAC across registration, login, WebCrypto, and Hermes Base64 without Buffer', async () => {
    const subtle = globalThis.crypto.subtle;
    const asBufferSource = (u: Uint8Array): BufferSource => u as unknown as BufferSource;
    const password = 'Vaultify-Master-Password!2026';
    const salt = new Uint8Array(32).map((_, i) => (i * 17 + 5) & 0xff);
    const challenge = 'deadbeef'.repeat(8);
    const iterations = 10000;

    // 1. Standard derivation (registration side)
    const regCred = await deriveAuthenticationCredential(password, salt, iterations);
    const regMek = await deriveEncryptionKeyBytes(password, salt, iterations);
    const regResponse = computeChallengeResponse(regCred.authProofHashHex, challenge);

    // 2. WebCrypto derivation (frontend deriveKey.ts equivalent)
    const domainAuthSalt = new Uint8Array(
      await subtle.digest(
        'SHA-256',
        asBufferSource(concatBytes(salt, utf8ToBytes(CRYPTO_CONSTANTS.DOMAIN_AUTHENTICATION)))
      )
    );
    const baseKey = await subtle.importKey(
      'raw',
      asBufferSource(utf8ToBytes(password)),
      'PBKDF2',
      false,
      ['deriveBits']
    );
    const webAuthKey = new Uint8Array(
      await subtle.deriveBits(
        { name: 'PBKDF2', hash: 'SHA-256', salt: asBufferSource(domainAuthSalt), iterations },
        baseKey,
        256
      )
    );
    const webProof = new Uint8Array(
      await subtle.digest(
        'SHA-256',
        asBufferSource(concatBytes(utf8ToBytes(CRYPTO_CONSTANTS.DOMAIN_AUTH_HASH_PREFIX), webAuthKey))
      )
    );
    expect(bytesToHex(webProof)).toBe(regCred.authProofHashHex);

    // 3. Hermes runtime without global Node Buffer (pure-JS Base64 encode/decode path)
    const originalBuffer = globalThis.Buffer;
    try {
      (globalThis as any).Buffer = undefined;
      const saltB64 = bytesToBase64(salt);
      const decodedSalt = base64ToBytes(saltB64);
      const loginCred = await deriveAuthenticationCredential(password, decodedSalt, iterations);
      const loginMek = await deriveEncryptionKeyBytes(password, decodedSalt, iterations);
      const loginResponse = computeChallengeResponse(loginCred.authProofHashHex, challenge);

      expect(loginCred.authProofHashHex).toBe(regCred.authProofHashHex);
      expect(bytesToHex(loginMek)).toBe(bytesToHex(regMek));
      expect(loginResponse).toBe(regResponse);
    } finally {
      globalThis.Buffer = originalBuffer;
    }
  });

  it('completes register -> logout -> login -> lock -> unlock flow and emits only sanitized dev auth logs', async () => {
    const server = createZeroKnowledgeAuthServer();
    const api = new MobileApiClient(server.fetchMock, { platformOS: 'android' });
    const secureStore = new MemoryStore();
    const storage = new MobileSecureStorage(secureStore, new StubBiometrics());
    const store = createMobileStore({ api, storage });

    const loggedEvents: Array<{ message: string; serialized: string }> = [];
    setDevStageLogSink((message, meta) => {
      loggedEvents.push({ message, serialized: JSON.stringify({ message, meta }) });
    });

    const email = 'auth.parity@example.com';
    const masterPassword = 'Correct-Master-Password-2026!';

    try {
      await store.getState().updateSettings({ apiUrl: 'http://10.151.149.246:5000/api' });
      await store.getState().register({
        name: 'Auth Parity User',
        email,
        masterPassword,
      });

      expect(store.getState().status).toBe('unlocked');
      expect(server.users.has(email)).toBe(true);

      // Lock & unlock with Master Password
      await store.getState().lockVault('manual');
      expect(store.getState().status).toBe('locked');
      await store.getState().unlockWithMasterPassword(masterPassword);
      expect(store.getState().status).toBe('unlocked');

      // Logout & sign back in via challenge-response
      await store.getState().logout();
      expect(store.getState().status).toBe('logged_out');

      await expect(
        store.getState().login({ email: 'missing.user@example.com', masterPassword })
      ).rejects.toThrow(/Invalid authentication credentials/);

      await expect(
        store.getState().login({ email, masterPassword: 'Wrong-Master-Password-2026!' })
      ).rejects.toThrow(/Invalid authentication credentials/);

      const loginOutcome = await store.getState().login({ email, masterPassword });
      expect(loginOutcome).toBe('unlocked');
      expect(store.getState().status).toBe('unlocked');

      // Verify sanitized auth stages logged without leaking secrets
      const authMessages = loggedEvents.map((e) => e.message);
      expect(authMessages).toContain('[Vaultify:Auth] login.start');
      expect(authMessages).toContain('[Vaultify:Auth] login.challenge_received');
      expect(authMessages).toContain('[Vaultify:Auth] login.kdf_completed');
      expect(authMessages).toContain('[Vaultify:Auth] login.complete');
      expect(authMessages).toContain('[Vaultify:Auth] unlock.start');
      expect(authMessages).toContain('[Vaultify:Auth] unlock.complete');

      const combinedLogs = loggedEvents.map((e) => e.serialized).join('\n');
      expect(combinedLogs).not.toContain(masterPassword);
      expect(combinedLogs).not.toContain(server.users.get(email)!.authVerifier);
      expect(combinedLogs).not.toContain(server.users.get(email)!.authSalt);
      expect(combinedLogs).not.toContain('tok-');

      // Direct logAuthStage sanitization check
      logAuthStage('unit.check', {
        password: masterPassword,
        authSalt: 'secret-salt',
        clientResponse: 'secret-proof',
        derivedKey: 'secret-dk',
        mek: 'secret-mek',
        token: 'secret-token',
        iterations: 600000,
      });
      const last = loggedEvents[loggedEvents.length - 1].serialized;
      expect(last).not.toContain(masterPassword);
      expect(last).not.toContain('secret-salt');
      expect(last).not.toContain('secret-proof');
      expect(last).not.toContain('secret-dk');
      expect(last).not.toContain('secret-mek');
      expect(last).not.toContain('secret-token');
      expect(last).toContain('600000');

      expect(
        sanitizeStageMeta({ challenge: 'abc', totpCode: '123456', saltByteLength: 32 })
      ).toEqual({
        challenge: '[REDACTED]',
        totpCode: '[REDACTED]',
        saltByteLength: 32,
      });
    } finally {
      setDevStageLogSink(null);
    }
  });
});

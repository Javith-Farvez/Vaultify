import { describe, expect, it, vi } from 'vitest';
import { createMobileStore } from '../src/store/useAppStore';
import { MobileApiClient } from '../src/services/api';
import { getDefaultMobileApiUrl, validateApiBaseUrl } from '../src/lib/network/apiUrl';
import {
  LocalAuthAdapter,
  MobileSecureStorage,
  SecureStoreAdapter,
} from '../src/lib/storage/secureVaultStorage';
import { sha1Hex } from '../src/lib/crypto/core';
import { analyzeVaultHealth } from '../src/lib/security/passwordHealth';
import { runVaultBreachScan } from '../src/lib/security/hibp';
import { sendPrivacySafeSecurityAlert } from '../src/services/notifications';
import crypto from 'node:crypto';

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

class PassingBiometricAuth implements LocalAuthAdapter {
  async hasHardwareAsync() {
    return true;
  }
  async isEnrolledAsync() {
    return true;
  }
  async supportedAuthenticationTypesAsync() {
    return [1];
  }
  async authenticateAsync() {
    return { success: true };
  }
}

function createFakeBackendFetch() {
  const users = new Map<
    string,
    {
      id: string;
      name: string;
      email: string;
      authSalt: string;
      authVerifier: string;
      twoFactorEnabled: boolean;
      vaultVersion: number;
      encryptedPayload: any;
    }
  >();
  const challenges = new Map<string, string>();
  const twoFaTokens = new Map<string, string>();
  const sessions = new Map<string, string>();
  let forceConflict = false;
  let forceOffline = false;
  let forceDbDown = false;
  let forceExpiredSession = false;

  const observedBodies: string[] = [];

  const mockFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    if (forceOffline) {
      throw new Error('Network request failed');
    }
    const url = String(input);
    const bodyText = typeof init?.body === 'string' ? init.body : '';
    if (bodyText) observedBodies.push(bodyText);
    const body = bodyText ? JSON.parse(bodyText) : {};
    const authHeader = (init?.headers as Record<string, string> | undefined)?.Authorization;
    const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : null;

    const json = (status: number, payload: unknown) =>
      new Response(JSON.stringify(payload), {
        status,
        headers: { 'Content-Type': 'application/json' },
      });

    if (url.endsWith('/auth/register')) {
      const id = 'user-' + users.size;
      users.set(body.email, {
        id,
        name: body.name,
        email: body.email,
        authSalt: body.authSalt,
        authVerifier: body.authVerifier,
        twoFactorEnabled: false,
        vaultVersion: 1,
        encryptedPayload: { empty: true },
      });
      return json(201, { data: { id, name: body.name, email: body.email } });
    }

    if (url.endsWith('/auth/challenge')) {
      const user = users.get(body.email);
      if (!user) return json(404, { message: 'Not found' });
      const ch = crypto.randomBytes(32).toString('hex');
      challenges.set(ch, user.email);
      return json(200, {
        data: {
          challenge: ch,
          authSalt: user.authSalt,
          twoFactorRequired: user.twoFactorEnabled,
          expiresAt: new Date(Date.now() + 60000).toISOString(),
        },
      });
    }

    if (url.endsWith('/auth/login')) {
      const email = challenges.get(body.challenge);
      const user = email ? users.get(email) : null;
      if (!user) return json(401, { message: 'Invalid challenge' });
      const expected = crypto
        .createHmac('sha256', user.authVerifier)
        .update(body.challenge)
        .digest('hex');
      if (expected !== body.clientResponse) {
        return json(401, { message: 'Invalid authentication credentials' });
      }
      if (user.twoFactorEnabled) {
        const twoFaToken = '2fa:' + crypto.randomBytes(16).toString('hex');
        twoFaTokens.set(twoFaToken, user.email);
        return json(401, {
          error: {
            code: 'UNAUTHORIZED',
            message: 'Two-factor authentication code is required',
            details: { twoFactorToken: twoFaToken },
          },
        });
      }
      const sess = 'tok-' + crypto.randomBytes(16).toString('hex');
      sessions.set(sess, user.email);
      return json(200, {
        data: {
          user: { id: user.id, name: user.name, email: user.email, twoFactorEnabled: false },
          token: sess,
          session: { id: 'sess-1', expiresAt: new Date(Date.now() + 3600000).toISOString() },
        },
      });
    }

    if (url.endsWith('/2fa/verify') || url.endsWith('/2fa/recovery/verify')) {
      const email = twoFaTokens.get(body.twoFactorToken);
      const user = email ? users.get(email) : null;
      if (!user) return json(401, { message: 'Invalid 2FA token' });
      const valid = body.code === '123456' || body.recoveryCode === 'REC-9999';
      if (!valid) return json(401, { message: 'Invalid 2FA code' });
      const sess = 'tok-' + crypto.randomBytes(16).toString('hex');
      sessions.set(sess, user.email);
      return json(200, {
        data: {
          user: { id: user.id, name: user.name, email: user.email, twoFactorEnabled: true },
          token: sess,
        },
      });
    }

    const emailFromToken = token && !forceExpiredSession ? sessions.get(token) : null;
    const authedUser = emailFromToken ? users.get(emailFromToken) : null;
    if (!authedUser) {
      return json(401, { message: 'Session expired' });
    }

    if (url.endsWith('/auth/logout')) {
      if (token) sessions.delete(token);
      return json(200, { data: null });
    }

    if (url.endsWith('/vault') && init?.method === 'GET') {
      return json(200, {
        data: {
          id: 'vault-1',
          userId: authedUser.id,
          version: authedUser.vaultVersion,
          encryptedPayload: authedUser.encryptedPayload,
          createdAt: '2026-01-01T00:00:00Z',
          updatedAt: new Date().toISOString(),
        },
      });
    }

    if (url.endsWith('/vault') && init?.method === 'PUT') {
      if (forceDbDown) {
        return json(503, {
          success: false,
          error: {
            code: 'DATABASE_UNAVAILABLE',
            message: 'Vaultify server database is temporarily unreachable. Start PostgreSQL and retry sync.',
          },
        });
      }
      if (forceConflict || body.expectedVersion !== authedUser.vaultVersion) {
        return json(409, { message: 'Vault version conflict' });
      }
      authedUser.vaultVersion += 1;
      authedUser.encryptedPayload = body.encryptedPayload;
      return json(200, {
        data: {
          id: 'vault-1',
          userId: authedUser.id,
          version: authedUser.vaultVersion,
          encryptedPayload: authedUser.encryptedPayload,
          createdAt: '2026-01-01T00:00:00Z',
          updatedAt: new Date().toISOString(),
        },
      });
    }

    if (url.endsWith('/auth/change-password')) {
      const email = challenges.get(body.challenge);
      if (email !== authedUser.email) return json(401, { message: 'Bad challenge' });
      const expected = crypto
        .createHmac('sha256', authedUser.authVerifier)
        .update(body.challenge)
        .digest('hex');
      if (expected !== body.currentClientResponse) return json(401, { message: 'Wrong password' });
      authedUser.authSalt = body.newAuthSalt;
      authedUser.authVerifier = body.newAuthVerifier;
      authedUser.vaultVersion += 1;
      authedUser.encryptedPayload = body.newEncryptedVault;
      return json(200, {
        data: {
          vaultVersion: authedUser.vaultVersion,
          updatedAt: new Date().toISOString(),
          revokedOtherSessions: 1,
        },
      });
    }

    if (url.endsWith('/security/events/vault-locked')) {
      return json(200, { data: { recorded: true } });
    }

    return json(200, { data: [] });
  }) as typeof fetch;

  return {
    mockFetch,
    users,
    observedBodies,
    setConflict: (v: boolean) => {
      forceConflict = v;
    },
    setOffline: (v: boolean) => {
      forceOffline = v;
    },
    setDbDown: (v: boolean) => {
      forceDbDown = v;
    },
    setExpiredSession: (v: boolean) => {
      forceExpiredSession = v;
    },
  };
}

describe('Mobile App End-to-End Store Workflows (Auth, Vault Sync, Biometrics, Password Health, HIBP)', () => {
  it('executes register -> zero-knowledge payload verification -> CRUD -> lock/wipe -> biometric unlock -> change password', async () => {
    const backend = createFakeBackendFetch();
    const api = new MobileApiClient(backend.mockFetch);
    const memStore = new MemoryStore();
    const storage = new MobileSecureStorage(memStore, new PassingBiometricAuth());
    const store = createMobileStore({ api, storage });

    const masterPw = 'Mobile-Master-Password-2026!';
    await store.getState().register({
      name: 'Alex Mercer',
      email: 'alex@example.com',
      masterPassword: masterPw,
    });

    expect(store.getState().status).toBe('unlocked');
    expect(backend.observedBodies.join('\n')).not.toContain(masterPw);

    // Save a login credential and verify remote payload is strictly encrypted ciphertext
    const loginId = '22222222-2222-4222-8222-222222222222';
    await store.getState().saveItem({
      id: loginId,
      type: 'login',
      title: 'GitHub Enterprise',
      username: 'amercer',
      password: 'VeryStrongSecret!8822',
      url: 'https://github.com',
      category: 'Development',
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
    });

    expect(store.getState().items).toHaveLength(1);
    const remoteUser = backend.users.get('alex@example.com')!;
    expect(JSON.stringify(remoteUser.encryptedPayload)).not.toContain('VeryStrongSecret!8822');
    expect(JSON.stringify(remoteUser.encryptedPayload)).not.toContain('GitHub Enterprise');

    // Enable biometrics & verify wrapped unlock works after locking
    await store.getState().enableBiometrics();
    const mekRef = store.getState().activeMek!;
    await store.getState().lockVault('manual');

    expect(store.getState().status).toBe('locked');
    expect(store.getState().activeMek).toBeNull();
    expect(store.getState().items).toHaveLength(0);
    expect(Array.from(mekRef).every((b) => b === 0)).toBe(true); // Scrubbed from RAM!

    await store.getState().unlockWithBiometrics();
    expect(store.getState().status).toBe('unlocked');
    expect(store.getState().items[0].password).toBe('VeryStrongSecret!8822');

    // Change Master Password -> re-encrypts vault & keeps biometric wrap usable
    const newMasterPw = 'Rotated-Master-Password-2026!';
    await store.getState().changeMasterPassword({
      currentPassword: masterPw,
      newPassword: newMasterPw,
    });
    expect(backend.observedBodies.join('\n')).not.toContain(newMasterPw);

    await store.getState().lockVault('manual');
    await store.getState().unlockWithMasterPassword(newMasterPw);
    expect(store.getState().items[0].title).toBe('GitHub Enterprise');
  });

  it('handles 2FA login, OCC 409 conflicts, offline pending queue, and 401 session expiration', async () => {
    const backend = createFakeBackendFetch();
    const api = new MobileApiClient(backend.mockFetch);
    const storage = new MobileSecureStorage(new MemoryStore(), new PassingBiometricAuth());
    const store = createMobileStore({ api, storage });

    await store.getState().register({
      name: 'Taylor',
      email: 'taylor@example.com',
      masterPassword: 'Taylor-ZeroKnowledge-2026!',
    });
    await store.getState().logout();
    backend.users.get('taylor@example.com')!.twoFactorEnabled = true;

    const loginResult = await store.getState().login({
      email: 'taylor@example.com',
      masterPassword: 'Taylor-ZeroKnowledge-2026!',
    });
    expect(loginResult).toBe('requires_2fa');
    expect(store.getState().status).toBe('requires_2fa');

    await store.getState().verify2FA({ code: '123456' });
    expect(store.getState().status).toBe('unlocked');

    // Offline save -> pending retry -> flush on reconnect
    backend.setOffline(true);
    await store.getState().saveItem({
      id: '33333333-3333-4333-8333-333333333333',
      type: 'note',
      title: 'Offline Note',
      notes: 'Encrypted offline content',
      category: 'Personal',
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
    });
    expect(store.getState().syncState).toBe('offline_pending');
    expect(store.getState().hasUnsyncedChanges).toBe(true);

    backend.setOffline(false);
    await store.getState().syncVault();
    expect(store.getState().syncState).toBe('synced');
    expect(store.getState().hasUnsyncedChanges).toBe(false);

    // OCC 409 Conflict -> Force local resolution
    backend.setConflict(true);
    await expect(
      store.getState().saveItem({
        id: '44444444-4444-4444-8444-444444444444',
        type: 'login',
        title: 'Conflict Site',
        password: 'StrongPassword#2026',
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-01-01T00:00:00Z',
      })
    ).rejects.toThrow();
    expect(store.getState().syncState).toBe('conflict');

    backend.setConflict(false);
    await store.getState().resolveConflictForceLocal();
    expect(store.getState().syncState).toBe('synced');

    // Session revocation / 401 -> zeroes MEK and clears store
    backend.setExpiredSession(true);
    await store.getState().syncVault();
    expect(store.getState().status).toBe('logged_out');
    expect(store.getState().activeMek).toBeNull();
  });

  it('computes local password health and k-Anonymity HIBP checks accurately without leaking passwords', async () => {
    const items = [
      {
        id: 'a1',
        type: 'login' as const,
        title: 'Weak Reused',
        password: 'password',
        createdAt: '2025-01-01T00:00:00Z',
        updatedAt: '2025-01-01T00:00:00Z',
      },
      {
        id: 'a2',
        type: 'login' as const,
        title: 'Also Weak',
        password: 'password',
        url: 'https://example.com',
        createdAt: '2026-11-01T00:00:00Z',
        updatedAt: new Date().toISOString(),
      },
    ];

    const report = analyzeVaultHealth(items);
    expect(report.weakCount).toBe(2);
    expect(report.reusedCount).toBe(2);
    expect(report.missingUrlCount).toBe(1);
    expect(report.overallScore).toBeLessThan(70);

    const leakedHash = sha1Hex('password').toUpperCase();
    const expectedPrefix = leakedHash.slice(0, 5);
    const expectedSuffix = leakedHash.slice(5);
    const requestedUrls: string[] = [];

    const hibpSummary = await runVaultBreachScan(
      [
        { id: '1', title: 'Leaked Account', password: 'password' },
        { id: '2', title: 'Offline Fail Account', password: 'AnotherUniquePassword!2026' },
      ],
      (async (url: string) => {
        requestedUrls.push(url);
        if (url.endsWith(expectedPrefix)) {
          return new Response(`${expectedSuffix}:3861493\r\n`, { status: 200 });
        }
        return new Response('Rate limited', { status: 429 });
      }) as typeof fetch
    );

    expect(requestedUrls[0]).toBe(`https://api.pwnedpasswords.com/range/${expectedPrefix}`);
    expect(hibpSummary.checkedCount).toBe(1);
    expect(hibpSummary.uncheckedCount).toBe(1);
    expect(hibpSummary.breachedItems).toHaveLength(1);
    expect(hibpSummary.breachedItems[0].count).toBe(3861493);
  });

  it('enforces explicit opt-in notification consent', async () => {
    const skipped = await sendPrivacySafeSecurityAlert(
      {
        enabled: false,
        newLogin: true,
        securityChanges: true,
        sharingEvents: true,
        emergencyRequests: true,
        syncAlerts: true,
      },
      'newLogin',
      'New Sign-In',
      'Signed in'
    );
    expect(skipped).toBe(false);
  });

  it('distinguishes offline vs server/DB errors, serializes concurrent sync queue updates, and validates LAN/production API URLs', async () => {
    const backend = createFakeBackendFetch();
    const api = new MobileApiClient(backend.mockFetch);
    const storage = new MobileSecureStorage(new MemoryStore(), new PassingBiometricAuth());
    const store = createMobileStore({ api, storage });

    await store.getState().register({
      name: 'Sync Queue Tester',
      email: 'sync.queue@example.com',
      masterPassword: 'Sync-Queue-Password-2026!',
    });

    // 1. Server / PostgreSQL 503 unavailability is classified as server_error (not falsely marked synced or offline)
    backend.setDbDown(true);
    await store.getState().saveItem({
      id: '55555555-5555-4555-8555-555555555555',
      type: 'login',
      title: 'Queued While DB Down',
      password: 'QueuePassword!2026',
      createdAt: '2026-12-10T00:00:00Z',
      updatedAt: '2026-12-10T00:00:00Z',
    });
    expect(store.getState().syncState).toBe('server_error');
    expect(store.getState().syncFailureKind).toBe('server');
    expect(store.getState().hasUnsyncedChanges).toBe(true);
    expect(store.getState().syncError).toContain('PostgreSQL');

    // 2. Recover DB and retry sync safely without duplicate entries
    backend.setDbDown(false);
    await store.getState().syncVault();
    expect(store.getState().syncState).toBe('synced');
    expect(store.getState().syncFailureKind).toBe('none');
    expect(store.getState().hasUnsyncedChanges).toBe(false);

    // 3. Two rapid concurrent saves serialize cleanly with incrementing OCC versions
    await Promise.all([
      store.getState().saveItem({
        id: '66666666-6666-4666-8666-666666666666',
        type: 'note',
        title: 'Concurrent Note 1',
        notes: 'Note body one',
        createdAt: '2026-12-10T00:00:00Z',
        updatedAt: '2026-12-10T00:00:01Z',
      }),
      store.getState().saveItem({
        id: '77777777-7777-4777-8777-777777777777',
        type: 'note',
        title: 'Concurrent Note 2',
        notes: 'Note body two',
        createdAt: '2026-12-10T00:00:00Z',
        updatedAt: '2026-12-10T00:00:02Z',
      }),
    ]);
    expect(store.getState().syncState).toBe('synced');
    expect(store.getState().items).toHaveLength(3);

    // 4. Environment & physical-device API URL rules
    const prevApiEnv = process.env.EXPO_PUBLIC_API_URL;
    const prevNodeEnv = process.env.NODE_ENV;
    try {
      process.env.NODE_ENV = 'development';
      process.env.EXPO_PUBLIC_API_URL = 'http://10.151.149.246:5000/api';
      expect(getDefaultMobileApiUrl()).toBe('http://10.151.149.246:5000/api');
      expect(validateApiBaseUrl('http://10.151.149.246:5000', { platformOS: 'android' })).toBe(
        'http://10.151.149.246:5000/api'
      );
      expect(() => validateApiBaseUrl('http://localhost:5000/api', { platformOS: 'android' })).toThrow(
        /localhost/i
      );

      // Production accepts explicit HTTPS EXPO_PUBLIC_API_URL and rejects plaintext HTTP/LAN/localhost
      process.env.NODE_ENV = 'production';
      process.env.EXPO_PUBLIC_API_URL = 'https://api.vaultify.example/api';
      expect(getDefaultMobileApiUrl()).toBe('https://api.vaultify.example/api');

      process.env.EXPO_PUBLIC_API_URL = 'http://10.151.149.246:5000/api';
      expect(getDefaultMobileApiUrl()).toBe('');

      process.env.EXPO_PUBLIC_API_URL = 'http://localhost:5000/api';
      expect(getDefaultMobileApiUrl()).toBe('');

      // Production without explicit EXPO_PUBLIC_API_URL returns '' (never hardcoded temporary Wi-Fi IP)
      delete process.env.EXPO_PUBLIC_API_URL;
      expect(getDefaultMobileApiUrl()).toBe('');
    } finally {
      if (prevApiEnv === undefined) delete process.env.EXPO_PUBLIC_API_URL;
      else process.env.EXPO_PUBLIC_API_URL = prevApiEnv;
      process.env.NODE_ENV = prevNodeEnv;
    }
  });
});


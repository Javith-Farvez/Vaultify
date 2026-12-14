import { describe, expect, it, vi } from 'vitest';
import crypto from 'node:crypto';
import {
  getOriginForDisplay,
  normalizeApiBaseUrl,
  validateApiBaseUrl,
} from '../src/lib/network/apiUrl';
import { registerFormSchema } from '../src/lib/validation/registerSchema';
import { resolveAuthRedirectTarget } from '../src/lib/navigation/authRedirect';
import { ApiError, MobileApiClient } from '../src/services/api';
import {
  LocalAuthAdapter,
  MobileSecureStorage,
  SecureStoreAdapter,
} from '../src/lib/storage/secureVaultStorage';
import { createMobileStore } from '../src/store/useAppStore';
import {
  derivePbkdf2Sha256ChunkedJs,
  utf8ToBytes,
} from '../src/lib/crypto/core';
import {
  sanitizeStageMeta,
  setDevStageLogSink,
} from '../src/lib/diagnostics/devLogger';
import {
  executeCreateAccountSubmit,
  extractFirstValidationMessage,
} from '../src/lib/auth/registerSubmit';

class MemoryStore implements SecureStoreAdapter {
  public data = new Map<string, string>();
  async getItemAsync(key: string) {
    return this.data.get(key) ?? null;
  }
  async setItemAsync(key: string, value: string) {
    this.data.set(key, value);
  }
  async deleteItemAsync(key: string) {
    this.data.delete(key);
  }
}

class StubBiometricAuth implements LocalAuthAdapter {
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

function createFakeAuthBackend(options?: {
  delayMs?: number;
  forceStatus?: number;
  forceNetworkError?: Error;
}) {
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
  const requests: Array<{ url: string; method: string; body: string }> = [];

  const fetchMock = (async (input: RequestInfo | URL, init?: RequestInit) => {
    if (options?.delayMs) {
      await new Promise((resolve, reject) => {
        const timer = setTimeout(resolve, options.delayMs);
        init?.signal?.addEventListener(
          'abort',
          () => {
            clearTimeout(timer);
            const abortErr = new Error('The operation was aborted.');
            abortErr.name = 'AbortError';
            reject(abortErr);
          },
          { once: true }
        );
      });
    }

    if (options?.forceNetworkError) {
      throw options.forceNetworkError;
    }

    const url = String(input);
    const method = init?.method || 'GET';
    const rawBody = typeof init?.body === 'string' ? init.body : '';
    requests.push({ url, method, body: rawBody });
    const parsedBody = rawBody ? JSON.parse(rawBody) : {};

    const json = (status: number, payload: unknown) =>
      new Response(JSON.stringify(payload), {
        status,
        headers: { 'Content-Type': 'application/json' },
      });

    if (options?.forceStatus) {
      if (options.forceStatus === 400) {
        return json(400, {
          success: false,
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Request validation failed',
            details: [{ field: 'email', message: 'Invalid email address format' }],
          },
        });
      }
      if (options.forceStatus === 401) {
        return json(401, {
          success: false,
          error: { code: 'UNAUTHORIZED', message: 'Invalid authentication credentials' },
        });
      }
      if (options.forceStatus === 409) {
        return json(409, {
          success: false,
          error: {
            code: 'CONFLICT',
            message: 'An account with this email address already exists',
          },
        });
      }
      return json(options.forceStatus, {
        success: false,
        error: { code: 'INTERNAL_SERVER_ERROR', message: 'Unexpected server error' },
      });
    }

    if (url.endsWith('/health')) {
      return json(200, { success: true, data: { status: 'ok' } });
    }

    if (url.endsWith('/auth/register')) {
      if (users.has(parsedBody.email)) {
        return json(409, {
          success: false,
          error: {
            code: 'CONFLICT',
            message: 'An account with this email address already exists',
          },
        });
      }
      const user = {
        id: `usr-${users.size + 1}`,
        name: parsedBody.name,
        email: parsedBody.email,
        authSalt: parsedBody.authSalt,
        authVerifier: parsedBody.authVerifier,
        vaultVersion: 1,
        encryptedPayload: { empty: true },
      };
      users.set(user.email, user);
      return json(201, {
        success: true,
        data: { id: user.id, name: user.name, email: user.email },
      });
    }

    if (url.endsWith('/auth/challenge')) {
      const user = users.get(parsedBody.email);
      if (!user) return json(404, { success: false, error: { message: 'User not found' } });
      const ch = crypto.randomBytes(32).toString('hex');
      challenges.set(ch, user.email);
      return json(200, {
        success: true,
        data: {
          challenge: ch,
          authSalt: user.authSalt,
          twoFactorRequired: false,
          expiresAt: new Date(Date.now() + 60000).toISOString(),
        },
      });
    }

    if (url.endsWith('/auth/login')) {
      const email = challenges.get(parsedBody.challenge);
      const user = email ? users.get(email) : null;
      if (!user) return json(401, { success: false, error: { message: 'Invalid challenge' } });
      const expected = crypto
        .createHmac('sha256', user.authVerifier)
        .update(parsedBody.challenge)
        .digest('hex');
      if (expected !== parsedBody.clientResponse) {
        return json(401, {
          success: false,
          error: { message: 'Invalid authentication credentials' },
        });
      }
      const token = `sess-${crypto.randomBytes(16).toString('hex')}`;
      sessions.set(token, user.email);
      return json(200, {
        success: true,
        data: {
          user: { id: user.id, name: user.name, email: user.email, twoFactorEnabled: false },
          token,
          session: { id: 'sess-1', expiresAt: new Date(Date.now() + 3600000).toISOString() },
        },
      });
    }

    if (url.endsWith('/vault') && method === 'PUT') {
      const auth = (init?.headers as Record<string, string> | undefined)?.Authorization || '';
      const token = auth.replace(/^Bearer\s+/, '');
      const email = sessions.get(token);
      const user = email ? users.get(email) : null;
      if (!user) return json(401, { success: false, error: { message: 'Session expired' } });
      user.vaultVersion += 1;
      user.encryptedPayload = parsedBody.encryptedPayload;
      return json(200, {
        success: true,
        data: { id: 'vault-1', version: user.vaultVersion, updatedAt: new Date().toISOString() },
      });
    }

    return json(404, { success: false, error: { message: 'Not found' } });
  }) as typeof fetch;

  return { fetchMock, users, requests };
}

describe('Android API Connectivity & Registration Flow', () => {
  it('enforces Android API URL rules: rejects localhost/127.0.0.1 and public http://, permits LAN IPs and HTTPS', () => {
    expect(() => validateApiBaseUrl('', { platformOS: 'android' })).toThrow(/not configured/i);
    expect(() => validateApiBaseUrl('http://localhost:5000/api', { platformOS: 'android' })).toThrow(
      /localhost or 127\.0\.0\.1/i
    );
    expect(() => validateApiBaseUrl('http://127.0.0.1:5000/api', { platformOS: 'android' })).toThrow(
      /localhost or 127\.0\.0\.1/i
    );
    expect(() =>
      validateApiBaseUrl('http://api.vaultify.example/api', { platformOS: 'android' })
    ).toThrow(/HTTPS is required/i);

    expect(validateApiBaseUrl('http://192.168.1.42:5000', { platformOS: 'android' })).toBe(
      'http://192.168.1.42:5000/api'
    );
    expect(validateApiBaseUrl('http://10.151.149.246:5000/api/', { platformOS: 'android' })).toBe(
      'http://10.151.149.246:5000/api'
    );
    expect(validateApiBaseUrl('https://api.vaultify.example', { platformOS: 'android' })).toBe(
      'https://api.vaultify.example/api'
    );
    expect(normalizeApiBaseUrl('https://api.vaultify.example/v1/')).toBe(
      'https://api.vaultify.example/v1'
    );
    expect(getOriginForDisplay('https://api.vaultify.example/api/auth/register')).toBe(
      'https://api.vaultify.example'
    );
  });

  it('validates registration form schema for valid input, invalid email, weak password, and mismatch', () => {
    const valid = registerFormSchema.safeParse({
      name: 'Alex Mercer',
      email: '  ALEX@Example.com ',
      masterPassword: 'Strong-Passphrase-2026!',
      confirmPassword: 'Strong-Passphrase-2026!',
    });
    expect(valid.success).toBe(true);
    if (valid.success) {
      expect(valid.data.email).toBe('alex@example.com');
    }

    const badEmail = registerFormSchema.safeParse({
      name: 'Alex Mercer',
      email: 'not-an-email',
      masterPassword: 'Strong-Passphrase-2026!',
      confirmPassword: 'Strong-Passphrase-2026!',
    });
    expect(badEmail.success).toBe(false);

    const weakPw = registerFormSchema.safeParse({
      name: 'Alex Mercer',
      email: 'alex@example.com',
      masterPassword: 'short',
      confirmPassword: 'short',
    });
    expect(weakPw.success).toBe(false);

    const mismatch = registerFormSchema.safeParse({
      name: 'Alex Mercer',
      email: 'alex@example.com',
      masterPassword: 'Strong-Passphrase-2026!',
      confirmPassword: 'Different-Password-2026!',
    });
    expect(mismatch.success).toBe(false);
  });

  it('handles HTTP 400, 401, 409, 500, network unavailable, and request timeout with readable errors', async () => {
    for (const status of [400, 401, 409, 500] as const) {
      const backend = createFakeAuthBackend({ forceStatus: status });
      const client = new MobileApiClient(backend.fetchMock, { platformOS: 'android' });
      await expect(
        client.register('http://192.168.1.25:5000/api', {
          name: 'Alex Mercer',
          email: 'alex@example.com',
          authSalt: 'salt-1234567890abcdef',
          authVerifier: 'v'.repeat(64),
        })
      ).rejects.toSatisfy((err: ApiError) => err instanceof ApiError && err.status === status);
    }

    const offlineBackend = createFakeAuthBackend({
      forceNetworkError: new TypeError('Network request failed'),
    });
    const offlineClient = new MobileApiClient(offlineBackend.fetchMock, { platformOS: 'android' });
    await expect(
      offlineClient.register('http://192.168.1.25:5000/api', {
        name: 'Alex Mercer',
        email: 'alex@example.com',
        authSalt: 'salt-1234567890abcdef',
        authVerifier: 'v'.repeat(64),
      })
    ).rejects.toThrow(/Unable to reach Vaultify server/i);

    const slowBackend = createFakeAuthBackend({ delayMs: 250 });
    const timeoutClient = new MobileApiClient(slowBackend.fetchMock, {
      timeoutMs: 30,
      platformOS: 'android',
    });
    await expect(
      timeoutClient.register('http://192.168.1.25:5000/api', {
        name: 'Alex Mercer',
        email: 'alex@example.com',
        authSalt: 'salt-1234567890abcdef',
        authVerifier: 'v'.repeat(64),
      })
    ).rejects.toSatisfy(
      (err: ApiError) =>
        err instanceof ApiError &&
        err.code === 'REQUEST_TIMEOUT' &&
        /timed out/i.test(err.message)
    );
  });

  it('completes end-to-end registration, session persistence, redirect, duplicate email rejection, and zero-knowledge secrecy', async () => {
    const backend = createFakeAuthBackend();
    const api = new MobileApiClient(backend.fetchMock, { platformOS: 'android' });
    const mem = new MemoryStore();
    const storage = new MobileSecureStorage(mem, new StubBiometricAuth());
    const store = createMobileStore({ api, storage });

    await store.getState().updateSettings({ apiUrl: 'http://192.168.1.50:5000' });
    expect(store.getState().settings.apiUrl).toBe('http://192.168.1.50:5000/api');

    const logSpy = vi.spyOn(console, 'log');
    const warnSpy = vi.spyOn(console, 'warn');
    const errSpy = vi.spyOn(console, 'error');

    const masterPassword = 'Unique-Zero-Knowledge-Password-2026!';
    const stages: string[] = [];
    try {
      await store.getState().register({
        name: '  Alex Mercer  ',
        email: 'ALEX.REG@Example.COM',
        masterPassword,
        onProgress: (stage) => stages.push(stage),
      });

      expect(stages.length).toBeGreaterThanOrEqual(3);
      expect(store.getState().status).toBe('unlocked');
      expect(store.getState().user?.email).toBe('alex.reg@example.com');
      expect(store.getState().vaultVersion).toBe(2);
      expect(resolveAuthRedirectTarget(store.getState().status, ['(auth)', 'register'])).toBe(
        '/(tabs)/dashboard'
      );

      // Session persisted securely without Master Password or plaintext MEK
      const savedSession = await storage.getSession();
      expect(savedSession?.token).toBe(store.getState().token);
      expect(savedSession?.user.email).toBe('alex.reg@example.com');
      for (const [, storedVal] of mem.data.entries()) {
        expect(storedVal).not.toContain(masterPassword);
      }

      // Network payloads never contain Master Password
      expect(backend.requests.map((r) => r.body).join('\n')).not.toContain(masterPassword);
      expect(backend.requests.some((r) => r.url === 'http://192.168.1.50:5000/api/auth/register')).toBe(
        true
      );

      // Duplicate email registration must fail with 409 Conflict
      await expect(
        store.getState().register({
          name: 'Alex Duplicate',
          email: 'alex.reg@example.com',
          masterPassword,
        })
      ).rejects.toSatisfy((err: ApiError) => err instanceof ApiError && err.status === 409);

      // Neither console output nor errors leaked Master Password
      const allLogs = [
        ...logSpy.mock.calls.flat(),
        ...warnSpy.mock.calls.flat(),
        ...errSpy.mock.calls.flat(),
      ].join(' ');
      expect(allLogs).not.toContain(masterPassword);
    } finally {
      logSpy.mockRestore();
      warnSpy.mockRestore();
      errSpy.mockRestore();
    }
  });

  it('prevents duplicate concurrent registration submissions while key derivation or API call is in flight', async () => {
    const backend = createFakeAuthBackend({ delayMs: 80 });
    const api = new MobileApiClient(backend.fetchMock, { platformOS: 'android' });
    const storage = new MobileSecureStorage(new MemoryStore(), new StubBiometricAuth());
    const store = createMobileStore({ api, storage });

    await store.getState().updateSettings({ apiUrl: 'https://api.vaultify.example/api' });

    const p1 = store.getState().register({
      name: 'Alex Mercer',
      email: 'concurrent@example.com',
      masterPassword: 'Concurrent-Password-2026!',
    });
    const p2 = store.getState().register({
      name: 'Alex Mercer',
      email: 'concurrent@example.com',
      masterPassword: 'Concurrent-Password-2026!',
    });

    await expect(p2).rejects.toThrow(/already in progress/i);
    await expect(p1).resolves.toBeUndefined();
    expect(backend.requests.filter((r) => r.url.endsWith('/auth/register'))).toHaveLength(1);
  });

  it('recovers lock cleanly after crypto CSPRNG failures and logs registration stages without exposing secrets', async () => {
    const backend = createFakeAuthBackend();
    const api = new MobileApiClient(backend.fetchMock, { platformOS: 'android' });
    const storage = new MobileSecureStorage(new MemoryStore(), new StubBiometricAuth());
    const store = createMobileStore({ api, storage });
    await store.getState().updateSettings({ apiUrl: 'http://192.168.1.50:5000/api' });

    const loggedEvents: Array<{ message: string; meta?: Record<string, unknown> }> = [];
    setDevStageLogSink((message, meta) => {
      loggedEvents.push({ message, meta });
    });

    const masterPassword = 'Crypto-Failure-Secret-2026!';
    const spyGetRandom = vi
      .spyOn(globalThis.crypto, 'getRandomValues')
      .mockImplementationOnce(() => {
        throw new Error('CSPRNG hardware entropy unavailable');
      });

    try {
      await expect(
        store.getState().register({
          name: 'Alex Mercer',
          email: 'crypto.retry@example.com',
          masterPassword,
        })
      ).rejects.toThrow(/CSPRNG hardware entropy unavailable/i);

      // Lock must NEVER remain stuck after a crypto failure; immediate retry succeeds.
      spyGetRandom.mockRestore();
      await expect(
        store.getState().register({
          name: 'Alex Mercer',
          email: 'crypto.retry@example.com',
          masterPassword,
        })
      ).resolves.toBeUndefined();

      expect(store.getState().status).toBe('unlocked');
      expect(loggedEvents.some((e) => e.message.includes('store.register.error'))).toBe(true);
      expect(loggedEvents.some((e) => e.message.includes('store.register.kdf_started'))).toBe(true);
      expect(loggedEvents.some((e) => e.message.includes('store.register.api_register_ok'))).toBe(true);
      expect(loggedEvents.some((e) => e.message.includes('store.register.complete'))).toBe(true);

      const serializedLogs = JSON.stringify(loggedEvents);
      expect(serializedLogs).not.toContain(masterPassword);
      expect(serializedLogs).not.toContain(store.getState().token!);

      const sanitized = sanitizeStageMeta({
        masterPassword: 'secret',
        mek: 'raw-mek',
        token: 'tok-123',
        stage: 'ok',
      });
      expect(sanitized).toEqual({
        masterPassword: '[REDACTED]',
        mek: '[REDACTED]',
        token: '[REDACTED]',
        stage: 'ok',
      });
    } finally {
      spyGetRandom.mockRestore();
      setDevStageLogSink(null);
    }
  });

  it('yields macrotasks during chunked PBKDF2 fallback so UI responsiveness is preserved with exact RFC 2898 parity', async () => {
    const password = 'Non-Blocking-UI-Password-2026!';
    const salt = new Uint8Array(32).fill(0x5a);
    const iterations = 15000;

    let macrotaskTicks = 0;
    let running = true;
    const tickLoop = () => {
      if (!running) return;
      macrotaskTicks += 1;
      setTimeout(tickLoop, 0);
    };
    setTimeout(tickLoop, 0);

    const derived = await derivePbkdf2Sha256ChunkedJs(
      utf8ToBytes(password),
      salt,
      iterations,
      32,
      1
    );
    running = false;

    const expected = crypto.pbkdf2Sync(Buffer.from(password, 'utf8'), salt, iterations, 32, 'sha256');
    expect(Buffer.from(derived).toString('hex')).toBe(expected.toString('hex'));
    expect(macrotaskTicks).toBeGreaterThan(0);
  });

  it('prevents duplicate button taps while active, always stops loading on failure, and permits immediate retry', async () => {
    const submittingRef = { current: false };
    let busy = false;
    let serverError: string | null = null;
    let successNotice: string | null = null;
    let progressText: string | null = null;
    let serverConfigOpen = false;
    let navigated = false;
    let attempt = 0;

    const callbacks = {
      submittingRef,
      isBusy: () => busy,
      setBusy: (v: boolean) => {
        busy = v;
      },
      setServerError: (v: string | null) => {
        serverError = v;
      },
      setSuccessNotice: (v: string | null) => {
        successNotice = v;
      },
      setProgressText: (v: string | null) => {
        progressText = v;
      },
      setShowServerConfig: (v: boolean) => {
        serverConfigOpen = v;
      },
      registerAccount: async ({ onProgress }: { onProgress?: (s: string) => void }) => {
        attempt += 1;
        onProgress?.('Deriving local zero-knowledge keys...');
        await new Promise((r) => setTimeout(r, 30));
        if (attempt === 1) {
          throw new Error('Unable to reach Vaultify server (http://10.151.149.246:5000)');
        }
      },
      isUnlocked: () => attempt >= 2,
      onNavigateDashboard: () => {
        navigated = true;
      },
    };

    const formValues = {
      name: 'Alex Mercer',
      email: 'alex@example.com',
      masterPassword: 'Responsive-Button-Password-2026!',
      confirmPassword: 'Responsive-Button-Password-2026!',
    };

    // Validation error formatting test
    expect(
      extractFirstValidationMessage({
        name: { type: 'too_small', message: 'Name must be at least 2 characters' },
      } as any)
    ).toBe('Name must be at least 2 characters');

    // First tap triggers async work; second tap while active is blocked cleanly
    const pFirst = executeCreateAccountSubmit(formValues, callbacks);
    expect(busy).toBe(true);
    expect(submittingRef.current).toBe(true);
    const secondAllowed = await executeCreateAccountSubmit(formValues, callbacks);
    expect(secondAllowed).toBe(false);
    expect(await pFirst).toBe(false);

    // Loading ALWAYS resets via finally, error is visible, and button is NOT stuck disabled
    expect(busy).toBe(false);
    expect(submittingRef.current).toBe(false);
    expect(progressText).toBeNull();
    expect(serverError).toMatch(/Unable to reach Vaultify server/i);
    expect(serverConfigOpen).toBe(true);
    expect(navigated).toBe(false);

    // Immediate retry succeeds cleanly and navigates to dashboard
    const retryOk = await executeCreateAccountSubmit(formValues, callbacks);
    expect(retryOk).toBe(true);
    expect(busy).toBe(false);
    expect(submittingRef.current).toBe(false);
    expect(serverError).toBeNull();
    expect(successNotice).toMatch(/Account created/i);
    expect(navigated).toBe(true);
    expect(attempt).toBe(2);
  });
});


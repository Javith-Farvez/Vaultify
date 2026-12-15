import crypto from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_API_TIMEOUT_MS,
  HEALTH_CHECK_TIMEOUT_MS,
  MobileApiClient,
} from '../src/services/api';
import {
  buildVaultItemCandidate,
  validateVaultItem,
} from '../src/lib/vault/vaultData';
import { isInactivityTimeoutElapsed } from '../src/lib/security/autoLockGuard';
import { sanitizeStageMeta, setDevStageLogSink } from '../src/lib/diagnostics/devLogger';
import {
  LocalAuthAdapter,
  MobileSecureStorage,
  SecureStoreAdapter,
  VaultFileAdapter,
} from '../src/lib/storage/secureVaultStorage';
import { createMobileStore } from '../src/store/useAppStore';
import { VaultItem } from '../src/types/vault';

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

class MemoryVaultFiles implements VaultFileAdapter {
  public files = new Map<string, string>();
  async readFile(fileName: string) {
    return this.files.get(fileName) ?? null;
  }
  async writeFile(fileName: string, content: string) {
    this.files.set(fileName, content);
  }
  async deleteFile(fileName: string) {
    this.files.delete(fileName);
  }
}

class PassingBiometrics implements LocalAuthAdapter {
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

function createTwoFactorBackendFetch() {
  const users = new Map<
    string,
    {
      id: string;
      name: string;
      email: string;
      authSalt: string;
      authVerifier: string;
      twoFactorEnabled: boolean;
      totpSecret: string | null;
      recoveryCodes: string[];
      vaultVersion: number;
      encryptedPayload: any;
    }
  >();
  const challenges = new Map<string, string>();
  const sessions = new Map<string, string>();
  const twoFaTokens = new Map<string, string>();
  const capturedBodies: string[] = [];
  let force401OnVaultGet = false;

  const json = (status: number, payload: unknown) =>
    new Response(JSON.stringify(payload), {
      status,
      headers: { 'Content-Type': 'application/json' },
    });

  const findUserByToken = (token: string | null) => {
    if (!token) return null;
    const email = sessions.get(token);
    return email ? users.get(email) ?? null : null;
  };

  const verifyChallenge = (email: string, challenge: string, clientResponse: string) => {
    const user = users.get(email);
    if (!user || challenges.get(email) !== challenge) return false;
    const expected = crypto
      .createHmac('sha256', user.authVerifier)
      .update(challenge)
      .digest('hex');
    return expected === clientResponse;
  };

  const fetchMock = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const bodyText = typeof init?.body === 'string' ? init.body : '';
    if (bodyText) capturedBodies.push(bodyText);
    const body = bodyText ? JSON.parse(bodyText) : {};
    const authHeader = (init?.headers as Record<string, string> | undefined)?.Authorization;
    const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : null;

    if (url.endsWith('/health')) {
      return json(200, { success: true, database: 'connected' });
    }

    if (url.endsWith('/auth/register')) {
      users.set(body.email, {
        id: 'user-2fa-1',
        name: body.name,
        email: body.email,
        authSalt: body.authSalt,
        authVerifier: body.authVerifier,
        twoFactorEnabled: false,
        totpSecret: null,
        recoveryCodes: [],
        vaultVersion: 1,
        encryptedPayload: { empty: true },
      });
      return json(201, { data: { id: 'user-2fa-1', email: body.email, name: body.name } });
    }

    if (url.endsWith('/auth/challenge')) {
      const user = users.get(body.email);
      if (!user) return json(404, { message: 'User not found' });
      const ch = `chal-${crypto.randomBytes(6).toString('hex')}`;
      challenges.set(user.email, ch);
      return json(200, {
        data: { challenge: ch, authSalt: user.authSalt, twoFactorRequired: user.twoFactorEnabled },
      });
    }

    if (url.endsWith('/auth/login')) {
      const user = users.get(body.email);
      if (!user || !verifyChallenge(user.email, body.challenge, body.clientResponse)) {
        return json(401, { message: 'Invalid authentication credentials' });
      }
      if (user.twoFactorEnabled) {
        const twoFactorToken = `tfa-${crypto.randomBytes(6).toString('hex')}`;
        twoFaTokens.set(twoFactorToken, user.email);
        return json(200, { data: { requires2FA: true, twoFactorToken } });
      }
      const sessToken = `sess-${crypto.randomBytes(8).toString('hex')}`;
      sessions.set(sessToken, user.email);
      return json(200, {
        data: {
          token: sessToken,
          user: {
            id: user.id,
            name: user.name,
            email: user.email,
            twoFactorEnabled: user.twoFactorEnabled,
          },
        },
      });
    }

    if (url.endsWith('/auth/logout')) {
      if (token) sessions.delete(token);
      return json(200, { data: null });
    }

    if (url.endsWith('/vault') && init?.method === 'GET') {
      if (force401OnVaultGet) {
        return json(401, { message: 'Session expired' });
      }
      const user = findUserByToken(token);
      if (!user) return json(401, { message: 'Session expired' });
      return json(200, {
        data: {
          id: 'vault-1',
          userId: user.id,
          version: user.vaultVersion,
          encryptedPayload: user.encryptedPayload,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
      });
    }

    if (url.endsWith('/vault') && init?.method === 'PUT') {
      const user = findUserByToken(token);
      if (!user) return json(401, { message: 'Session expired' });
      user.encryptedPayload = body.encryptedPayload;
      user.vaultVersion += 1;
      return json(200, {
        data: { id: 'vault-1', version: user.vaultVersion, updatedAt: new Date().toISOString() },
      });
    }

    if (url.endsWith('/2fa/setup')) {
      const user = findUserByToken(token);
      if (!user) return json(401, { message: 'Unauthorized' });
      user.totpSecret = 'JBSWY3DPEHPK3PXP';
      user.recoveryCodes = ['AAAA-1111', 'BBBB-2222'];
      return json(200, {
        data: {
          secret: user.totpSecret,
          otpAuthUrl: `otpauth://totp/Vaultify:${user.email}?secret=${user.totpSecret}&issuer=Vaultify`,
          qrCodeDataUrl: 'data:image/png;base64,iVBORw0KGgo=',
          recoveryCodes: user.recoveryCodes,
        },
      });
    }

    if (url.endsWith('/auth/2fa/enable')) {
      const user = findUserByToken(token);
      if (!user) return json(401, { message: 'Unauthorized' });
      if (body.code !== '123456') {
        return json(400, { message: 'Invalid 6-digit verification code' });
      }
      user.twoFactorEnabled = true;
      return json(200, { data: { success: true, enabled: true } });
    }

    if (url.endsWith('/2fa/verify')) {
      const email = twoFaTokens.get(body.twoFactorToken);
      const user = email ? users.get(email) : null;
      if (!user || body.code !== '123456') {
        return json(401, { message: 'Invalid TOTP code' });
      }
      const sessToken = `sess-${crypto.randomBytes(8).toString('hex')}`;
      sessions.set(sessToken, user.email);
      return json(200, {
        data: {
          token: sessToken,
          user: { id: user.id, name: user.name, email: user.email, twoFactorEnabled: true },
        },
      });
    }

    if (url.endsWith('/2fa/recovery/regenerate')) {
      const user = findUserByToken(token);
      if (!user) return json(401, { message: 'Unauthorized' });
      const ok =
        body.code === '123456' ||
        (body.challenge &&
          body.clientResponse &&
          verifyChallenge(user.email, body.challenge, body.clientResponse));
      if (!ok) return json(401, { message: 'Reauthentication failed' });
      user.recoveryCodes = ['CCCC-3333', 'DDDD-4444'];
      return json(200, { data: { recoveryCodes: user.recoveryCodes } });
    }

    if (url.endsWith('/2fa/disable')) {
      const user = findUserByToken(token);
      if (!user) return json(401, { message: 'Unauthorized' });
      const ok =
        body.code === '123456' ||
        (body.challenge &&
          body.clientResponse &&
          verifyChallenge(user.email, body.challenge, body.clientResponse));
      if (!ok) {
        return json(401, { message: 'Reauthentication required: invalid code or proof' });
      }
      user.twoFactorEnabled = false;
      user.totpSecret = null;
      user.recoveryCodes = [];
      return json(200, { data: { success: true, enabled: false } });
    }

    return json(404, { message: `Unhandled endpoint ${url}` });
  }) as typeof fetch;

  return {
    fetchMock,
    capturedBodies,
    setForce401OnVaultGet(val: boolean) {
      force401OnVaultGet = val;
    },
    getUser(email: string) {
      return users.get(email);
    },
  };
}

describe('Vaultify Release Readiness Fixes Regression Suite', () => {
  it('Phase 1: preserves optional identity fields (city, state, postalCode, country, dateOfBirth) when editing', async () => {
    const existingIdentity: VaultItem = {
      id: 'id-entry-1',
      type: 'identity',
      title: 'Primary Identity',
      fullName: 'Alex Mercer',
      email: 'alex@example.com',
      phone: '+1-555-0100',
      address: '100 Main St',
      city: 'Bengaluru',
      state: 'Karnataka',
      postalCode: '560001',
      country: 'India',
      dateOfBirth: '1994-05-12',
      category: 'Personal',
      tags: ['govt', 'primary'],
      favorite: true,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    };

    // Simulate mobile edit form updating only address while keeping all other identity fields
    const edited = buildVaultItemCandidate(
      {
        type: 'identity',
        title: 'Primary Identity Updated',
        category: 'Personal',
        fullName: 'Alex Mercer',
        address: '200 Residency Rd',
      },
      existingIdentity,
      '2026-12-15T00:00:00.000Z'
    );

    const validated = validateVaultItem(edited);
    expect(validated.title).toBe('Primary Identity Updated');
    expect(validated.address).toBe('200 Residency Rd');
    expect(validated.city).toBe('Bengaluru');
    expect(validated.state).toBe('Karnataka');
    expect(validated.postalCode).toBe('560001');
    expect(validated.country).toBe('India');
    expect(validated.dateOfBirth).toBe('1994-05-12');
    expect(validated.tags).toEqual(['govt', 'primary']);
    expect(validated.favorite).toBe(true);
  });

  it('Phase 2: increases cold-start API timeouts, explains Render wake delays, and deduplicates concurrent health checks', async () => {
    expect(DEFAULT_API_TIMEOUT_MS).toBeGreaterThanOrEqual(30000);
    expect(HEALTH_CHECK_TIMEOUT_MS).toBeGreaterThanOrEqual(30000);

    let healthCalls = 0;
    const dedupClient = new MobileApiClient((async () => {
      healthCalls += 1;
      await new Promise((r) => setTimeout(r, 20));
      return new Response(JSON.stringify({ status: 'ok', database: 'connected' }), { status: 200 });
    }) as typeof fetch);

    const [a, b] = await Promise.all([
      dedupClient.checkHealth('https://vaultify-qs6r.onrender.com/api'),
      dedupClient.checkHealth('https://vaultify-qs6r.onrender.com/api'),
    ]);
    expect(healthCalls).toBe(1);
    expect(a.database).toBe('connected');
    expect(b.database).toBe('connected');

    const timeoutClient = new MobileApiClient(
      ((_url: RequestInfo | URL, init?: RequestInit) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            const err = new Error('The operation was aborted.');
            err.name = 'AbortError';
            reject(err);
          });
        })) as typeof fetch,
      { timeoutMs: 25 }
    );
    await expect(
      timeoutClient.checkHealth('https://vaultify-qs6r.onrender.com/api')
    ).rejects.toThrow(/cold-start/i);
  });

  it('Phase 3: displays clear session-expired notice on 401 redirect while preserving encrypted snapshot and clearing on dismiss/login', async () => {
    const backend = createTwoFactorBackendFetch();
    const sec = new MemoryStore();
    const files = new MemoryVaultFiles();
    const storage = new MobileSecureStorage(sec, new PassingBiometrics(), files);
    const store = createMobileStore({
      api: new MobileApiClient(backend.fetchMock),
      storage,
    });

    await store.getState().register({
      name: 'Session Tester',
      email: 'session@vaultify.test',
      masterPassword: 'Vaultify-Strong-Password-2026!',
    });

    backend.setForce401OnVaultGet(true);
    await store.getState().syncVault();

    const state = store.getState();
    expect(state.status).toBe('logged_out');
    expect(state.syncError).toContain('Session expired');
    expect(sec.data.get('vaultify.mobile.session_token')).toBeUndefined();
    // Encrypted snapshot stays encrypted on disk for offline recovery upon next login
    expect(files.files.size).toBeGreaterThan(0);

    state.clearSessionNotice();
    expect(store.getState().syncError).toBeNull();
  });

  it('Phase 4: respects dynamically updated autoLockMinutes without stale timeout closure', () => {
    const now = 1_700_000_000_000;
    const sixtyFiveSecondsAgo = now - 65_000;

    expect(isInactivityTimeoutElapsed(sixtyFiveSecondsAgo, 5, now)).toBe(false);
    // Switching timeout dynamically to 1 minute immediately evaluates 65s idle as elapsed
    expect(isInactivityTimeoutElapsed(sixtyFiveSecondsAgo, 1, now)).toBe(true);
  });

  it('Phase 6: enrolls 2FA securely, enforces login TOTP, regenerates codes, disables via TOTP & ZK password without leaking secrets', async () => {
    const backend = createTwoFactorBackendFetch();
    const sec = new MemoryStore();
    const files = new MemoryVaultFiles();
    const storage = new MobileSecureStorage(sec, new PassingBiometrics(), files);
    const store = createMobileStore({
      api: new MobileApiClient(backend.fetchMock),
      storage,
    });

    const capturedLogs: string[] = [];
    setDevStageLogSink((msg, meta) => {
      capturedLogs.push(`${msg} ${JSON.stringify(meta || {})}`);
    });

    try {
      const mp = 'Mobile-2FA-Strong-Password-99!';
      await store.getState().register({
        name: '2FA User',
        email: 'twofa@vaultify.test',
        masterPassword: mp,
      });

      const setup = await store.getState().setupTwoFactor();
      expect(setup.secret).toBe('JBSWY3DPEHPK3PXP');
      expect(setup.recoveryCodes).toHaveLength(2);
      // Secret never written to SecureStore or files
      expect(Array.from(sec.data.values()).join(' ')).not.toContain('JBSWY3DPEHPK3PXP');
      expect(Array.from(files.files.values()).join(' ')).not.toContain('JBSWY3DPEHPK3PXP');

      // Sanitizer redacts otpAuthUrl if ever passed in metadata
      expect(sanitizeStageMeta({ otpAuthUrl: setup.otpAuthUrl })).toEqual({
        otpAuthUrl: '[REDACTED]',
      });

      await expect(store.getState().enableTwoFactor('bad')).rejects.toThrow(/6-digit/);
      await store.getState().enableTwoFactor('123456');
      expect(store.getState().user?.twoFactorEnabled).toBe(true);

      // Verify login requires 2FA step before unlocking
      await store.getState().logout();
      const loginOutcome = await store.getState().login({
        email: 'twofa@vaultify.test',
        masterPassword: mp,
      });
      expect(loginOutcome).toBe('requires_2fa');
      expect(store.getState().status).toBe('requires_2fa');

      await store.getState().verify2FA({ code: '123456' });
      expect(store.getState().status).toBe('unlocked');

      // Invalid code on disable must reject cleanly WITHOUT wiping active user session
      await expect(store.getState().disableTwoFactor({ code: '000000' })).rejects.toThrow();
      expect(store.getState().status).toBe('unlocked');
      expect(store.getState().user?.twoFactorEnabled).toBe(true);

      // Regenerate recovery codes via Master Password zero-knowledge challenge
      const rotated = await store
        .getState()
        .regenerateTwoFactorRecoveryCodes({ masterPassword: mp });
      expect(rotated).toEqual(['CCCC-3333', 'DDDD-4444']);

      // Disable via zero-knowledge Master Password challenge-response (never sends plaintext MP)
      await store.getState().disableTwoFactor({ masterPassword: mp });
      expect(store.getState().user?.twoFactorEnabled).toBe(false);
      expect(backend.capturedBodies.join(' ')).not.toContain(mp);
      expect(capturedLogs.join('\n')).not.toContain(mp);
      expect(capturedLogs.join('\n')).not.toContain('JBSWY3DPEHPK3PXP');
    } finally {
      setDevStageLogSink(null);
    }
  });
});


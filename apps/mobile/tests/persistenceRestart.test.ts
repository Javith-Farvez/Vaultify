import { describe, expect, it } from 'vitest';
import crypto from 'node:crypto';
import { createMobileStore } from '../src/store/useAppStore';
import { MobileApiClient } from '../src/services/api';
import {
  LocalAuthAdapter,
  MobileSecureStorage,
  SecureStoreAdapter,
  VaultFileAdapter,
} from '../src/lib/storage/secureVaultStorage';
import {
  exportMobileEncryptedBackup,
  inspectAndDecryptMobileBackup,
} from '../src/lib/crypto/backup';
import { shouldAutoLockOnAppStateTransition } from '../src/lib/security/autoLockGuard';
import { VaultItem } from '../src/types/vault';

class PersistentMemorySecureStore implements SecureStoreAdapter {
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

class PersistentMemoryVaultFiles implements VaultFileAdapter {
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

class WorkingBiometrics implements LocalAuthAdapter {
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

function createPersistentBackendMock() {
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
  let offline = false;

  const mockFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    if (offline) {
      throw new Error('Network request failed');
    }
    const url = String(input);
    const method = (init?.method || 'GET').toUpperCase();
    const body = typeof init?.body === 'string' && init.body ? JSON.parse(init.body) : {};
    const authHeader = (init?.headers as Record<string, string> | undefined)?.Authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : '';

    const json = (status: number, payload: unknown) =>
      new Response(JSON.stringify(payload), {
        status,
        headers: { 'Content-Type': 'application/json' },
      });

    if (url.endsWith('/auth/register')) {
      const id = `usr-${users.size + 1}`;
      users.set(body.email, {
        id,
        name: body.name,
        email: body.email,
        authSalt: body.authSalt,
        authVerifier: body.authVerifier,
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
          twoFactorRequired: false,
          expiresAt: new Date(Date.now() + 60000).toISOString(),
        },
      });
    }

    if (url.endsWith('/auth/login')) {
      const email = challenges.get(body.challenge);
      const user = email ? users.get(email) : null;
      if (!user) return json(401, { message: 'Invalid challenge' });
      challenges.delete(body.challenge);
      const expected = crypto
        .createHmac('sha256', user.authVerifier)
        .update(body.challenge)
        .digest('hex');
      if (expected !== body.clientResponse) {
        return json(401, { message: 'Invalid authentication credentials' });
      }
      const tok = `tok-${crypto.randomBytes(16).toString('hex')}`;
      sessions.set(tok, user.email);
      return json(200, {
        data: {
          user: { id: user.id, name: user.name, email: user.email, twoFactorEnabled: false },
          token: tok,
          session: { id: 'sess-1', expiresAt: new Date(Date.now() + 3600000).toISOString() },
        },
      });
    }

    const email = token ? sessions.get(token) : undefined;
    const authedUser = email ? users.get(email) : undefined;
    if (!authedUser) return json(401, { message: 'Unauthorized' });

    if (url.endsWith('/vault') && method === 'GET') {
      return json(200, {
        data: {
          id: 'vault-1',
          userId: authedUser.id,
          version: authedUser.vaultVersion,
          encryptedPayload: authedUser.encryptedPayload,
          createdAt: '2026-12-10T00:00:00Z',
          updatedAt: new Date().toISOString(),
        },
      });
    }

    if (url.endsWith('/vault') && method === 'PUT') {
      if (body.expectedVersion !== authedUser.vaultVersion) {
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
          createdAt: '2026-12-10T00:00:00Z',
          updatedAt: new Date().toISOString(),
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
    setOffline: (v: boolean) => {
      offline = v;
    },
  };
}

describe('Android Data Persistence, Lifecycle & Restart Reliability', () => {
  const masterPw = 'Persistence-Master-2026!';
  const email = 'persist.tester@example.com';

  it('persists one login, multiple categories, biometrics, lock/unlock, and force-stop restarts without plaintext leaks', async () => {
    const backend = createPersistentBackendMock();
    const api = new MobileApiClient(backend.mockFetch);
    const secureStore = new PersistentMemorySecureStore();
    const vaultFiles = new PersistentMemoryVaultFiles();

    const makeFreshAppInstance = () =>
      createMobileStore({
        api,
        storage: new MobileSecureStorage(secureStore, new WorkingBiometrics(), vaultFiles),
      });

    // 1. Register & save one login -> force-stop -> reopen & unlock
    const app1 = makeFreshAppInstance();
    await app1.getState().register({ name: 'Persist User', email, masterPassword: masterPw });
    await app1.getState().enableBiometrics();

    const loginItem: VaultItem = {
      id: 'item-login-1',
      type: 'login',
      title: 'Primary Bank',
      username: 'persist_bank',
      password: 'Bank-Secret-Password-1!',
      url: 'https://bank.example.com',
      category: 'Finance',
      createdAt: '2026-12-10T00:00:00Z',
      updatedAt: '2026-12-10T00:00:00Z',
    };
    await app1.getState().saveItem(loginItem);

    // Ensure ZERO plaintext password or title in SecureStore or disk files
    const allDiskText = [
      ...Array.from(secureStore.data.values()),
      ...Array.from(vaultFiles.files.values()),
    ].join('\n');
    expect(allDiskText).not.toContain('Bank-Secret-Password-1!');
    expect(allDiskText).not.toContain('Primary Bank');
    expect(allDiskText).not.toContain(masterPw);

    // Simulate complete force-stop & reopen (fresh store instance)
    const app2 = makeFreshAppInstance();
    await app2.getState().bootstrap();
    expect(app2.getState().status).toBe('locked');
    await app2.getState().unlockWithMasterPassword(masterPw);
    expect(app2.getState().items).toHaveLength(1);
    expect(app2.getState().items[0].title).toBe('Primary Bank');

    // 2. Save multiple record types -> lock/auto-lock -> biometric unlock -> force-stop -> reopen
    const noteItem: VaultItem = {
      id: 'item-note-1',
      type: 'note',
      title: 'Recovery Instructions',
      notes: 'Super secret private note content',
      category: 'Personal',
      createdAt: '2026-12-10T00:00:00Z',
      updatedAt: '2026-12-10T00:00:01Z',
    };
    const identityItem: VaultItem = {
      id: 'item-id-1',
      type: 'identity',
      title: 'Passport Profile',
      fullName: 'Alex Mercer',
      email,
      category: 'Personal',
      createdAt: '2026-12-10T00:00:00Z',
      updatedAt: '2026-12-10T00:00:02Z',
    };
    const cardItem: VaultItem = {
      id: 'item-card-1',
      type: 'card',
      title: 'Corporate Visa',
      cardholderName: 'Alex Mercer',
      cardNumber: '4111111111111111',
      cardExpirationMonth: '12',
      cardExpirationYear: '2029',
      cardCvv: '999',
      category: 'Finance',
      createdAt: '2026-12-10T00:00:00Z',
      updatedAt: '2026-12-10T00:00:03Z',
    };
    await app2.getState().saveItem(noteItem);
    await app2.getState().saveItem(identityItem);
    await app2.getState().saveItem(cardItem);

    // Trigger auto-lock and verify encrypted disk snapshot is NOT deleted when RAM wipes
    expect(
      shouldAutoLockOnAppStateTransition({
        prevState: 'active',
        nextState: 'background',
        lockOnBackground: true,
        status: 'unlocked',
        systemModalActive: false,
      })
    ).toBe(true);
    await app2.getState().lockVault('auto_lock');
    expect(app2.getState().status).toBe('locked');
    expect(app2.getState().items).toHaveLength(0);
    expect(vaultFiles.files.size).toBeGreaterThanOrEqual(1);

    await app2.getState().unlockWithBiometrics();
    expect(app2.getState().items).toHaveLength(4);

    // Another force-stop & reopen offline!
    backend.setOffline(true);
    const app3 = makeFreshAppInstance();
    await app3.getState().bootstrap();
    await app3.getState().unlockWithMasterPassword(masterPw);
    expect(app3.getState().items).toHaveLength(4);
    expect(app3.getState().items.map((i) => i.type).sort()).toEqual([
      'card',
      'identity',
      'login',
      'note',
    ]);
  });

  it('rejects incorrect Master Password offline & online, recovers from interrupted primary file via .bak, and syncs offline changes on reconnect without duplicates', async () => {
    const backend = createPersistentBackendMock();
    const api = new MobileApiClient(backend.mockFetch);
    const secureStore = new PersistentMemorySecureStore();
    const vaultFiles = new PersistentMemoryVaultFiles();

    const makeFresh = () =>
      createMobileStore({
        api,
        storage: new MobileSecureStorage(secureStore, new WorkingBiometrics(), vaultFiles),
      });

    const app1 = makeFresh();
    await app1.getState().register({ name: 'Recover User', email, masterPassword: masterPw });
    await app1.getState().saveItem({
      id: 'rec-1',
      type: 'login',
      title: 'Survives Corruption',
      password: 'CorrectPassword#1',
      createdAt: '2026-12-10T00:00:00Z',
      updatedAt: '2026-12-10T00:00:00Z',
    });
    // Second write populates `.bak` with 'Survives Corruption' snapshot
    await app1.getState().saveItem({
      id: 'rec-2',
      type: 'login',
      title: 'Second Record',
      password: 'CorrectPassword#2',
      createdAt: '2026-12-10T00:00:01Z',
      updatedAt: '2026-12-10T00:00:01Z',
    });

    // Offline save -> queued on disk
    backend.setOffline(true);
    await app1.getState().saveItem({
      id: 'offline-1',
      type: 'note',
      title: 'Saved Offline Before Kill',
      notes: 'Must survive force-stop and sync cleanly later',
      createdAt: '2026-12-10T00:00:02Z',
      updatedAt: '2026-12-10T00:00:02Z',
    });
    expect(app1.getState().hasUnsyncedChanges).toBe(true);

    // Wrong Master Password while offline MUST fail decryption (never blame Wi-Fi or leak data)
    const appWrongPw = makeFresh();
    await appWrongPw.getState().bootstrap();
    await expect(
      appWrongPw.getState().unlockWithMasterPassword('Wrong-Master-Password-999!')
    ).rejects.toThrow(/Decryption failed|wrong Master Password/i);
    expect(appWrongPw.getState().status).toBe('locked');
    expect(appWrongPw.getState().items).toHaveLength(0);

    // Simulate interrupted primary file write while `.bak` remains intact
    const primaryKey = Array.from(vaultFiles.files.keys()).find((k) => k.endsWith('.enc.json'))!;
    vaultFiles.files.set(primaryKey, '{"truncated":'); // corrupted partial JSON

    const appRecovered = makeFresh();
    await appRecovered.getState().bootstrap();
    await appRecovered.getState().unlockWithMasterPassword(masterPw);
    // Recovered cleanly from encrypted `.bak`
    expect(appRecovered.getState().items.some((i) => i.title === 'Survives Corruption')).toBe(true);

    // Now simulate clean offline save -> force-stop -> online reopen -> auto-sync without duplicates
    await appRecovered.getState().saveItem({
      id: 'offline-reopen-sync',
      type: 'login',
      title: 'Offline Queued Sync',
      password: 'SyncMePassword!9',
      createdAt: '2026-12-10T00:00:03Z',
      updatedAt: '2026-12-10T00:00:03Z',
    });

    backend.setOffline(false);
    const appOnline = makeFresh();
    await appOnline.getState().bootstrap();
    await appOnline.getState().unlockWithMasterPassword(masterPw);
    // Allow microtask auto-sync triggered on unlock to settle
    await new Promise((r) => setTimeout(r, 40));

    expect(appOnline.getState().syncState).toBe('synced');
    expect(appOnline.getState().hasUnsyncedChanges).toBe(false);

    // Concurrent save + delete -> verify serialized exact final state & zero duplicate IDs
    await Promise.all([
      appOnline.getState().saveItem({
        id: 'conc-1',
        type: 'login',
        title: 'Concurrent One',
        password: 'ConcPassword!1',
        createdAt: '2026-12-10T00:00:04Z',
        updatedAt: '2026-12-10T00:00:04Z',
      }),
      appOnline.getState().saveItem({
        id: 'conc-2',
        type: 'login',
        title: 'Concurrent Two',
        password: 'ConcPassword!2',
        createdAt: '2026-12-10T00:00:05Z',
        updatedAt: '2026-12-10T00:00:05Z',
      }),
      appOnline.getState().deleteItem('rec-1'),
    ]);

    const finalIds = appOnline.getState().items.map((i) => i.id);
    expect(finalIds).not.toContain('rec-1');
    expect(finalIds).toContain('conc-1');
    expect(finalIds).toContain('conc-2');
    expect(new Set(finalIds).size).toBe(finalIds.length); // Zero duplicates

    // Restore encrypted backup -> force-stop -> reopen -> restored records persist!
    const backupPass = 'Backup-Restart-Pass-2026!';
    const exported = await exportMobileEncryptedBackup(
      [
        {
          id: 'backup-restored-1',
          type: 'login',
          title: 'Restored After Restart',
          password: 'RestoredPassword!77',
          createdAt: '2026-12-10T00:00:06Z',
          updatedAt: '2026-12-10T00:00:06Z',
        },
      ],
      backupPass,
      2000
    );
    const inspected = await inspectAndDecryptMobileBackup(exported, backupPass);
    await appOnline.getState().restoreBackup({ items: inspected.items, mode: 'replace' });

    // Force-stop fresh store -> login or unlock -> restored record still present
    const appAfterBackupRestart = makeFresh();
    await appAfterBackupRestart.getState().bootstrap();
    await appAfterBackupRestart.getState().unlockWithMasterPassword(masterPw);
    expect(appAfterBackupRestart.getState().items).toHaveLength(1);
    expect(appAfterBackupRestart.getState().items[0].title).toBe('Restored After Restart');

    // Logout & fresh login also preserves & persists snapshot cleanly offline
    await appAfterBackupRestart.getState().logout();
    const appRelogin = makeFresh();
    await appRelogin.getState().login({ email, masterPassword: masterPw });
    expect(appRelogin.getState().items).toHaveLength(1);

    backend.setOffline(true);
    const appPostLoginForceStop = makeFresh();
    await appPostLoginForceStop.getState().bootstrap();
    await appPostLoginForceStop.getState().unlockWithMasterPassword(masterPw);
    expect(appPostLoginForceStop.getState().items).toHaveLength(1);
    expect(appPostLoginForceStop.getState().items[0].title).toBe('Restored After Restart');
  });
});


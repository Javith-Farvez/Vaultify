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

class InMemoryFileAdapter implements VaultFileAdapter {
  private files = new Map<string, string>();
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

function base32Decode(base32: string): Buffer {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const clean = base32.toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const ch of clean) {
    value = (value << 5) | alphabet.indexOf(ch);
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      out.push((value >>> bits) & 0xff);
    }
  }
  return Buffer.from(out);
}

function generateTotp(secretBase32: string, stepOffset = 0): string {
  const counter = Math.floor(Date.now() / 1000 / 30) + stepOffset;
  const counterBuf = Buffer.alloc(8);
  counterBuf.writeBigUInt64BE(BigInt(counter));
  const hmac = crypto.createHmac('sha1', base32Decode(secretBase32)).update(counterBuf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const code =
    (((hmac[offset] & 0x7f) << 24) |
      ((hmac[offset + 1] & 0xff) << 16) |
      ((hmac[offset + 2] & 0xff) << 8) |
      (hmac[offset + 3] & 0xff)) %
    1000000;
  return String(code).padStart(6, '0');
}

const LIVE_URL = process.env.VAULTIFY_TEST_SERVER_URL || '';

describe('Live Mobile <-> Backend <-> PostgreSQL (vaultify_test_db) E2E Suite', () => {
  it('executes full Auth, Vault CRUD, OCC Conflict, 2FA, Backup/Restore, and Logout flows', async () => {
    if (!LIVE_URL) {
      throw new Error('VAULTIFY_TEST_SERVER_URL must be set to execute liveBackendE2E.runner.ts');
    }

    const secureStore = new MemoryStore();
    const vaultFiles = new InMemoryFileAdapter();
    const storage = new MobileSecureStorage(secureStore, new PassingBiometricAuth(), vaultFiles);
    const client = new MobileApiClient(fetch, { platformOS: 'node' });

    const store = createMobileStore({ api: client, storage });
    await store.getState().bootstrap();
    await store.getState().updateSettings({ apiUrl: LIVE_URL });

    const uniqueEmail = `e2e_mobile_${Date.now()}@vaultify.test`;
    const masterPassword = 'DummyE2EMasterPass!2026';

    // 1. Register -> unlocks vault cleanly
    await store.getState().register({
      name: 'Dummy E2E Mobile',
      email: uniqueEmail,
      masterPassword,
    });
    expect(store.getState().status).toBe('unlocked');
    const token = store.getState().token!;
    expect(token).toBeTruthy();
    const initialVersion = store.getState().vaultVersion;
    expect(initialVersion).toBeGreaterThanOrEqual(1);

    // 2. Profile API
    const profile = await client.getProfile(LIVE_URL, token);
    expect(profile.email).toBe(uniqueEmail);
    expect((profile as any).authVerifier).toBeUndefined();

    // 3. Vault CRUD (Create, Read, Update, Search, Delete) + verify server stores ciphertext only
    const nowIso = new Date().toISOString();
    await store.getState().saveItem({
      id: 'item-e2e-1',
      type: 'login',
      title: 'VAULTIFY_E2E_BANK',
      category: 'Finance',
      favorite: true,
      username: 'dummy.user@example.invalid',
      password: 'SuperSecretDummyValue#99',
      url: 'https://bank.example.invalid',
      notes: 'Dummy E2E note',
      tags: ['e2e'],
      createdAt: nowIso,
      updatedAt: nowIso,
    });
    expect(store.getState().items).toHaveLength(1);
    const vAfterCreate = store.getState().vaultVersion;
    expect(vAfterCreate).toBe(initialVersion + 1);

    const remoteEncrypted = await client.getVault(LIVE_URL, token);
    const serializedRemote = JSON.stringify(remoteEncrypted.encryptedPayload);
    expect(serializedRemote).not.toContain('VAULTIFY_E2E_BANK');
    expect(serializedRemote).not.toContain('SuperSecretDummyValue#99');
    expect(serializedRemote).not.toContain(masterPassword);

    // Update entry
    await store.getState().saveItem({
      ...store.getState().items[0],
      notes: 'Updated E2E note',
      updatedAt: new Date().toISOString(),
    });
    const vAfterUpdate = store.getState().vaultVersion;
    expect(vAfterUpdate).toBe(vAfterCreate + 1);

    // 4. Concurrent OCC 409 Conflict test (second client updates remote to +1, store tries with stale version)
    const remoteBeforeConflict = await client.getVault(LIVE_URL, token);
    await client.updateVault(LIVE_URL, token, vAfterUpdate, remoteBeforeConflict.encryptedPayload);
    await expect(
      store.getState().saveItem({
        ...store.getState().items[0],
        notes: 'Conflicting local edit',
        updatedAt: new Date().toISOString(),
      })
    ).rejects.toThrow(/conflict|version/i);
    expect(store.getState().syncState).toBe('conflict');

    // Resolve conflict -> force local advances past remote version cleanly
    await store.getState().resolveConflictForceLocal();
    expect(store.getState().syncState).toBe('synced');
    expect(store.getState().vaultVersion).toBe(vAfterUpdate + 2);

    // 5. Encrypted Backup & Restore (with delete + restore + wrong passphrase + tampered ciphertext)
    const backupPass = 'BackupPassphrase#2026!';
    const exportedJson = await exportMobileEncryptedBackup(store.getState().items, backupPass);
    expect(exportedJson).not.toContain('SuperSecretDummyValue#99');
    expect(exportedJson).not.toContain('VAULTIFY_E2E_BANK');

    // Wrong passphrase, corrupted JSON, and tampered ciphertext checks
    await expect(inspectAndDecryptMobileBackup(exportedJson, 'WrongPass!')).rejects.toThrow();
    await expect(inspectAndDecryptMobileBackup(exportedJson + 'corrupt', backupPass)).rejects.toThrow();
    const tampered = JSON.parse(exportedJson);
    tampered.envelope.ciphertext = 'AAAA' + tampered.envelope.ciphertext.slice(4);
    await expect(inspectAndDecryptMobileBackup(JSON.stringify(tampered), backupPass)).rejects.toThrow();

    // Delete item -> restore backup -> verify item restored and synced cleanly
    await store.getState().deleteItem('item-e2e-1');
    expect(store.getState().items).toHaveLength(0);
    const parsedBackup = await inspectAndDecryptMobileBackup(exportedJson, backupPass);
    await store.getState().restoreBackup({ items: parsedBackup.items, mode: 'replace' });
    expect(store.getState().items).toHaveLength(1);
    expect(store.getState().items[0].title).toBe('VAULTIFY_E2E_BANK');

    // 6. Store persistence & Lock / Unlock (wrong password fails, correct password succeeds)
    await store.getState().lockVault('manual');
    const restartedStore = createMobileStore({ api: client, storage });
    await restartedStore.getState().bootstrap();
    expect(restartedStore.getState().status).toBe('locked');
    await expect(
      restartedStore.getState().unlockWithMasterPassword('WrongMasterPass!999')
    ).rejects.toThrow();
    await restartedStore.getState().unlockWithMasterPassword(masterPassword);
    expect(restartedStore.getState().status).toBe('unlocked');
    expect(restartedStore.getState().items[0].title).toBe('VAULTIFY_E2E_BANK');

    // 7. 2FA Setup -> Enable -> Login with 2FA -> Verify2FA -> Disable
    const tfaSetup = await client.setup2FA(LIVE_URL, token);
    expect(tfaSetup.otpauthUrl).toContain('otpauth://');
    expect(tfaSetup.recoveryCodes?.length).toBe(10);
    const enableCode = generateTotp(tfaSetup.secret, 0);
    const enabledRes = await client.enable2FA(LIVE_URL, token, enableCode);
    expect(enabledRes.enabled).toBe(true);

    // Logout & re-login requiring 2FA
    await restartedStore.getState().logout();
    expect(restartedStore.getState().status).toBe('logged_out');
    const loginOutcome = await restartedStore.getState().login({
      email: uniqueEmail,
      masterPassword,
    });
    expect(loginOutcome).toBe('requires_2fa');
    const loginCode = generateTotp(tfaSetup.secret, 1);
    await restartedStore.getState().verify2FA({ code: loginCode });
    expect(restartedStore.getState().status).toBe('unlocked');

    // Disable 2FA cleanly using a single-use recovery code (since step+1 was just consumed by verify2FA)
    const activeToken = restartedStore.getState().token!;
    const disableRes = await client.disable2FA(LIVE_URL, activeToken, tfaSetup.recoveryCodes![0]);
    expect(disableRes.enabled).toBe(false);

    // 8. Final Logout & verify old token rejected (401 session expiration handling)
    await restartedStore.getState().logout();
    await expect(client.getProfile(LIVE_URL, activeToken)).rejects.toThrow();
  });
});

import { describe, expect, it } from 'vitest';
import crypto from 'node:crypto';
import {
  BackupRestoreError,
  buildBackupFilename,
  exportMobileEncryptedBackup,
  inspectAndDecryptMobileBackup,
  importMobileEncryptedBackup,
  isSupportedBackupFilename,
} from '../src/lib/crypto/backup';
import {
  pickBackupDocument,
  readAndroidOrCacheUri,
  writeSafContentUri,
} from '../src/lib/backup/backupFileService';
import {
  bytesToBase64,
  deriveEncryptionKeyBytes,
  encryptVault,
  generateSalt,
  sha256Hex,
} from '../src/lib/crypto/core';
import {
  isSystemModalBypassActive,
  isSystemModalInteractionActive,
  runWithSystemPickerBypass,
  shouldAutoLockOnAppStateTransition,
} from '../src/lib/security/autoLockGuard';
import {
  logRestoreStage,
  setDevStageLogSink,
} from '../src/lib/diagnostics/devLogger';
import {
  commitStagedBackupRestore,
  formatReadableRestoreError,
  prepareBackupForRestore,
  RestoreStage,
} from '../src/lib/backup/restoreController';
import {
  LocalAuthAdapter,
  MobileSecureStorage,
  SecureStoreAdapter,
  VaultFileAdapter,
} from '../src/lib/storage/secureVaultStorage';
import { createMobileStore } from '../src/store/useAppStore';
import { MobileApiClient } from '../src/services/api';
import { VaultItem } from '../src/types/vault';

class MemorySecureStore implements SecureStoreAdapter {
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

class MemoryVaultFiles implements VaultFileAdapter {
  public files = new Map<string, string>();
  public failNextWrite = false;
  async readFile(fileName: string) {
    return this.files.get(fileName) ?? null;
  }
  async writeFile(fileName: string, content: string) {
    if (this.failNextWrite) {
      this.failNextWrite = false;
      throw new Error('Disk full / EACCES');
    }
    this.files.set(fileName, content);
  }
  async deleteFile(fileName: string) {
    this.files.delete(fileName);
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
    return { success: false };
  }
}

function createFakeVaultBackend(options?: { failVaultWrites?: boolean }) {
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
  let failWrites = Boolean(options?.failVaultWrites);

  const mockFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method || 'GET';
    const body = typeof init?.body === 'string' && init.body ? JSON.parse(init.body) : {};
    const authHeader = (init?.headers as Record<string, string> | undefined)?.Authorization || '';
    const token = authHeader.replace(/^Bearer\s+/, '');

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
      return json(201, { success: true, data: { id, name: body.name, email: body.email } });
    }

    if (url.endsWith('/auth/challenge')) {
      const user = users.get(body.email);
      if (!user) return json(404, { success: false, error: { message: 'Not found' } });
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
      const email = challenges.get(body.challenge);
      const user = email ? users.get(email) : null;
      if (!user) return json(401, { success: false, error: { message: 'Invalid challenge' } });
      const expected = crypto
        .createHmac('sha256', user.authVerifier)
        .update(body.challenge)
        .digest('hex');
      if (expected !== body.clientResponse) {
        return json(401, { success: false, error: { message: 'Invalid credentials' } });
      }
      const sess = `tok-${crypto.randomBytes(16).toString('hex')}`;
      sessions.set(sess, user.email);
      return json(200, {
        success: true,
        data: {
          user: { id: user.id, name: user.name, email: user.email, twoFactorEnabled: false },
          token: sess,
        },
      });
    }

    const authedEmail = sessions.get(token);
    const authedUser = authedEmail ? users.get(authedEmail) : null;
    if (!authedUser) return json(401, { success: false, error: { message: 'Unauthorized' } });

    if (url.endsWith('/vault') && method === 'GET') {
      return json(200, {
        success: true,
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

    if (url.endsWith('/vault') && method === 'PUT') {
      if (failWrites) {
        throw new TypeError('Network request failed');
      }
      authedUser.vaultVersion += 1;
      authedUser.encryptedPayload = body.encryptedPayload;
      return json(200, {
        success: true,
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

    return json(200, { success: true, data: {} });
  }) as typeof fetch;

  return {
    mockFetch,
    setFailWrites: (v: boolean) => {
      failWrites = v;
    },
  };
}

const SAMPLE_ITEMS: VaultItem[] = [
  {
    id: '11111111-1111-4111-8111-111111111111',
    type: 'login',
    title: 'GitHub Work',
    url: 'https://github.com',
    username: 'alex',
    email: 'alex@example.com',
    password: 'Login-Secret-Password!99',
    category: 'Development',
    favorite: true,
    tags: ['work'],
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-02T00:00:00Z',
  },
  {
    id: '22222222-2222-4222-8222-222222222222',
    type: 'note',
    title: 'Recovery Keys',
    notes: 'TOP_SECRET_RECOVERY_PHRASE_XYZ',
    category: 'Security',
    favorite: false,
    tags: [],
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-02T00:00:00Z',
  },
  {
    id: '33333333-3333-4333-8333-333333333333',
    type: 'identity',
    title: 'Primary Passport',
    fullName: 'Alex Mercer',
    email: 'alex@example.com',
    phone: '+91-9000000000',
    category: 'Personal',
    favorite: false,
    tags: [],
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-02T00:00:00Z',
  },
  {
    id: '44444444-4444-4444-8444-444444444444',
    type: 'card',
    title: 'Corporate Visa',
    cardholderName: 'Alex Mercer',
    cardNumber: '4111111111114242',
    cardExpirationMonth: '12',
    cardExpirationYear: '2029',
    cardExpiry: '12/2029',
    cardCvv: '777',
    cardType: 'Visa',
    category: 'Finance',
    favorite: true,
    tags: [],
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-02T00:00:00Z',
  },
];

describe('Mobile Encrypted Backup Export & Restore Pipeline', () => {
  it('exports empty, single-entry, and multi-category vaults with metadata and zero plaintext secrets', async () => {
    const emptyJson = await exportMobileEncryptedBackup([], 'BackupPass-2026!', 5000);
    const emptyParsed = JSON.parse(emptyJson);
    expect(emptyParsed.vaultifyBackup).toBe(true);
    expect(emptyParsed.formatVersion).toBe(1);
    expect(emptyParsed.schemaVersion).toBe(1);
    expect(emptyParsed.appVersion).toBe('1.0.0');
    expect(emptyParsed.itemCount).toBe(0);
    expect(emptyParsed.categories).toEqual({ logins: 0, notes: 0, identities: 0, cards: 0 });
    expect(typeof emptyParsed.exportedAt).toBe('string');

    const oneJson = await exportMobileEncryptedBackup([SAMPLE_ITEMS[0]], 'BackupPass-2026!', 5000);
    const oneParsed = JSON.parse(oneJson);
    expect(oneParsed.itemCount).toBe(1);
    expect(oneJson).not.toContain('Login-Secret-Password!99');

    const multiJson = await exportMobileEncryptedBackup(SAMPLE_ITEMS, 'BackupPass-2026!', 5000);
    const multiParsed = JSON.parse(multiJson);
    expect(multiParsed.itemCount).toBe(4);
    expect(multiParsed.categories).toEqual({ logins: 1, notes: 1, identities: 1, cards: 1 });
    expect(multiParsed.envelope.algorithm).toBe('AES-256-GCM');
    expect(multiJson).not.toContain('Login-Secret-Password!99');
    expect(multiJson).not.toContain('TOP_SECRET_RECOVERY_PHRASE_XYZ');
    expect(multiJson).not.toContain('4111111111114242');
    expect(multiJson).not.toContain('BackupPass-2026!');

    const filename = buildBackupFilename(new Date('2026-12-09T10:15:30Z'));
    expect(filename).toBe('vaultify-backup-20261209-101530.vaultify.json');
  });

  it('rejects incorrect passphrase, empty backup, corrupted JSON, invalid schema, unsupported version, tampered data, and missing metadata', async () => {
    const validJson = await exportMobileEncryptedBackup(SAMPLE_ITEMS, 'BackupPass-2026!', 5000);
    const validObj = JSON.parse(validJson);

    // 1. Correct passphrase succeeds for all 4 categories
    const ok = await inspectAndDecryptMobileBackup(validJson, 'BackupPass-2026!');
    expect(ok.itemCount).toBe(4);
    expect(ok.categories).toEqual({ logins: 1, notes: 1, identities: 1, cards: 1 });

    // 2. Single-entry backup succeeds
    const singleJson = await exportMobileEncryptedBackup([SAMPLE_ITEMS[0]], 'BackupPass-2026!', 5000);
    expect((await importMobileEncryptedBackup(singleJson, 'BackupPass-2026!')).length).toBe(1);

    // 3. Incorrect passphrase
    await expect(inspectAndDecryptMobileBackup(validJson, 'Wrong-Pass-2026!')).rejects.toSatisfy(
      (e: BackupRestoreError) => e.code === 'INCORRECT_PASSPHRASE'
    );

    // 4. Empty backup rejected explicitly on restore
    const emptyJson = await exportMobileEncryptedBackup([], 'BackupPass-2026!', 5000);
    await expect(inspectAndDecryptMobileBackup(emptyJson, 'BackupPass-2026!')).rejects.toSatisfy(
      (e: BackupRestoreError) =>
        e.code === 'EMPTY_BACKUP' && /No records found in backup/i.test(e.message)
    );

    // 5. Corrupted JSON
    await expect(inspectAndDecryptMobileBackup('{not-json', 'BackupPass-2026!')).rejects.toSatisfy(
      (e: BackupRestoreError) => e.code === 'INVALID_BACKUP_FILE'
    );

    // 6. Invalid schema (not a Vaultify backup)
    await expect(
      inspectAndDecryptMobileBackup(JSON.stringify({ hello: 'world' }), 'BackupPass-2026!')
    ).rejects.toSatisfy((e: BackupRestoreError) => e.code === 'INVALID_BACKUP_FILE');

    // 7. Unsupported backup version
    await expect(
      inspectAndDecryptMobileBackup(
        JSON.stringify({ ...validObj, formatVersion: 99 }),
        'BackupPass-2026!'
      )
    ).rejects.toSatisfy((e: BackupRestoreError) => e.code === 'UNSUPPORTED_VERSION');

    // 8. Missing encryption metadata
    await expect(
      inspectAndDecryptMobileBackup(
        JSON.stringify({ ...validObj, salt: '', iterations: 0 }),
        'BackupPass-2026!'
      )
    ).rejects.toSatisfy((e: BackupRestoreError) => e.code === 'MISSING_ENCRYPTION_METADATA');

    // 9. Tampered ciphertext
    await expect(
      inspectAndDecryptMobileBackup(
        JSON.stringify({
          ...validObj,
          envelope: { ...validObj.envelope, iv: bytesToBase64(generateSalt(12)) },
        }),
        'BackupPass-2026!'
      )
    ).rejects.toSatisfy((e: BackupRestoreError) => e.code === 'CORRUPTED_OR_MODIFIED');

    // 10. Invalid record schema rejected before returning/writing anything
    const badSaltBytes = generateSalt(32);
    const badSalt = bytesToBase64(badSaltBytes);
    const badKey = await deriveEncryptionKeyBytes('BackupPass-2026!', badSaltBytes, 5000);
    const badEnv = encryptVault([{ id: '', type: 'login', title: '' }], badKey, {
      aad: 'vaultify-backup-v1',
    });
    const badDigest = sha256Hex(
      `1:${badSalt}:5000:${badEnv.iv}:${badEnv.ciphertext}:${badEnv.tag}`
    );
    const invalidRecordJson = JSON.stringify({
      vaultifyBackup: true,
      formatVersion: 1,
      exportedAt: new Date().toISOString(),
      itemCount: 1,
      integritySha256: badDigest,
      salt: badSalt,
      iterations: 5000,
      envelope: badEnv,
    });
    await expect(
      inspectAndDecryptMobileBackup(invalidRecordJson, 'BackupPass-2026!')
    ).rejects.toSatisfy((e: BackupRestoreError) => e.code === 'INVALID_RECORD_SCHEMA');
  });

  it('prevents background auto-lock while Android DocumentPicker is open and supports content:// URI restore stages', async () => {
    // Normal backgrounding locks when unlocked
    expect(
      shouldAutoLockOnAppStateTransition({
        prevState: 'active',
        nextState: 'background',
        lockOnBackground: true,
        status: 'unlocked',
        systemModalActive: false,
      })
    ).toBe(true);

    // DocumentPicker / ShareSheet modal active suppresses premature lock
    let duringModalLockDecision = true;
    await runWithSystemPickerBypass(async () => {
      duringModalLockDecision = shouldAutoLockOnAppStateTransition({
        prevState: 'active',
        nextState: 'background',
        lockOnBackground: true,
        status: 'unlocked',
        systemModalActive: true,
      });
    });
    expect(duringModalLockDecision).toBe(false);

    // Duplicate items inside backup are deduplicated cleanly; content:// URI read works
    const dupItems = [SAMPLE_ITEMS[0], SAMPLE_ITEMS[0], SAMPLE_ITEMS[1]];
    const backupWithDups = await exportMobileEncryptedBackup(dupItems, 'BackupPass-2026!', 5000);
    const stages: RestoreStage[] = [];
    const staged = await prepareBackupForRestore({
      backupPassword: 'BackupPass-2026!',
      existingItems: [SAMPLE_ITEMS[0]],
      fileIo: {
        pickBackupDocument: async () => ({
          uri: 'content://com.whatsapp.provider.media/item/vaultify-backup.vaultify.json',
          name: 'vaultify-backup.vaultify.json',
        }),
        readBackupUriText: async (uri) => {
          expect(uri.startsWith('content://')).toBe(true);
          return backupWithDups;
        },
      },
      onStage: (s) => stages.push(s),
    });

    expect(staged).not.toBeNull();
    expect(staged!.inspection.duplicateIdsInBackup).toBe(1);
    expect(staged!.inspection.itemCount).toBe(2);
    expect(staged!.overlappingCount).toBe(1);
    expect(stages).toEqual([
      'Selecting backup file',
      'Reading backup',
      'Validating backup',
      'Verifying backup passphrase',
      'Decrypting backup',
    ]);
  });

  it('preserves existing vault on storage write failure and rolls back cleanly', async () => {
    const backend = createFakeVaultBackend();
    const secureStore = new MemorySecureStore();
    const vaultFiles = new MemoryVaultFiles();
    const storage = new MobileSecureStorage(secureStore, new StubBiometrics(), vaultFiles);
    const store = createMobileStore({ api: new MobileApiClient(backend.mockFetch), storage });

    await store.getState().register({
      name: 'Alex Mercer',
      email: 'rollback@example.com',
      masterPassword: 'Rollback-Master-Password-2026!',
    });
    await store.getState().saveItem(SAMPLE_ITEMS[0]);
    expect(store.getState().items).toHaveLength(1);

    // Inject storage write failure during restore
    vaultFiles.failNextWrite = true;
    await expect(
      store.getState().restoreBackup({
        items: [SAMPLE_ITEMS[1], SAMPLE_ITEMS[2]],
        mode: 'replace',
      })
    ).rejects.toThrow(/existing vault data was preserved/i);

    // Original item remains intact after failed restore
    expect(store.getState().items).toHaveLength(1);
    expect(store.getState().items[0].id).toBe(SAMPLE_ITEMS[0].id);

    // Readable error formatter check
    expect(formatReadableRestoreError(new BackupRestoreError('INCORRECT_PASSPHRASE', 'Incorrect backup passphrase.'))).toContain(
      'Existing vault data was preserved'
    );
  });

  it('end-to-end: creates VAULTIFY_RESTORE_TEST, exports encrypted backup, deletes entry, restores, unlocks, and survives app restart', async () => {
    const backend = createFakeVaultBackend();
    const sharedSecureStore = new MemorySecureStore();
    const sharedVaultFiles = new MemoryVaultFiles();
    const api = new MobileApiClient(backend.mockFetch);

    // Session 1: Register & create test entry VAULTIFY_RESTORE_TEST
    const storage1 = new MobileSecureStorage(sharedSecureStore, new StubBiometrics(), sharedVaultFiles);
    const store1 = createMobileStore({ api, storage: storage1 });
    const masterPw = 'E2E-Master-Password-2026!';
    const backupPw = 'E2E-Backup-Passphrase-2026!';

    await store1.getState().register({
      name: 'E2E Tester',
      email: 'e2e.restore@example.com',
      masterPassword: masterPw,
    });

    const testEntryId = '99999999-9999-4999-8999-999999999999';
    const testSecret = 'Disposable-Test-Secret-999!';
    await store1.getState().saveItem({
      id: testEntryId,
      type: 'login',
      title: 'VAULTIFY_RESTORE_TEST',
      username: 'qa_tester',
      password: testSecret,
      url: 'https://test.vaultify.local',
      category: 'Testing',
      createdAt: '2026-12-09T00:00:00Z',
      updatedAt: '2026-12-09T00:00:00Z',
    });
    expect(store1.getState().items).toHaveLength(1);

    // Export encrypted backup
    const exportedJson = await exportMobileEncryptedBackup(store1.getState().items, backupPw, 5000);
    const exportedObj = JSON.parse(exportedJson);
    expect(exportedObj.envelope.ciphertext).toBeTruthy();
    expect(exportedJson).not.toContain(testSecret);
    expect(exportedJson).not.toContain('VAULTIFY_RESTORE_TEST');

    // Remove test entry via normal app interface
    await store1.getState().deleteItem(testEntryId);
    expect(store1.getState().items).toHaveLength(0);

    // Also verify encrypted backup restore works even if network goes offline during sync!
    backend.setFailWrites(true);
    const stages: RestoreStage[] = [];
    const staged = await prepareBackupForRestore({
      backupPassword: backupPw,
      existingItems: store1.getState().items,
      fileIo: {
        pickBackupDocument: async () => ({
          uri: 'content://downloads/public/vaultify-e2e.vaultify.json',
          name: 'vaultify-e2e.vaultify.json',
        }),
        readBackupUriText: async () => exportedJson,
      },
      onStage: (s) => stages.push(s),
    });
    expect(staged).not.toBeNull();

    const summary = await commitStagedBackupRestore({
      staged: staged!,
      mode: 'merge',
      restoreBackup: store1.getState().restoreBackup,
      isLockedAfterRestore: () => store1.getState().status !== 'unlocked',
      onStage: (s) => stages.push(s),
    });

    expect(summary.restoredCount).toBe(1);
    expect(summary.totalVaultCount).toBe(1);
    expect(store1.getState().items.some((i) => i.title === 'VAULTIFY_RESTORE_TEST')).toBe(true);

    // Simulate locking + unlocking while offline
    await store1.getState().lockVault('manual');
    expect(store1.getState().status).toBe('locked');
    expect(store1.getState().items).toHaveLength(0);
    await store1.getState().unlockWithMasterPassword(masterPw);
    expect(store1.getState().items).toHaveLength(1);
    expect(store1.getState().items[0].title).toBe('VAULTIFY_RESTORE_TEST');

    // Simulate full app restart (fresh store instance reading persisted SecureStore + VaultFile)
    backend.setFailWrites(false);
    const storage2 = new MobileSecureStorage(sharedSecureStore, new StubBiometrics(), sharedVaultFiles);
    const restartedStore = createMobileStore({ api, storage: storage2 });
    await restartedStore.getState().bootstrap();
    expect(restartedStore.getState().status).toBe('locked');

    await restartedStore.getState().unlockWithMasterPassword(masterPw);
    expect(restartedStore.getState().status).toBe('unlocked');
    expect(restartedStore.getState().items).toHaveLength(1);
    expect(restartedStore.getState().items[0].title).toBe('VAULTIFY_RESTORE_TEST');
    expect(restartedStore.getState().items[0].password).toBe(testSecret);
  });

  it('supports Android duplicate download filenames, Web/legacy item schemas, content:// reads, and SAF folder write fallbacks', async () => {
    expect(isSupportedBackupFilename('vaultify-backup-20261210.vaultify.json (1)')).toBe(true);
    expect(isSupportedBackupFilename('vaultify-backup-20261210.json (2)')).toBe(true);
    expect(isSupportedBackupFilename('vaultify-backup-noext', 'application/json')).toBe(true);
    expect(isSupportedBackupFilename('photo.png', 'image/png')).toBe(false);

    // Web/legacy backup with null optional fields and websiteName/websiteUrl keys
    const salt = generateSalt(32);
    const pass = 'WebCompat-Backup-2026!';
    const key = await deriveEncryptionKeyBytes(pass, salt, 2000);
    const legacyItems = [
      {
        id: 'legacy-1',
        type: 'login',
        websiteName: 'Web Exported Entry',
        websiteUrl: 'https://portal.example.com',
        username: 'webuser',
        email: null,
        password: 'WebPassword!99',
        notes: null,
        category: '',
        tags: null,
      },
    ];
    const env = encryptVault(legacyItems, key, { aad: 'vaultify-backup-v1' });
    const saltB64 = bytesToBase64(salt);
    const webBackup = JSON.stringify({
      vaultifyBackup: true,
      formatVersion: 1,
      exportedAt: '2026-12-10T10:00:00Z',
      itemCount: 1,
      integritySha256: sha256Hex(
        `1:${saltB64}:2000:${env.iv}:${env.ciphertext}:${env.tag}`
      ),
      salt: saltB64,
      iterations: 2000,
      envelope: env,
    });

    const parsedWeb = await inspectAndDecryptMobileBackup(webBackup, pass);
    expect(parsedWeb.itemCount).toBe(1);
    expect(parsedWeb.items[0].title).toBe('Web Exported Entry');
    expect(parsedWeb.items[0].url).toBe('https://portal.example.com');
    expect(parsedWeb.items[0].password).toBe('WebPassword!99');
    expect(parsedWeb.items[0].category).toBe('General');

    // Android content:// primary read + SAF folder write fallback when Expo FileSystem rejects provider authority
    const contentUri = 'content://com.android.providers.downloads.documents/document/42';
    const readBack = await readAndroidOrCacheUri(contentUri, {
      platformOS: 'android',
      readNativeContentUri: async () => webBackup,
      readFileSystem: async () => {
        throw new Error('Unsupported scheme for location');
      },
    });
    expect(readBack).toBe(webBackup);

    await expect(
      readAndroidOrCacheUri(contentUri, {
        platformOS: 'android',
        readNativeContentUri: async () => {
          const err: any = new Error('Denied');
          err.code = 'STORAGE_PERMISSION_DENIED';
          throw err;
        },
        readFileSystem: async () => {
          throw new Error('Unsupported scheme');
        },
      })
    ).rejects.toMatchObject({ code: 'STORAGE_ACCESS_ERROR' });

    let writtenViaNative = '';
    await writeSafContentUri(contentUri, webBackup, {
      platformOS: 'android',
      writeFileSystem: async () => {
        throw new Error('Unsupported scheme for location');
      },
      writeNativeContentUri: async (_u, c) => {
        writtenViaNative = c;
        return true;
      },
    });
    expect(writtenViaNative).toBe(webBackup);
  });

  it('configures Android 14 SAF DocumentPicker without EXTRA_MIME_TYPES and handles subfolder URIs, cancellations, and invalid extensions', async () => {
    const capturedOptions: Array<{
      type: string | string[];
      copyToCacheDirectory: boolean;
      multiple: boolean;
    }> = [];

    const canvaContentUri =
      'content://com.android.externalstorage.documents/document/primary%3ADownload%2FCanva%2Fvaultify-backup-20261215-070022.vaultify.json';

    // Picks .vaultify.json from Downloads/Canva with single wildcard type and synchronous cache copy
    // inside OnActivityResult, falling back cleanly to copyToCacheDirectory=false if OEM rejects cache copy.
    const cacheCopyUri = 'file:///data/user/0/com.vaultify.mobile/cache/DocumentPicker/backup-copy.json';
    const picked = await pickBackupDocument({
      platformOS: 'android',
      getDocumentAsync: async (options) => {
        capturedOptions.push(options);
        return {
          canceled: false,
          assets: [
            {
              uri: cacheCopyUri,
              name: 'vaultify-backup-20261215-070022.vaultify.json',
              size: 1105,
              mimeType: 'application/octet-stream',
            },
          ],
        };
      },
    });

    expect(capturedOptions).toEqual([
      {
        type: '*/*',
        copyToCacheDirectory: true,
        multiple: false,
      },
    ]);
    expect(picked).toEqual({
      uri: cacheCopyUri,
      name: 'vaultify-backup-20261215-070022.vaultify.json',
      size: 1105,
      mimeType: 'application/octet-stream',
    });

    // Falls back to copyToCacheDirectory=false raw content:// URI when cache duplication throws
    const fallbackCalls: boolean[] = [];
    const fallbackPicked = await pickBackupDocument({
      platformOS: 'android',
      getDocumentAsync: async (options) => {
        fallbackCalls.push(options.copyToCacheDirectory);
        if (options.copyToCacheDirectory) {
          throw new Error('Failed to copy document to cache directory');
        }
        return {
          canceled: false,
          assets: [
            {
              uri: canvaContentUri,
              name: 'vaultify-backup-20261215-070022.vaultify.json',
              size: 1105,
              mimeType: 'application/octet-stream',
            },
          ],
        };
      },
    });
    expect(fallbackCalls).toEqual([true, false]);
    expect(fallbackPicked?.uri).toBe(canvaContentUri);

    // Resolves extensionless Android OEM provider display names from SAF URI or opaque content stream
    const decodedPicked = await pickBackupDocument({
      platformOS: 'android',
      getDocumentAsync: async () => ({
        canceled: false,
        assets: [
          {
            uri: canvaContentUri,
            name: 'vaultify-backup-20261215-070022',
            mimeType: 'application/octet-stream',
          },
        ],
      }),
    });
    expect(decodedPicked?.name).toBe('vaultify-backup-20261215-070022.vaultify.json');

    // User cancellation returns null cleanly
    const canceled = await pickBackupDocument({
      platformOS: 'android',
      getDocumentAsync: async () => ({ canceled: true, assets: null }),
    });
    expect(canceled).toBeNull();

    // Picker failure maps to STORAGE_ACCESS_ERROR
    await expect(
      pickBackupDocument({
        platformOS: 'android',
        getDocumentAsync: async () => {
          const err: any = new Error('Permission denied');
          err.code = 'STORAGE_PERMISSION_DENIED';
          throw err;
        },
      })
    ).rejects.toMatchObject({ code: 'STORAGE_ACCESS_ERROR' });

    // Non-backup file extension is rejected cleanly
    await expect(
      pickBackupDocument({
        platformOS: 'android',
        getDocumentAsync: async () => ({
          canceled: false,
          assets: [
            {
              uri: 'content://com.android.providers.downloads.documents/document/99',
              name: 'certificate.pdf',
              mimeType: 'application/pdf',
            },
          ],
        }),
      })
    ).rejects.toMatchObject({ code: 'INVALID_BACKUP_FILE' });
  });

  it('restores 600k-iteration 1-login v1 backup via content:// URI, preserves existing entries on merge, and handles sync conflicts cleanly', async () => {
    const backend = createFakeVaultBackend();
    const secureStore = new MemorySecureStore();
    const vaultFiles = new MemoryVaultFiles();
    const api = new MobileApiClient(backend.mockFetch);
    const storage = new MobileSecureStorage(secureStore, new StubBiometrics(), vaultFiles);
    const store = createMobileStore({ api, storage });

    await store.getState().register({
      name: 'Restore QA',
      email: 'restore.qa@example.com',
      masterPassword: 'Restore-QA-Master-2026!',
    });

    // Save an existing record in the vault first
    const existingItem = SAMPLE_ITEMS[1];
    await store.getState().saveItem(existingItem);
    expect(store.getState().items).toHaveLength(1);

    // Create a synthetic 1-login backup matching v1 AES-256-GCM + 600,000 PBKDF2-HMAC-SHA256 format
    const singleLoginBackupPass = 'Synthetic-Backup-Pass-600k!';
    const syntheticLogin: VaultItem = {
      ...SAMPLE_ITEMS[0],
      id: 'aaaa1111-1111-4111-8111-111111111111',
      title: 'Restored Login Entry',
    };
    const v1SingleLoginBackup = await exportMobileEncryptedBackup(
      [syntheticLogin],
      singleLoginBackupPass,
      600000
    );

    const backupMeta = JSON.parse(v1SingleLoginBackup);
    expect(backupMeta.formatVersion).toBe(1);
    expect(backupMeta.schemaVersion).toBe(1);
    expect(backupMeta.iterations).toBe(600000);
    expect(backupMeta.categories).toEqual({ logins: 1, notes: 0, identities: 0, cards: 0 });
    expect(backupMeta.envelope.algorithm).toBe('AES-256-GCM');
    expect(backupMeta.envelope.aad).toBe(Buffer.from('vaultify-backup-v1').toString('base64'));

    // Simulate cloud version conflict (409) when pushing after local restore:
    // Local encrypted snapshot must succeed and report synced: false with syncState === 'conflict'
    const conflictApiFetch: typeof fetch = async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.endsWith('/api/vault') && (init?.method || 'GET').toUpperCase() === 'PUT') {
        return new Response(JSON.stringify({ message: 'Version conflict' }), {
          status: 409,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return backend.mockFetch(input, init);
    };

    const conflictStore = createMobileStore({
      api: new MobileApiClient(conflictApiFetch),
      storage,
    });
    await conflictStore.getState().bootstrap();
    await conflictStore.getState().unlockWithMasterPassword('Restore-QA-Master-2026!');

    const stages: RestoreStage[] = [];
    const staged = await prepareBackupForRestore({
      backupPassword: singleLoginBackupPass,
      existingItems: conflictStore.getState().items,
      fileIo: {
        pickBackupDocument: () =>
          pickBackupDocument({
            platformOS: 'android',
            getDocumentAsync: async () => ({
              canceled: false,
              assets: [
                {
                  uri: 'content://com.android.externalstorage.documents/document/primary%3ADownload%2FCanva%2Fv1.vaultify.json',
                  name: 'v1.vaultify.json',
                },
              ],
            }),
          }),
        readBackupUriText: (uri) =>
          readAndroidOrCacheUri(uri, {
            platformOS: 'android',
            readNativeContentUri: async () => v1SingleLoginBackup,
            readFileSystem: async () => {
              throw new Error('Should use native ContentResolver first');
            },
          }),
      },
      onStage: (s) => stages.push(s),
    });

    expect(staged).not.toBeNull();
    expect(staged!.existingVaultCount).toBe(1);

    const summary = await commitStagedBackupRestore({
      staged: staged!,
      mode: 'merge',
      restoreBackup: conflictStore.getState().restoreBackup,
      isLockedAfterRestore: () => conflictStore.getState().status !== 'unlocked',
      onStage: (s) => stages.push(s),
    });

    expect(summary.restoredCount).toBe(1);
    expect(summary.addedCount).toBe(1);
    expect(summary.totalVaultCount).toBe(2);
    expect(summary.synced).toBe(false);
    expect(conflictStore.getState().syncState).toBe('conflict');
    expect(conflictStore.getState().items.map((i) => i.title)).toEqual(
      expect.arrayContaining([existingItem.title, 'Restored Login Entry'])
    );
  }, 20000);

  it('protects post-picker return grace window, supports modern Expo File fallback, and logs privacy-safe restore diagnostics with exact failure stage', async () => {
    // Post-picker return grace window keeps AppState focus jitter from locking right after OnActivityResult
    await runWithSystemPickerBypass(async () => {
      expect(isSystemModalInteractionActive()).toBe(true);
      expect(isSystemModalBypassActive()).toBe(true);
    });
    expect(isSystemModalInteractionActive()).toBe(false);
    expect(isSystemModalBypassActive()).toBe(true);
    expect(isSystemModalBypassActive(Date.now() + 5000, 3000)).toBe(false);

    // Modern Expo File API fallback reads content:// when native/legacy throw non-permission errors
    const contentUri = 'content://com.coloros.filemanager/document/backup-123';
    const modernRead = await readAndroidOrCacheUri(contentUri, {
      platformOS: 'android',
      readNativeContentUri: async () => {
        throw new Error('Transient stream error');
      },
      readFileSystem: async () => {
        throw new Error('Legacy FS rejected content scheme');
      },
      readModernFile: async (uri) => {
        expect(uri).toBe(contentUri);
        return '{"vaultifyBackup":true}';
      },
    });
    expect(modernRead).toBe('{"vaultifyBackup":true}');

    // Privacy-safe restore logger captures stages while redacting sensitive keys
    const capturedLogs: Array<{ msg: string; meta?: Record<string, unknown> }> = [];
    setDevStageLogSink((msg, meta) => capturedLogs.push({ msg, meta }));
    try {
      logRestoreStage('diagnostic_check', {
        charLength: 1105,
        backupPassword: 'DO-NOT-LOG-PASSWORD',
        passphrase: 'DO-NOT-LOG-PASSPHRASE',
        ciphertext: 'DO-NOT-LOG-CIPHER',
        rawJson: 'DO-NOT-LOG-JSON',
      });
    } finally {
      setDevStageLogSink(null);
    }
    expect(capturedLogs).toHaveLength(1);
    expect(capturedLogs[0].msg).toBe('[Vaultify:Restore] diagnostic_check');
    expect(capturedLogs[0].meta).toEqual({
      charLength: 1105,
      backupPassword: '[REDACTED]',
      passphrase: '[REDACTED]',
      ciphertext: '[REDACTED]',
      rawJson: '[REDACTED]',
    });

    // Failing stage name and selected file context are formatted cleanly for on-screen diagnostics
    await expect(
      prepareBackupForRestore({
        backupPassword: 'Test-Passphrase-2026!',
        existingItems: [],
        fileIo: {
          pickBackupDocument: async () => ({
            uri: 'content://downloads/backup.vaultify.json',
            name: 'backup.vaultify.json',
            size: 1105,
            cachedSize: 1105,
          }),
          readBackupUriText: async () => {
            throw new BackupRestoreError(
              'STORAGE_ACCESS_ERROR',
              'Storage access failure: stream closed.'
            );
          },
        },
        onStage: () => {},
      })
    ).rejects.toSatisfy((err: unknown) => {
      const msg = formatReadableRestoreError(err);
      return (
        msg.includes('[Reading backup]') &&
        msg.includes('(backup.vaultify.json, 1105 bytes)') &&
        msg.includes('Existing vault data was preserved')
      );
    });
  });

  it('logs selected filename, original vs cached byte sizes, SHA-256 checksums, and clarifies empty 673-byte vs 1105-byte backups', async () => {
    const emptyBackupJson = await exportMobileEncryptedBackup([], 'BackupPass-2026!', 1000);
    const emptyBytes = Buffer.byteLength(emptyBackupJson, 'utf8');
    const emptySha = sha256Hex(emptyBackupJson);

    const events: Array<{ msg: string; meta?: Record<string, unknown> }> = [];
    setDevStageLogSink((msg, meta) => events.push({ msg, meta }));

    try {
      const picked = await pickBackupDocument({
        platformOS: 'android',
        getDocumentAsync: async () => ({
          canceled: false,
          assets: [
            {
              uri: 'file:///data/user/0/com.vaultify.mobile/cache/DocumentPicker/empty-backup.json',
              name: 'vaultify-backup-20261215-094722.vaultify.json',
              size: emptyBytes,
              mimeType: 'application/json',
            },
          ],
        }),
        inspectUriFile: async () => ({
          byteSize: emptyBytes,
          sha256: emptySha,
        }),
      });

      expect(picked?.cachedSize).toBe(emptyBytes);
      expect(picked?.sha256).toBe(emptySha);

      const pickerLog = events.find((e) => e.msg === '[Vaultify:Restore] picker_result');
      expect(pickerLog?.meta).toMatchObject({
        selectedFilename: 'vaultify-backup-20261215-094722.vaultify.json',
        originalAssetSize: emptyBytes,
        cachedFileSizeBytes: emptyBytes,
        fileSha256: emptySha,
        sizeMatchesOriginal: true,
      });

      // Selecting an empty 0-record backup rejects at [Validating backup] BEFORE PBKDF2/AES-GCM
      // even when a different/wrong passphrase is entered, and clearly identifies filename and size.
      const emptyStages: RestoreStage[] = [];
      await expect(
        prepareBackupForRestore({
          backupPassword: 'Different-Or-Wrong-Passphrase!',
          existingItems: [],
          fileIo: {
            pickBackupDocument: async () => picked,
            readBackupUriText: () =>
              readAndroidOrCacheUri(picked!.uri, {
                platformOS: 'android',
                readFileSystem: async () => emptyBackupJson,
              }),
          },
          onStage: (s) => emptyStages.push(s),
        })
      ).rejects.toSatisfy((err: unknown) => {
        const msg = formatReadableRestoreError(err);
        return (
          err instanceof BackupRestoreError &&
          err.code === 'EMPTY_BACKUP' &&
          msg.includes('[Validating backup]') &&
          msg.includes(`(vaultify-backup-20261215-094722.vaultify.json, ${emptyBytes} bytes)`) &&
          msg.includes('0 records') &&
          !/passphrase/i.test(err.message)
        );
      });
      expect(emptyStages).not.toContain('Verifying backup passphrase');
      expect(emptyStages).not.toContain('Decrypting backup');

      // Mismatched file SHA-256 vs read content SHA-256 rejects cleanly
      await expect(
        prepareBackupForRestore({
          backupPassword: 'BackupPass-2026!',
          existingItems: [],
          fileIo: {
            pickBackupDocument: async () => ({
              ...picked!,
              sha256: '0000000000000000000000000000000000000000000000000000000000000000',
            }),
            readBackupUriText: () =>
              readAndroidOrCacheUri(picked!.uri, {
                platformOS: 'android',
                readFileSystem: async () => emptyBackupJson,
              }),
          },
          onStage: () => {},
        })
      ).rejects.toSatisfy(
        (err: unknown) => err instanceof BackupRestoreError && err.code === 'CORRUPTED_OR_MODIFIED'
      );

      // Immediately after rejecting empty backup, selecting a valid 1-login backup exposes
      // filename, fileSizeBytes, and verified SHA-256 before confirmation and preserves unrelated records
      const backend = createFakeVaultBackend();
      const secureStore = new MemorySecureStore();
      const vaultFiles = new MemoryVaultFiles();
      const realStore = createMobileStore({
        api: new MobileApiClient(backend.mockFetch),
        storage: new MobileSecureStorage(secureStore, new StubBiometrics(), vaultFiles),
      });
      await realStore.getState().register({
        name: 'SHA QA',
        email: 'sha.qa@example.com',
        masterPassword: 'Sha-QA-Master-Password-2026!',
      });
      await realStore.getState().saveItem(SAMPLE_ITEMS[1]); // unrelated note record

      const validLoginBackup = await exportMobileEncryptedBackup(
        [SAMPLE_ITEMS[0]],
        'BackupPass-2026!',
        5000
      );
      const validBytes = Buffer.byteLength(validLoginBackup, 'utf8');
      const validSha = sha256Hex(validLoginBackup);

      const stagedValid = await prepareBackupForRestore({
        backupPassword: 'BackupPass-2026!',
        existingItems: realStore.getState().items,
        fileIo: {
          pickBackupDocument: async () =>
            pickBackupDocument({
              platformOS: 'android',
              getDocumentAsync: async () => ({
                canceled: false,
                assets: [
                  {
                    uri: 'file:///data/user/0/com.vaultify.mobile/cache/DocumentPicker/valid-login.json',
                    name: 'vaultify-backup-20261215-070022.vaultify.json',
                    size: validBytes,
                    mimeType: 'application/json',
                  },
                ],
              }),
              inspectUriFile: async () => ({
                byteSize: validBytes,
                sha256: validSha,
              }),
            }),
          readBackupUriText: (uri) =>
            readAndroidOrCacheUri(uri, {
              platformOS: 'android',
              readFileSystem: async () => validLoginBackup,
            }),
        },
        onStage: () => {},
      });

      expect(stagedValid?.filename).toBe('vaultify-backup-20261215-070022.vaultify.json');
      expect(stagedValid?.fileSizeBytes).toBe(validBytes);
      expect(stagedValid?.sha256).toBe(validSha);

      const completion = await commitStagedBackupRestore({
        staged: stagedValid!,
        mode: 'merge',
        restoreBackup: realStore.getState().restoreBackup,
        isLockedAfterRestore: () => realStore.getState().status !== 'unlocked',
        onStage: () => {},
      });
      expect(completion.filename).toBe('vaultify-backup-20261215-070022.vaultify.json');
      expect(completion.fileSizeBytes).toBe(validBytes);
      expect(completion.sha256).toBe(validSha);
      expect(completion.totalVaultCount).toBe(2);
      expect(realStore.getState().items.map((i) => i.id)).toEqual(
        expect.arrayContaining([SAMPLE_ITEMS[0].id, SAMPLE_ITEMS[1].id])
      );

      const readLog = events.find((e) => e.msg === '[Vaultify:Restore] uri_read_ok');
      expect(readLog?.meta).toMatchObject({
        bytesRead: emptyBytes,
        charCount: emptyBackupJson.length,
        contentSha256: emptySha,
      });

      // Verify mismatch detection logs when cached size differs from original Asset size
      await pickBackupDocument({
        platformOS: 'android',
        getDocumentAsync: async () => ({
          canceled: false,
          assets: [
            {
              uri: 'file:///data/user/0/com.vaultify.mobile/cache/DocumentPicker/truncated.json',
              name: 'vaultify-backup-20261215-070022.vaultify.json',
              size: 1105,
              mimeType: 'application/json',
            },
          ],
        }),
        inspectUriFile: async () => ({
          byteSize: 673,
          sha256: emptySha,
        }),
      });

      const mismatchLog = events.find((e) => e.msg === '[Vaultify:Restore] picker_size_mismatch_detected');
      expect(mismatchLog?.meta).toMatchObject({
        selectedFilename: 'vaultify-backup-20261215-070022.vaultify.json',
        originalAssetSize: 1105,
        cachedFileSizeBytes: 673,
      });
    } finally {
      setDevStageLogSink(null);
    }
  });
});

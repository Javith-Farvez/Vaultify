import { EncryptedVaultEnvelope, MobileSettings, UserProfile, VaultData } from '../../types/vault';
import {
  base64ToBytes,
  bytesToBase64,
  decryptVault,
  encryptVault,
  generateRandomBytes,
  scrubBytes,
} from '../crypto/core';
import { normalizeDecryptedVault } from '../vault/vaultData';
import {
  getDefaultMobileApiUrl,
  getRuntimePlatformOS,
  isLoopbackHostname,
} from '../network/apiUrl';

const KEYS = {
  SESSION_TOKEN: 'vaultify.mobile.session_token',
  AUTH_SALT: 'vaultify.mobile.auth_salt',
  USER_META: 'vaultify.mobile.user_meta',
  SETTINGS: 'vaultify.mobile.settings',
  BIO_WRAP_SECRET: 'vaultify.mobile.bio_wrap_secret',
  WRAPPED_MEK: 'vaultify.mobile.wrapped_mek',
} as const;

export const DEFAULT_MOBILE_SETTINGS: MobileSettings = {
  apiUrl: getDefaultMobileApiUrl(),
  theme: 'dark',
  autoLockMinutes: 5,
  lockOnBackground: true,
  screenshotProtection: true,
  biometricEnabled: false,
  notificationPrefs: {
    enabled: false,
    newLogin: true,
    securityChanges: true,
    sharingEvents: true,
    emergencyRequests: true,
    syncAlerts: true,
  },
};

export interface SecureStoreAdapter {
  getItemAsync(key: string, options?: Record<string, any>): Promise<string | null>;
  setItemAsync(key: string, value: string, options?: Record<string, any>): Promise<void>;
  deleteItemAsync(key: string): Promise<void>;
}

export interface LocalAuthAdapter {
  hasHardwareAsync(): Promise<boolean>;
  isEnrolledAsync(): Promise<boolean>;
  supportedAuthenticationTypesAsync(): Promise<number[]>;
  authenticateAsync(options: Record<string, any>): Promise<{ success: boolean; error?: string }>;
}

export interface VaultFileAdapter {
  readFile(fileName: string): Promise<string | null>;
  writeFile(fileName: string, content: string): Promise<void>;
  deleteFile(fileName: string): Promise<void>;
}

export interface LocalEncryptedVaultSnapshot {
  version: number;
  vaultData: VaultData;
  hasUnsyncedChanges: boolean;
  updatedAt: string;
}

class MemoryVaultFileAdapter implements VaultFileAdapter {
  private files = new Map<string, string>();
  async readFile(fileName: string): Promise<string | null> {
    return this.files.get(fileName) ?? null;
  }
  async writeFile(fileName: string, content: string): Promise<void> {
    this.files.set(fileName, content);
  }
  async deleteFile(fileName: string): Promise<void> {
    this.files.delete(fileName);
  }
}

function getExpoVaultFileAdapter(): VaultFileAdapter {
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const FileSystem = require('expo-file-system/legacy');
    if (FileSystem?.documentDirectory && FileSystem?.readAsStringAsync && FileSystem?.writeAsStringAsync) {
      return {
        async readFile(fileName: string): Promise<string | null> {
          const path = `${FileSystem.documentDirectory}${fileName}`;
          const info = await FileSystem.getInfoAsync(path);
          if (!info?.exists) return null;
          return FileSystem.readAsStringAsync(path);
        },
        async writeFile(fileName: string, content: string): Promise<void> {
          const target = `${FileSystem.documentDirectory}${fileName}`;
          const temp = `${target}.tmp`;
          await FileSystem.writeAsStringAsync(temp, content);
          const tempInfo = await FileSystem.getInfoAsync(temp);
          if (!tempInfo?.exists) {
            throw new Error('Failed to verify staged encrypted vault file before commit');
          }
          try {
            await FileSystem.moveAsync({ from: temp, to: target });
          } catch {
            // Some Android filesystems fail File.renameTo when destination exists; write target safely then clean temp
            await FileSystem.writeAsStringAsync(target, content);
            await FileSystem.deleteAsync?.(temp, { idempotent: true }).catch(() => {});
          }
        },
        async deleteFile(fileName: string): Promise<void> {
          const path = `${FileSystem.documentDirectory}${fileName}`;
          await FileSystem.deleteAsync(path, { idempotent: true });
        },
      };
    }
  } catch {
    // Fallback for Node/Vitest environments
  }
  return new MemoryVaultFileAdapter();
}

function vaultSnapshotFileName(userId: string): string {
  const safeId = userId.replace(/[^a-zA-Z0-9_-]/g, '_');
  return `vaultify-vault-${safeId}.enc.json`;
}

function vaultSnapshotBackupFileName(userId: string): string {
  return `${vaultSnapshotFileName(userId)}.bak`;
}

function getExpoSecureStore(): SecureStoreAdapter {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  return require('expo-secure-store');
}

function getExpoLocalAuth(): LocalAuthAdapter {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  return require('expo-local-authentication');
}

export class MobileSecureStorage {
  constructor(
    private secureStoreAdapter?: SecureStoreAdapter,
    private localAuthAdapter?: LocalAuthAdapter,
    private vaultFileAdapter?: VaultFileAdapter
  ) {}

  private get vaultFiles(): VaultFileAdapter {
    if (!this.vaultFileAdapter) {
      this.vaultFileAdapter = getExpoVaultFileAdapter();
    }
    return this.vaultFileAdapter;
  }

  private get secureStore(): SecureStoreAdapter {
    if (!this.secureStoreAdapter) {
      this.secureStoreAdapter = getExpoSecureStore();
    }
    return this.secureStoreAdapter;
  }

  private get localAuth(): LocalAuthAdapter {
    if (!this.localAuthAdapter) {
      this.localAuthAdapter = getExpoLocalAuth();
    }
    return this.localAuthAdapter;
  }

  public async getSession(): Promise<{
    token: string;
    authSalt: string;
    user: UserProfile;
  } | null> {
    try {
      const [token, authSalt, userJson] = await Promise.all([
        this.secureStore.getItemAsync(KEYS.SESSION_TOKEN),
        this.secureStore.getItemAsync(KEYS.AUTH_SALT),
        this.secureStore.getItemAsync(KEYS.USER_META),
      ]);
      if (!token || !authSalt || !userJson) return null;
      return { token, authSalt, user: JSON.parse(userJson) as UserProfile };
    } catch {
      return null;
    }
  }

  public async saveSession(token: string, authSalt: string, user: UserProfile): Promise<void> {
    await Promise.all([
      this.secureStore.setItemAsync(KEYS.SESSION_TOKEN, token),
      this.secureStore.setItemAsync(KEYS.AUTH_SALT, authSalt),
      this.secureStore.setItemAsync(KEYS.USER_META, JSON.stringify(user)),
    ]);
  }

  public async clearSession(): Promise<void> {
    await Promise.all([
      this.secureStore.deleteItemAsync(KEYS.SESSION_TOKEN).catch(() => {}),
      this.secureStore.deleteItemAsync(KEYS.AUTH_SALT).catch(() => {}),
      this.secureStore.deleteItemAsync(KEYS.USER_META).catch(() => {}),
      this.disableBiometricUnlock().catch(() => {}),
    ]);
  }

  public async loadSettings(): Promise<MobileSettings> {
    try {
      const raw = await this.secureStore.getItemAsync(KEYS.SETTINGS);
      if (!raw) return { ...DEFAULT_MOBILE_SETTINGS };
      const parsed = JSON.parse(raw);
      let apiUrl = typeof parsed.apiUrl === 'string' ? parsed.apiUrl.trim() : DEFAULT_MOBILE_SETTINGS.apiUrl;
      if (apiUrl && getRuntimePlatformOS() === 'android') {
        try {
          const parsedUrl = new URL(apiUrl);
          if (isLoopbackHostname(parsedUrl.hostname)) {
            apiUrl = getDefaultMobileApiUrl();
          }
        } catch {
          apiUrl = getDefaultMobileApiUrl();
        }
      }
      return {
        ...DEFAULT_MOBILE_SETTINGS,
        ...parsed,
        apiUrl,
        notificationPrefs: {
          ...DEFAULT_MOBILE_SETTINGS.notificationPrefs,
          ...(parsed.notificationPrefs || {}),
        },
      };
    } catch {
      return { ...DEFAULT_MOBILE_SETTINGS };
    }
  }

  public async saveSettings(next: MobileSettings): Promise<void> {
    await this.secureStore.setItemAsync(KEYS.SETTINGS, JSON.stringify(next));
  }

  public async getBiometricAvailability(): Promise<{
    available: boolean;
    enrolled: boolean;
    types: number[];
  }> {
    try {
      const hasHardware = await this.localAuth.hasHardwareAsync();
      const enrolled = hasHardware ? await this.localAuth.isEnrolledAsync() : false;
      const types = enrolled ? await this.localAuth.supportedAuthenticationTypesAsync() : [];
      return { available: hasHardware && enrolled, enrolled, types };
    } catch {
      return { available: false, enrolled: false, types: [] };
    }
  }

  /**
   * Enables biometric unlock via genuine hardware-gated Key-Wrapping Secret:
   * 1. Generates random 256-bit wrapping key `bioWrapKey`.
   * 2. Wraps live in-memory `mekBytes` using AES-256-GCM bound to `userId`.
   * 3. Stores `bioWrapKey` in OS Keystore/Keychain with `requireAuthentication: true`.
   * NEVER stores Master Password or unencrypted MEK on disk.
   */
  public async enableBiometricUnlock(
    userId: string,
    mekBytes: Uint8Array
  ): Promise<void> {
    const bio = await this.getBiometricAvailability();
    if (!bio.available) {
      throw new Error('Biometric hardware or enrollment is unavailable on this device');
    }

    const authCheck = await this.localAuth.authenticateAsync({
      promptMessage: 'Verify identity to enable biometric unlock',
      fallbackLabel: 'Use Device Passcode',
      cancelLabel: 'Cancel',
      disableDeviceFallback: false,
    });
    if (!authCheck.success) {
      throw new Error('Biometric verification cancelled or failed');
    }

    const bioWrapSecret = generateRandomBytes(32);
    try {
      const wrappedEnvelope = encryptVault(bytesToBase64(mekBytes), bioWrapSecret, {
        aad: `vaultify-mobile-bio-wrap-v1:${userId}`,
      });

      // Hardware biometric-gated entry in SecureStore (Android Keystore / iOS Keychain)
      await this.secureStore.setItemAsync(
        KEYS.BIO_WRAP_SECRET,
        bytesToBase64(bioWrapSecret),
        {
          requireAuthentication: true,
          authenticationPrompt: 'Authenticate to protect your Vaultify unlock key',
        }
      );

      await this.secureStore.setItemAsync(
        KEYS.WRAPPED_MEK,
        JSON.stringify(wrappedEnvelope)
      );
    } catch (err) {
      await this.disableBiometricUnlock().catch(() => {});
      throw err;
    } finally {
      scrubBytes(bioWrapSecret);
    }
  }

  public async hasWrappedBiometricKey(): Promise<boolean> {
    try {
      const wrapped = await this.secureStore.getItemAsync(KEYS.WRAPPED_MEK);
      return Boolean(wrapped);
    } catch {
      return false;
    }
  }

  /**
   * Unwraps the local MEK strictly after OS biometric/device-PIN authentication succeeds.
   */
  public async unlockWithBiometrics(userId: string): Promise<Uint8Array> {
    const wrappedJson = await this.secureStore.getItemAsync(KEYS.WRAPPED_MEK);
    if (!wrappedJson) {
      throw new Error('Biometric unlock is not configured for this account');
    }

    const promptRes = await this.localAuth.authenticateAsync({
      promptMessage: 'Unlock Vaultify Vault',
      fallbackLabel: 'Use Device Passcode',
      cancelLabel: 'Cancel',
      disableDeviceFallback: false,
    });
    if (!promptRes.success) {
      throw new Error('Biometric authentication failed or cancelled');
    }

    const wrapSecretB64 = await this.secureStore.getItemAsync(KEYS.BIO_WRAP_SECRET, {
      requireAuthentication: true,
      authenticationPrompt: 'Authenticate to release wrapped key',
    });
    if (!wrapSecretB64) {
      throw new Error('Hardware-protected biometric wrapping secret unavailable');
    }

    const wrapSecret = base64ToBytes(wrapSecretB64);
    try {
      const mekB64 = decryptVault<string>(JSON.parse(wrappedJson), wrapSecret, {
        expectedAad: `vaultify-mobile-bio-wrap-v1:${userId}`,
      });
      return base64ToBytes(mekB64);
    } finally {
      scrubBytes(wrapSecret);
    }
  }

  public async disableBiometricUnlock(): Promise<void> {
    await Promise.all([
      this.secureStore.deleteItemAsync(KEYS.BIO_WRAP_SECRET).catch(() => {}),
      this.secureStore.deleteItemAsync(KEYS.WRAPPED_MEK).catch(() => {}),
    ]);
  }

  /**
   * Atomically persists an AES-256-GCM encrypted vault snapshot bound to userId.
   * Preserves the previous valid encrypted snapshot in a `.bak` copy before replacing primary.
   * Zero plaintext vault data is ever written to disk.
   */
  public async saveEncryptedVaultSnapshot(
    userId: string,
    mekBytes: Uint8Array,
    snapshot: LocalEncryptedVaultSnapshot
  ): Promise<void> {
    if (!userId) {
      throw new Error('Cannot save local encrypted vault without userId');
    }
    const primaryName = vaultSnapshotFileName(userId);
    const backupName = vaultSnapshotBackupFileName(userId);

    const envelope = encryptVault(snapshot.vaultData, mekBytes, {
      aad: `vaultify-local-vault-v1:${userId}`,
    });
    const record = {
      schemaVersion: 1,
      userId,
      version: snapshot.version,
      hasUnsyncedChanges: Boolean(snapshot.hasUnsyncedChanges),
      updatedAt: snapshot.updatedAt,
      envelope,
    };
    const serialized = JSON.stringify(record);

    // Preserve prior intact snapshot before overwriting primary
    let existingPrimary: string | null = null;
    try {
      existingPrimary = await this.vaultFiles.readFile(primaryName);
    } catch {
      existingPrimary = null;
    }
    if (existingPrimary && existingPrimary.trim().startsWith('{')) {
      await this.vaultFiles.writeFile(backupName, existingPrimary);
    }

    await this.vaultFiles.writeFile(primaryName, serialized);
    const written = await this.vaultFiles.readFile(primaryName);
    if (!written || written !== serialized) {
      throw new Error('Encrypted local vault persistence verification failed');
    }
  }

  private tryDecryptSnapshotRaw(
    raw: string,
    userId: string,
    mekBytes: Uint8Array
  ): {
    snapshot: LocalEncryptedVaultSnapshot | null;
    decryptionFailed: boolean;
  } {
    let parsed: {
      userId?: string;
      version?: number;
      hasUnsyncedChanges?: boolean;
      updatedAt?: string;
      envelope?: EncryptedVaultEnvelope;
    };
    try {
      parsed = JSON.parse(raw);
    } catch {
      return { snapshot: null, decryptionFailed: false };
    }
    if (!parsed || parsed.userId !== userId || !parsed.envelope) {
      return { snapshot: null, decryptionFailed: false };
    }
    try {
      const decrypted = decryptVault<unknown>(parsed.envelope, mekBytes, {
        expectedAad: `vaultify-local-vault-v1:${userId}`,
      });
      return {
        snapshot: {
          version: typeof parsed.version === 'number' && parsed.version > 0 ? parsed.version : 1,
          vaultData: normalizeDecryptedVault(decrypted),
          hasUnsyncedChanges: Boolean(parsed.hasUnsyncedChanges),
          updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
        },
        decryptionFailed: false,
      };
    } catch {
      return { snapshot: null, decryptionFailed: true };
    }
  }

  /**
   * Inspects primary and `.bak` AES-256-GCM local snapshots, distinguishing
   * missing snapshots from wrong-password decryption failures and recovering
   * automatically if primary was interrupted mid-write while `.bak` is intact.
   */
  public async inspectEncryptedVaultSnapshot(
    userId: string,
    mekBytes: Uint8Array
  ): Promise<{
    snapshot: LocalEncryptedVaultSnapshot | null;
    decryptionFailed: boolean;
    recoveredFromBackup: boolean;
  }> {
    if (!userId) {
      return { snapshot: null, decryptionFailed: false, recoveredFromBackup: false };
    }

    const primaryName = vaultSnapshotFileName(userId);
    const backupName = vaultSnapshotBackupFileName(userId);
    let sawAuthFailure = false;

    try {
      const primaryRaw = await this.vaultFiles.readFile(primaryName);
      if (primaryRaw) {
        const res = this.tryDecryptSnapshotRaw(primaryRaw, userId, mekBytes);
        if (res.snapshot) {
          return { snapshot: res.snapshot, decryptionFailed: false, recoveredFromBackup: false };
        }
        if (res.decryptionFailed) {
          sawAuthFailure = true;
        }
      }
    } catch {
      // Fall through to backup check
    }

    try {
      const backupRaw = await this.vaultFiles.readFile(backupName);
      if (backupRaw) {
        const res = this.tryDecryptSnapshotRaw(backupRaw, userId, mekBytes);
        if (res.snapshot) {
          // Repair primary cleanly from verified encrypted backup
          await this.vaultFiles.writeFile(primaryName, backupRaw).catch(() => {});
          return { snapshot: res.snapshot, decryptionFailed: false, recoveredFromBackup: true };
        }
        if (res.decryptionFailed) {
          sawAuthFailure = true;
        }
      }
    } catch {
      // Fall through cleanly
    }

    return { snapshot: null, decryptionFailed: sawAuthFailure, recoveredFromBackup: false };
  }

  /**
   * Loads and decrypts the local AES-256-GCM vault snapshot using active MEK.
   */
  public async loadEncryptedVaultSnapshot(
    userId: string,
    mekBytes: Uint8Array
  ): Promise<LocalEncryptedVaultSnapshot | null> {
    const inspected = await this.inspectEncryptedVaultSnapshot(userId, mekBytes);
    return inspected.snapshot;
  }

  public async clearEncryptedVaultSnapshot(userId: string): Promise<void> {
    if (!userId) return;
    await Promise.all([
      this.vaultFiles.deleteFile(vaultSnapshotFileName(userId)).catch(() => {}),
      this.vaultFiles.deleteFile(vaultSnapshotBackupFileName(userId)).catch(() => {}),
    ]);
  }
}


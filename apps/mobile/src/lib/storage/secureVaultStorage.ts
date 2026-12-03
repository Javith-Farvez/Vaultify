import { MobileSettings, UserProfile } from '../../types/vault';
import {
  base64ToBytes,
  bytesToBase64,
  decryptVault,
  encryptVault,
  generateRandomBytes,
  scrubBytes,
} from '../crypto/core';

const KEYS = {
  SESSION_TOKEN: 'vaultify.mobile.session_token',
  AUTH_SALT: 'vaultify.mobile.auth_salt',
  USER_META: 'vaultify.mobile.user_meta',
  SETTINGS: 'vaultify.mobile.settings',
  BIO_WRAP_SECRET: 'vaultify.mobile.bio_wrap_secret',
  WRAPPED_MEK: 'vaultify.mobile.wrapped_mek',
} as const;

export const DEFAULT_MOBILE_SETTINGS: MobileSettings = {
  apiUrl: process.env.EXPO_PUBLIC_API_URL || 'http://localhost:5000/api',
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
    private localAuthAdapter?: LocalAuthAdapter
  ) {}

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
    const [token, authSalt, userJson] = await Promise.all([
      this.secureStore.getItemAsync(KEYS.SESSION_TOKEN),
      this.secureStore.getItemAsync(KEYS.AUTH_SALT),
      this.secureStore.getItemAsync(KEYS.USER_META),
    ]);
    if (!token || !authSalt || !userJson) return null;
    try {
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
    const raw = await this.secureStore.getItemAsync(KEYS.SETTINGS);
    if (!raw) return { ...DEFAULT_MOBILE_SETTINGS };
    try {
      const parsed = JSON.parse(raw);
      return {
        ...DEFAULT_MOBILE_SETTINGS,
        ...parsed,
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
    const wrapped = await this.secureStore.getItemAsync(KEYS.WRAPPED_MEK);
    return Boolean(wrapped);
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
}


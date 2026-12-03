import { describe, expect, it } from 'vitest';
import {
  LocalAuthAdapter,
  MobileSecureStorage,
  SecureStoreAdapter,
} from '../src/lib/storage/secureVaultStorage';
import { bytesToBase64, generateRandomBytes } from '../src/lib/crypto/core';

class InMemorySecureStore implements SecureStoreAdapter {
  public readonly store = new Map<string, { value: string; options?: Record<string, any> }>();

  async getItemAsync(key: string): Promise<string | null> {
    return this.store.get(key)?.value ?? null;
  }

  async setItemAsync(
    key: string,
    value: string,
    options?: Record<string, any>
  ): Promise<void> {
    this.store.set(key, { value, options });
  }

  async deleteItemAsync(key: string): Promise<void> {
    this.store.delete(key);
  }
}

class MockLocalAuth implements LocalAuthAdapter {
  public hasHardware = true;
  public enrolled = true;
  public shouldSucceed = true;
  public calls = 0;

  async hasHardwareAsync(): Promise<boolean> {
    return this.hasHardware;
  }

  async isEnrolledAsync(): Promise<boolean> {
    return this.enrolled;
  }

  async supportedAuthenticationTypesAsync(): Promise<number[]> {
    return [1, 2];
  }

  async authenticateAsync(): Promise<{ success: boolean; error?: string }> {
    this.calls += 1;
    return this.shouldSucceed
      ? { success: true }
      : { success: false, error: 'user_cancel' };
  }
}

describe('Mobile SecureStore & Biometric Key-Wrapping Storage', () => {
  it('enrolls and unwraps MEK using OS hardware-gated secret without ever storing raw MEK or Master Password', async () => {
    const secureStore = new InMemorySecureStore();
    const localAuth = new MockLocalAuth();
    const storage = new MobileSecureStorage(secureStore, localAuth);

    const mek = generateRandomBytes(32);
    const mekB64 = bytesToBase64(mek);

    await storage.enableBiometricUnlock('user-123', mek);

    expect(await storage.hasWrappedBiometricKey()).toBe(true);
    const bioKeyRecord = secureStore.store.get('vaultify.mobile.bio_wrap_secret');
    expect(bioKeyRecord?.options?.requireAuthentication).toBe(true);

    // Raw MEK must NEVER appear plaintext anywhere in SecureStore entries
    for (const [, entry] of secureStore.store.entries()) {
      expect(entry.value).not.toContain(mekB64);
    }

    const unwrapped = await storage.unlockWithBiometrics('user-123');
    expect(bytesToBase64(unwrapped)).toBe(mekB64);
    expect(localAuth.calls).toBe(2); // 1 for enable, 1 for unlock
  });

  it('rejects biometric unlock if user cancels prompt or wrong userId AAD is supplied', async () => {
    const secureStore = new InMemorySecureStore();
    const localAuth = new MockLocalAuth();
    const storage = new MobileSecureStorage(secureStore, localAuth);

    const mek = generateRandomBytes(32);
    await storage.enableBiometricUnlock('user-123', mek);

    localAuth.shouldSucceed = false;
    await expect(storage.unlockWithBiometrics('user-123')).rejects.toThrow(/failed or cancelled/i);

    localAuth.shouldSucceed = true;
    await expect(storage.unlockWithBiometrics('different-user')).rejects.toThrow();
  });

  it('clears session metadata and biometric wrapped keys cleanly on logout/disable', async () => {
    const secureStore = new InMemorySecureStore();
    const localAuth = new MockLocalAuth();
    const storage = new MobileSecureStorage(secureStore, localAuth);

    const mek = generateRandomBytes(32);
    await storage.saveSession('sess-token', bytesToBase64(generateRandomBytes(32)), {
      id: 'user-1',
      name: 'Alex',
      email: 'alex@example.com',
    });
    await storage.enableBiometricUnlock('user-1', mek);

    await storage.clearSession();
    expect(await storage.getSession()).toBeNull();
    expect(await storage.hasWrappedBiometricKey()).toBe(false);
    expect(secureStore.store.get('vaultify.mobile.bio_wrap_secret')).toBeUndefined();
  });
});


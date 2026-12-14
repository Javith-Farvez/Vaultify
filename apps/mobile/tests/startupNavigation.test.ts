import { describe, expect, it } from 'vitest';
import { resolveAuthRedirectTarget } from '../src/lib/navigation/authRedirect';
import {
  DEFAULT_MOBILE_SETTINGS,
  LocalAuthAdapter,
  MobileSecureStorage,
  SecureStoreAdapter,
} from '../src/lib/storage/secureVaultStorage';
import { createMobileStore } from '../src/store/useAppStore';
import { mobileApi } from '../src/services/api';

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

class FailingSecureStore implements SecureStoreAdapter {
  async getItemAsync(): Promise<string | null> {
    throw new Error('KeyStore decryption failed');
  }
  async setItemAsync(): Promise<void> {}
  async deleteItemAsync(): Promise<void> {}
}

class StubLocalAuth implements LocalAuthAdapter {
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

describe('Mobile Startup Navigation & Bootstrap Recovery', () => {
  it('stays on index splash while status is booting, then leaves splash for every terminal auth state', () => {
    expect(resolveAuthRedirectTarget('booting', [])).toBeNull();
    expect(resolveAuthRedirectTarget('booting', ['index'])).toBeNull();

    // Regression: fresh / logged-out launch starts at `/` (segments = [] or ['index'])
    // and must leave the SplashScreen immediately for `/welcome`.
    expect(resolveAuthRedirectTarget('logged_out', [])).toBe('/welcome');
    expect(resolveAuthRedirectTarget('logged_out', ['index'])).toBe('/welcome');
    expect(resolveAuthRedirectTarget('logged_out', ['(auth)', 'unlock'])).toBe('/welcome');
    expect(resolveAuthRedirectTarget('logged_out', ['(tabs)', 'dashboard'])).toBe('/welcome');

    // Public logged-out screens remain in place without redirect loops.
    expect(resolveAuthRedirectTarget('logged_out', ['welcome'])).toBeNull();
    expect(resolveAuthRedirectTarget('logged_out', ['(auth)', 'login'])).toBeNull();
    expect(resolveAuthRedirectTarget('logged_out', ['(auth)', 'register'])).toBeNull();

    // Other bootstrapped auth states exit splash cleanly to their designated screens.
    expect(resolveAuthRedirectTarget('locked', [])).toBe('/(auth)/unlock');
    expect(resolveAuthRedirectTarget('locked', ['(auth)', 'unlock'])).toBeNull();

    expect(resolveAuthRedirectTarget('requires_2fa', [])).toBe('/(auth)/two-factor');
    expect(resolveAuthRedirectTarget('requires_2fa', ['(auth)', 'two-factor'])).toBeNull();

    expect(resolveAuthRedirectTarget('unlocked', [])).toBe('/(tabs)/dashboard');
    expect(resolveAuthRedirectTarget('unlocked', ['index'])).toBe('/(tabs)/dashboard');
    expect(resolveAuthRedirectTarget('unlocked', ['welcome'])).toBe('/(tabs)/dashboard');
    expect(resolveAuthRedirectTarget('unlocked', ['(auth)', 'unlock'])).toBe('/(tabs)/dashboard');
    expect(resolveAuthRedirectTarget('unlocked', ['(tabs)', 'dashboard'])).toBeNull();
  });

  it('bootstraps fresh store from booting to logged_out and redirects away from splash', async () => {
    const store = createMobileStore({
      api: mobileApi,
      storage: new MobileSecureStorage(new MemorySecureStore(), new StubLocalAuth()),
    });

    expect(store.getState().status).toBe('booting');
    await store.getState().bootstrap();

    const status = store.getState().status;
    expect(status).toBe('logged_out');
    expect(resolveAuthRedirectTarget(status, [])).toBe('/welcome');
  });

  it('bootstraps persisted session to locked and redirects away from splash to unlock', async () => {
    const storage = new MobileSecureStorage(new MemorySecureStore(), new StubLocalAuth());
    await storage.saveSession('token-abc', 'salt-xyz', {
      id: 'user-1',
      name: 'Test User',
      email: 'test@example.com',
    });

    const store = createMobileStore({ api: mobileApi, storage });
    await store.getState().bootstrap();

    const state = store.getState();
    expect(state.status).toBe('locked');
    expect(state.user?.email).toBe('test@example.com');
    expect(resolveAuthRedirectTarget(state.status, [])).toBe('/(auth)/unlock');
  });

  it('recovers gracefully to logged_out if SecureStore throws during bootstrap instead of hanging on splash', async () => {
    const storage = new MobileSecureStorage(new FailingSecureStore(), new StubLocalAuth());
    const store = createMobileStore({ api: mobileApi, storage });

    await expect(store.getState().bootstrap()).resolves.toBeUndefined();
    const state = store.getState();
    expect(state.status).toBe('logged_out');
    expect(state.settings).toEqual(DEFAULT_MOBILE_SETTINGS);
    expect(resolveAuthRedirectTarget(state.status, [])).toBe('/welcome');
  });

  it('falls back to logged_out if an unexpected error occurs inside bootstrap storage calls', async () => {
    const brokenStorage = {
      loadSettings: async () => {
        throw new Error('Unexpected storage failure');
      },
      getSession: async () => null,
      getBiometricAvailability: async () => ({ available: false, enrolled: false, types: [] }),
      hasWrappedBiometricKey: async () => false,
    } as unknown as MobileSecureStorage;

    const store = createMobileStore({ api: mobileApi, storage: brokenStorage });
    await expect(store.getState().bootstrap()).resolves.toBeUndefined();
    expect(store.getState().status).toBe('logged_out');
    expect(resolveAuthRedirectTarget(store.getState().status, [])).toBe('/welcome');
  });
});


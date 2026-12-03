import { create } from 'zustand';
import {
  MobileSettings,
  SecurityEventItem,
  SessionItem,
  UserProfile,
  VaultData,
  VaultItem,
} from '../types/vault';
import {
  base64ToBytes,
  bytesToBase64,
  computeChallengeResponse,
  decryptVault,
  deriveAuthenticationCredential,
  deriveEncryptionKeyBytes,
  encryptVault,
  generateSalt,
  scrubBytes,
} from '../lib/crypto/core';
import {
  createEmptyVaultData,
  itemsToVaultData,
  normalizeDecryptedVault,
  packRemoteVaultPayload,
  unpackRemoteVaultEnvelope,
  validateVaultItem,
  vaultDataToItems,
} from '../lib/vault/vaultData';
import {
  DEFAULT_MOBILE_SETTINGS,
  MobileSecureStorage,
} from '../lib/storage/secureVaultStorage';
import { ApiError, MobileApiClient, mobileApi } from '../services/api';
import { sendPrivacySafeSecurityAlert } from '../services/notifications';
import {
  BreachScanSummary,
  runVaultBreachScan,
} from '../lib/security/hibp';

export type AuthStatus =
  | 'booting'
  | 'logged_out'
  | 'requires_2fa'
  | 'locked'
  | 'unlocked';

export type SyncState = 'idle' | 'syncing' | 'synced' | 'offline_pending' | 'conflict' | 'error';

export interface MobileStoreDependencies {
  api: MobileApiClient;
  storage: MobileSecureStorage;
}

export interface MobileAppState {
  status: AuthStatus;
  user: UserProfile | null;
  token: string | null;
  authSalt: string | null;
  pending2FA: {
    email: string;
    twoFactorToken: string;
    pendingMek: Uint8Array;
  } | null;

  settings: MobileSettings;
  biometricAvailable: boolean;
  biometricWrappedReady: boolean;

  vaultVersion: number;
  vaultData: VaultData | null;
  items: VaultItem[];
  lastSyncedAt: string | null;
  syncState: SyncState;
  syncError: string | null;
  hasUnsyncedChanges: boolean;

  sessions: SessionItem[];
  securityEvents: SecurityEventItem[];
  breachSummary: BreachScanSummary | null;
  lastActivityAt: number;
  clipboardBanner: string | null;

  // Ephemeral non-persisted Master Encryption Key (zeroed on lock/logout)
  activeMek: Uint8Array | null;

  bootstrap: () => Promise<void>;
  refreshBiometricStatus: () => Promise<void>;
  updateSettings: (partial: Partial<MobileSettings>) => Promise<void>;
  touchActivity: () => void;
  setClipboardBanner: (msg: string | null) => void;

  register: (input: {
    name: string;
    email: string;
    masterPassword: string;
  }) => Promise<void>;
  login: (input: { email: string; masterPassword: string }) => Promise<'unlocked' | 'requires_2fa'>;
  verify2FA: (input: { code?: string; recoveryCode?: string }) => Promise<void>;
  unlockWithMasterPassword: (masterPassword: string) => Promise<void>;
  unlockWithBiometrics: () => Promise<void>;
  enableBiometrics: () => Promise<void>;
  disableBiometrics: () => Promise<void>;

  lockVault: (reason?: 'manual' | 'auto_lock') => Promise<void>;
  logout: () => Promise<void>;

  syncVault: () => Promise<void>;
  saveItem: (item: VaultItem) => Promise<void>;
  deleteItem: (id: string) => Promise<void>;
  importItems: (imported: VaultItem[]) => Promise<{ added: number; updated: number }>;
  resolveConflictUseRemote: () => Promise<void>;
  resolveConflictForceLocal: () => Promise<void>;

  changeMasterPassword: (input: {
    currentPassword: string;
    newPassword: string;
  }) => Promise<void>;

  fetchSessions: () => Promise<void>;
  revokeSession: (sessionId: string) => Promise<void>;
  revokeAllOtherSessions: () => Promise<void>;
  fetchSecurityEvents: () => Promise<void>;
  runBreachCheck: () => Promise<BreachScanSummary>;
}

function getErrMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  return 'Unexpected error';
}

export function createMobileStore(
  deps: MobileStoreDependencies = {
    api: mobileApi,
    storage: new MobileSecureStorage(),
  }
) {
  const { api, storage } = deps;

  return create<MobileAppState>((set, get) => {
    const scrubActiveMek = () => {
      const { activeMek, pending2FA } = get();
      if (activeMek) scrubBytes(activeMek);
      if (pending2FA?.pendingMek) scrubBytes(pending2FA.pendingMek);
    };

    const handleSessionExpired = async () => {
      scrubActiveMek();
      await storage.clearSession();
      set({
        status: 'logged_out',
        user: null,
        token: null,
        authSalt: null,
        pending2FA: null,
        activeMek: null,
        vaultData: null,
        items: [],
        vaultVersion: 1,
        sessions: [],
        securityEvents: [],
        biometricWrappedReady: false,
        syncError: 'Session expired. Please sign in again.',
      });
    };

    const fetchAndDecryptRemote = async (
      apiUrl: string,
      token: string,
      mek: Uint8Array
    ) => {
      const remote = await api.getVault(apiUrl, token);
      const envelope = unpackRemoteVaultEnvelope(remote.encryptedPayload);
      let vaultData: VaultData;
      if (!envelope) {
        vaultData = createEmptyVaultData();
      } else {
        const decrypted = decryptVault<unknown>(envelope, mek);
        vaultData = normalizeDecryptedVault(decrypted);
      }
      return {
        version: remote.version,
        vaultData,
        items: vaultDataToItems(vaultData),
      };
    };

    const pushVaultData = async (nextData: VaultData) => {
      const state = get();
      if (!state.token || !state.activeMek) {
        throw new Error('Vault must be unlocked before saving changes');
      }

      const nextItems = vaultDataToItems(nextData);
      set({
        vaultData: nextData,
        items: nextItems,
        syncState: 'syncing',
        syncError: null,
        hasUnsyncedChanges: true,
      });

      const envelope = encryptVault(nextData, state.activeMek);
      const payload = packRemoteVaultPayload(envelope);

      try {
        const updated = await api.updateVault(
          state.settings.apiUrl,
          state.token,
          state.vaultVersion,
          payload
        );
        set({
          vaultVersion: updated.version,
          lastSyncedAt: new Date().toISOString(),
          syncState: 'synced',
          syncError: null,
          hasUnsyncedChanges: false,
        });
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          await handleSessionExpired();
          throw err;
        }
        if (err instanceof ApiError && err.status === 409) {
          set({
            syncState: 'conflict',
            syncError: 'Remote vault changed on another device. Choose Remote or Local version.',
          });
          await sendPrivacySafeSecurityAlert(
            get().settings.notificationPrefs,
            'syncAlerts',
            'Vaultify Sync Conflict',
            'A vault update conflicted with another device. Open Vaultify to resolve.'
          );
          throw err;
        }
        set({
          syncState: 'offline_pending',
          syncError: getErrMessage(err),
        });
        await sendPrivacySafeSecurityAlert(
          get().settings.notificationPrefs,
          'syncAlerts',
          'Vaultify Sync Pending',
          'Your encrypted changes are saved in memory and waiting to sync.'
        );
      }
    };

    return {
      status: 'booting',
      user: null,
      token: null,
      authSalt: null,
      pending2FA: null,
      settings: { ...DEFAULT_MOBILE_SETTINGS },
      biometricAvailable: false,
      biometricWrappedReady: false,

      vaultVersion: 1,
      vaultData: null,
      items: [],
      lastSyncedAt: null,
      syncState: 'idle',
      syncError: null,
      hasUnsyncedChanges: false,

      sessions: [],
      securityEvents: [],
      breachSummary: null,
      lastActivityAt: Date.now(),
      clipboardBanner: null,
      activeMek: null,

      bootstrap: async () => {
        const [settings, session, bio, hasWrapped] = await Promise.all([
          storage.loadSettings(),
          storage.getSession(),
          storage.getBiometricAvailability(),
          storage.hasWrappedBiometricKey(),
        ]);

        if (!session) {
          set({
            status: 'logged_out',
            settings,
            biometricAvailable: bio.available,
            biometricWrappedReady: hasWrapped,
          });
          return;
        }

        set({
          status: 'locked',
          settings,
          token: session.token,
          authSalt: session.authSalt,
          user: session.user,
          biometricAvailable: bio.available,
          biometricWrappedReady: hasWrapped,
        });
      },

      refreshBiometricStatus: async () => {
        const [bio, hasWrapped] = await Promise.all([
          storage.getBiometricAvailability(),
          storage.hasWrappedBiometricKey(),
        ]);
        set({
          biometricAvailable: bio.available,
          biometricWrappedReady: hasWrapped,
        });
      },

      updateSettings: async (partial) => {
        const current = get().settings;
        const next: MobileSettings = {
          ...current,
          ...partial,
          notificationPrefs: {
            ...current.notificationPrefs,
            ...(partial.notificationPrefs || {}),
          },
        };
        await storage.saveSettings(next);
        set({ settings: next });

        const { token } = get();
        if (partial.notificationPrefs && token) {
          api.updateNotificationPreferences(next.apiUrl, token, next.notificationPrefs).catch(() => {});
        }
      },

      touchActivity: () => {
        set({ lastActivityAt: Date.now() });
      },

      setClipboardBanner: (msg) => {
        set({ clipboardBanner: msg });
      },

      register: async ({ name, email, masterPassword }) => {
        const apiUrl = get().settings.apiUrl;
        const normalizedEmail = email.trim().toLowerCase();
        const saltBytes = generateSalt(32);
        const saltB64 = bytesToBase64(saltBytes);

        const [{ authProofHashHex }, mek] = await Promise.all([
          deriveAuthenticationCredential(masterPassword, saltBytes),
          deriveEncryptionKeyBytes(masterPassword, saltBytes),
        ]);

        try {
          await api.register(apiUrl, {
            name: name.trim(),
            email: normalizedEmail,
            authSalt: saltB64,
            authVerifier: authProofHashHex,
          });

          const ch = await api.requestChallenge(apiUrl, normalizedEmail);
          const clientResponse = computeChallengeResponse(authProofHashHex, ch.challenge);
          const loginRes = await api.login(apiUrl, {
            email: normalizedEmail,
            challenge: ch.challenge,
            clientResponse,
          });

          if (!loginRes.token || !loginRes.user) {
            throw new Error('Registration succeeded, please sign in on the Login screen.');
          }

          const emptyVault = createEmptyVaultData();
          const envelope = encryptVault(emptyVault, mek);
          const payload = packRemoteVaultPayload(envelope);
          const updatedVault = await api.updateVault(apiUrl, loginRes.token, 1, payload).catch(() => ({
            version: 1,
          }));

          await storage.saveSession(loginRes.token, saltB64, loginRes.user);

          set({
            status: 'unlocked',
            user: loginRes.user,
            token: loginRes.token,
            authSalt: saltB64,
            activeMek: mek,
            vaultVersion: updatedVault.version || 1,
            vaultData: emptyVault,
            items: [],
            lastSyncedAt: new Date().toISOString(),
            syncState: 'synced',
            syncError: null,
            lastActivityAt: Date.now(),
          });
        } catch (err) {
          scrubBytes(mek);
          throw err;
        }
      },

      login: async ({ email, masterPassword }) => {
        const apiUrl = get().settings.apiUrl;
        const normalizedEmail = email.trim().toLowerCase();
        const ch = await api.requestChallenge(apiUrl, normalizedEmail);
        const saltB64 = ch.authSalt || ch.salt || '';
        if (!saltB64) {
          throw new Error('Missing authentication salt from server challenge');
        }
        const saltBytes = base64ToBytes(saltB64);

        const [{ authProofHashHex }, mek] = await Promise.all([
          deriveAuthenticationCredential(masterPassword, saltBytes),
          deriveEncryptionKeyBytes(masterPassword, saltBytes),
        ]);

        let transferredMek = false;
        try {
          const clientResponse = computeChallengeResponse(authProofHashHex, ch.challenge);
          let res;
          try {
            res = await api.login(apiUrl, {
              email: normalizedEmail,
              challenge: ch.challenge,
              clientResponse,
            });
          } catch (loginErr) {
            if (loginErr instanceof ApiError) {
              const det: any = loginErr.details;
              const twoFactorToken =
                det?.error?.details?.twoFactorToken ||
                det?.details?.twoFactorToken ||
                det?.twoFactorToken;
              if (twoFactorToken) {
                transferredMek = true;
                set({
                  status: 'requires_2fa',
                  authSalt: saltB64,
                  pending2FA: {
                    email: normalizedEmail,
                    twoFactorToken,
                    pendingMek: mek,
                  },
                });
                return 'requires_2fa';
              }
            }
            throw loginErr;
          }

          if (res.requires2FA && res.twoFactorToken) {
            transferredMek = true;
            set({
              status: 'requires_2fa',
              authSalt: saltB64,
              pending2FA: {
                email: normalizedEmail,
                twoFactorToken: res.twoFactorToken,
                pendingMek: mek,
              },
            });
            return 'requires_2fa';
          }

          if (!res.token || !res.user) {
            throw new Error('Missing mobile session token from server');
          }

          const remote = await fetchAndDecryptRemote(apiUrl, res.token, mek);
          await storage.saveSession(res.token, saltB64, res.user);
          transferredMek = true;

          set({
            status: 'unlocked',
            user: res.user,
            token: res.token,
            authSalt: saltB64,
            pending2FA: null,
            activeMek: mek,
            vaultVersion: remote.version,
            vaultData: remote.vaultData,
            items: remote.items,
            lastSyncedAt: new Date().toISOString(),
            syncState: 'synced',
            syncError: null,
            hasUnsyncedChanges: false,
            lastActivityAt: Date.now(),
          });

          await sendPrivacySafeSecurityAlert(
            get().settings.notificationPrefs,
            'newLogin',
            'Vaultify Sign-In',
            'Your account signed in on this mobile device.'
          );

          return 'unlocked';
        } catch (err) {
          if (!transferredMek) scrubBytes(mek);
          throw err;
        }
      },

      verify2FA: async ({ code, recoveryCode }) => {
        const { pending2FA, authSalt, settings } = get();
        if (!pending2FA || !authSalt) {
          throw new Error('No pending 2FA challenge');
        }

        const res = recoveryCode
          ? await api.verifyRecoveryCode(settings.apiUrl, {
              twoFactorToken: pending2FA.twoFactorToken,
              recoveryCode,
            })
          : await api.verify2FA(settings.apiUrl, {
              twoFactorToken: pending2FA.twoFactorToken,
              code: code || '',
            });

        if (!res.token || !res.user) {
          throw new Error('2FA verification did not return a session token');
        }

        const remote = await fetchAndDecryptRemote(
          settings.apiUrl,
          res.token,
          pending2FA.pendingMek
        );
        await storage.saveSession(res.token, authSalt, res.user);

        set({
          status: 'unlocked',
          user: res.user,
          token: res.token,
          pending2FA: null,
          activeMek: pending2FA.pendingMek,
          vaultVersion: remote.version,
          vaultData: remote.vaultData,
          items: remote.items,
          lastSyncedAt: new Date().toISOString(),
          syncState: 'synced',
          syncError: null,
          hasUnsyncedChanges: false,
          lastActivityAt: Date.now(),
        });
      },

      unlockWithMasterPassword: async (masterPassword) => {
        const { token, authSalt, settings } = get();
        if (!token || !authSalt) {
          throw new Error('No active session. Please sign in.');
        }

        const mek = await deriveEncryptionKeyBytes(masterPassword, base64ToBytes(authSalt));
        try {
          const remote = await fetchAndDecryptRemote(settings.apiUrl, token, mek);
          set({
            status: 'unlocked',
            activeMek: mek,
            vaultVersion: remote.version,
            vaultData: remote.vaultData,
            items: remote.items,
            lastSyncedAt: new Date().toISOString(),
            syncState: 'synced',
            syncError: null,
            lastActivityAt: Date.now(),
          });
        } catch (err) {
          scrubBytes(mek);
          if (err instanceof ApiError && err.status === 401) {
            await handleSessionExpired();
          }
          throw err;
        }
      },

      unlockWithBiometrics: async () => {
        const { token, user, settings } = get();
        if (!token || !user) {
          throw new Error('Sign in with your Master Password before biometric unlock.');
        }

        const mek = await storage.unlockWithBiometrics(user.id);
        try {
          const remote = await fetchAndDecryptRemote(settings.apiUrl, token, mek);
          set({
            status: 'unlocked',
            activeMek: mek,
            vaultVersion: remote.version,
            vaultData: remote.vaultData,
            items: remote.items,
            lastSyncedAt: new Date().toISOString(),
            syncState: 'synced',
            syncError: null,
            lastActivityAt: Date.now(),
          });
        } catch (err) {
          scrubBytes(mek);
          if (err instanceof ApiError && err.status === 401) {
            await handleSessionExpired();
          }
          throw err;
        }
      },

      enableBiometrics: async () => {
        const { status, user, activeMek } = get();
        if (status !== 'unlocked' || !user || !activeMek) {
          throw new Error('Unlock your vault first to enable biometrics');
        }
        await storage.enableBiometricUnlock(user.id, activeMek);
        await get().updateSettings({ biometricEnabled: true });
        await get().refreshBiometricStatus();
      },

      disableBiometrics: async () => {
        await storage.disableBiometricUnlock();
        await get().updateSettings({ biometricEnabled: false });
        await get().refreshBiometricStatus();
      },

      lockVault: async (reason = 'manual') => {
        const { token, settings, status } = get();
        if (status !== 'unlocked') return;

        scrubActiveMek();
        set({
          status: 'locked',
          activeMek: null,
          vaultData: null,
          items: [],
          breachSummary: null,
          clipboardBanner: null,
        });

        if (token) {
          api.recordVaultLocked(settings.apiUrl, token, reason).catch(() => {});
        }
      },

      logout: async () => {
        const { token, settings } = get();
        if (token) {
          await api.logout(settings.apiUrl, token).catch(() => {});
        }
        scrubActiveMek();
        await storage.clearSession();
        set({
          status: 'logged_out',
          user: null,
          token: null,
          authSalt: null,
          pending2FA: null,
          activeMek: null,
          vaultData: null,
          items: [],
          vaultVersion: 1,
          sessions: [],
          securityEvents: [],
          breachSummary: null,
          biometricWrappedReady: false,
          hasUnsyncedChanges: false,
          syncState: 'idle',
          syncError: null,
          clipboardBanner: null,
        });
      },

      syncVault: async () => {
        const { token, activeMek, settings, hasUnsyncedChanges, vaultData } = get();
        if (!token || !activeMek) return;

        if (hasUnsyncedChanges && vaultData) {
          await pushVaultData(vaultData);
          return;
        }

        set({ syncState: 'syncing', syncError: null });
        try {
          const remote = await fetchAndDecryptRemote(settings.apiUrl, token, activeMek);
          set({
            vaultVersion: remote.version,
            vaultData: remote.vaultData,
            items: remote.items,
            lastSyncedAt: new Date().toISOString(),
            syncState: 'synced',
            syncError: null,
          });
        } catch (err) {
          if (err instanceof ApiError && err.status === 401) {
            await handleSessionExpired();
            return;
          }
          set({
            syncState: 'error',
            syncError: getErrMessage(err),
          });
        }
      },

      saveItem: async (rawItem) => {
        const { vaultData, items } = get();
        const validated = validateVaultItem({
          ...rawItem,
          updatedAt: new Date().toISOString(),
        });
        const exists = items.some((i) => i.id === validated.id);
        const nextItems = exists
          ? items.map((i) => (i.id === validated.id ? validated : i))
          : [validated, ...items];
        const nextData = itemsToVaultData(nextItems, vaultData?.metadata);
        await pushVaultData(nextData);
      },

      deleteItem: async (id) => {
        const { vaultData, items } = get();
        const nextItems = items.filter((i) => i.id !== id);
        const nextData = itemsToVaultData(nextItems, vaultData?.metadata);
        await pushVaultData(nextData);
      },

      importItems: async (imported) => {
        const { vaultData, items } = get();
        const map = new Map(items.map((item) => [item.id, item]));
        let added = 0;
        let updated = 0;
        for (const raw of imported) {
          const clean = validateVaultItem(raw);
          if (map.has(clean.id)) {
            updated += 1;
          } else {
            added += 1;
          }
          map.set(clean.id, clean);
        }
        const nextData = itemsToVaultData(Array.from(map.values()), vaultData?.metadata);
        await pushVaultData(nextData);
        return { added, updated };
      },

      resolveConflictUseRemote: async () => {
        const { token, activeMek, settings } = get();
        if (!token || !activeMek) return;
        set({ syncState: 'syncing', syncError: null });
        const remote = await fetchAndDecryptRemote(settings.apiUrl, token, activeMek);
        set({
          vaultVersion: remote.version,
          vaultData: remote.vaultData,
          items: remote.items,
          lastSyncedAt: new Date().toISOString(),
          syncState: 'synced',
          syncError: null,
          hasUnsyncedChanges: false,
        });
      },

      resolveConflictForceLocal: async () => {
        const { token, activeMek, settings, vaultData } = get();
        if (!token || !activeMek || !vaultData) return;
        const remote = await api.getVault(settings.apiUrl, token);
        set({ vaultVersion: remote.version });
        await pushVaultData(vaultData);
      },

      changeMasterPassword: async ({ currentPassword, newPassword }) => {
        const { user, token, settings, vaultData, vaultVersion, items } = get();
        if (!user || !token) {
          throw new Error('You must be signed in to change your Master Password');
        }

        const ch = await api.requestChallenge(settings.apiUrl, user.email);
        const currentSaltB64 = ch.authSalt || ch.salt || get().authSalt || '';
        const currentAuth = await deriveAuthenticationCredential(
          currentPassword,
          base64ToBytes(currentSaltB64)
        );
        const currentClientResponse = computeChallengeResponse(
          currentAuth.authProofHashHex,
          ch.challenge
        );

        const newSaltBytes = generateSalt(32);
        const newSaltB64 = bytesToBase64(newSaltBytes);
        const [newAuth, newMek] = await Promise.all([
          deriveAuthenticationCredential(newPassword, newSaltBytes),
          deriveEncryptionKeyBytes(newPassword, newSaltBytes),
        ]);

        try {
          const snapshot = vaultData || itemsToVaultData(items);
          const reEncrypted = encryptVault(snapshot, newMek);
          const res = await api.changeMasterPassword(settings.apiUrl, token, {
            challenge: ch.challenge,
            currentClientResponse,
            newAuthSalt: newSaltB64,
            newAuthVerifier: newAuth.authProofHashHex,
            expectedVaultVersion: vaultVersion,
            newEncryptedVault: packRemoteVaultPayload(reEncrypted),
          });

          const oldMek = get().activeMek;
          if (oldMek) scrubBytes(oldMek);

          await storage.saveSession(token, newSaltB64, user);

          if (settings.biometricEnabled && (await storage.hasWrappedBiometricKey())) {
            await storage.enableBiometricUnlock(user.id, newMek).catch(async () => {
              await storage.disableBiometricUnlock();
              await get().updateSettings({ biometricEnabled: false });
            });
          }

          set({
            authSalt: newSaltB64,
            activeMek: newMek,
            vaultVersion: res.vaultVersion,
            lastSyncedAt: res.updatedAt,
            syncState: 'synced',
            syncError: null,
          });

          await sendPrivacySafeSecurityAlert(
            get().settings.notificationPrefs,
            'securityChanges',
            'Master Password Changed',
            'Your vault key was rotated and other active sessions were revoked.'
          );
        } catch (err) {
          scrubBytes(newMek);
          throw err;
        }
      },

      fetchSessions: async () => {
        const { token, settings } = get();
        if (!token) return;
        const sessions = await api.getSessions(settings.apiUrl, token);
        set({ sessions });
      },

      revokeSession: async (sessionId) => {
        const { token, settings } = get();
        if (!token) return;
        await api.revokeSession(settings.apiUrl, token, sessionId);
        await get().fetchSessions();
      },

      revokeAllOtherSessions: async () => {
        const { token, settings } = get();
        if (!token) return;
        await api.revokeAllOtherSessions(settings.apiUrl, token);
        await get().fetchSessions();
      },

      fetchSecurityEvents: async () => {
        const { token, settings } = get();
        if (!token) return;
        const events = await api.getSecurityEvents(settings.apiUrl, token);
        set({ securityEvents: events });
      },

      runBreachCheck: async () => {
        const logins = get()
          .items.filter((i) => i.type === 'login')
          .map((i) => ({ id: i.id, title: i.title, password: i.password }));
        const summary = await runVaultBreachScan(logins);
        set({ breachSummary: summary });
        return summary;
      },
    };
  });
}

export const useAppStore = createMobileStore();


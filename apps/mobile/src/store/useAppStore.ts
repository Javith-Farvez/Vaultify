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
  CRYPTO_CONSTANTS,
  decryptVault,
  deriveAuthenticationCredential,
  deriveEncryptionKeyBytes,
  encryptVault,
  generateSalt,
  getActivePbkdf2Engine,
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
import { getOriginForDisplay, validateApiBaseUrl } from '../lib/network/apiUrl';
import { logAuthStage, logRegistrationStage, logRestoreStage } from '../lib/diagnostics/devLogger';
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

export type SyncState =
  | 'idle'
  | 'syncing'
  | 'synced'
  | 'offline_pending'
  | 'server_error'
  | 'conflict'
  | 'error';

export type SyncFailureKind = 'none' | 'offline' | 'server' | 'conflict' | 'config';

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
  syncFailureKind: SyncFailureKind;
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
  clearSessionNotice: () => void;

  register: (input: {
    name: string;
    email: string;
    masterPassword: string;
    onProgress?: (stage: string) => void;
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
  restoreBackup: (input: {
    items: VaultItem[];
    mode?: 'merge' | 'replace';
  }) => Promise<{ added: number; updated: number; total: number; synced: boolean }>;
  resolveConflictUseRemote: () => Promise<void>;
  resolveConflictForceLocal: () => Promise<void>;

  changeMasterPassword: (input: {
    currentPassword: string;
    newPassword: string;
  }) => Promise<void>;

  setupTwoFactor: () => Promise<{
    secret: string;
    otpAuthUrl: string;
    qrCodeDataUrl?: string;
    recoveryCodes: string[];
  }>;
  enableTwoFactor: (code: string) => Promise<void>;
  disableTwoFactor: (input: { code?: string; masterPassword?: string }) => Promise<void>;
  regenerateTwoFactorRecoveryCodes: (input: {
    code?: string;
    masterPassword?: string;
  }) => Promise<string[]>;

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

function classifySyncFailure(err: unknown): {
  syncState: SyncState;
  syncFailureKind: SyncFailureKind;
  message: string;
} {
  if (err instanceof ApiError) {
    if (err.status === 409) {
      return {
        syncState: 'conflict',
        syncFailureKind: 'conflict',
        message: 'Remote vault changed on another device. Choose Remote or Local version.',
      };
    }
    if (
      err.code === 'INVALID_API_URL' ||
      err.code === 'CLEARTEXT_BLOCKED' ||
      err.code === 'TLS_ERROR'
    ) {
      return {
        syncState: 'server_error',
        syncFailureKind: 'config',
        message: err.message,
      };
    }
    if (
      err.status === 0 ||
      err.code === 'NETWORK_ERROR' ||
      err.code === 'REQUEST_TIMEOUT' ||
      err.code === 'DNS_ERROR'
    ) {
      return {
        syncState: 'offline_pending',
        syncFailureKind: 'offline',
        message: err.message,
      };
    }
    if (err.status >= 500 || err.code === 'DATABASE_UNAVAILABLE') {
      const dbDown =
        err.code === 'DATABASE_UNAVAILABLE' ||
        err.message.toLowerCase().includes('database') ||
        err.message.includes('5432');
      return {
        syncState: 'server_error',
        syncFailureKind: 'server',
        message: dbDown
          ? 'Backend reached, but PostgreSQL database is unavailable. Your local encrypted vault is safe; start PostgreSQL and tap Retry Sync.'
          : err.message,
      };
    }
    return {
      syncState: 'error',
      syncFailureKind: 'server',
      message: err.message,
    };
  }
  return {
    syncState: 'offline_pending',
    syncFailureKind: 'offline',
    message: getErrMessage(err),
  };
}

export function createMobileStore(
  deps: MobileStoreDependencies = {
    api: mobileApi,
    storage: new MobileSecureStorage(),
  }
) {
  const { api, storage } = deps;
  let registrationInFlight = false;
  let loginInFlight = false;
  let unlockInFlight = false;
  let syncQueueTail: Promise<unknown> = Promise.resolve();

  const enqueueSyncOperation = <T,>(task: () => Promise<T>): Promise<T> => {
    const run = syncQueueTail.then(task, task);
    syncQueueTail = run.catch(() => {});
    return run;
  };

  return create<MobileAppState>((set, get) => {
    const buildTwoFactorReauthPayload = async (input: {
      code?: string;
      masterPassword?: string;
    }): Promise<{ code?: string; challenge?: string; clientResponse?: string }> => {
      const { user, authSalt, settings } = get();
      if (!user || !authSalt) {
        throw new Error('Sign in before managing Two-Factor Authentication.');
      }
      const trimmedCode = input.code?.trim();
      if (trimmedCode) {
        return { code: trimmedCode };
      }
      if (!input.masterPassword) {
        throw new Error(
          'Enter a 6-digit verification code, recovery code, or your Master Password.'
        );
      }
      const ch = await api.requestChallenge(settings.apiUrl, user.email);
      const saltB64 = ch.authSalt || ch.salt || authSalt;
      const saltBytes = base64ToBytes(saltB64);
      try {
        const auth = await deriveAuthenticationCredential(input.masterPassword, saltBytes);
        const clientResponse = computeChallengeResponse(auth.authProofHashHex, ch.challenge);
        return { challenge: ch.challenge, clientResponse };
      } finally {
        scrubBytes(saltBytes);
      }
    };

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
        let decrypted: unknown;
        try {
          decrypted = decryptVault<unknown>(envelope, mek);
        } catch {
          throw new Error(
            'Decryption failed: wrong Master Password or tampered encrypted vault payload'
          );
        }
        vaultData = normalizeDecryptedVault(decrypted);
      }
      return {
        version: remote.version,
        vaultData,
        items: vaultDataToItems(vaultData),
      };
    };

    const persistLocalSnapshot = async (
      userId: string,
      mek: Uint8Array,
      version: number,
      vaultData: VaultData,
      hasUnsyncedChanges: boolean
    ) => {
      await storage.saveEncryptedVaultSnapshot(userId, mek, {
        version,
        vaultData,
        hasUnsyncedChanges,
        updatedAt: new Date().toISOString(),
      });
    };

    const canonicalItemsDigest = (data: VaultData): string => {
      const items = vaultDataToItems(data).map(({ updatedAt: _u, ...rest }) => rest);
      return JSON.stringify(items);
    };

    const resolveVaultOnUnlock = async (
      apiUrl: string,
      token: string,
      userId: string,
      mek: Uint8Array
    ) => {
      const localInspect = await storage.inspectEncryptedVaultSnapshot(userId, mek);
      const local = localInspect.snapshot;
      try {
        const remote = await fetchAndDecryptRemote(apiUrl, token, mek);
        if (local && (local.hasUnsyncedChanges || local.version > remote.version)) {
          // If server version moved ahead while local also had unsynced flag, check if data already matches
          if (remote.version > local.version) {
            if (canonicalItemsDigest(local.vaultData) === canonicalItemsDigest(remote.vaultData)) {
              await persistLocalSnapshot(userId, mek, remote.version, remote.vaultData, false).catch(() => {});
              return {
                version: remote.version,
                vaultData: remote.vaultData,
                items: remote.items,
                syncState: 'synced' as const,
                syncFailureKind: 'none' as const,
                syncError: null as string | null,
                hasUnsyncedChanges: false,
              };
            }
            return {
              version: remote.version,
              vaultData: local.vaultData,
              items: vaultDataToItems(local.vaultData),
              syncState: 'conflict' as const,
              syncFailureKind: 'conflict' as const,
              syncError: 'Remote vault changed on another device while local changes were pending. Choose Remote or Local version.' as string | null,
              hasUnsyncedChanges: true,
            };
          }
          return {
            version: remote.version,
            vaultData: local.vaultData,
            items: vaultDataToItems(local.vaultData),
            syncState: 'offline_pending' as const,
            syncFailureKind: 'offline' as const,
            syncError: null as string | null,
            hasUnsyncedChanges: true,
          };
        }
        await persistLocalSnapshot(userId, mek, remote.version, remote.vaultData, false).catch(() => {});
        return {
          version: remote.version,
          vaultData: remote.vaultData,
          items: remote.items,
          syncState: 'synced' as const,
          syncFailureKind: 'none' as const,
          syncError: null as string | null,
          hasUnsyncedChanges: false,
        };
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          throw err;
        }
        if (local) {
          const classified = classifySyncFailure(err);
          return {
            version: local.version,
            vaultData: local.vaultData,
            items: vaultDataToItems(local.vaultData),
            syncState: local.hasUnsyncedChanges ? classified.syncState : ('synced' as const),
            syncFailureKind: local.hasUnsyncedChanges ? classified.syncFailureKind : ('none' as const),
            syncError: local.hasUnsyncedChanges ? classified.message : (null as string | null),
            hasUnsyncedChanges: local.hasUnsyncedChanges,
          };
        }
        if (localInspect.decryptionFailed) {
          throw new Error('Decryption failed: wrong Master Password or tampered local vault snapshot');
        }
        throw err;
      }
    };

    const pushVaultData = async (nextData: VaultData, options: { strictLocalWrite?: boolean } = {}) => {
      const snapshotState = get();
      if (!snapshotState.token || !snapshotState.activeMek) {
        throw new Error('Vault must be unlocked before saving changes');
      }

      const prevSnapshot = {
        vaultData: snapshotState.vaultData,
        items: snapshotState.items,
        vaultVersion: snapshotState.vaultVersion,
        syncState: snapshotState.syncState,
        syncFailureKind: snapshotState.syncFailureKind,
        syncError: snapshotState.syncError,
        hasUnsyncedChanges: snapshotState.hasUnsyncedChanges,
        lastSyncedAt: snapshotState.lastSyncedAt,
      };

      const nextItems = vaultDataToItems(nextData);
      if (snapshotState.user) {
        try {
          await persistLocalSnapshot(
            snapshotState.user.id,
            snapshotState.activeMek,
            snapshotState.vaultVersion,
            nextData,
            true
          );
        } catch (localErr) {
          if (options.strictLocalWrite) {
            throw new Error(
              localErr instanceof Error
                ? `Storage permission or access failure: ${localErr.message}`
                : 'Storage permission or access failure while saving encrypted vault'
            );
          }
        }
      }

      set({
        vaultData: nextData,
        items: nextItems,
        syncState: 'syncing',
        syncFailureKind: 'none',
        syncError: null,
        hasUnsyncedChanges: true,
      });

      const envelope = encryptVault(nextData, snapshotState.activeMek);
      const payload = packRemoteVaultPayload(envelope);

      try {
        const updated = await api.updateVault(
          snapshotState.settings.apiUrl,
          snapshotState.token,
          snapshotState.vaultVersion,
          payload
        );
        if (snapshotState.user && get().activeMek) {
          await persistLocalSnapshot(
            snapshotState.user.id,
            get().activeMek!,
            updated.version,
            nextData,
            false
          ).catch(() => {});
        }
        set({
          vaultVersion: updated.version,
          lastSyncedAt: new Date().toISOString(),
          syncState: 'synced',
          syncFailureKind: 'none',
          syncError: null,
          hasUnsyncedChanges: false,
        });
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          await handleSessionExpired();
          throw err;
        }
        const classified = classifySyncFailure(err);
        if (classified.syncFailureKind === 'conflict') {
          set({
            syncState: 'conflict',
            syncFailureKind: 'conflict',
            syncError: classified.message,
            hasUnsyncedChanges: true,
          });
          await sendPrivacySafeSecurityAlert(
            get().settings.notificationPrefs,
            'syncAlerts',
            'Vaultify Sync Conflict',
            'A vault update conflicted with another device. Open Vaultify to resolve.'
          );
          throw err;
        }
        if (options.strictLocalWrite && !snapshotState.user) {
          set(prevSnapshot);
          throw err;
        }
        set({
          syncState: classified.syncState,
          syncFailureKind: classified.syncFailureKind,
          syncError: classified.message,
          hasUnsyncedChanges: true,
        });
        await sendPrivacySafeSecurityAlert(
          get().settings.notificationPrefs,
          'syncAlerts',
          classified.syncFailureKind === 'offline'
            ? 'Vaultify Offline Sync Pending'
            : 'Vaultify Server Sync Deferred',
          'Your encrypted changes are saved locally and waiting to sync.'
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
      syncFailureKind: 'none',
      syncError: null,
      hasUnsyncedChanges: false,

      sessions: [],
      securityEvents: [],
      breachSummary: null,
      lastActivityAt: Date.now(),
      clipboardBanner: null,
      activeMek: null,

      bootstrap: async () => {
        try {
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
        } catch {
          set({
            status: 'logged_out',
            settings: { ...DEFAULT_MOBILE_SETTINGS },
            biometricAvailable: false,
            biometricWrappedReady: false,
          });
        }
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
        const nextApiUrl =
          partial.apiUrl !== undefined
            ? partial.apiUrl.trim()
              ? validateApiBaseUrl(partial.apiUrl)
              : ''
            : current.apiUrl;
        const next: MobileSettings = {
          ...current,
          ...partial,
          apiUrl: nextApiUrl,
          notificationPrefs: {
            ...current.notificationPrefs,
            ...(partial.notificationPrefs || {}),
          },
        };
        await storage.saveSettings(next);
        set({ settings: next });

        const { token } = get();
        if (partial.notificationPrefs && token && next.apiUrl) {
          api.updateNotificationPreferences(next.apiUrl, token, next.notificationPrefs).catch(() => {});
        }
      },

      touchActivity: () => {
        set({ lastActivityAt: Date.now() });
      },

      setClipboardBanner: (msg) => {
        set({ clipboardBanner: msg });
      },

      clearSessionNotice: () => {
        set({ syncError: null });
      },

      register: async ({ name, email, masterPassword, onProgress }) => {
        if (registrationInFlight) {
          logRegistrationStage('store.register.duplicate_rejected');
          throw new Error('Registration is already in progress. Please wait.');
        }

        logRegistrationStage('store.register.start');
        const apiUrl = validateApiBaseUrl(get().settings.apiUrl);
        logRegistrationStage('store.register.url_validated', {
          origin: getOriginForDisplay(apiUrl),
        });

        const trimmedName = name.trim();
        const normalizedEmail = email.trim().toLowerCase();
        if (trimmedName.length < 2) {
          throw new Error('Full Name must be at least 2 characters');
        }
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
          throw new Error('Enter a valid email address');
        }
        if (!masterPassword || masterPassword.length < 12) {
          throw new Error('Master Password must be at least 12 characters');
        }

        registrationInFlight = true;
        let saltBytes: Uint8Array | null = null;
        let mek: Uint8Array | null = null;

        try {
          saltBytes = generateSalt(32);
          const saltB64 = bytesToBase64(saltBytes);
          logRegistrationStage('store.register.salt_generated', { byteLength: saltBytes.byteLength });

          onProgress?.('Deriving local zero-knowledge keys (PBKDF2 600,000 iterations)...');
          const kdfStart = Date.now();
          logRegistrationStage('store.register.kdf_started', { iterations: 600000 });
          const [authCred, derivedMek] = await Promise.all([
            deriveAuthenticationCredential(masterPassword, saltBytes),
            deriveEncryptionKeyBytes(masterPassword, saltBytes),
          ]);
          mek = derivedMek;
          logRegistrationStage('store.register.kdf_completed', {
            durationMs: Date.now() - kdfStart,
          });

          onProgress?.('Creating account on Vaultify server...');
          logRegistrationStage('store.register.api_register_send');
          await api.register(apiUrl, {
            name: trimmedName,
            email: normalizedEmail,
            authSalt: saltB64,
            authVerifier: authCred.authProofHashHex,
          });
          logRegistrationStage('store.register.api_register_ok');

          onProgress?.('Verifying challenge & initializing encrypted vault...');
          const ch = await api.requestChallenge(apiUrl, normalizedEmail);
          logRegistrationStage('store.register.challenge_ok');
          const clientResponse = computeChallengeResponse(authCred.authProofHashHex, ch.challenge);
          const loginRes = await api.login(apiUrl, {
            email: normalizedEmail,
            challenge: ch.challenge,
            clientResponse,
          });
          logRegistrationStage('store.register.login_ok', {
            hasToken: Boolean(loginRes.token),
            hasUser: Boolean(loginRes.user),
          });

          if (!loginRes.token || !loginRes.user) {
            throw new Error('Registration succeeded, please sign in on the Login screen.');
          }

          const emptyVault = createEmptyVaultData();
          const envelope = encryptVault(emptyVault, mek);
          const payload = packRemoteVaultPayload(envelope);
          let syncedInitialVault = true;
          const updatedVault = await api
            .updateVault(apiUrl, loginRes.token, 1, payload)
            .catch((vaultErr) => {
              if (vaultErr instanceof ApiError && vaultErr.status === 401) {
                throw vaultErr;
              }
              syncedInitialVault = false;
              return { version: 1 };
            });
          logRegistrationStage('store.register.vault_sync', {
            synced: syncedInitialVault,
            version: updatedVault.version || 1,
          });

          await storage.saveSession(loginRes.token, saltB64, loginRes.user);
          await persistLocalSnapshot(
            loginRes.user.id,
            mek,
            updatedVault.version || 1,
            emptyVault,
            !syncedInitialVault
          ).catch(() => {});
          logRegistrationStage('store.register.session_saved');

          set({
            status: 'unlocked',
            user: loginRes.user,
            token: loginRes.token,
            authSalt: saltB64,
            activeMek: mek,
            vaultVersion: updatedVault.version || 1,
            vaultData: emptyVault,
            items: [],
            lastSyncedAt: syncedInitialVault ? new Date().toISOString() : null,
            syncState: syncedInitialVault ? 'synced' : 'offline_pending',
            hasUnsyncedChanges: !syncedInitialVault,
            syncError: null,
            lastActivityAt: Date.now(),
          });
          mek = null;
          logRegistrationStage('store.register.complete');
        } catch (err) {
          logRegistrationStage('store.register.error', {
            message: err instanceof Error ? err.message : 'Unexpected registration error',
          });
          scrubBytes(mek);
          throw err;
        } finally {
          scrubBytes(saltBytes);
          registrationInFlight = false;
          logRegistrationStage('store.register.finally');
        }
      },

      login: async ({ email, masterPassword }) => {
        if (loginInFlight) {
          throw new Error('Sign-in is already in progress. Please wait.');
        }
        const apiUrl = validateApiBaseUrl(get().settings.apiUrl);
        const normalizedEmail = email.trim().toLowerCase();
        if (!masterPassword) {
          throw new Error('Master password is required');
        }
        loginInFlight = true;
        set({ syncError: null });
        logAuthStage('login.start', {
          origin: getOriginForDisplay(apiUrl),
          hasEmail: Boolean(normalizedEmail),
        });
        let saltBytes: Uint8Array | null = null;
        let mek: Uint8Array | null = null;
        let transferredMek = false;
        try {
          const ch = await api.requestChallenge(apiUrl, normalizedEmail);
          const saltB64 = ch.authSalt || ch.salt || '';
          if (!saltB64) {
            throw new Error('Missing authentication salt from server challenge');
          }
          saltBytes = base64ToBytes(saltB64);
          logAuthStage('login.challenge_received', {
            saltCharLength: saltB64.length,
            saltByteLength: saltBytes.byteLength,
            challengeLength: ch.challenge.length,
            twoFactorRequired: Boolean(ch.twoFactorRequired),
          });

          const kdfEngine = getActivePbkdf2Engine();
          const kdfStart = Date.now();
          logAuthStage('login.kdf_started', {
            iterations: CRYPTO_CONSTANTS.DEFAULT_PBKDF2_ITERATIONS,
            kdfEngine,
          });
          const [{ authProofHashHex }, derivedMek] = await Promise.all([
            deriveAuthenticationCredential(masterPassword, saltBytes),
            deriveEncryptionKeyBytes(masterPassword, saltBytes),
          ]);
          mek = derivedMek;
          logAuthStage('login.kdf_completed', {
            durationMs: Date.now() - kdfStart,
            kdfEngine,
            authProofHexLength: authProofHashHex.length,
            mekByteLength: mek.byteLength,
          });

          const clientResponse = computeChallengeResponse(authProofHashHex, ch.challenge);
          logAuthStage('login.verify_send', {
            clientResponseHexLength: clientResponse.length,
          });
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
                logAuthStage('login.requires_2fa');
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
              logAuthStage('login.rejected', {
                status: loginErr.status,
                code: loginErr.code,
                message: loginErr.message,
              });
            }
            throw loginErr;
          }

          if (res.requires2FA && res.twoFactorToken) {
            logAuthStage('login.requires_2fa');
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

          const resolved = await resolveVaultOnUnlock(apiUrl, res.token, res.user.id, mek);
          await storage.saveSession(res.token, saltB64, res.user);
          transferredMek = true;
          logAuthStage('login.complete', {
            vaultVersion: resolved.version,
            itemCount: resolved.items.length,
          });

          set({
            status: 'unlocked',
            user: res.user,
            token: res.token,
            authSalt: saltB64,
            pending2FA: null,
            activeMek: mek,
            vaultVersion: resolved.version,
            vaultData: resolved.vaultData,
            items: resolved.items,
            lastSyncedAt: resolved.syncState === 'synced' ? new Date().toISOString() : get().lastSyncedAt,
            syncState: resolved.syncState,
            syncFailureKind: resolved.syncFailureKind,
            syncError: resolved.syncError,
            hasUnsyncedChanges: resolved.hasUnsyncedChanges,
            lastActivityAt: Date.now(),
          });

          if (resolved.hasUnsyncedChanges && resolved.syncState !== 'conflict') {
            Promise.resolve()
              .then(() => get().syncVault())
              .catch(() => {});
          }

          await sendPrivacySafeSecurityAlert(
            get().settings.notificationPrefs,
            'newLogin',
            'Vaultify Sign-In',
            'Your account signed in on this mobile device.'
          );

          return 'unlocked';
        } catch (err) {
          if (!transferredMek) scrubBytes(mek);
          logAuthStage('login.error', {
            status: err instanceof ApiError ? err.status : undefined,
            code: err instanceof ApiError ? err.code : undefined,
            message: err instanceof Error ? err.message : 'Unable to sign in',
          });
          throw err;
        } finally {
          scrubBytes(saltBytes);
          loginInFlight = false;
        }
      },

      verify2FA: async ({ code, recoveryCode }) => {
        const { pending2FA, authSalt, settings } = get();
        if (!pending2FA || !authSalt) {
          throw new Error('No pending 2FA challenge');
        }
        logAuthStage('2fa.start', { mode: recoveryCode ? 'recovery' : 'totp' });

        try {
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

          const resolved = await resolveVaultOnUnlock(
            settings.apiUrl,
            res.token,
            res.user.id,
            pending2FA.pendingMek
          );
          await storage.saveSession(res.token, authSalt, res.user);
          logAuthStage('2fa.complete', {
            vaultVersion: resolved.version,
            itemCount: resolved.items.length,
          });

          set({
            status: 'unlocked',
            user: res.user,
            token: res.token,
            pending2FA: null,
            activeMek: pending2FA.pendingMek,
            vaultVersion: resolved.version,
            vaultData: resolved.vaultData,
            items: resolved.items,
            lastSyncedAt: resolved.syncState === 'synced' ? new Date().toISOString() : get().lastSyncedAt,
            syncState: resolved.syncState,
            syncFailureKind: resolved.syncFailureKind,
            syncError: resolved.syncError,
            hasUnsyncedChanges: resolved.hasUnsyncedChanges,
            lastActivityAt: Date.now(),
          });

          if (resolved.hasUnsyncedChanges && resolved.syncState !== 'conflict') {
            Promise.resolve()
              .then(() => get().syncVault())
              .catch(() => {});
          }
        } catch (err) {
          logAuthStage('2fa.error', {
            status: err instanceof ApiError ? err.status : undefined,
            message: err instanceof Error ? err.message : '2FA verification failed',
          });
          throw err;
        }
      },

      unlockWithMasterPassword: async (masterPassword) => {
        if (unlockInFlight) {
          throw new Error('Unlock is already in progress. Please wait.');
        }
        const { token, authSalt, settings, user } = get();
        if (!token || !authSalt || !user) {
          throw new Error('No active session. Please sign in.');
        }
        if (!masterPassword) {
          throw new Error('Master password is required');
        }

        unlockInFlight = true;
        const saltBytes = base64ToBytes(authSalt);
        const kdfEngine = getActivePbkdf2Engine();
        const kdfStart = Date.now();
        logAuthStage('unlock.start', {
          saltCharLength: authSalt.length,
          saltByteLength: saltBytes.byteLength,
          iterations: CRYPTO_CONSTANTS.DEFAULT_PBKDF2_ITERATIONS,
          kdfEngine,
        });
        let mek: Uint8Array | null = null;
        try {
          mek = await deriveEncryptionKeyBytes(masterPassword, saltBytes);
          logAuthStage('unlock.kdf_completed', {
            durationMs: Date.now() - kdfStart,
            kdfEngine,
            mekByteLength: mek.byteLength,
          });
          const resolved = await resolveVaultOnUnlock(settings.apiUrl, token, user.id, mek);
          logAuthStage('unlock.complete', {
            syncState: resolved.syncState,
            vaultVersion: resolved.version,
            itemCount: resolved.items.length,
          });
          set({
            status: 'unlocked',
            activeMek: mek,
            vaultVersion: resolved.version,
            vaultData: resolved.vaultData,
            items: resolved.items,
            lastSyncedAt: resolved.syncState === 'synced' ? new Date().toISOString() : get().lastSyncedAt,
            syncState: resolved.syncState,
            syncFailureKind: resolved.syncFailureKind,
            syncError: resolved.syncError,
            hasUnsyncedChanges: resolved.hasUnsyncedChanges,
            lastActivityAt: Date.now(),
          });
          if (resolved.hasUnsyncedChanges && resolved.syncState !== 'conflict') {
            Promise.resolve()
              .then(() => get().syncVault())
              .catch(() => {});
          }
        } catch (err) {
          scrubBytes(mek);
          if (err instanceof ApiError && err.status === 401) {
            logAuthStage('unlock.session_expired', { status: 401 });
            await handleSessionExpired();
          } else {
            logAuthStage('unlock.error', {
              status: err instanceof ApiError ? err.status : undefined,
              message: err instanceof Error ? err.message : 'Unlock failed',
            });
          }
          throw err;
        } finally {
          scrubBytes(saltBytes);
          unlockInFlight = false;
        }
      },

      unlockWithBiometrics: async () => {
        if (unlockInFlight) {
          throw new Error('Unlock is already in progress. Please wait.');
        }
        const { token, user, settings } = get();
        if (!token || !user) {
          throw new Error('Sign in with your Master Password before biometric unlock.');
        }

        unlockInFlight = true;
        let mek: Uint8Array | null = null;
        try {
          mek = await storage.unlockWithBiometrics(user.id);
          const resolved = await resolveVaultOnUnlock(settings.apiUrl, token, user.id, mek);
          set({
            status: 'unlocked',
            activeMek: mek,
            vaultVersion: resolved.version,
            vaultData: resolved.vaultData,
            items: resolved.items,
            lastSyncedAt: resolved.syncState === 'synced' ? new Date().toISOString() : get().lastSyncedAt,
            syncState: resolved.syncState,
            syncFailureKind: resolved.syncFailureKind,
            syncError: resolved.syncError,
            hasUnsyncedChanges: resolved.hasUnsyncedChanges,
            lastActivityAt: Date.now(),
          });
          mek = null;
          if (resolved.hasUnsyncedChanges && resolved.syncState !== 'conflict') {
            Promise.resolve()
              .then(() => get().syncVault())
              .catch(() => {});
          }
        } catch (err) {
          scrubBytes(mek);
          if (err instanceof ApiError && err.status === 401) {
            await handleSessionExpired();
          }
          throw err;
        } finally {
          unlockInFlight = false;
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
        const { token, settings, user } = get();
        if (token) {
          await api.logout(settings.apiUrl, token).catch(() => {});
        }
        scrubActiveMek();
        if (user) {
          await storage.clearEncryptedVaultSnapshot(user.id).catch(() => {});
        }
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
        return enqueueSyncOperation(async () => {
          const current = get();
          if (!current.token || !current.activeMek) return;

          if (current.hasUnsyncedChanges && current.vaultData) {
            await pushVaultData(current.vaultData);
            return;
          }

          set({ syncState: 'syncing', syncFailureKind: 'none', syncError: null });
          try {
            const remote = await fetchAndDecryptRemote(
              current.settings.apiUrl,
              current.token,
              current.activeMek
            );
            if (current.user) {
              await persistLocalSnapshot(
                current.user.id,
                current.activeMek,
                remote.version,
                remote.vaultData,
                false
              ).catch(() => {});
            }
            set({
              vaultVersion: remote.version,
              vaultData: remote.vaultData,
              items: remote.items,
              lastSyncedAt: new Date().toISOString(),
              syncState: 'synced',
              syncFailureKind: 'none',
              syncError: null,
              hasUnsyncedChanges: false,
            });
          } catch (err) {
            if (err instanceof ApiError && err.status === 401) {
              await handleSessionExpired();
              return;
            }
            const classified = classifySyncFailure(err);
            set({
              syncState: classified.syncFailureKind === 'offline' ? 'offline_pending' : 'error',
              syncFailureKind: classified.syncFailureKind,
              syncError: classified.message,
            });
          }
        });
      },

      saveItem: async (rawItem) => {
        return enqueueSyncOperation(async () => {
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
        });
      },

      deleteItem: async (id) => {
        return enqueueSyncOperation(async () => {
          const { vaultData, items } = get();
          const nextItems = items.filter((i) => i.id !== id);
          const nextData = itemsToVaultData(nextItems, vaultData?.metadata);
          await pushVaultData(nextData);
        });
      },

      importItems: async (imported) => {
        const res = await get().restoreBackup({ items: imported, mode: 'merge' });
        return { added: res.added, updated: res.updated };
      },

      restoreBackup: async ({ items: imported, mode = 'merge' }) => {
        return enqueueSyncOperation(async () => {
          const state = get();
          logRestoreStage('store_restore_start', {
            status: state.status,
            hasMek: Boolean(state.activeMek),
            hasUser: Boolean(state.user),
            hasToken: Boolean(state.token),
            existingCount: state.items.length,
            importedCount: imported.length,
            mode,
          });
          if (state.status !== 'unlocked' || !state.activeMek || !state.user || !state.token) {
            throw new Error('Vault must be unlocked before restoring a backup.');
          }

          const validatedImported = imported.map((raw) => validateVaultItem(raw));
          if (validatedImported.length === 0) {
            throw new Error('No records found in backup.');
          }

          const prevVaultData = state.vaultData;
          const prevItems = state.items;
          const prevVersion = state.vaultVersion;
          const prevSyncState = state.syncState;
          const prevUnsynced = state.hasUnsyncedChanges;
          const prevLastSyncedAt = state.lastSyncedAt;

          const map =
            mode === 'replace'
              ? new Map<string, VaultItem>()
              : new Map(prevItems.map((item) => [item.id, item]));
          let added = 0;
          let updated = 0;

          for (const clean of validatedImported) {
            if (map.has(clean.id)) {
              updated += 1;
            } else {
              added += 1;
            }
            map.set(clean.id, clean);
          }

          const stagedItems = Array.from(map.values());
          const stagedData = itemsToVaultData(stagedItems, prevVaultData?.metadata);

          // Stage & commit atomically to encrypted local storage first; roll back cleanly on failure
          try {
            await persistLocalSnapshot(state.user.id, state.activeMek, prevVersion, stagedData, true);
            const reloaded = await storage.loadEncryptedVaultSnapshot(state.user.id, state.activeMek);
            if (!reloaded) {
              throw new Error('Failed to reload restored vault from persistent storage');
            }
            const reloadedItems = vaultDataToItems(reloaded.vaultData);
            logRestoreStage('store_local_snapshot_committed', {
              added,
              updated,
              reloadedCount: reloadedItems.length,
            });
            set({
              vaultData: reloaded.vaultData,
              items: reloadedItems,
              lastActivityAt: Date.now(),
            });
          } catch (err) {
            logRestoreStage('store_local_snapshot_rollback', {
              message: err instanceof Error ? err.message : String(err),
            });
            if (prevVaultData) {
              await persistLocalSnapshot(
                state.user.id,
                state.activeMek,
                prevVersion,
                prevVaultData,
                prevUnsynced
              ).catch(() => {});
            }
            set({
              vaultData: prevVaultData,
              items: prevItems,
              vaultVersion: prevVersion,
              syncState: prevSyncState,
              hasUnsyncedChanges: prevUnsynced,
              lastSyncedAt: prevLastSyncedAt,
            });
            throw new Error(
              err instanceof Error
                ? `Restore failed; existing vault data was preserved (${err.message}).`
                : 'Restore failed; existing vault data was preserved.'
            );
          }

          try {
            await pushVaultData(stagedData, { strictLocalWrite: true });
            logRestoreStage('store_cloud_sync_finished', {
              syncState: get().syncState,
              syncFailureKind: get().syncFailureKind,
              totalCount: get().items.length,
            });
          } catch (syncErr) {
            logRestoreStage('store_cloud_sync_exception', {
              syncState: get().syncState,
              message: syncErr instanceof Error ? syncErr.message : String(syncErr),
            });
            // Encrypted local snapshot is already committed and verified; keep conflict state instead of failing local restore
            if (get().syncState === 'conflict') {
              return {
                added,
                updated,
                total: get().items.length,
                synced: false,
              };
            }
            throw syncErr;
          }

          return {
            added,
            updated,
            total: get().items.length,
            synced: get().syncState === 'synced',
          };
        });
      },

      resolveConflictUseRemote: async () => {
        return enqueueSyncOperation(async () => {
          const { token, activeMek, settings, user } = get();
          if (!token || !activeMek) return;
          set({ syncState: 'syncing', syncFailureKind: 'none', syncError: null });
          const remote = await fetchAndDecryptRemote(settings.apiUrl, token, activeMek);
          if (user) {
            await persistLocalSnapshot(user.id, activeMek, remote.version, remote.vaultData, false).catch(
              () => {}
            );
          }
          set({
            vaultVersion: remote.version,
            vaultData: remote.vaultData,
            items: remote.items,
            lastSyncedAt: new Date().toISOString(),
            syncState: 'synced',
            syncFailureKind: 'none',
            syncError: null,
            hasUnsyncedChanges: false,
          });
        });
      },

      resolveConflictForceLocal: async () => {
        return enqueueSyncOperation(async () => {
          const { token, activeMek, settings, vaultData } = get();
          if (!token || !activeMek || !vaultData) return;
          const remote = await api.getVault(settings.apiUrl, token);
          set({ vaultVersion: remote.version });
          await pushVaultData(vaultData);
        });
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
          await persistLocalSnapshot(user.id, newMek, res.vaultVersion, snapshot, false).catch(
            () => {}
          );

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
          if (err instanceof ApiError && err.status === 401) {
            await handleSessionExpired();
          }
          throw err;
        } finally {
          scrubBytes(newSaltBytes);
        }
      },

      setupTwoFactor: async () => {
        const { token, settings, user } = get();
        if (!token || !user) {
          throw new Error('Sign in and unlock your vault before setting up 2FA.');
        }
        try {
          const res = await api.setup2FA(settings.apiUrl, token);
          logAuthStage('2fa.setup_initiated');
          return {
            secret: res.secret,
            otpAuthUrl: res.otpAuthUrl || res.otpauthUrl,
            qrCodeDataUrl: res.qrCodeDataUrl || res.qrDataUrl,
            recoveryCodes: res.recoveryCodes || [],
          };
        } catch (err) {
          if (err instanceof ApiError && err.status === 401) {
            await handleSessionExpired();
          }
          throw err;
        }
      },

      enableTwoFactor: async (code) => {
        const { token, authSalt, user, settings } = get();
        if (!token || !user || !authSalt) {
          throw new Error('Sign in before enabling 2FA.');
        }
        const trimmed = code.trim();
        if (!/^\d{6}$/.test(trimmed)) {
          throw new Error('Enter a valid 6-digit code from your authenticator app.');
        }
        try {
          await api.enable2FA(settings.apiUrl, token, trimmed);
          const updatedUser: UserProfile = { ...user, twoFactorEnabled: true };
          await storage.saveSession(token, authSalt, updatedUser);
          set({ user: updatedUser });
          logAuthStage('2fa.enabled');
          await sendPrivacySafeSecurityAlert(
            get().settings.notificationPrefs,
            'securityChanges',
            'Two-Factor Authentication Enabled',
            'Authenticator 2FA is now active on your Vaultify account.'
          );
        } catch (err) {
          if (err instanceof ApiError && err.status === 401) {
            await handleSessionExpired();
          }
          throw err;
        }
      },

      disableTwoFactor: async ({ code, masterPassword }) => {
        const { token, authSalt, user, settings } = get();
        if (!token || !user || !authSalt) {
          throw new Error('Sign in before disabling 2FA.');
        }

        try {
          const reauth = await buildTwoFactorReauthPayload({ code, masterPassword });
          await api.disable2FA(settings.apiUrl, token, reauth);
          const updatedUser: UserProfile = { ...user, twoFactorEnabled: false };
          await storage.saveSession(token, authSalt, updatedUser);
          set({ user: updatedUser });
          logAuthStage('2fa.disabled');
          await sendPrivacySafeSecurityAlert(
            get().settings.notificationPrefs,
            'securityChanges',
            'Two-Factor Authentication Disabled',
            'Authenticator 2FA has been disabled on your Vaultify account.'
          );
        } catch (err) {
          if (err instanceof ApiError && err.status === 401 && !masterPassword && !code?.trim()) {
            await handleSessionExpired();
          }
          throw err;
        }
      },

      regenerateTwoFactorRecoveryCodes: async ({ code, masterPassword }) => {
        const { token, authSalt, user, settings } = get();
        if (!token || !user || !authSalt) {
          throw new Error('Sign in before regenerating recovery codes.');
        }

        const reauth = await buildTwoFactorReauthPayload({ code, masterPassword });
        const res = await api.regenerateRecoveryCodes(settings.apiUrl, token, reauth);
        logAuthStage('2fa.recovery_regenerated', { count: res.recoveryCodes.length });
        await sendPrivacySafeSecurityAlert(
          get().settings.notificationPrefs,
          'securityChanges',
          'Recovery Codes Regenerated',
          'Previous 2FA recovery codes were invalidated and 10 new single-use codes issued.'
        );
        return res.recoveryCodes;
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


import { create } from 'zustand';
import { User } from '../types';
import { api } from '../services/api';
import {
  deriveAuthenticationCredential,
  deriveEncryptionKey,
  computeChallengeResponse,
  decryptVault,
  generateSalt,
  bytesToBase64,
  base64ToBytes,
  ephemeralKeyManager,
  EncryptedVaultEnvelope,
  generateSharingKeyBundle,
  unlockSharingPrivateKey,
} from '../lib/crypto';

async function syncSharingKeyPair(userId: string, mek: CryptoKey): Promise<void> {
  try {
    if (!api.shares?.getMyKeys) return;
    const keyRes = await api.shares.getMyKeys();
    const keyData = keyRes.data;
    if (keyData?.initialized && keyData.encryptedEcdhPrivateKey) {
      const priv = await unlockSharingPrivateKey(keyData.encryptedEcdhPrivateKey, mek, userId);
      ephemeralKeyManager.setSharingPrivateKey(priv);
      return;
    }
    const bundle = await generateSharingKeyBundle(mek, userId);
    await api.shares.saveMyKeys({
      ecdhPublicKey: bundle.publicKeySpkiBase64,
      encryptedEcdhPrivateKey: bundle.encryptedPrivateKey,
      keyFingerprint: bundle.keyFingerprint,
    });
    ephemeralKeyManager.setSharingPrivateKey(bundle.privateKey);
  } catch {
    // Non-blocking in offline/unit-test environments
  }
}

interface AuthState {
  user: User | null;
  isAuthenticated: boolean;
  isVaultUnlocked: boolean;
  authSalt: string | null;
  isInitializing: boolean;
  isLoading: boolean;
  error: string | null;

  // Actions
  initAuth: () => Promise<void>;
  register: (name: string, email: string, masterPassword: string) => Promise<void>;
  login: (email: string, masterPassword: string, totpCode?: string) => Promise<void>;
  unlockVault: (masterPassword: string) => Promise<void>;
  lockVault: () => void;
  logout: () => Promise<void>;
  clearError: () => void;
}

export const useAuthStore = create<AuthState>((set, get) => ({
  user: null,
  isAuthenticated: false,
  isVaultUnlocked: false,
  authSalt: null,
  isInitializing: true,
  isLoading: false,
  error: null,

  initAuth: async () => {
    set({ isInitializing: true });
    try {
      const res = await api.auth.me();
      if (res.data) {
        set({
          user: res.data,
          isAuthenticated: true,
          // Vault starts locked until user unlocks with Master Password in active session
          isVaultUnlocked: ephemeralKeyManager.isUnlocked(),
          isInitializing: false,
        });
        return;
      }
    } catch {
      // No active session
    }
    set({
      user: null,
      isAuthenticated: false,
      isVaultUnlocked: false,
      isInitializing: false,
    });
  },

  register: async (name: string, email: string, masterPassword: string) => {
    set({ isLoading: true, error: null });
    try {
      // 1. Generate 32-byte cryptographic salt
      const saltBytes = generateSalt(32);
      const saltBase64 = bytesToBase64(saltBytes);

      // 2. Derive zero-knowledge auth credential
      const authCred = await deriveAuthenticationCredential(masterPassword, saltBytes);

      // 3. Register user with server
      const res = await api.auth.register({
        name,
        email,
        authSalt: saltBase64,
        authVerifier: authCred.authProofHashHex,
      });

      // 4. Derive MEK and hold in volatile memory
      const mek = await deriveEncryptionKey(masterPassword, saltBytes);
      ephemeralKeyManager.setKey(mek);

      // 5. Automatically log in to obtain session cookie
      const chalRes = await api.auth.challenge(email);
      const clientResponse = await computeChallengeResponse(
        authCred.authProofHashHex,
        chalRes.data!.challenge
      );
      await api.auth.login({
        email,
        challenge: chalRes.data!.challenge,
        clientResponse,
      });

      set({
        user: res.data,
        isAuthenticated: true,
        isVaultUnlocked: true,
        authSalt: saltBase64,
        isLoading: false,
      });

      if (res.data?.id) {
        await syncSharingKeyPair(res.data.id, mek);
      }
    } catch (err: any) {
      set({ isLoading: false, error: err.message || 'Registration failed' });
      throw err;
    }
  },

  login: async (email: string, masterPassword: string, totpCode?: string) => {
    set({ isLoading: true, error: null });
    try {
      // 1. Request single-use challenge and user's cryptographic salt
      const chalRes = await api.auth.challenge(email);
      if (!chalRes.data?.challenge || !chalRes.data?.authSalt) {
        throw new Error('Failed to retrieve authentication challenge from server');
      }

      if (chalRes.data.twoFactorRequired && !totpCode) {
        const err = new Error('Two-factor authentication code required');
        (err as any).twoFactorRequired = true;
        set({ isLoading: false });
        throw err;
      }

      const { challenge, authSalt: saltBase64 } = chalRes.data;
      const saltBytes = base64ToBytes(saltBase64);

      // 2. Derive client authentication secret locally
      const authCred = await deriveAuthenticationCredential(masterPassword, saltBytes);

      // 3. Compute single-use HMAC response
      const clientResponse = await computeChallengeResponse(authCred.authProofHashHex, challenge);

      // 4. Verify with server and obtain session cookie
      const loginRes = await api.auth.login({
        email,
        challenge,
        clientResponse,
        totpCode,
      });

      // 5. Derive Master Encryption Key (MEK) and set in ephemeralKeyManager
      const mek = await deriveEncryptionKey(masterPassword, saltBytes);
      ephemeralKeyManager.setKey(mek);

      set({
        user: loginRes.data!.user,
        isAuthenticated: true,
        isVaultUnlocked: true,
        authSalt: saltBase64,
        isLoading: false,
      });

      if (loginRes.data?.user?.id) {
        await syncSharingKeyPair(loginRes.data.user.id, mek);
      }
    } catch (err: any) {
      set({ isLoading: false, error: err.message || 'Login failed' });
      throw err;
    }
  },

  unlockVault: async (masterPassword: string) => {
    const { user, authSalt } = get();
    if (!user) throw new Error('No user session active');

    set({ isLoading: true, error: null });
    try {
      let saltToUse = authSalt;
      if (!saltToUse) {
        // Query challenge to fetch user's public salt
        const chal = await api.auth.challenge(user.email);
        saltToUse = chal.data!.authSalt;
        set({ authSalt: saltToUse });
      }

      const saltBytes = base64ToBytes(saltToUse);
      const mek = await deriveEncryptionKey(masterPassword, saltBytes);

      // Verify derived MEK can actually decrypt the remote vault BEFORE marking unlocked
      const vaultRes = await api.vault.get();
      const rawPayload = vaultRes.data?.encryptedPayload;
      if (
        rawPayload &&
        !rawPayload.empty &&
        (rawPayload.ciphertext || rawPayload.encryption?.ciphertext)
      ) {
        const envelope: EncryptedVaultEnvelope = rawPayload.encryption
          ? {
              version: rawPayload.version || 1,
              algorithm: rawPayload.encryption.algorithm || 'AES-256-GCM',
              iv: rawPayload.encryption.iv,
              ciphertext: rawPayload.encryption.ciphertext,
              tag: rawPayload.encryption.tag || '',
              aad: rawPayload.encryption.aad,
              encryptedAt: rawPayload.encryptedAt || new Date().toISOString(),
            }
          : rawPayload;

        try {
          await decryptVault(envelope, mek);
        } catch {
          ephemeralKeyManager.lockVault();
          throw new Error('Incorrect Master Password: unable to decrypt vault.');
        }
      }

      ephemeralKeyManager.setKey(mek);
      await syncSharingKeyPair(user.id, mek);

      set({
        isVaultUnlocked: true,
        isLoading: false,
      });
    } catch (err: any) {
      set({ isLoading: false, error: err.message || 'Unlock failed' });
      throw err;
    }
  },

  lockVault: () => {
    ephemeralKeyManager.lockVault();
    set({ isVaultUnlocked: false });
  },

  logout: async () => {
    try {
      await api.auth.logout();
    } catch {
      // Ignore network errors on logout
    }
    ephemeralKeyManager.lockVault();
    set({
      user: null,
      isAuthenticated: false,
      isVaultUnlocked: false,
      authSalt: null,
      error: null,
    });
  },

  clearError: () => set({ error: null }),
}));


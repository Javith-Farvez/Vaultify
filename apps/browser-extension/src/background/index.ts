import {
  base64ToBytes,
  computeChallengeResponse,
  decryptVault,
  deriveAuthenticationCredential,
  deriveEncryptionKey,
  EncryptedVaultEnvelope,
} from '../lib/crypto';
import { extensionApi, ExtensionApiError } from '../lib/apiClient';
import { findMatchingCredentials, matchCredentialToTabUrl } from '../lib/originMatcher';
import {
  clearSessionMeta,
  DEFAULT_EXTENSION_SETTINGS,
  loadSessionMeta,
  loadSettings,
  saveSessionMeta,
  saveSettings,
} from '../lib/storage';
import { extractLoginCredentials } from '../lib/vaultParser';
import {
  AuthStatus,
  ExtensionCredential,
  ExtensionMessage,
  ExtensionSettings,
  ExtensionStateSnapshot,
} from '../types/extension';

const AUTOLOCK_ALARM = 'vaultify_autolock';

/**
 * Validates that incoming runtime RPC messages originate strictly from our own
 * trusted extension pages (popup.html / options.html), NEVER from webpages or content scripts.
 */
export function isTrustedExtensionPageSender(
  sender: chrome.runtime.MessageSender | undefined,
  runtimeId: string
): boolean {
  if (!sender) return false;
  if (sender.id !== runtimeId) return false;
  const extOrigin = `chrome-extension://${runtimeId}`;
  if (sender.origin && sender.origin !== extOrigin) return false;
  if (sender.url && !sender.url.startsWith(`${extOrigin}/`)) return false;
  // Content scripts / webpages carry sender.tab with non-extension URLs
  if (sender.tab && (!sender.url || !sender.url.startsWith(`${extOrigin}/`))) {
    return false;
  }
  return true;
}

export class ExtensionBackgroundController {
  private activeMek: CryptoKey | null = null;
  private decryptedCredentials: ExtensionCredential[] = [];
  private lastSyncedAt: string | null = null;
  private pending2FA: {
    twoFactorToken: string;
    email: string;
    authSalt: string;
    pendingMek: CryptoKey;
  } | null = null;

  public isUnlocked(): boolean {
    return this.activeMek !== null;
  }

  public lockVault(): void {
    this.activeMek = null;
    this.decryptedCredentials = [];
    this.pending2FA = null;
    if (typeof chrome !== 'undefined' && chrome.alarms?.clear) {
      chrome.alarms.clear(AUTOLOCK_ALARM).catch(() => {});
    }
    if (typeof chrome !== 'undefined' && chrome.runtime?.sendMessage) {
      chrome.runtime.sendMessage({ type: 'VAULT_LOCKED' }).catch(() => {});
    }
  }

  private async resetAutoLockAlarm(settings?: ExtensionSettings): Promise<void> {
    if (typeof chrome === 'undefined' || !chrome.alarms?.create) return;
    const cfg = settings || (await loadSettings());
    await chrome.alarms.clear(AUTOLOCK_ALARM);
    if (this.activeMek && cfg.autoLockMinutes > 0) {
      await chrome.alarms.create(AUTOLOCK_ALARM, { delayInMinutes: cfg.autoLockMinutes });
    }
  }

  private unpackVaultEnvelope(rawPayload: any): EncryptedVaultEnvelope | null {
    if (
      !rawPayload ||
      rawPayload.empty ||
      (!rawPayload.ciphertext && !rawPayload.encryption?.ciphertext)
    ) {
      return null;
    }
    return rawPayload.encryption
      ? {
          version: rawPayload.version || 1,
          algorithm: rawPayload.encryption.algorithm || 'AES-256-GCM',
          iv: rawPayload.encryption.iv,
          ciphertext: rawPayload.encryption.ciphertext,
          tag: rawPayload.encryption.tag || '',
          aad: rawPayload.encryption.aad,
          encryptedAt: rawPayload.encryptedAt || new Date().toISOString(),
        }
      : (rawPayload as EncryptedVaultEnvelope);
  }

  private async fetchAndDecryptVault(
    apiUrl: string,
    token: string,
    mek: CryptoKey
  ): Promise<ExtensionCredential[]> {
    const remote = await extensionApi.getVault(apiUrl, token);
    const envelope = this.unpackVaultEnvelope(remote.encryptedPayload);
    if (!envelope) {
      return [];
    }
    const decrypted = await decryptVault(envelope, mek);
    return extractLoginCredentials(decrypted);
  }

  public async getState(tabUrl?: string | null): Promise<ExtensionStateSnapshot> {
    const settings = await loadSettings();
    const session = await loadSessionMeta();

    if (this.pending2FA) {
      return {
        status: 'requires_2fa',
        user: null,
        credentialCount: 0,
        lastSyncedAt: this.lastSyncedAt,
        settings,
        pendingTwoFactorToken: true,
        activeTabUrl: tabUrl || null,
      };
    }

    if (!session) {
      this.lockVault();
      return {
        status: 'logged_out',
        user: null,
        credentialCount: 0,
        lastSyncedAt: null,
        settings,
        activeTabUrl: tabUrl || null,
      };
    }

    const status: AuthStatus = this.activeMek ? 'unlocked' : 'locked';
    if (this.activeMek) {
      await this.resetAutoLockAlarm(settings);
    }

    const matchingCredentials = this.activeMek
      ? findMatchingCredentials(this.decryptedCredentials, tabUrl, settings.allowSubdomainMatch)
      : undefined;

    return {
      status,
      user: session.user,
      credentialCount: this.decryptedCredentials.length,
      lastSyncedAt: this.lastSyncedAt,
      settings,
      activeTabUrl: tabUrl || null,
      matchingCredentials,
      allCredentials: this.activeMek ? this.decryptedCredentials : undefined,
    };
  }

  public async login(
    email: string,
    masterPassword: string,
    totpCode?: string
  ): Promise<ExtensionStateSnapshot> {
    const settings = await loadSettings();
    const normalizedEmail = email.trim().toLowerCase();
    if (!normalizedEmail || !masterPassword) {
      throw new Error('Email and Master Password are required');
    }

    const chal = await extensionApi.requestChallenge(settings.apiUrl, normalizedEmail);
    const saltBytes = base64ToBytes(chal.authSalt);
    const authCred = await deriveAuthenticationCredential(masterPassword, saltBytes);
    const clientResponse = await computeChallengeResponse(
      authCred.authProofHashHex,
      chal.challenge
    );
    const mek = await deriveEncryptionKey(masterPassword, saltBytes);

    try {
      const loginRes = await extensionApi.login(settings.apiUrl, {
        email: normalizedEmail,
        challenge: chal.challenge,
        clientResponse,
        ...(totpCode ? { totpCode: totpCode.trim() } : {}),
      });

      if (!loginRes.token) {
        throw new Error('Server did not return an extension session token');
      }

      const creds = await this.fetchAndDecryptVault(settings.apiUrl, loginRes.token, mek);

      await saveSessionMeta({
        sessionToken: loginRes.token,
        user: loginRes.user,
        authSalt: chal.authSalt,
        expiresAt: loginRes.session.expiresAt,
      });

      this.activeMek = mek;
      this.decryptedCredentials = creds;
      this.lastSyncedAt = new Date().toISOString();
      this.pending2FA = null;
      await this.resetAutoLockAlarm(settings);

      return this.getState();
    } catch (err: any) {
      if (err instanceof ExtensionApiError && err.twoFactorRequired && err.twoFactorToken) {
        // Hold ONLY non-extractable pendingMek and opaque 2FA token in RAM (never masterPassword)
        this.pending2FA = {
          twoFactorToken: err.twoFactorToken,
          email: normalizedEmail,
          authSalt: chal.authSalt,
          pendingMek: mek,
        };
        return this.getState();
      }
      throw err;
    }
  }

  public async verifyTwoFactor(
    code: string,
    isRecovery = false
  ): Promise<ExtensionStateSnapshot> {
    if (!this.pending2FA) {
      throw new Error('No pending 2FA challenge session');
    }
    const settings = await loadSettings();
    const pending = this.pending2FA;

    const verifyRes = isRecovery
      ? await extensionApi.verifyRecovery(settings.apiUrl, {
          twoFactorToken: pending.twoFactorToken,
          recoveryCode: code.trim(),
        })
      : await extensionApi.verify2FA(settings.apiUrl, {
          twoFactorToken: pending.twoFactorToken,
          code: code.trim(),
        });

    if (!verifyRes.token) {
      throw new Error('Server did not return an extension session token');
    }

    const creds = await this.fetchAndDecryptVault(
      settings.apiUrl,
      verifyRes.token,
      pending.pendingMek
    );

    await saveSessionMeta({
      sessionToken: verifyRes.token,
      user: verifyRes.user,
      authSalt: pending.authSalt,
      expiresAt: verifyRes.session.expiresAt,
    });

    this.activeMek = pending.pendingMek;
    this.decryptedCredentials = creds;
    this.lastSyncedAt = new Date().toISOString();
    this.pending2FA = null;
    await this.resetAutoLockAlarm(settings);

    return this.getState();
  }

  public async unlock(masterPassword: string): Promise<ExtensionStateSnapshot> {
    const settings = await loadSettings();
    const session = await loadSessionMeta();
    if (!session) {
      throw new Error('Session expired or logged out. Please sign in again.');
    }

    const saltBytes = base64ToBytes(session.authSalt);
    const mek = await deriveEncryptionKey(masterPassword, saltBytes);

    try {
      // Verify session is still valid on backend and decrypt vault BEFORE marking unlocked
      const creds = await this.fetchAndDecryptVault(settings.apiUrl, session.sessionToken, mek);
      this.activeMek = mek;
      this.decryptedCredentials = creds;
      this.lastSyncedAt = new Date().toISOString();
      await this.resetAutoLockAlarm(settings);
      return this.getState();
    } catch (err: any) {
      this.lockVault();
      if (err instanceof ExtensionApiError && err.status === 401) {
        await clearSessionMeta();
        throw new Error('Session expired. Please log in again.');
      }
      throw new Error('Incorrect Master Password or corrupted vault ciphertext.');
    }
  }

  public async syncVault(): Promise<ExtensionStateSnapshot> {
    if (!this.activeMek) {
      throw new Error('Vault is locked');
    }
    const settings = await loadSettings();
    const session = await loadSessionMeta();
    if (!session) {
      this.lockVault();
      throw new Error('Session expired');
    }

    try {
      const creds = await this.fetchAndDecryptVault(
        settings.apiUrl,
        session.sessionToken,
        this.activeMek
      );
      this.decryptedCredentials = creds;
      this.lastSyncedAt = new Date().toISOString();
      await this.resetAutoLockAlarm(settings);
      return this.getState();
    } catch (err: any) {
      if (err instanceof ExtensionApiError && err.status === 401) {
        this.lockVault();
        await clearSessionMeta();
        throw new Error('Session expired. Please log in again.');
      }
      throw err;
    }
  }

  public async logout(): Promise<ExtensionStateSnapshot> {
    const settings = await loadSettings();
    const session = await loadSessionMeta();
    this.lockVault();
    await clearSessionMeta();

    if (session?.sessionToken) {
      await extensionApi.logout(settings.apiUrl, session.sessionToken).catch(() => {});
    }
    return this.getState();
  }

  public async fillCredentialOnTab(
    tabId: number,
    tabUrl: string,
    credentialId: string
  ): Promise<{ filled: boolean; message: string }> {
    if (!this.activeMek) {
      throw new Error('Vault is locked. Unlock before filling.');
    }
    const settings = await loadSettings();
    const cred = this.decryptedCredentials.find((c) => c.id === credentialId);
    if (!cred) {
      throw new Error('Credential not found');
    }

    // Re-verify active tab directly from Chrome tabs API so popup cannot spoof targets
    const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
    const activeTab = tabs[0];
    if (!activeTab?.id || activeTab.id !== tabId || !activeTab.url) {
      throw new Error('Active tab mismatch: autofill aborted for security');
    }

    if (activeTab.url !== tabUrl) {
      throw new Error('Tab URL changed before autofill; please retry');
    }

    const match = matchCredentialToTabUrl(
      cred.url,
      activeTab.url,
      settings.allowSubdomainMatch
    );
    if (!match.matched) {
      throw new Error(
        `Origin mismatch: credential is not authorized for ${new URL(activeTab.url).origin}`
      );
    }

    // On-demand top-frame injection (frameId: 0 ONLY — never third-party iframes)
    await chrome.scripting.executeScript({
      target: { tabId, allFrames: false },
      files: ['content.js'],
    });

    const response = await chrome.tabs.sendMessage(
      tabId,
      {
        type: 'VAULTIFY_CS_FILL_FORM',
        username: cred.username,
        password: cred.password,
      },
      { frameId: 0 }
    );

    await this.resetAutoLockAlarm(settings);
    return response;
  }

  public async handleMessage(
    message: ExtensionMessage,
    sender?: chrome.runtime.MessageSender
  ): Promise<any> {
    if (typeof chrome !== 'undefined' && chrome.runtime?.id && sender) {
      if (!isTrustedExtensionPageSender(sender, chrome.runtime.id)) {
        throw new Error('Unauthorized extension message sender rejected');
      }
    }

    switch (message.type) {
      case 'GET_STATE':
        return this.getState(message.tabUrl);
      case 'LOGIN':
        return this.login(message.email, message.masterPassword, message.totpCode);
      case 'VERIFY_2FA':
        return this.verifyTwoFactor(message.code, message.isRecovery);
      case 'UNLOCK':
        return this.unlock(message.masterPassword);
      case 'LOCK':
        this.lockVault();
        return this.getState();
      case 'LOGOUT':
        return this.logout();
      case 'SYNC_VAULT':
        return this.syncVault();
      case 'PING_ACTIVITY':
        await this.resetAutoLockAlarm();
        return { ok: true };
      case 'UPDATE_SETTINGS': {
        const next = await saveSettings(message.settings);
        await this.resetAutoLockAlarm(next);
        return this.getState();
      }
      case 'FILL_CREDENTIAL':
        return this.fillCredentialOnTab(message.tabId, message.tabUrl, message.credentialId);
      case 'DETECT_LOGIN_FORM': {
        await chrome.scripting.executeScript({
          target: { tabId: message.tabId, allFrames: false },
          files: ['content.js'],
        });
        return chrome.tabs.sendMessage(
          message.tabId,
          { type: 'VAULTIFY_CS_DETECT_FORM' },
          { frameId: 0 }
        );
      }
      default:
        throw new Error('Unsupported extension action');
    }
  }
}

export const backgroundController = new ExtensionBackgroundController();

// Wire Chrome MV3 Service Worker lifecycle listeners cleanly in browser runtime
if (typeof chrome !== 'undefined' && chrome.runtime?.onMessage) {
  chrome.runtime.onInstalled.addListener(async () => {
    const settings = await loadSettings().catch(() => DEFAULT_EXTENSION_SETTINGS);
    await saveSettings(settings).catch(() => {});
  });

  chrome.runtime.onStartup.addListener(() => {
    backgroundController.lockVault();
  });

  if (chrome.idle?.setDetectionInterval) {
    chrome.idle.setDetectionInterval(60);
    chrome.idle.onStateChanged.addListener((state) => {
      if (state === 'idle' || state === 'locked') {
        backgroundController.lockVault();
      }
    });
  }

  if (chrome.alarms?.onAlarm) {
    chrome.alarms.onAlarm.addListener((alarm) => {
      if (alarm.name === AUTOLOCK_ALARM) {
        backgroundController.lockVault();
      }
    });
  }

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    backgroundController
      .handleMessage(message, sender)
      .then((data) => sendResponse({ success: true, data }))
      .catch((err: any) =>
        sendResponse({
          success: false,
          error: err?.message || 'Extension action failed',
        })
      );
    return true; // Keep async response channel open
  });
}

import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  ExtensionBackgroundController,
  isTrustedExtensionPageSender,
} from '../src/background/index';
import {
  deriveAuthenticationCredential,
  deriveEncryptionKey,
  computeChallengeResponse,
  generateSalt,
  bytesToBase64,
} from '../src/lib/crypto';
import { encryptVault } from '@crypto/encrypt';
import { copyToClipboardBestEffort } from '../src/lib/runtime';

function createChromeMock() {
  const localStore: Record<string, any> = {};
  const sessionStore: Record<string, any> = {};
  const executeScript = vi.fn().mockResolvedValue([]);
  const sendMessage = vi.fn().mockResolvedValue({ filled: true, message: 'ok' });
  const tabsQuery = vi.fn().mockResolvedValue([
    { id: 10, url: 'https://github.com/login', active: true },
  ]);

  (globalThis as any).chrome = {
    runtime: {
      id: 'ext-vaultify-123',
      sendMessage: vi.fn().mockResolvedValue(undefined),
      onInstalled: { addListener: vi.fn() },
      onStartup: { addListener: vi.fn() },
      onMessage: { addListener: vi.fn() },
    },
    storage: {
      local: {
        get: vi.fn(async (k: string) => ({ [k]: localStore[k] })),
        set: vi.fn(async (obj: Record<string, any>) => Object.assign(localStore, obj)),
        remove: vi.fn(async (k: string) => delete localStore[k]),
        clear: vi.fn(async () => Object.keys(localStore).forEach((k) => delete localStore[k])),
      },
      session: {
        get: vi.fn(async (k: string) => ({ [k]: sessionStore[k] })),
        set: vi.fn(async (obj: Record<string, any>) => Object.assign(sessionStore, obj)),
        remove: vi.fn(async (k: string) => delete sessionStore[k]),
        clear: vi.fn(async () => Object.keys(sessionStore).forEach((k) => delete sessionStore[k])),
      },
    },
    alarms: {
      create: vi.fn().mockResolvedValue(undefined),
      clear: vi.fn().mockResolvedValue(true),
      onAlarm: { addListener: vi.fn() },
    },
    idle: {
      setDetectionInterval: vi.fn(),
      onStateChanged: { addListener: vi.fn() },
    },
    tabs: {
      query: tabsQuery,
      sendMessage,
    },
    scripting: {
      executeScript,
    },
  };

  return { localStore, sessionStore, executeScript, sendMessage, tabsQuery };
}

describe('Extension Background Security, Storage, Locking & Messaging', () => {
  let mockChrome: ReturnType<typeof createChromeMock>;

  beforeEach(() => {
    mockChrome = createChromeMock();
  });

  it('rejects unauthorized external extension and content-script tab senders', async () => {
    expect(
      isTrustedExtensionPageSender({ id: 'ext-vaultify-123' }, 'ext-vaultify-123')
    ).toBe(true);
    expect(
      isTrustedExtensionPageSender(
        {
          id: 'ext-vaultify-123',
          origin: 'chrome-extension://ext-vaultify-123',
          url: 'chrome-extension://ext-vaultify-123/src/options/index.html',
          tab: { id: 2, url: 'chrome-extension://ext-vaultify-123/src/options/index.html' },
        },
        'ext-vaultify-123'
      )
    ).toBe(true);
    expect(
      isTrustedExtensionPageSender({ id: 'other-evil-ext' }, 'ext-vaultify-123')
    ).toBe(false);
    expect(
      isTrustedExtensionPageSender(
        { id: 'ext-vaultify-123', tab: { id: 1, url: 'https://evil.com' } },
        'ext-vaultify-123'
      )
    ).toBe(false);

    const ctrl = new ExtensionBackgroundController();
    await expect(
      ctrl.handleMessage(
        { type: 'GET_STATE' },
        { id: 'ext-vaultify-123', tab: { id: 1, url: 'https://evil.com' } }
      )
    ).rejects.toThrow(/Unauthorized extension message sender/);
  });

  it('logs in via ZK challenge-response, keeps MEK/plaintext out of storage, enforces origin on fill, and handles lock/expiry/restart', async () => {
    const masterPw = 'ExtensionStrongMaster#2026!';
    const saltBytes = generateSalt(32);
    const saltB64 = bytesToBase64(saltBytes);
    const authCred = await deriveAuthenticationCredential(masterPw, saltBytes);
    const mek = await deriveEncryptionKey(masterPw, saltBytes);

    const encryptedEnvelope = await encryptVault(
      {
        schemaVersion: 1,
        entries: [
          {
            id: 'cred-gh',
            websiteName: 'GitHub',
            websiteUrl: 'https://github.com/login',
            username: 'octocat',
            password: 'GitHubSecretPassword#1',
            category: 'Dev',
            tags: [],
            favorite: true,
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          },
        ],
        notes: [],
        identities: [],
        cards: [],
        metadata: { createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() },
      },
      mek
    );

    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url.endsWith('/auth/challenge')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            success: true,
            data: { challenge: 'c'.repeat(64), authSalt: saltB64 },
          }),
        } as any;
      }
      if (url.endsWith('/auth/login')) {
        const body = JSON.parse(String(init?.body || '{}'));
        const expected = await computeChallengeResponse(authCred.authProofHashHex, 'c'.repeat(64));
        expect(body.clientResponse).toBe(expected);
        return {
          ok: true,
          status: 200,
          json: async () => ({
            success: true,
            data: {
              user: { id: 'user-1', name: 'Alice', email: 'alice@example.com' },
              session: { id: 'sess-1', expiresAt: new Date(Date.now() + 3600_000).toISOString() },
              token: 'ext-bearer-token-xyz',
            },
          }),
        } as any;
      }
      if (url.endsWith('/vault')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            success: true,
            data: { id: 'v1', version: 1, encryptedPayload: encryptedEnvelope },
          }),
        } as any;
      }
      return { ok: true, status: 200, json: async () => ({ success: true, data: null }) } as any;
    });
    vi.stubGlobal('fetch', fetchMock);

    const ctrl = new ExtensionBackgroundController();
    const stateAfterLogin = await ctrl.login('alice@example.com', masterPw);
    expect(stateAfterLogin.status).toBe('unlocked');
    expect(stateAfterLogin.credentialCount).toBe(1);

    // Master password, MEK, and decrypted secrets NEVER touch chrome.storage.local or session
    const storageDump = JSON.stringify({
      local: mockChrome.localStore,
      session: mockChrome.sessionStore,
    });
    expect(storageDump).not.toContain(masterPw);
    expect(storageDump).not.toContain('GitHubSecretPassword#1');
    expect(storageDump).not.toContain('octocat');

    // Authorized active tab matching fills cleanly (top-frame ONLY)
    const fillRes = await ctrl.fillCredentialOnTab(
      10,
      'https://github.com/login',
      'cred-gh'
    );
    expect(fillRes.filled).toBe(true);
    expect(mockChrome.executeScript).toHaveBeenCalledWith({
      target: { tabId: 10, allFrames: false },
      files: ['content.js'],
    });
    expect(mockChrome.sendMessage).toHaveBeenCalledWith(
      10,
      { type: 'VAULTIFY_CS_FILL_FORM', username: 'octocat', password: 'GitHubSecretPassword#1' },
      { frameId: 0 }
    );

    // Propagates { filled: false, message } when content script blocks nested iframe or missing form
    mockChrome.sendMessage.mockResolvedValueOnce({
      filled: false,
      message: 'No visible login fields found on this page',
    });
    const blockedRes = await ctrl.fillCredentialOnTab(
      10,
      'https://github.com/login',
      'cred-gh'
    );
    expect(blockedRes.filled).toBe(false);
    expect(blockedRes.message).toBe('No visible login fields found on this page');

    // Mismatched phishing site blocked even if tab navigates
    mockChrome.tabsQuery.mockResolvedValueOnce([
      { id: 10, url: 'https://evil-github.com/login', active: true },
    ]);
    await expect(
      ctrl.fillCredentialOnTab(10, 'https://evil-github.com/login', 'cred-gh')
    ).rejects.toThrow(/Origin mismatch/);

    // Lock clears RAM state; simulate worker wake-up where sessionToken remains -> locked status
    ctrl.lockVault();
    expect(ctrl.isUnlocked()).toBe(false);
    const lockedSnap = await ctrl.getState();
    expect(lockedSnap.status).toBe('locked');
    expect(lockedSnap.allCredentials).toBeUndefined();

    // Wrong password rejected during unlock
    await expect(ctrl.unlock('WrongMasterPass!')).rejects.toThrow(/Incorrect Master Password/);

    // Valid password unlocks
    const unlockedSnap = await ctrl.unlock(masterPw);
    expect(unlockedSnap.status).toBe('unlocked');

    // Session expiration (401 from /vault) clears session & forces logged_out
    fetchMock.mockResolvedValueOnce({
      ok: false,
      status: 401,
      json: async () => ({ success: false, error: { message: 'Session expired' } }),
    } as any);
    await expect(ctrl.syncVault()).rejects.toThrow(/Session expired/);
    const afterExpiry = await ctrl.getState();
    expect(afterExpiry.status).toBe('logged_out');

    // Simulated browser restart (chrome.storage.session cleared, storage.local preserved)
    const freshAfterRestart = new ExtensionBackgroundController();
    const restartState = await freshAfterRestart.getState();
    expect(restartState.status).toBe('logged_out');

    vi.unstubAllGlobals();
  });

  it('copies secret to clipboard and schedules 30s best-effort clear', async () => {
    vi.useFakeTimers();
    let clip = '';
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: vi.fn(async (v: string) => {
          clip = v;
        }),
        readText: vi.fn(async () => clip),
      },
    });

    await copyToClipboardBestEffort('TempSecret#1', 30);
    expect(clip).toBe('TempSecret#1');

    await vi.advanceTimersByTimeAsync(30_500);
    expect(clip).toBe('');
    vi.useRealTimers();
  });
});

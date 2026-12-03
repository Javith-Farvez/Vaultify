import { ExtensionSettings, SessionMeta } from '../types/extension';

const SETTINGS_KEY = 'vaultify_ext_settings';
const SESSION_META_KEY = 'vaultify_ext_session';

export const DEFAULT_EXTENSION_SETTINGS: ExtensionSettings = {
  apiUrl: 'http://localhost:5000/api',
  webAppUrl: 'http://localhost:5173',
  autoLockMinutes: 15,
  allowSubdomainMatch: false,
};

function isAllowedApiUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    const isLoopback =
      parsed.hostname === 'localhost' ||
      parsed.hostname === '127.0.0.1' ||
      parsed.hostname === '[::1]';
    if (parsed.protocol === 'https:') return true;
    return parsed.protocol === 'http:' && isLoopback;
  } catch {
    return false;
  }
}

/**
 * Persists ONLY non-secret extension preferences in chrome.storage.local.
 * NEVER stores Master Passwords, encryption keys, or decrypted credentials.
 */
export async function loadSettings(): Promise<ExtensionSettings> {
  if (typeof chrome === 'undefined' || !chrome.storage?.local) {
    return { ...DEFAULT_EXTENSION_SETTINGS };
  }
  const raw = await chrome.storage.local.get(SETTINGS_KEY);
  const stored = raw?.[SETTINGS_KEY] || {};
  return {
    apiUrl: isAllowedApiUrl(stored.apiUrl) ? stored.apiUrl.replace(/\/+$/, '') : DEFAULT_EXTENSION_SETTINGS.apiUrl,
    webAppUrl: isAllowedApiUrl(stored.webAppUrl) ? stored.webAppUrl.replace(/\/+$/, '') : DEFAULT_EXTENSION_SETTINGS.webAppUrl,
    autoLockMinutes:
      typeof stored.autoLockMinutes === 'number' && stored.autoLockMinutes >= 1 && stored.autoLockMinutes <= 60
        ? stored.autoLockMinutes
        : DEFAULT_EXTENSION_SETTINGS.autoLockMinutes,
    allowSubdomainMatch: Boolean(stored.allowSubdomainMatch),
  };
}

export async function saveSettings(partial: Partial<ExtensionSettings>): Promise<ExtensionSettings> {
  const current = await loadSettings();
  const next: ExtensionSettings = {
    ...current,
    ...partial,
  };
  if (!isAllowedApiUrl(next.apiUrl)) {
    throw new Error('Backend API URL must use HTTPS (or http://localhost for local development)');
  }
  if (!isAllowedApiUrl(next.webAppUrl)) {
    throw new Error('Dashboard URL must use HTTPS (or http://localhost for local development)');
  }
  next.apiUrl = next.apiUrl.replace(/\/+$/, '');
  next.webAppUrl = next.webAppUrl.replace(/\/+$/, '');
  if (typeof chrome !== 'undefined' && chrome.storage?.local) {
    await chrome.storage.local.set({ [SETTINGS_KEY]: next });
  }
  return next;
}

/**
 * Stores ONLY ephemeral session bearer token & public salt/user metadata in chrome.storage.session.
 * Automatically purged on browser restart, logout, or 401 expiration.
 */
export async function loadSessionMeta(): Promise<SessionMeta | null> {
  if (typeof chrome === 'undefined' || !chrome.storage?.session) {
    return null;
  }
  const res = await chrome.storage.session.get(SESSION_META_KEY);
  const meta = res?.[SESSION_META_KEY] as SessionMeta | undefined;
  if (!meta?.sessionToken || !meta?.user?.id || !meta?.authSalt) {
    return null;
  }
  if (meta.expiresAt && new Date(meta.expiresAt).getTime() <= Date.now()) {
    await clearSessionMeta();
    return null;
  }
  return meta;
}

export async function saveSessionMeta(meta: SessionMeta): Promise<void> {
  if (typeof chrome !== 'undefined' && chrome.storage?.session) {
    await chrome.storage.session.set({ [SESSION_META_KEY]: meta });
  }
}

export async function clearSessionMeta(): Promise<void> {
  if (typeof chrome !== 'undefined' && chrome.storage?.session) {
    await chrome.storage.session.remove(SESSION_META_KEY);
  }
}


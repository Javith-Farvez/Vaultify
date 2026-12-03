export interface ExtensionUser {
  id: string;
  name: string;
  email: string;
  twoFactorEnabled?: boolean;
}

export interface ExtensionCredential {
  id: string;
  title: string;
  username: string;
  email?: string;
  password: string;
  url?: string;
  notes?: string;
  category?: string;
  favorite?: boolean;
  updatedAt: string;
}

export interface ExtensionSettings {
  apiUrl: string;
  webAppUrl: string;
  autoLockMinutes: number;
  allowSubdomainMatch: boolean;
}

export interface SessionMeta {
  sessionToken: string;
  user: ExtensionUser;
  authSalt: string;
  expiresAt: string;
}

export type AuthStatus = 'logged_out' | 'requires_2fa' | 'locked' | 'unlocked';

export interface ExtensionStateSnapshot {
  status: AuthStatus;
  user: ExtensionUser | null;
  credentialCount: number;
  lastSyncedAt: string | null;
  settings: ExtensionSettings;
  pendingTwoFactorToken?: boolean;
  activeTabUrl?: string | null;
  matchingCredentials?: ExtensionCredential[];
  allCredentials?: ExtensionCredential[];
  error?: string | null;
}

export type ExtensionMessage =
  | { type: 'GET_STATE'; tabUrl?: string }
  | { type: 'LOGIN'; email: string; masterPassword: string; totpCode?: string }
  | { type: 'VERIFY_2FA'; code: string; isRecovery?: boolean }
  | { type: 'UNLOCK'; masterPassword: string }
  | { type: 'LOCK' }
  | { type: 'LOGOUT' }
  | { type: 'SYNC_VAULT' }
  | { type: 'PING_ACTIVITY' }
  | { type: 'UPDATE_SETTINGS'; settings: Partial<ExtensionSettings> }
  | { type: 'FILL_CREDENTIAL'; tabId: number; tabUrl: string; credentialId: string }
  | { type: 'DETECT_LOGIN_FORM'; tabId: number; tabUrl: string }
  | { type: 'VAULT_LOCKED' };

export type ContentMessage =
  | { type: 'VAULTIFY_CS_DETECT_FORM' }
  | { type: 'VAULTIFY_CS_FILL_FORM'; username: string; password: string };


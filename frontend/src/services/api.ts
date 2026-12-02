import {
  ApiResponse,
  User,
  VaultMetadata,
  SessionItem,
  SecurityEventItem,
} from '../types';

const API_BASE =
  import.meta.env.VITE_API_BASE_URL ||
  import.meta.env.VITE_API_URL ||
  (import.meta.env.DEV ? 'http://localhost:5000/api' : '/api');

async function request<T>(
  endpoint: string,
  options: RequestInit = {}
): Promise<ApiResponse<T>> {
  const url = `${API_BASE}${endpoint.startsWith('/') ? endpoint : `/${endpoint}`}`;

  const headers: HeadersInit = {
    'Content-Type': 'application/json',
    ...(options.headers || {}),
  };

  const response = await fetch(url, {
    ...options,
    headers,
    credentials: 'include', // Automatically send and receive HttpOnly session cookies
  });

  let data: ApiResponse<T>;
  try {
    data = await response.json();
  } catch {
    throw new Error(`HTTP Error ${response.status}: ${response.statusText}`);
  }

  if (!response.ok || !data.success) {
    const errorMsg = data.error?.message || data.message || `Request failed with status ${response.status}`;
    const err = new Error(errorMsg);
    (err as any).code = data.error?.code || 'API_ERROR';
    (err as any).details = data.error?.details;
    (err as any).status = response.status;
    throw err;
  }

  return data;
}

export const api = {
  // System
  health: () => request<{ message: string; version: string }>('/health'),

  // Authentication
  auth: {
    register: (body: { name: string; email: string; authSalt: string; authVerifier: string }) =>
      request<User>('/auth/register', {
        method: 'POST',
        body: JSON.stringify(body),
      }),

    challenge: (email: string) =>
      request<{ challenge: string; authSalt: string; twoFactorRequired?: boolean }>('/auth/challenge', {
        method: 'POST',
        body: JSON.stringify({ email }),
      }),

    login: (body: { email: string; challenge: string; clientResponse: string; totpCode?: string }) =>
      request<{ user: User; session: { id: string; expiresAt: string } }>('/auth/login', {
        method: 'POST',
        body: JSON.stringify(body),
      }),

    refresh: () =>
      request<{ sessionId: string; expiresAt: string; user: User }>('/auth/refresh', {
        method: 'POST',
      }),

    logout: () =>
      request<null>('/auth/logout', {
        method: 'POST',
      }),

    me: () => request<User>('/auth/me'),

    twoFactor: {
      setup: () =>
        request<{
          secret: string;
          otpAuthUrl: string;
          qrCodeDataUrl?: string;
          recoveryCodes: string[];
        }>('/2fa/setup', {
          method: 'POST',
        }),

      enable: (code: string) =>
        request<{ success: boolean; message: string }>('/2fa/verify', {
          method: 'POST',
          body: JSON.stringify({ code }),
        }),

      verify: (body: { twoFactorToken?: string; code: string }) =>
        request<{
          success?: boolean;
          message?: string;
          user?: User;
          session?: { id: string; expiresAt: string };
        }>('/2fa/verify', {
          method: 'POST',
          body: JSON.stringify(body),
        }),

      disable: (
        input: string | { code?: string; challenge?: string; clientResponse?: string }
      ) =>
        request<{ success: boolean; message: string }>('/2fa/disable', {
          method: 'POST',
          body: JSON.stringify(typeof input === 'string' ? { code: input } : input),
        }),

      verifyRecovery: (body: { twoFactorToken?: string; recoveryCode: string }) =>
        request<{
          verified?: boolean;
          user?: User;
          session?: { id: string; expiresAt: string };
        }>('/2fa/recovery/verify', {
          method: 'POST',
          body: JSON.stringify(body),
        }),

      regenerateRecovery: (
        input: string | { code?: string; challenge?: string; clientResponse?: string }
      ) =>
        request<{ recoveryCodes: string[] }>('/2fa/recovery/regenerate', {
          method: 'POST',
          body: JSON.stringify(typeof input === 'string' ? { code: input } : input),
        }),
    },
  },

  // Encrypted Vault Storage (Blind store)
  vault: {
    get: () => request<VaultMetadata>('/vault'),

    update: (expectedVersion: number, encryptedPayload: unknown) =>
      request<{ id: string; version: number; updatedAt: string }>('/vault', {
        method: 'PUT',
        body: JSON.stringify({ expectedVersion, encryptedPayload }),
      }),

    initialize: () =>
      request<{ id: string; version: number }>('/vault', {
        method: 'POST',
      }),
  },

  // User Profile
  user: {
    getProfile: () => request<User>('/user/profile'),

    updateProfile: (name: string) =>
      request<User>('/user/profile', {
        method: 'PUT',
        body: JSON.stringify({ name }),
      }),

    getSecurity: () =>
      request<{
        twoFactorEnabled: boolean;
        accountCreatedAt: string;
        activeSessionsCount: number;
        lastSecurityEvent?: { eventType: string; timestamp: string };
      }>('/user/security'),
  },

  // Security & Sessions
  security: {
    getSessions: () => request<SessionItem[]>('/security/sessions'),

    revokeSession: (id: string) =>
      request<{ success: boolean; message: string }>(`/security/sessions/${id}`, {
        method: 'DELETE',
      }),

    revokeAllOtherSessions: () =>
      request<{ success: boolean; revokedCount: number; message: string }>('/security/sessions', {
        method: 'DELETE',
      }),

    getEvents: () => request<SecurityEventItem[]>('/security/events'),

    recordVaultLocked: (reason: 'manual' | 'auto_lock' = 'manual') =>
      request<{ success: boolean }>('/security/events/vault-locked', {
        method: 'POST',
        body: JSON.stringify({ reason }),
      }),
  },
};

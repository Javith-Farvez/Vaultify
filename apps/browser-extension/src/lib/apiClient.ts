import { ExtensionUser } from '../types/extension';

export class ExtensionApiError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly twoFactorRequired?: boolean;
  public readonly twoFactorToken?: string;

  constructor(
    message: string,
    status: number,
    code = 'API_ERROR',
    extras?: { twoFactorRequired?: boolean; twoFactorToken?: string }
  ) {
    super(message);
    this.name = 'ExtensionApiError';
    this.status = status;
    this.code = code;
    this.twoFactorRequired = extras?.twoFactorRequired;
    this.twoFactorToken = extras?.twoFactorToken;
  }
}

async function apiFetch<T>(
  apiBaseUrl: string,
  path: string,
  options: { method?: string; body?: unknown; token?: string | null } = {}
): Promise<T> {
  const url = `${apiBaseUrl.replace(/\/+$/, '')}${path.startsWith('/') ? path : `/${path}`}`;
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Vaultify-Client': 'browser-extension',
  };
  if (options.token) {
    headers['Authorization'] = `Bearer ${options.token}`;
  }

  const res = await fetch(url, {
    method: options.method || 'GET',
    headers,
    credentials: 'omit', // Extension uses explicit Bearer session token isolated from tab cookies
    ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
  });

  let parsed: any;
  try {
    parsed = await res.json();
  } catch {
    throw new ExtensionApiError(`HTTP ${res.status}`, res.status);
  }

  if (!res.ok || !parsed.success) {
    throw new ExtensionApiError(
      parsed?.error?.message || parsed?.message || `Request failed (${res.status})`,
      res.status,
      parsed?.error?.code || 'API_ERROR',
      {
        twoFactorRequired: Boolean(parsed?.error?.details?.twoFactorRequired),
        twoFactorToken: parsed?.error?.details?.twoFactorToken,
      }
    );
  }

  return parsed.data as T;
}

export const extensionApi = {
  requestChallenge: (apiBaseUrl: string, email: string) =>
    apiFetch<{ challenge: string; authSalt: string; twoFactorRequired?: boolean }>(
      apiBaseUrl,
      '/auth/challenge',
      { method: 'POST', body: { email } }
    ),

  login: (
    apiBaseUrl: string,
    body: { email: string; challenge: string; clientResponse: string; totpCode?: string }
  ) =>
    apiFetch<{
      user: ExtensionUser;
      session: { id: string; expiresAt: string };
      token?: string;
    }>(apiBaseUrl, '/auth/login', { method: 'POST', body }),

  verify2FA: (
    apiBaseUrl: string,
    body: { twoFactorToken: string; code: string }
  ) =>
    apiFetch<{
      user: ExtensionUser;
      session: { id: string; expiresAt: string };
      token?: string;
    }>(apiBaseUrl, '/2fa/verify', { method: 'POST', body }),

  verifyRecovery: (
    apiBaseUrl: string,
    body: { twoFactorToken: string; recoveryCode: string }
  ) =>
    apiFetch<{
      user: ExtensionUser;
      session: { id: string; expiresAt: string };
      token?: string;
    }>(apiBaseUrl, '/2fa/recovery/verify', { method: 'POST', body }),

  me: (apiBaseUrl: string, token: string) =>
    apiFetch<ExtensionUser>(apiBaseUrl, '/auth/me', { token }),

  logout: (apiBaseUrl: string, token: string) =>
    apiFetch<null>(apiBaseUrl, '/auth/logout', { method: 'POST', token }),

  getVault: (apiBaseUrl: string, token: string) =>
    apiFetch<{
      id: string;
      version: number;
      encryptedPayload: any;
      updatedAt: string;
    }>(apiBaseUrl, '/vault', { token }),
};


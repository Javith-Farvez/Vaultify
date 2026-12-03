import {
  MobileSettings,
  SecurityEventItem,
  SessionItem,
  UserProfile,
} from '../types/vault';

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public code?: string,
    public details?: unknown
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export interface ChallengeResponse {
  challenge: string;
  authSalt: string;
  salt?: string;
  twoFactorRequired?: boolean;
  expiresAt: string;
}

export interface LoginResult {
  requires2FA?: boolean;
  twoFactorToken?: string;
  user?: UserProfile;
  session?: { id: string; expiresAt: string };
  token?: string;
}

export interface RemoteVaultPayload {
  id: string;
  userId: string;
  version: number;
  encryptedPayload: unknown;
  createdAt: string;
  updatedAt: string;
}

export type FetchLike = typeof fetch;

export class MobileApiClient {
  constructor(private fetchFn: FetchLike = fetch) {}

  private normalizeBaseUrl(apiUrl: string): string {
    return apiUrl.replace(/\/+$/, '');
  }

  private async request<T>(
    apiUrl: string,
    path: string,
    options: RequestInit & { token?: string } = {}
  ): Promise<T> {
    const { token, headers, ...rest } = options;
    const url = `${this.normalizeBaseUrl(apiUrl)}${path}`;

    const mergedHeaders: Record<string, string> = {
      'Content-Type': 'application/json',
      'X-Vaultify-Client': 'mobile-app',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(headers as Record<string, string> | undefined),
    };

    const res = await this.fetchFn(url, {
      ...rest,
      headers: mergedHeaders,
    });

    const text = await res.text();
    let parsed: any = null;
    try {
      parsed = text ? JSON.parse(text) : null;
    } catch {
      parsed = null;
    }

    if (!res.ok) {
      const msg =
        parsed?.message || parsed?.error?.message || parsed?.error || `HTTP ${res.status}`;
      const code = parsed?.code || parsed?.error?.code;
      throw new ApiError(String(msg), res.status, code, parsed);
    }

    return (parsed && parsed.data !== undefined ? parsed.data : parsed) as T;
  }

  public register(
    apiUrl: string,
    body: {
      name: string;
      email: string;
      authSalt: string;
      authVerifier: string;
    }
  ): Promise<{ id: string; email: string; name: string }> {
    return this.request(apiUrl, '/auth/register', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  }

  public requestChallenge(apiUrl: string, email: string): Promise<ChallengeResponse> {
    return this.request(apiUrl, '/auth/challenge', {
      method: 'POST',
      body: JSON.stringify({ email }),
    });
  }

  public login(
    apiUrl: string,
    body: {
      email: string;
      challenge: string;
      clientResponse: string;
      totpCode?: string;
    }
  ): Promise<LoginResult> {
    return this.request(apiUrl, '/auth/login', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  }

  public verify2FA(
    apiUrl: string,
    body: { twoFactorToken: string; code: string }
  ): Promise<LoginResult> {
    return this.request(apiUrl, '/2fa/verify', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  }

  public verifyRecoveryCode(
    apiUrl: string,
    body: { twoFactorToken: string; recoveryCode: string }
  ): Promise<LoginResult> {
    return this.request(apiUrl, '/2fa/recovery/verify', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  }

  public setup2FA(apiUrl: string, token: string): Promise<{
    secret: string;
    otpauthUrl: string;
    qrDataUrl?: string;
  }> {
    return this.request(apiUrl, '/2fa/setup', {
      method: 'POST',
      token,
      body: JSON.stringify({}),
    });
  }

  public enable2FA(
    apiUrl: string,
    token: string,
    code: string
  ): Promise<{ enabled: boolean; recoveryCodes: string[] }> {
    return this.request(apiUrl, '/auth/2fa/enable', {
      method: 'POST',
      token,
      body: JSON.stringify({ token: code, code }),
    });
  }

  public disable2FA(apiUrl: string, token: string, code: string): Promise<{ enabled: boolean }> {
    return this.request(apiUrl, '/2fa/disable', {
      method: 'POST',
      token,
      body: JSON.stringify({ token: code, code }),
    });
  }

  public logout(apiUrl: string, token: string): Promise<null> {
    return this.request(apiUrl, '/auth/logout', {
      method: 'POST',
      token,
    });
  }

  public getProfile(apiUrl: string, token: string): Promise<UserProfile> {
    return this.request(apiUrl, '/user/profile', {
      method: 'GET',
      token,
    });
  }

  public changeMasterPassword(
    apiUrl: string,
    token: string,
    body: {
      challenge: string;
      currentClientResponse: string;
      newAuthSalt: string;
      newAuthVerifier: string;
      expectedVaultVersion: number;
      newEncryptedVault: unknown;
    }
  ): Promise<{ vaultVersion: number; updatedAt: string; revokedOtherSessions: number }> {
    return this.request(apiUrl, '/auth/change-password', {
      method: 'POST',
      token,
      body: JSON.stringify(body),
    });
  }

  public getVault(apiUrl: string, token: string): Promise<RemoteVaultPayload> {
    return this.request(apiUrl, '/vault', {
      method: 'GET',
      token,
    });
  }

  public updateVault(
    apiUrl: string,
    token: string,
    expectedVersion: number,
    encryptedPayload: unknown
  ): Promise<RemoteVaultPayload> {
    return this.request(apiUrl, '/vault', {
      method: 'PUT',
      token,
      body: JSON.stringify({ expectedVersion, encryptedPayload }),
    });
  }

  public getSessions(apiUrl: string, token: string): Promise<SessionItem[]> {
    return this.request(apiUrl, '/security/sessions', {
      method: 'GET',
      token,
    });
  }

  public revokeSession(apiUrl: string, token: string, sessionId: string): Promise<unknown> {
    return this.request(apiUrl, `/security/sessions/${sessionId}`, {
      method: 'DELETE',
      token,
    });
  }

  public revokeAllOtherSessions(apiUrl: string, token: string): Promise<unknown> {
    return this.request(apiUrl, '/security/sessions', {
      method: 'DELETE',
      token,
    });
  }

  public getSecurityEvents(apiUrl: string, token: string): Promise<SecurityEventItem[]> {
    return this.request(apiUrl, '/security/events', {
      method: 'GET',
      token,
    });
  }

  public recordVaultLocked(
    apiUrl: string,
    token: string,
    reason: 'manual' | 'auto_lock'
  ): Promise<unknown> {
    return this.request(apiUrl, '/security/events/vault-locked', {
      method: 'POST',
      token,
      body: JSON.stringify({ reason }),
    });
  }

  public getNotificationPreferences(
    apiUrl: string,
    token: string
  ): Promise<Record<string, boolean>> {
    return this.request(apiUrl, '/user/notifications/preferences', {
      method: 'GET',
      token,
    });
  }

  public updateNotificationPreferences(
    apiUrl: string,
    token: string,
    prefs: MobileSettings['notificationPrefs']
  ): Promise<Record<string, boolean>> {
    return this.request(apiUrl, '/user/notifications/preferences', {
      method: 'PUT',
      token,
      body: JSON.stringify({
        newLogin: prefs.newLogin,
        newSession: prefs.newLogin,
        twoFactorChanges: prefs.securityChanges,
        sharingEvents: prefs.sharingEvents,
        emergencyRequests: prefs.emergencyRequests,
        syncFailures: prefs.syncAlerts,
      }),
    });
  }
}

export const mobileApi = new MobileApiClient();


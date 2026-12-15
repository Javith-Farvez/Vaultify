import {
  MobileSettings,
  SecurityEventItem,
  SessionItem,
  UserProfile,
} from '../types/vault';
import { getOriginForDisplay, validateApiBaseUrl } from '../lib/network/apiUrl';
import { logRegistrationStage } from '../lib/diagnostics/devLogger';

export const DEFAULT_API_TIMEOUT_MS = 35000;
export const HEALTH_CHECK_TIMEOUT_MS = 35000;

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
  expiresAt?: string;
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

export interface MobileApiClientOptions {
  timeoutMs?: number;
  platformOS?: string;
}

function formatNetworkFailure(err: unknown, normalizedBaseUrl: string): ApiError {
  const origin = getOriginForDisplay(normalizedBaseUrl);
  const rawMessage = err instanceof Error ? err.message : String(err || '');
  const lower = rawMessage.toLowerCase();

  if (
    (err instanceof Error && err.name === 'AbortError') ||
    lower.includes('aborted') ||
    lower.includes('timeout')
  ) {
    return new ApiError(
      `Request timed out reaching the Vaultify server (${origin}). If your server is on Render Free tier, a cold-start wake-up can take 20–35 seconds — wait a moment and tap Retry.`,
      0,
      'REQUEST_TIMEOUT'
    );
  }

  if (
    lower.includes('certificate') ||
    lower.includes('ssl') ||
    lower.includes('tls') ||
    lower.includes('trust anchor')
  ) {
    return new ApiError(
      `Secure HTTPS connection failed for ${origin}. Verify the server SSL/TLS certificate is valid and trusted by Android.`,
      0,
      'TLS_ERROR'
    );
  }

  if (lower.includes('cleartext')) {
    return new ApiError(
      `Android network security blocked plain HTTP traffic to ${origin}. Use an HTTPS server URL or check network configuration.`,
      0,
      'CLEARTEXT_BLOCKED'
    );
  }

  if (lower.includes('unable to resolve host') || lower.includes('enotfound')) {
    return new ApiError(
      `Cannot resolve server hostname (${origin}). Verify the API URL spelling and internet or Wi-Fi connectivity.`,
      0,
      'DNS_ERROR'
    );
  }

  return new ApiError(
    `Unable to reach Vaultify server (${origin}). Confirm the backend is running, reachable on your network, and the API URL is correct.`,
    0,
    'NETWORK_ERROR'
  );
}

function extractValidationDetails(details: unknown): string {
  if (!Array.isArray(details) || details.length === 0) return '';
  const messages = details
    .map((item: any) => {
      if (!item || typeof item !== 'object') return '';
      const field = typeof item.field === 'string' && item.field ? `${item.field}: ` : '';
      const msg = typeof item.message === 'string' ? item.message : '';
      return msg ? `${field}${msg}` : '';
    })
    .filter(Boolean);
  return messages.join('; ');
}

export class MobileApiClient {
  private readonly timeoutMs: number;
  private readonly platformOS?: string;
  private readonly inFlightHealthChecks = new Map<string, Promise<{ status?: string; message?: string; database?: string }>>();

  constructor(
    private fetchFn: FetchLike = fetch,
    options: MobileApiClientOptions = {}
  ) {
    this.timeoutMs = options.timeoutMs ?? DEFAULT_API_TIMEOUT_MS;
    this.platformOS = options.platformOS;
  }

  private normalizeBaseUrl(apiUrl: string): string {
    return validateApiBaseUrl(apiUrl, { platformOS: this.platformOS });
  }

  private async request<T>(
    apiUrl: string,
    path: string,
    options: RequestInit & { token?: string; timeoutMs?: number } = {}
  ): Promise<T> {
    let baseUrl: string;
    try {
      baseUrl = this.normalizeBaseUrl(apiUrl);
    } catch (err) {
      throw new ApiError(
        err instanceof Error ? err.message : 'Invalid Vaultify server URL',
        0,
        'INVALID_API_URL'
      );
    }

    const { token, headers, timeoutMs, signal: externalSignal, ...rest } = options;
    const url = `${baseUrl}${path}`;

    const mergedHeaders: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'X-Vaultify-Client': 'mobile-app',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(headers as Record<string, string> | undefined),
    };

    const effectiveTimeout = timeoutMs ?? this.timeoutMs;
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    let timedOut = false;
    let timer: ReturnType<typeof setTimeout> | null = null;

    if (controller && effectiveTimeout > 0) {
      timer = setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, effectiveTimeout);
    }

    if (controller && externalSignal) {
      if (externalSignal.aborted) {
        controller.abort();
      } else {
        externalSignal.addEventListener('abort', () => controller.abort(), { once: true });
      }
    }

    const startedAt = Date.now();
    const method = (rest.method || 'GET').toUpperCase();
    logRegistrationStage('api.request.start', { method, path, origin: getOriginForDisplay(baseUrl) });

    let res: Response;
    try {
      res = await this.fetchFn(url, {
        ...rest,
        headers: mergedHeaders,
        ...(controller ? { signal: controller.signal } : {}),
      });
    } catch (err) {
      const apiErr = timedOut
        ? formatNetworkFailure(new Error('timeout'), baseUrl)
        : formatNetworkFailure(err, baseUrl);
      logRegistrationStage('api.request.network_error', {
        method,
        path,
        code: apiErr.code,
        durationMs: Date.now() - startedAt,
      });
      throw apiErr;
    } finally {
      if (timer) {
        clearTimeout(timer);
      }
    }

    const text = await res.text();
    let parsed: any = null;
    try {
      parsed = text ? JSON.parse(text) : null;
    } catch {
      parsed = null;
    }

    if (!res.ok || (parsed && parsed.success === false)) {
      const baseMsg =
        parsed?.message ||
        parsed?.error?.message ||
        (typeof parsed?.error === 'string' ? parsed.error : null) ||
        (res.status >= 500
          ? `Vaultify server error (HTTP ${res.status}). Please try again shortly.`
          : `Request failed (HTTP ${res.status})`);
      const detailSummary = extractValidationDetails(parsed?.error?.details ?? parsed?.details);
      const msg = detailSummary ? `${String(baseMsg)}: ${detailSummary}` : String(baseMsg);
      const code = parsed?.code || parsed?.error?.code;
      logRegistrationStage('api.request.http_error', {
        method,
        path,
        status: res.status,
        code,
        durationMs: Date.now() - startedAt,
      });
      throw new ApiError(msg, res.status, code, parsed?.error?.details ?? parsed);
    }

    logRegistrationStage('api.request.success', {
      method,
      path,
      status: res.status,
      durationMs: Date.now() - startedAt,
    });
    return (parsed && parsed.data !== undefined ? parsed.data : parsed) as T;
  }

  public checkHealth(apiUrl: string): Promise<{ status?: string; message?: string; database?: string }> {
    const cacheKey = apiUrl.trim();
    const existing = this.inFlightHealthChecks.get(cacheKey);
    if (existing) {
      return existing;
    }
    const req = this.request<{ status?: string; message?: string; database?: string }>(apiUrl, '/health', {
      method: 'GET',
      timeoutMs: this.timeoutMs === DEFAULT_API_TIMEOUT_MS ? HEALTH_CHECK_TIMEOUT_MS : this.timeoutMs,
    }).finally(() => {
      this.inFlightHealthChecks.delete(cacheKey);
    });
    this.inFlightHealthChecks.set(cacheKey, req);
    return req;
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
    otpAuthUrl?: string;
    otpauthUrl: string;
    qrCodeDataUrl?: string;
    qrDataUrl?: string;
    recoveryCodes?: string[];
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
  ): Promise<{ success?: boolean; enabled: boolean; message?: string; recoveryCodes?: string[] }> {
    return this.request(apiUrl, '/auth/2fa/enable', {
      method: 'POST',
      token,
      body: JSON.stringify({ token: code, code }),
    });
  }

  public disable2FA(
    apiUrl: string,
    token: string,
    reauth: string | { code?: string; challenge?: string; clientResponse?: string }
  ): Promise<{ success?: boolean; enabled: boolean; message?: string }> {
    const body =
      typeof reauth === 'string'
        ? { token: reauth, code: reauth }
        : {
            ...(reauth.code ? { token: reauth.code, code: reauth.code } : {}),
            ...(reauth.challenge ? { challenge: reauth.challenge } : {}),
            ...(reauth.clientResponse ? { clientResponse: reauth.clientResponse } : {}),
          };
    return this.request(apiUrl, '/2fa/disable', {
      method: 'POST',
      token,
      body: JSON.stringify(body),
    });
  }

  public regenerateRecoveryCodes(
    apiUrl: string,
    token: string,
    reauth: { code?: string; challenge?: string; clientResponse?: string }
  ): Promise<{ recoveryCodes: string[] }> {
    return this.request(apiUrl, '/2fa/recovery/regenerate', {
      method: 'POST',
      token,
      body: JSON.stringify(reauth),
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
  ): Promise<{ id: string; version: number; updatedAt: string }> {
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


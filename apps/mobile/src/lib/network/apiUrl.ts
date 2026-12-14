/**
 * Resolves and validates Vaultify mobile API base URLs across production HTTPS
 * deployments and local LAN development environments.
 */

export function getRuntimePlatformOS(): string {
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const rn = require('react-native');
    if (rn?.Platform?.OS) {
      return String(rn.Platform.OS);
    }
  } catch {
    // Running inside Node / Vitest without React Native runtime
  }
  return 'node';
}

export function isLoopbackHostname(hostname: string): boolean {
  const clean = hostname.replace(/^\[|\]$/g, '').trim().toLowerCase();
  return (
    clean === 'localhost' ||
    clean === '127.0.0.1' ||
    clean === '::1' ||
    clean === '0.0.0.0' ||
    clean.endsWith('.localhost')
  );
}

export function isPrivateLanHostname(hostname: string): boolean {
  const clean = hostname.replace(/^\[|\]$/g, '').trim().toLowerCase();
  if (isLoopbackHostname(clean)) {
    return true;
  }

  const ipv4Match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(clean);
  if (!ipv4Match) {
    return false;
  }

  const octets = ipv4Match.slice(1).map((part) => Number.parseInt(part, 10));
  if (octets.some((o) => Number.isNaN(o) || o < 0 || o > 255)) {
    return false;
  }

  const [a, b] = octets;
  if (a === 10) return true; // 10.0.0.0/8 (includes 10.0.2.2 Android emulator bridge)
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  return false;
}

export function normalizeApiBaseUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  const parsed = new URL(trimmed);
  const cleanPath = parsed.pathname.replace(/\/+$/, '');
  const apiPath = cleanPath === '' ? '/api' : cleanPath;
  return `${parsed.origin}${apiPath}`;
}

export function validateApiBaseUrl(
  rawUrl: string,
  options: { platformOS?: string } = {}
): string {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) {
    throw new Error(
      "Vaultify Server URL is not configured. Enter your production HTTPS API URL or your PC's LAN IP (e.g. http://192.168.x.x:5000/api)."
    );
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error(
      'Invalid Server URL format. Include http:// or https:// (for example, https://api.example.com/api).'
    );
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Server URL must begin with https:// or http://.');
  }

  if (parsed.username || parsed.password) {
    throw new Error('Server URL must not contain embedded username or password credentials.');
  }

  const platformOS = options.platformOS ?? getRuntimePlatformOS();
  if (platformOS === 'android' && isLoopbackHostname(parsed.hostname)) {
    throw new Error(
      "Android devices cannot reach your PC using localhost or 127.0.0.1. Enter your HTTPS server URL or your PC's Wi-Fi LAN IP (e.g. http://<PC-LAN-IP>:5000/api)."
    );
  }

  if (parsed.protocol === 'http:' && !isPrivateLanHostname(parsed.hostname)) {
    throw new Error(
      'HTTPS is required for non-local Vaultify servers to protect your traffic and tokens in transit.'
    );
  }

  return normalizeApiBaseUrl(trimmed);
}

export function getOriginForDisplay(rawUrl: string): string {
  try {
    return new URL(rawUrl.trim()).origin;
  } catch {
    return rawUrl.trim() || 'configured server';
  }
}

function getDefaultMobileApiUrlFromEnv(): string {
  // Direct member expressions enable Expo/Metro Babel inlining of EXPO_PUBLIC_API_URL and NODE_ENV.
  const rawUrl =
    typeof process !== 'undefined' ? process.env.EXPO_PUBLIC_API_URL : undefined;
  const envUrl = typeof rawUrl === 'string' ? rawUrl.trim() : '';
  const nodeEnv = typeof process !== 'undefined' ? process.env.NODE_ENV : undefined;

  if (envUrl) {
    try {
      const normalized = validateApiBaseUrl(envUrl);
      if (nodeEnv === 'production' && !normalized.startsWith('https://')) {
        // Production builds must never bake plaintext HTTP or LAN URLs as defaults.
        return '';
      }
      return normalized;
    } catch {
      // Ignore invalid or loopback URLs on Android builds
      return '';
    }
  }

  // Only provide localhost default in Node/Vitest test environments (never in RN Metro builds).
  if (typeof __DEV__ === 'undefined' && typeof process !== 'undefined' && process.env.NODE_ENV === 'test') {
    return 'http://localhost:5000/api';
  }

  // Never bake localhost/127.0.0.1 or a temporary LAN IP into source for production builds.
  return '';
}

export function getDefaultMobileApiUrl(): string {
  return getDefaultMobileApiUrlFromEnv();
}


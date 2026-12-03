import { ExtensionCredential } from '../types/extension';

export interface MatchResult {
  matched: boolean;
  matchType: 'exact_origin' | 'same_site_subdomain' | 'none';
}

const IPV4_REGEX = /^\d{1,3}(\.\d{1,3}){3}$/;

export function parseSafeHttpUrl(rawUrl?: string | null): URL | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  try {
    const withScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(trimmed)
      ? trimmed
      : `https://${trimmed}`;
    const parsed = new URL(withScheme);

    const isLoopback =
      parsed.hostname === 'localhost' ||
      parsed.hostname === '127.0.0.1' ||
      parsed.hostname === '[::1]';

    if (parsed.protocol === 'https:') return parsed;
    if (parsed.protocol === 'http:' && isLoopback) return parsed;
    return null;
  } catch {
    return null;
  }
}

/**
 * Extracts normalized registrable host suffix safely for subdomain comparison.
 * Rejects IPv4, IPv6, single-label hosts, and loose substring tricks (evil-github.com).
 */
function isSafeSubdomainOf(tabHost: string, savedHost: string): boolean {
  if (
    tabHost === 'localhost' ||
    savedHost === 'localhost' ||
    IPV4_REGEX.test(tabHost) ||
    IPV4_REGEX.test(savedHost) ||
    tabHost.includes(':') ||
    savedHost.includes(':')
  ) {
    return false;
  }

  const tabParts = tabHost.toLowerCase().split('.').filter(Boolean);
  const savedParts = savedHost.toLowerCase().split('.').filter(Boolean);

  if (tabParts.length < 2 || savedParts.length < 2) return false;
  if (tabHost.toLowerCase() === savedHost.toLowerCase()) return true;

  // Allow login.example.com when credential saved for example.com (and vice versa only if parent shares >=2 trailing labels & exact saved domain suffix)
  if (tabHost.toLowerCase().endsWith(`.${savedHost.toLowerCase()}`)) {
    return savedParts.length >= 2;
  }
  return false;
}

/**
 * Strictly determines whether a saved vault credential matches the active browser tab URL.
 * Rejects non-HTTPS external sites, IP mismatches, and loose substring patterns.
 */
export function matchCredentialToTabUrl(
  credentialUrl: string | undefined | null,
  tabUrl: string | undefined | null,
  allowSubdomainMatch = false
): MatchResult {
  const saved = parseSafeHttpUrl(credentialUrl);
  const active = parseSafeHttpUrl(tabUrl);

  if (!saved || !active) {
    return { matched: false, matchType: 'none' };
  }

  // Exact origin (scheme + hostname + port) always matches cleanly
  if (saved.origin === active.origin) {
    return { matched: true, matchType: 'exact_origin' };
  }

  // Prevent https -> http downgrade attacks
  if (saved.protocol !== active.protocol) {
    return { matched: false, matchType: 'none' };
  }

  if (allowSubdomainMatch && isSafeSubdomainOf(active.hostname, saved.hostname)) {
    return { matched: true, matchType: 'same_site_subdomain' };
  }

  return { matched: false, matchType: 'none' };
}

export function findMatchingCredentials(
  credentials: ExtensionCredential[],
  tabUrl: string | undefined | null,
  allowSubdomainMatch = false
): ExtensionCredential[] {
  return credentials.filter(
    (cred) => matchCredentialToTabUrl(cred.url, tabUrl, allowSubdomainMatch).matched
  );
}


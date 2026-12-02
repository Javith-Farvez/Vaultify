import { VaultItem } from '../../types';

export interface BreachLookupResult {
  itemId: string;
  itemTitle: string;
  exposed: boolean;
  breachCount: number;
  error?: string;
}

export interface VaultBreachSummary {
  checkedCount: number;
  exposedCount: number;
  safeCount: number;
  errorCount: number;
  lastCheckedAt: string;
  results: Record<string, BreachLookupResult>;
}

/**
 * Computes uppercase SHA-1 hex digest locally in browser memory.
 * Note: SHA-1 is used strictly because the Have I Been Pwned k-Anonymity
 * Range API indexes its dataset by SHA-1 prefix. Vault encryption and password
 * storage use AES-256-GCM and PBKDF2-SHA-512, never SHA-1.
 */
async function sha1HexUpper(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-1', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase();
}

/**
 * Privacy-preserving k-Anonymity check against HIBP Pwned Passwords Range API.
 * Only the first 5 hex characters of the SHA-1 hash leave the browser.
 */
export async function checkPasswordBreachKAnonymity(
  password: string,
  fetchFn: typeof fetch = fetch
): Promise<{ exposed: boolean; breachCount: number; prefixSent: string }> {
  if (!password) {
    return { exposed: false, breachCount: 0, prefixSent: '' };
  }

  const fullHash = await sha1HexUpper(password);
  const prefix = fullHash.slice(0, 5);
  const suffix = fullHash.slice(5);

  const response = await fetchFn(`https://api.pwnedpasswords.com/range/${prefix}`, {
    method: 'GET',
    headers: {
      'Add-Padding': 'true',
    },
  });

  if (!response.ok) {
    throw new Error(`Breach check service returned HTTP ${response.status}`);
  }

  const body = await response.text();
  const lines = body.split(/\r?\n/);

  for (const line of lines) {
    const [lineSuffix, countStr] = line.split(':');
    if (lineSuffix && lineSuffix.trim().toUpperCase() === suffix) {
      const count = Number.parseInt(countStr?.trim() || '0', 10);
      return {
        exposed: count > 0,
        breachCount: Number.isNaN(count) ? 1 : count,
        prefixSent: prefix,
      };
    }
  }

  return { exposed: false, breachCount: 0, prefixSent: prefix };
}

/**
 * Runs k-Anonymity breach checks across all login entries in the decrypted vault.
 * Handles API unavailability honestly without throwing on individual item failures.
 */
export async function checkVaultBreaches(
  items: VaultItem[],
  fetchFn: typeof fetch = fetch
): Promise<VaultBreachSummary> {
  const logins = items.filter((i) => i.type === 'login' && i.password);
  const results: Record<string, BreachLookupResult> = {};
  let exposedCount = 0;
  let safeCount = 0;
  let errorCount = 0;

  for (const item of logins) {
    try {
      const check = await checkPasswordBreachKAnonymity(item.password!, fetchFn);
      results[item.id] = {
        itemId: item.id,
        itemTitle: item.title,
        exposed: check.exposed,
        breachCount: check.breachCount,
      };
      if (check.exposed) exposedCount++;
      else safeCount++;
    } catch (err: any) {
      errorCount++;
      results[item.id] = {
        itemId: item.id,
        itemTitle: item.title,
        exposed: false,
        breachCount: 0,
        error: err?.message || 'Breach lookup unavailable',
      };
    }
  }

  return {
    checkedCount: logins.length,
    exposedCount,
    safeCount,
    errorCount,
    lastCheckedAt: new Date().toISOString(),
    results,
  };
}


import { sha1Hex } from '../crypto/core';

export interface BreachCheckResult {
  itemId: string;
  title: string;
  breached: boolean;
  count: number;
  checked: boolean;
  error?: string;
}

export interface BreachScanSummary {
  checkedCount: number;
  uncheckedCount: number;
  breachedItems: BreachCheckResult[];
  results: BreachCheckResult[];
}

/**
 * Privacy-preserving k-Anonymity check against HaveIBeenPwned Range API.
 * Computes SHA-1 locally, sends ONLY the 5-character hash prefix,
 * and matches full hash suffixes completely on device.
 */
export async function checkSinglePasswordBreach(
  password: string,
  fetchFn: typeof fetch = fetch
): Promise<{ breached: boolean; count: number }> {
  const hashUpper = sha1Hex(password).toUpperCase();
  const prefix = hashUpper.slice(0, 5);
  const suffix = hashUpper.slice(5);

  const response = await fetchFn(`https://api.pwnedpasswords.com/range/${prefix}`, {
    method: 'GET',
    headers: {
      'Add-Padding': 'true',
      'User-Agent': 'Vaultify-Mobile/1.0',
    },
  });

  if (!response.ok) {
    throw new Error(`HIBP range API failed with HTTP ${response.status}`);
  }

  const bodyText = await response.text();
  const lines = bodyText.split(/\r?\n/);
  for (const line of lines) {
    const [lineSuffix, countStr] = line.split(':');
    if (lineSuffix && lineSuffix.trim().toUpperCase() === suffix) {
      const parsedCount = Number.parseInt((countStr || '0').trim(), 10);
      if (parsedCount > 0) {
        return { breached: true, count: parsedCount };
      }
    }
  }

  return { breached: false, count: 0 };
}

export async function runVaultBreachScan(
  logins: Array<{ id: string; title: string; password?: string }>,
  fetchFn: typeof fetch = fetch
): Promise<BreachScanSummary> {
  const results: BreachCheckResult[] = [];
  let checkedCount = 0;
  let uncheckedCount = 0;

  // Deduplicate identical prefix queries locally to reduce network traffic
  const passwordCache = new Map<string, { breached: boolean; count: number }>();

  for (const item of logins) {
    if (!item.password) {
      uncheckedCount += 1;
      results.push({
        itemId: item.id,
        title: item.title,
        breached: false,
        count: 0,
        checked: false,
        error: 'Empty password',
      });
      continue;
    }

    try {
      let cached = passwordCache.get(item.password);
      if (!cached) {
        cached = await checkSinglePasswordBreach(item.password, fetchFn);
        passwordCache.set(item.password, cached);
      }
      checkedCount += 1;
      results.push({
        itemId: item.id,
        title: item.title,
        breached: cached.breached,
        count: cached.count,
        checked: true,
      });
    } catch (err) {
      uncheckedCount += 1;
      results.push({
        itemId: item.id,
        title: item.title,
        breached: false,
        count: 0,
        checked: false,
        error: err instanceof Error ? err.message : 'Network error during breach check',
      });
    }
  }

  return {
    checkedCount,
    uncheckedCount,
    breachedItems: results.filter((r) => r.checked && r.breached),
    results,
  };
}


import { VaultItem } from '../../types';
import { utf8ToBytes, bytesToHex, toBufferSource } from './encoding';

export interface PasswordAuditResult {
  entropyBits: number;
  score: number; // 0 to 100
  label: 'Very Weak' | 'Weak' | 'Fair' | 'Strong' | 'Very Strong';
  issues: string[];
}

export interface ReusedPasswordGroup {
  hash: string;
  count: number;
  items: { id: string; title: string; username?: string }[];
}

export interface VaultHealthReport {
  totalCredentials: number;
  overallScore: number; // 0 to 100
  weakCount: number;
  reusedCount: number;
  insecureHttpCount: number;
  weakItems: { id: string; title: string; score: number; label: string }[];
  reusedGroups: ReusedPasswordGroup[];
  insecureHttpItems: { id: string; title: string; url?: string }[];
}

/**
 * Calculates cryptographic Shannon entropy and heuristics for a password.
 */
export function calculatePasswordEntropy(password: string): PasswordAuditResult {
  if (!password) {
    return {
      entropyBits: 0,
      score: 0,
      label: 'Very Weak',
      issues: ['Password is empty'],
    };
  }

  const issues: string[] = [];
  let poolSize = 0;

  if (/[a-z]/.test(password)) poolSize += 26;
  else issues.push('Add lowercase letters');

  if (/[A-Z]/.test(password)) poolSize += 26;
  else issues.push('Add uppercase letters');

  if (/[0-9]/.test(password)) poolSize += 10;
  else issues.push('Add numbers');

  if (/[^A-Za-z0-9]/.test(password)) poolSize += 33;
  else issues.push('Add special symbols');

  if (password.length < 10) {
    issues.push('Length should be at least 12 characters');
  }

  // Shannon Entropy: E = L * log2(poolSize)
  const entropyBits = Math.round(password.length * Math.log2(poolSize || 1));

  // Common pattern penalties
  let score = Math.min(Math.round((entropyBits / 100) * 100), 100);
  if (/^[a-zA-Z]+$/.test(password)) score = Math.max(score - 20, 10);
  if (/^[0-9]+$/.test(password)) score = Math.max(score - 40, 5);
  if (/(.)\1{2,}/.test(password)) {
    issues.push('Avoid repeating identical characters');
    score = Math.max(score - 15, 10);
  }

  let label: PasswordAuditResult['label'] = 'Weak';
  if (score < 30) label = 'Very Weak';
  else if (score < 55) label = 'Weak';
  else if (score < 75) label = 'Fair';
  else if (score < 90) label = 'Strong';
  else label = 'Very Strong';

  return {
    entropyBits,
    score,
    label,
    issues,
  };
}

/**
 * In-memory vault security health auditor.
 * Analyzes password strength, credential reuse, and transport security without leaking secrets.
 */
export function auditVaultHealth(items: VaultItem[]): VaultHealthReport {
  const loginItems = items.filter((i) => i.type === 'login' && i.password);
  const totalCredentials = loginItems.length;

  if (totalCredentials === 0) {
    return {
      totalCredentials: 0,
      overallScore: 100,
      weakCount: 0,
      reusedCount: 0,
      insecureHttpCount: 0,
      weakItems: [],
      reusedGroups: [],
      insecureHttpItems: [],
    };
  }

  const weakItems: VaultHealthReport['weakItems'] = [];
  const passwordMap = new Map<string, { id: string; title: string; username?: string }[]>();
  const insecureHttpItems: VaultHealthReport['insecureHttpItems'] = [];

  for (const item of loginItems) {
    const pwd = item.password || '';

    // 1. Weak Password Evaluation
    const audit = calculatePasswordEntropy(pwd);
    if (audit.score < 60) {
      weakItems.push({
        id: item.id,
        title: item.title,
        score: audit.score,
        label: audit.label,
      });
    }

    // 2. Reused Password Grouping (in volatile memory)
    const list = passwordMap.get(pwd) || [];
    list.push({ id: item.id, title: item.title, username: item.username });
    passwordMap.set(pwd, list);

    // 3. Insecure Transport URL Check
    if (item.url && item.url.toLowerCase().startsWith('http://') && !item.url.includes('localhost')) {
      insecureHttpItems.push({
        id: item.id,
        title: item.title,
        url: item.url,
      });
    }
  }

  // Calculate reused groups
  const reusedGroups: ReusedPasswordGroup[] = [];
  let reusedCount = 0;
  for (const [, groupItems] of passwordMap.entries()) {
    if (groupItems.length > 1) {
      reusedCount += groupItems.length;
      reusedGroups.push({
        hash: `reused-${reusedGroups.length + 1}`,
        count: groupItems.length,
        items: groupItems,
      });
    }
  }

  // Aggregate overall security health score (0 - 100)
  const weakDeduction = (weakItems.length / totalCredentials) * 45;
  const reusedDeduction = (reusedCount / totalCredentials) * 40;
  const insecureDeduction = (insecureHttpItems.length / totalCredentials) * 15;
  const overallScore = Math.max(0, Math.round(100 - weakDeduction - reusedDeduction - insecureDeduction));

  return {
    totalCredentials,
    overallScore,
    weakCount: weakItems.length,
    reusedCount,
    insecureHttpCount: insecureHttpItems.length,
    weakItems,
    reusedGroups,
    insecureHttpItems,
  };
}

/**
 * Client-Side k-Anonymity Breach Check
 * Implements the standard k-Anonymity privacy model:
 * 1. Computes SHA-1 hash of password locally in browser WebCrypto.
 * 2. Only transmits the first 5 characters (prefix) of the hash.
 * 3. Compares the returned suffix list locally.
 * Neither the password nor the full hash is ever exposed to the network.
 */
export async function checkPwnedPasswordKAnonymity(password: string): Promise<number> {
  if (!password) return 0;

  try {
    const subtle = globalThis.crypto.subtle;
    const pwdBytes = utf8ToBytes(password);
    const hashBuffer = await subtle.digest('SHA-1', toBufferSource(pwdBytes));
    const fullHash = bytesToHex(new Uint8Array(hashBuffer)).toUpperCase();

    const prefix = fullHash.substring(0, 5);
    const suffix = fullHash.substring(5);

    const response = await fetch(`https://api.pwnedpasswords.com/range/${prefix}`, {
      headers: { 'Add-Padding': 'true' }, // Prevents network packet size analysis
    });

    if (!response.ok) {
      return 0; // Return safe default if API is unavailable
    }

    const text = await response.text();
    const lines = text.split('\r\n');

    for (const line of lines) {
      const [returnedSuffix, countStr] = line.split(':');
      if (returnedSuffix && returnedSuffix.trim() === suffix) {
        return parseInt(countStr.trim(), 10) || 1;
      }
    }

    return 0;
  } catch {
    return 0;
  }
}


import { VaultItem } from '../../types';

const COMMON_PASSWORDS = new Set([
  'password',
  '123456',
  '12345678',
  '123456789',
  'qwerty',
  'abc123',
  'letmein',
  'admin',
  'welcome',
  'monkey',
  'dragon',
  '111111',
  'iloveyou',
  'password1',
  'password123',
  'passw0rd',
  'football',
  'baseball',
  'sunshine',
  'princess',
]);

export type HealthIssueSeverity = 'critical' | 'high' | 'medium' | 'low';
export type HealthIssueCategory = 'weak' | 'reused' | 'old' | 'missing_url' | 'duplicate';

export interface DuplicateCredentialGroup {
  key: string;
  items: { id: string; title: string; username?: string; url?: string }[];
}

export interface SecurityRecommendation {
  id: string;
  itemId: string;
  itemTitle: string;
  category: HealthIssueCategory;
  severity: HealthIssueSeverity;
  issue: string;
  recommendation: string;
}

export interface WeakPasswordDetail {
  id: string;
  title: string;
  username?: string;
  reasons: string[];
  score: number;
}

export interface ReusedPasswordGroup {
  count: number;
  items: { id: string; title: string; username?: string }[];
}

export interface OldPasswordDetail {
  id: string;
  title: string;
  daysSinceUpdate: number;
}

export interface MissingUrlDetail {
  id: string;
  title: string;
}

export interface PasswordHealthReport {
  totalLogins: number;
  weakPasswords: WeakPasswordDetail[];
  reusedGroups: ReusedPasswordGroup[];
  reusedItemCount: number;
  oldPasswords: OldPasswordDetail[];
  missingWebsiteUrls: MissingUrlDetail[];
  duplicateCredentials: DuplicateCredentialGroup[];
  averageLength: number;
  averageDiversityScore: number; // 0-4 character classes
  recommendations: SecurityRecommendation[];
}

function hasSequentialChars(pw: string): boolean {
  const lower = pw.toLowerCase();
  for (let i = 0; i <= lower.length - 4; i++) {
    const c0 = lower.charCodeAt(i);
    const c1 = lower.charCodeAt(i + 1);
    const c2 = lower.charCodeAt(i + 2);
    const c3 = lower.charCodeAt(i + 3);
    if (c1 === c0 + 1 && c2 === c1 + 1 && c3 === c2 + 1) return true;
    if (c1 === c0 - 1 && c2 === c1 - 1 && c3 === c2 - 1) return true;
  }
  return false;
}

function isValidHttpUrl(raw?: string): boolean {
  if (!raw || !raw.trim()) return false;
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function evaluatePasswordStrength(password: string): {
  isWeak: boolean;
  reasons: string[];
  score: number;
  diversityCount: number;
} {
  const reasons: string[] = [];
  let diversityCount = 0;

  if (/[a-z]/.test(password)) diversityCount++;
  if (/[A-Z]/.test(password)) diversityCount++;
  if (/[0-9]/.test(password)) diversityCount++;
  if (/[^A-Za-z0-9]/.test(password)) diversityCount++;

  if (password.length < 12) {
    reasons.push('Short password (fewer than 12 characters)');
  }
  if (diversityCount < 3) {
    reasons.push('Low character diversity (use uppercase, lowercase, numbers, and symbols)');
  }
  if (COMMON_PASSWORDS.has(password.toLowerCase())) {
    reasons.push('Matches a commonly breached password');
  }
  if (/(.)\1{2,}/.test(password)) {
    reasons.push('Contains predictable repeated characters');
  }
  if (hasSequentialChars(password)) {
    reasons.push('Contains predictable sequential characters');
  }

  let score = Math.min(100, password.length * 4 + diversityCount * 12);
  if (COMMON_PASSWORDS.has(password.toLowerCase())) score = Math.min(score, 10);
  if (password.length < 8) score = Math.min(score, 25);
  if (reasons.length > 0 && score >= 75) score = 65;

  return {
    isWeak: reasons.length > 0 || score < 60,
    reasons,
    score: Math.max(0, Math.min(100, score)),
    diversityCount,
  };
}

/**
 * Local-only password health analysis engine.
 * Never transmits plaintext passwords to any server.
 */
export function analyzePasswordHealth(
  items: VaultItem[],
  options: { maxPasswordAgeDays?: number; nowMs?: number } = {}
): PasswordHealthReport {
  const maxAgeDays = options.maxPasswordAgeDays ?? 90;
  const nowMs = options.nowMs ?? Date.now();
  const logins = items.filter((i) => i.type === 'login');

  const weakPasswords: WeakPasswordDetail[] = [];
  const oldPasswords: OldPasswordDetail[] = [];
  const missingWebsiteUrls: MissingUrlDetail[] = [];
  const recommendations: SecurityRecommendation[] = [];

  const passwordBuckets = new Map<string, { id: string; title: string; username?: string }[]>();
  const credentialBuckets = new Map<
    string,
    { id: string; title: string; username?: string; url?: string }[]
  >();
  let totalLength = 0;
  let totalDiversity = 0;

  for (const item of logins) {
    const pw = item.password || '';
    totalLength += pw.length;

    const strength = evaluatePasswordStrength(pw);
    totalDiversity += strength.diversityCount;

    if (strength.isWeak) {
      weakPasswords.push({
        id: item.id,
        title: item.title,
        username: item.username,
        reasons: strength.reasons,
        score: strength.score,
      });
      recommendations.push({
        id: `weak-${item.id}`,
        itemId: item.id,
        itemTitle: item.title,
        category: 'weak',
        severity: strength.score < 35 ? 'critical' : 'high',
        issue: strength.reasons[0] || 'Weak password detected',
        recommendation: `Generate a unique 16+ character random password for "${item.title}".`,
      });
    }

    if (pw) {
      const bucket = passwordBuckets.get(pw) || [];
      bucket.push({ id: item.id, title: item.title, username: item.username });
      passwordBuckets.set(pw, bucket);
    }

    // Old password check via updatedAt
    if (item.updatedAt) {
      const updatedMs = new Date(item.updatedAt).getTime();
      if (!Number.isNaN(updatedMs)) {
        const days = Math.floor((nowMs - updatedMs) / (1000 * 60 * 60 * 24));
        if (days > maxAgeDays) {
          oldPasswords.push({ id: item.id, title: item.title, daysSinceUpdate: days });
          recommendations.push({
            id: `old-${item.id}`,
            itemId: item.id,
            itemTitle: item.title,
            category: 'old',
            severity: 'low',
            issue: `Password has not been updated in ${days} days`,
            recommendation: `Consider rotating the password for "${item.title}" periodically.`,
          });
        }
      }
    }

    // Missing or invalid website URL
    if (!isValidHttpUrl(item.url)) {
      missingWebsiteUrls.push({ id: item.id, title: item.title });
      recommendations.push({
        id: `url-${item.id}`,
        itemId: item.id,
        itemTitle: item.title,
        category: 'missing_url',
        severity: 'low',
        issue: 'Missing or invalid website URL',
        recommendation: `Add a valid https:// URL to "${item.title}" for safer domain verification.`,
      });
    }

    // Track normalized (host, username) pairs locally to spot duplicate credentials
    const normUser = (item.username || item.email || '').trim().toLowerCase();
    if (normUser) {
      let hostKey = item.title.trim().toLowerCase();
      if (isValidHttpUrl(item.url)) {
        hostKey = new URL(item.url!.trim()).hostname.toLowerCase();
      }
      const credKey = `${hostKey}|${normUser}`;
      const existingList = credentialBuckets.get(credKey) || [];
      existingList.push({
        id: item.id,
        title: item.title,
        username: normUser,
        url: item.url,
      });
      credentialBuckets.set(credKey, existingList);
    }
  }

  const duplicateCredentials: DuplicateCredentialGroup[] = [];
  for (const [key, group] of credentialBuckets.entries()) {
    if (group.length > 1) {
      duplicateCredentials.push({ key, items: group });
      recommendations.push({
        id: `dup-${key}`,
        itemId: group[0].id,
        itemTitle: group.map((g) => g.title).join(', '),
        category: 'duplicate',
        severity: 'medium',
        issue: `Duplicate credential entries (${group.length} entries for ${group[0].username})`,
        recommendation:
          'Consolidate or remove duplicate login records so updates and password rotations apply cleanly.',
      });
    }
  }

  const reusedGroups: ReusedPasswordGroup[] = [];
  let reusedItemCount = 0;
  for (const [, group] of passwordBuckets.entries()) {
    if (group.length > 1) {
      reusedGroups.push({ count: group.length, items: group });
      reusedItemCount += group.length;
      for (const entry of group) {
        recommendations.push({
          id: `reused-${entry.id}`,
          itemId: entry.id,
          itemTitle: entry.title,
          category: 'reused',
          severity: 'high',
          issue: `Password is reused across ${group.length} accounts`,
          recommendation: `Replace the shared password on "${entry.title}" with a unique password.`,
        });
      }
    }
  }

  const totalLogins = logins.length;
  return {
    totalLogins,
    weakPasswords,
    reusedGroups,
    reusedItemCount,
    oldPasswords,
    missingWebsiteUrls,
    duplicateCredentials,
    averageLength: totalLogins > 0 ? Math.round(totalLength / totalLogins) : 0,
    averageDiversityScore: totalLogins > 0 ? Number((totalDiversity / totalLogins).toFixed(1)) : 0,
    recommendations,
  };
}


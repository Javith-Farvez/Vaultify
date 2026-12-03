import { VaultItem } from '../../types/vault';

export type PasswordStrengthLabel = 'Weak' | 'Fair' | 'Strong' | 'Very Strong';

export interface PasswordStrengthResult {
  score: number; // 0..100
  label: PasswordStrengthLabel;
  feedback: string[];
}

export interface VaultHealthIssue {
  itemId: string;
  title: string;
  issue: 'weak' | 'reused' | 'old' | 'missing_url' | 'breached';
  severity: 'high' | 'medium' | 'low';
  detail: string;
}

export interface VaultHealthReport {
  overallScore: number;
  totalLogins: number;
  weakCount: number;
  reusedCount: number;
  oldCount: number;
  missingUrlCount: number;
  issues: VaultHealthIssue[];
}

const COMMON_WEAK_PASSWORDS = new Set([
  'password',
  '123456',
  '12345678',
  'qwerty',
  'abc123',
  'letmein',
  'admin',
  'welcome',
  'monkey',
  'iloveyou',
  'password123',
  'passw0rd',
]);

export function evaluatePasswordStrength(password: string): PasswordStrengthResult {
  if (!password) {
    return { score: 0, label: 'Weak', feedback: ['Password is required'] };
  }

  let score = 0;
  const feedback: string[] = [];

  if (COMMON_WEAK_PASSWORDS.has(password.toLowerCase())) {
    return {
      score: 10,
      label: 'Weak',
      feedback: ['Commonly guessed password; replace immediately'],
    };
  }

  if (password.length >= 8) score += 20;
  else feedback.push('Use at least 12 characters');

  if (password.length >= 12) score += 20;
  if (password.length >= 16) score += 15;

  const hasLower = /[a-z]/.test(password);
  const hasUpper = /[A-Z]/.test(password);
  const hasDigit = /\d/.test(password);
  const hasSymbol = /[^A-Za-z0-9]/.test(password);

  const classes = [hasLower, hasUpper, hasDigit, hasSymbol].filter(Boolean).length;
  score += classes * 10;

  if (!hasUpper) feedback.push('Add uppercase letters');
  if (!hasDigit) feedback.push('Add numbers');
  if (!hasSymbol) feedback.push('Add symbols');

  if (/(.)\1{2,}/.test(password)) {
    score -= 10;
    feedback.push('Avoid repeated characters');
  }

  const clamped = Math.max(5, Math.min(100, score));
  let label: PasswordStrengthLabel = 'Weak';
  if (clamped >= 85) label = 'Very Strong';
  else if (clamped >= 65) label = 'Strong';
  else if (clamped >= 40) label = 'Fair';

  return { score: clamped, label, feedback };
}

export function analyzeVaultHealth(items: VaultItem[]): VaultHealthReport {
  const logins = items.filter((item) => item.type === 'login');
  if (logins.length === 0) {
    return {
      overallScore: 100,
      totalLogins: 0,
      weakCount: 0,
      reusedCount: 0,
      oldCount: 0,
      missingUrlCount: 0,
      issues: [],
    };
  }

  const passwordCounts = new Map<string, number>();
  for (const login of logins) {
    const pw = login.password || '';
    if (pw) {
      passwordCounts.set(pw, (passwordCounts.get(pw) || 0) + 1);
    }
  }

  const issues: VaultHealthIssue[] = [];
  let weakCount = 0;
  let reusedCount = 0;
  let oldCount = 0;
  let missingUrlCount = 0;
  const ninetyDaysMs = 90 * 24 * 60 * 60 * 1000;
  const now = Date.now();

  for (const login of logins) {
    const strength = evaluatePasswordStrength(login.password || '');
    if (strength.score < 60) {
      weakCount += 1;
      issues.push({
        itemId: login.id,
        title: login.title,
        issue: 'weak',
        severity: 'high',
        detail: `Weak password (${strength.score}/100): ${strength.feedback[0] || 'Increase complexity'}`,
      });
    }

    if (login.password && (passwordCounts.get(login.password) || 0) > 1) {
      reusedCount += 1;
      issues.push({
        itemId: login.id,
        title: login.title,
        issue: 'reused',
        severity: 'high',
        detail: 'Password reused across multiple accounts',
      });
    }

    const updatedMs = new Date(login.updatedAt).getTime();
    if (!Number.isNaN(updatedMs) && now - updatedMs > ninetyDaysMs) {
      oldCount += 1;
      issues.push({
        itemId: login.id,
        title: login.title,
        issue: 'old',
        severity: 'medium',
        detail: 'Not rotated in over 90 days',
      });
    }

    if (!login.url) {
      missingUrlCount += 1;
      issues.push({
        itemId: login.id,
        title: login.title,
        issue: 'missing_url',
        severity: 'low',
        detail: 'Missing website URL metadata',
      });
    }
  }

  const penalty = weakCount * 16 + reusedCount * 14 + oldCount * 5 + missingUrlCount * 2;
  const overallScore = Math.max(0, Math.min(100, Math.round(100 - penalty / Math.max(1, logins.length * 0.6))));

  return {
    overallScore,
    totalLogins: logins.length,
    weakCount,
    reusedCount,
    oldCount,
    missingUrlCount,
    issues,
  };
}


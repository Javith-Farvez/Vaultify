import { PasswordHealthReport } from './passwordHealth';

export type SecurityGrade = 'Excellent' | 'Good' | 'Needs Improvement' | 'Critical';

export interface SecurityScoreFactor {
  id: string;
  label: string;
  impact: number; // positive or negative points
  detail: string;
}

export interface SecurityScoreResult {
  score: number;
  grade: SecurityGrade;
  factors: SecurityScoreFactor[];
  disclaimer: string;
}

/**
 * Transparent, explainable security scoring engine.
 * Calculates a 0-100 score from weak, reused, exposed, length, diversity, and 2FA status.
 */
export function calculateSecurityScore(
  health: PasswordHealthReport,
  options: {
    exposedCount?: number;
    twoFactorEnabled?: boolean;
  } = {}
): SecurityScoreResult {
  const exposedCount = options.exposedCount ?? 0;
  const twoFactorEnabled = Boolean(options.twoFactorEnabled);
  const factors: SecurityScoreFactor[] = [];

  let score = 100;

  if (health.weakPasswords.length > 0) {
    const penalty = Math.min(35, health.weakPasswords.length * 10);
    score -= penalty;
    factors.push({
      id: 'weak',
      label: 'Weak Passwords',
      impact: -penalty,
      detail: `${health.weakPasswords.length} weak password(s) detected`,
    });
  } else {
    factors.push({
      id: 'weak',
      label: 'Weak Passwords',
      impact: 0,
      detail: 'No weak passwords detected',
    });
  }

  if (health.reusedGroups.length > 0) {
    const penalty = Math.min(25, health.reusedGroups.length * 8);
    score -= penalty;
    factors.push({
      id: 'reused',
      label: 'Reused Passwords',
      impact: -penalty,
      detail: `${health.reusedGroups.length} reused password group(s)`,
    });
  } else {
    factors.push({
      id: 'reused',
      label: 'Reused Passwords',
      impact: 0,
      detail: 'All passwords are unique',
    });
  }

  if (exposedCount > 0) {
    const penalty = Math.min(40, exposedCount * 15);
    score -= penalty;
    factors.push({
      id: 'exposed',
      label: 'Exposed Passwords',
      impact: -penalty,
      detail: `${exposedCount} password(s) found in public breach datasets`,
    });
  } else {
    factors.push({
      id: 'exposed',
      label: 'Exposed Passwords',
      impact: 0,
      detail: 'No known exposed passwords detected',
    });
  }

  if (health.totalLogins > 0) {
    if (health.averageLength < 12) {
      score -= 8;
      factors.push({
        id: 'length',
        label: 'Average Password Length',
        impact: -8,
        detail: `Average length is ${health.averageLength} chars (recommended 12+)`,
      });
    } else {
      factors.push({
        id: 'length',
        label: 'Average Password Length',
        impact: 0,
        detail: `Healthy average length (${health.averageLength} chars)`,
      });
    }

    if (health.averageDiversityScore < 3) {
      score -= 7;
      factors.push({
        id: 'diversity',
        label: 'Character Diversity',
        impact: -7,
        detail: `Average ${health.averageDiversityScore}/4 character classes`,
      });
    } else {
      factors.push({
        id: 'diversity',
        label: 'Character Diversity',
        impact: 0,
        detail: `Strong diversity (${health.averageDiversityScore}/4 character classes)`,
      });
    }
  }

  if (!twoFactorEnabled) {
    score -= 10;
    factors.push({
      id: '2fa',
      label: 'Two-Factor Authentication',
      impact: -10,
      detail: '2FA is disabled on your account',
    });
  } else {
    factors.push({
      id: '2fa',
      label: 'Two-Factor Authentication',
      impact: 0,
      detail: '2FA is enabled on your account',
    });
  }

  const clamped = Math.max(0, Math.min(100, score));
  let grade: SecurityGrade = 'Critical';
  if (clamped >= 85) grade = 'Excellent';
  else if (clamped >= 70) grade = 'Good';
  else if (clamped >= 45) grade = 'Needs Improvement';

  return {
    score: clamped,
    grade,
    factors,
    disclaimer:
      'This score is a transparent heuristic indicator of vault hygiene, not a guarantee of security.',
  };
}


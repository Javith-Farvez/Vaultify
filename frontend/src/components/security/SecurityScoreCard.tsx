import React from 'react';
import { motion } from 'framer-motion';
import { SecurityScoreResult } from '../../lib/security/securityScore';

interface SecurityScoreCardProps {
  scoreResult: SecurityScoreResult | null;
  loading?: boolean;
}

function ScoreRing({ score }: { score: number }) {
  const radius = 60;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (score / 100) * circumference;
  const color =
    score >= 90
      ? '#43D17D'
      : score >= 75
        ? '#a3e635'
        : score >= 50
          ? '#f59e0b'
          : '#ef4444';

  return (
    <div className="relative w-44 h-44 mx-auto">
      <svg className="w-full h-full -rotate-90" viewBox="0 0 140 140">
        <circle cx="70" cy="70" r={radius} fill="none" stroke="#2B3A30" strokeWidth="10" />
        <motion.circle
          cx="70"
          cy="70"
          r={radius}
          fill="none"
          stroke={color}
          strokeWidth="10"
          strokeLinecap="round"
          strokeDasharray={circumference}
          initial={{ strokeDashoffset: circumference }}
          animate={{ strokeDashoffset: offset }}
          transition={{ duration: 1.1, ease: 'easeOut' }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <motion.span
          className="text-4xl font-bold font-display"
          style={{ color }}
          initial={{ opacity: 0, scale: 0.5 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ delay: 0.4, duration: 0.5 }}
        >
          {score}
        </motion.span>
        <span className="text-xs text-brand-muted uppercase tracking-wider">/ 100</span>
      </div>
    </div>
  );
}

const gradeColors: Record<string, string> = {
  Excellent: 'text-emerald-400',
  Good: 'text-lime-400',
  'Needs Improvement': 'text-amber-400',
  Critical: 'text-red-400',
};

const factorImpactColor = (impact: number) =>
  impact < 0 ? 'text-red-400' : 'text-emerald-400';

export const SecurityScoreCard: React.FC<SecurityScoreCardProps> = ({ scoreResult, loading }) => {
  if (loading) {
    return (
      <div className="rounded-2xl border border-brand-border bg-brand-card p-6 flex items-center justify-center min-h-[320px]">
        <div className="animate-spin rounded-full h-10 w-10 border-t-2 border-brand-accent" />
      </div>
    );
  }

  if (!scoreResult) {
    return (
      <div className="rounded-2xl border border-brand-border bg-brand-card p-6 flex flex-col items-center justify-center min-h-[320px]">
        <p className="text-brand-muted text-sm">Run an analysis to view your security score.</p>
      </div>
    );
  }

  const { score, grade, factors, disclaimer } = scoreResult;

  return (
    <div className="rounded-2xl border border-brand-border bg-brand-card p-6">
      <h2 className="text-lg font-semibold font-display text-brand-text mb-4">Security Score</h2>

      <ScoreRing score={score} />

      <div className="mt-4 text-center">
        <span className={`text-xl font-bold font-display ${gradeColors[grade] ?? 'text-brand-text'}`}>
          {grade}
        </span>
      </div>

      <div className="mt-6 space-y-2">
        {factors.map((f) => (
          <div key={f.id} className="flex items-center justify-between gap-2 text-sm">
            <span className="text-brand-muted truncate flex-1">{f.label}</span>
            <span className={`font-semibold tabular-nums ${factorImpactColor(f.impact)}`}>
              {f.impact === 0 ? '—' : `${f.impact}`}
            </span>
          </div>
        ))}
      </div>

      <p className="mt-4 text-xs text-brand-muted border-t border-brand-border pt-3 leading-relaxed">
        {disclaimer}
      </p>
    </div>
  );
};


import React from 'react';
import { Link } from 'react-router-dom';
import { SecurityRecommendation, HealthIssueSeverity } from '../../lib/security/passwordHealth';
import { AlertCircle, AlertTriangle, Info, ArrowRight } from 'lucide-react';

interface SecurityRecommendationCardProps {
  recommendation: SecurityRecommendation;
}

const severityConfig: Record<
  HealthIssueSeverity,
  { label: string; color: string; bg: string; icon: React.ElementType }
> = {
  critical: {
    label: 'Critical',
    color: 'text-red-400',
    bg: 'bg-red-900/20 border-red-800/40',
    icon: AlertCircle,
  },
  high: {
    label: 'High',
    color: 'text-orange-400',
    bg: 'bg-orange-900/20 border-orange-800/40',
    icon: AlertTriangle,
  },
  medium: {
    label: 'Medium',
    color: 'text-amber-400',
    bg: 'bg-amber-900/20 border-amber-800/40',
    icon: AlertTriangle,
  },
  low: {
    label: 'Low',
    color: 'text-blue-400',
    bg: 'bg-blue-900/20 border-blue-800/40',
    icon: Info,
  },
};

const categoryRoutes: Record<string, string> = {
  weak: '/passwords',
  reused: '/passwords',
  old: '/passwords',
  missing_url: '/passwords',
  duplicate: '/passwords',
};

export const SecurityRecommendationCard: React.FC<SecurityRecommendationCardProps> = ({
  recommendation,
}) => {
  const cfg = severityConfig[recommendation.severity];
  const Icon = cfg.icon;
  const route = categoryRoutes[recommendation.category] ?? '/security';

  return (
    <div className={`rounded-xl border p-4 ${cfg.bg}`}>
      <div className="flex items-start gap-3">
        <Icon className={`w-5 h-5 mt-0.5 flex-shrink-0 ${cfg.color}`} />
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap mb-1">
            <span className={`text-xs font-semibold uppercase tracking-wide ${cfg.color}`}>
              {cfg.label}
            </span>
            <span className="text-xs text-brand-muted truncate">{recommendation.itemTitle}</span>
          </div>
          <p className="text-sm text-brand-text font-medium mb-1">{recommendation.issue}</p>
          <p className="text-xs text-brand-muted">{recommendation.recommendation}</p>
        </div>
        <Link
          to={route}
          className="flex-shrink-0 text-brand-muted hover:text-brand-accent transition-colors"
          aria-label="Go to fix"
        >
          <ArrowRight className="w-4 h-4" />
        </Link>
      </div>
    </div>
  );
};


import React from 'react';
import { motion } from 'framer-motion';
import { SecurityEventItem } from '../../types';
import {
  Lock,
  Unlock,
  LogIn,
  ShieldCheck,
  ShieldAlert,
  Smartphone,
  Key,
  RefreshCw,
  Activity,
  Database,
  AlertTriangle,
  UserPlus,
} from 'lucide-react';

interface SecurityActivityTimelineProps {
  events: SecurityEventItem[];
  loading?: boolean;
  maxItems?: number;
}

const eventConfig: Record<
  string,
  { icon: React.ElementType; label: string; color: string }
> = {
  USER_REGISTERED: { icon: UserPlus, label: 'Account Registered', color: 'text-emerald-400' },
  AUTH_LOGIN_SUCCESS: { icon: LogIn, label: 'Authentication Succeeded', color: 'text-emerald-400' },
  AUTH_LOGIN_FAILED: { icon: AlertTriangle, label: 'Login Failed', color: 'text-red-400' },
  AUTH_2FA_FAILED: { icon: ShieldAlert, label: '2FA Verification Failed', color: 'text-red-400' },
  AUTH_CHALLENGE_EXPIRED_OR_REPLAY: {
    icon: AlertTriangle,
    label: 'Expired or Replayed Challenge Blocked',
    color: 'text-amber-400',
  },
  TWO_FACTOR_ENABLED: { icon: ShieldCheck, label: '2FA Enabled', color: 'text-emerald-400' },
  TWO_FACTOR_DISABLED: { icon: ShieldAlert, label: '2FA Disabled', color: 'text-amber-400' },
  TWO_FACTOR_REPLAY_BLOCKED: {
    icon: Smartphone,
    label: 'TOTP Replay Blocked',
    color: 'text-red-400',
  },
  RECOVERY_CODE_USED: { icon: Key, label: 'Recovery Code Consumed', color: 'text-amber-400' },
  RECOVERY_CODES_REGENERATED: {
    icon: RefreshCw,
    label: 'Recovery Codes Regenerated',
    color: 'text-blue-400',
  },
  SESSION_REVOKED: { icon: Key, label: 'Session Revoked', color: 'text-orange-400' },
  ALL_OTHER_SESSIONS_REVOKED: {
    icon: RefreshCw,
    label: 'All Other Sessions Revoked',
    color: 'text-red-400',
  },
  VAULT_LOCKED: { icon: Lock, label: 'Vault Locked', color: 'text-blue-400' },
  VAULT_INITIALIZED: { icon: Database, label: 'Encrypted Vault Initialized', color: 'text-emerald-400' },
  VAULT_UPDATED: { icon: Unlock, label: 'Encrypted Vault Synced', color: 'text-emerald-400' },
};

function formatRelativeTime(ts: string): string {
  const diff = Date.now() - new Date(ts).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

function getEventCategory(eventType: string): 'auth' | '2fa' | 'session' | 'vault' | 'other' {
  const t = eventType.toUpperCase();
  if (t.startsWith('AUTH_') || t === 'USER_REGISTERED') return 'auth';
  if (t.includes('TWO_FACTOR') || t.includes('RECOVERY')) return '2fa';
  if (t.includes('SESSION')) return 'session';
  if (t.includes('VAULT')) return 'vault';
  return 'other';
}

export const SecurityActivityTimeline: React.FC<SecurityActivityTimelineProps> = ({
  events,
  loading,
  maxItems = 25,
}) => {
  const [filter, setFilter] = React.useState<'all' | 'auth' | '2fa' | 'session' | 'vault'>('all');
  const [search, setSearch] = React.useState('');

  const categories = ['all', 'auth', '2fa', 'session', 'vault'] as const;

  const filtered = React.useMemo(() => {
    return events
      .filter((e) => {
        if (filter !== 'all' && getEventCategory(e.eventType) !== filter) {
          return false;
        }
        if (search.trim()) {
          const cfg = eventConfig[e.eventType];
          const haystack = `${e.eventType} ${cfg?.label ?? ''}`.toLowerCase();
          return haystack.includes(search.trim().toLowerCase());
        }
        return true;
      })
      .slice(0, maxItems);
  }, [events, filter, search, maxItems]);

  if (loading) {
    return (
      <div className="rounded-2xl border border-brand-border bg-brand-card p-6 flex items-center justify-center min-h-[200px]">
        <div className="animate-spin rounded-full h-8 w-8 border-t-2 border-brand-accent" />
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-brand-border bg-brand-card p-6">
      <div className="flex flex-col sm:flex-row sm:items-center gap-3 mb-4">
        <h3 className="text-base font-semibold font-display text-brand-text flex items-center gap-2 flex-1">
          <Activity className="w-4 h-4 text-brand-accent" />
          Security Activity
        </h3>
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search events..."
          className="text-xs bg-brand-bg border border-brand-border rounded-lg px-3 py-1.5 text-brand-text placeholder-brand-muted focus:outline-none focus:border-brand-accent w-full sm:w-44"
        />
      </div>

      <div className="flex gap-1.5 flex-wrap mb-4">
        {categories.map((cat) => (
          <button
            key={cat}
            onClick={() => setFilter(cat)}
            className={`text-xs px-3 py-1 rounded-full border transition-colors uppercase ${
              filter === cat
                ? 'bg-brand-accent text-brand-bg border-brand-accent font-semibold'
                : 'border-brand-border text-brand-muted hover:border-brand-accent hover:text-brand-text'
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <p className="text-brand-muted text-sm text-center py-8">No matching security events found.</p>
      ) : (
        <div className="space-y-1 max-h-80 overflow-y-auto pr-1">
          {filtered.map((event, idx) => {
            const cfg = eventConfig[event.eventType] ?? {
              icon: Activity,
              label: event.eventType.replace(/_/g, ' '),
              color: 'text-brand-muted',
            };
            const Icon = cfg.icon;
            return (
              <motion.div
                key={event.id}
                initial={{ opacity: 0, x: -8 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: Math.min(idx * 0.02, 0.3) }}
                className="flex items-center gap-3 py-2.5 px-3 rounded-lg hover:bg-brand-bg/50"
              >
                <Icon className={`w-4 h-4 flex-shrink-0 ${cfg.color}`} />
                <div className="flex-1 min-w-0">
                  <span className="text-sm text-brand-text block truncate">{cfg.label}</span>
                  <span className="text-[11px] font-mono text-brand-muted">{event.eventType}</span>
                </div>
                <span
                  className="text-xs text-brand-muted flex-shrink-0"
                  title={new Date(event.timestamp).toLocaleString()}
                >
                  {formatRelativeTime(event.timestamp)}
                </span>
              </motion.div>
            );
          })}
        </div>
      )}
    </div>
  );
};

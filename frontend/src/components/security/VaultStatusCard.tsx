import React from 'react';
import { ShieldCheck, Lock, Clock, Cloud, KeyRound, Monitor } from 'lucide-react';
import { VaultSyncStatus } from '../../types';
import { getSavedAutoLockMinutes } from '../../hooks/useAutoLock';

interface VaultStatusCardProps {
  twoFactorEnabled?: boolean;
  syncStatus: VaultSyncStatus;
  vaultVersion: number;
  activeSessionsCount: number;
  lastAnalysisAt: string | null;
}

export const VaultStatusCard: React.FC<VaultStatusCardProps> = ({
  twoFactorEnabled,
  syncStatus,
  vaultVersion,
  activeSessionsCount,
  lastAnalysisAt,
}) => {
  const autoLockMins = getSavedAutoLockMinutes();

  const items = [
    {
      label: 'Vault Encryption',
      value: 'AES-256-GCM',
      sub: 'PBKDF2-HMAC-SHA256 (600k)',
      icon: Lock,
      accent: 'text-emerald-400',
    },
    {
      label: 'Two-Factor Auth',
      value: twoFactorEnabled ? 'Enabled (TOTP)' : 'Disabled',
      sub: twoFactorEnabled ? 'Protected with RFC 6238' : 'Enable in Settings',
      icon: KeyRound,
      accent: twoFactorEnabled ? 'text-emerald-400' : 'text-amber-400',
    },
    {
      label: 'Auto-Lock Timer',
      value: `${autoLockMins} min`,
      sub: 'Volatile key scrubbing',
      icon: Clock,
      accent: 'text-brand-accent',
    },
    {
      label: 'Cloud Sync',
      value: `${syncStatus.toUpperCase()} · v${vaultVersion}`,
      sub: 'Optimistic concurrency',
      icon: Cloud,
      accent: syncStatus === 'synced' ? 'text-emerald-400' : 'text-amber-400',
    },
    {
      label: 'Active Sessions',
      value: String(activeSessionsCount),
      sub: 'Authenticated devices',
      icon: Monitor,
      accent: 'text-brand-accent',
    },
    {
      label: 'Last Analysis',
      value: lastAnalysisAt ? new Date(lastAnalysisAt).toLocaleTimeString() : 'Just now',
      sub: 'Client-side inspection',
      icon: ShieldCheck,
      accent: 'text-emerald-400',
    },
  ];

  return (
    <div className="rounded-2xl border border-brand-border bg-brand-card p-6">
      <h2 className="text-lg font-semibold font-display text-brand-text mb-4">
        Vault Security Posture
      </h2>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {items.map((item) => {
          const Icon = item.icon;
          return (
            <div
              key={item.label}
              className="p-3.5 rounded-xl bg-brand-surface border border-brand-border flex items-start gap-3"
            >
              <div className="p-2 rounded-lg bg-brand-card border border-brand-border shrink-0">
                <Icon className={`w-4 h-4 ${item.accent}`} />
              </div>
              <div className="min-w-0">
                <div className="text-[11px] uppercase tracking-wider text-brand-muted">
                  {item.label}
                </div>
                <div className={`text-sm font-bold truncate mt-0.5 ${item.accent}`}>
                  {item.value}
                </div>
                <div className="text-[11px] text-brand-muted truncate">{item.sub}</div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};


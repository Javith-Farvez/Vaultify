import React, { useMemo, useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
  ShieldCheck,
  RefreshCw,
  Eye,
  ShieldAlert,
  CheckCircle,
  KeyRound,
  AlertTriangle,
  ArrowRight,
} from 'lucide-react';
import { useVaultStore } from '../../store/useVaultStore';
import { useAuthStore } from '../../store/useAuthStore';
import { useNotificationStore } from '../../store/useNotificationStore';
import { analyzePasswordHealth, evaluatePasswordStrength } from '../../lib/security/passwordHealth';
import { checkVaultBreaches, VaultBreachSummary } from '../../lib/security/breachMonitor';
import { calculateSecurityScore } from '../../lib/security/securityScore';
import { api } from '../../services/api';
import { SessionItem, SecurityEventItem, VaultMetadata } from '../../types';
import { toast } from '../../store/useToastStore';
import { SecurityScoreCard } from '../../components/security/SecurityScoreCard';
import { PasswordHealthChart } from '../../components/security/PasswordHealthChart';
import { PasswordReuseChart } from '../../components/security/PasswordReuseChart';
import { BreachExposureChart } from '../../components/security/BreachExposureChart';
import { PasswordAgeChart } from '../../components/security/PasswordAgeChart';
import { SecurityRecommendationCard } from '../../components/security/SecurityRecommendationCard';
import { SecurityActivityTimeline } from '../../components/security/SecurityActivityTimeline';
import { SessionOverview } from '../../components/security/SessionOverview';
import { RawEncryptedDataModal } from '../../components/security/RawEncryptedDataModal';
import { EncryptedDataViewer } from '../../components/security/EncryptedDataViewer';
import { ZeroKnowledgeDiagram } from '../../components/security/ZeroKnowledgeDiagram';
import { VaultStatusCard } from '../../components/security/VaultStatusCard';

export const SecurityDashboard: React.FC = () => {
  const { items, syncStatus, vaultVersion } = useVaultStore();
  const { user } = useAuthStore();
  const addNotification = useNotificationStore((s) => s.addNotification);

  const [breachSummary, setBreachSummary] = useState<VaultBreachSummary | null>(null);
  const [isScanningBreaches, setIsScanningBreaches] = useState(false);
  const [sessions, setSessions] = useState<SessionItem[]>([]);
  const [events, setEvents] = useState<SecurityEventItem[]>([]);
  const [vaultMeta, setVaultMeta] = useState<VaultMetadata | null>(null);
  const [loadingRemote, setLoadingRemote] = useState(false);
  const [vaultError, setVaultError] = useState<string | null>(null);
  const [lastAnalysisAt, setLastAnalysisAt] = useState<string>(() => new Date().toISOString());
  const [isRawModalOpen, setIsRawModalOpen] = useState(false);

  const health = useMemo(() => analyzePasswordHealth(items), [items]);

  const strongCount = useMemo(
    () =>
      items
        .filter((i) => i.type === 'login')
        .filter((i) => evaluatePasswordStrength(i.password || '').score >= 75).length,
    [items]
  );

  const scoreResult = useMemo(
    () =>
      calculateSecurityScore(health, {
        exposedCount: breachSummary?.exposedCount ?? 0,
        twoFactorEnabled: user?.twoFactorEnabled,
      }),
    [health, breachSummary, user?.twoFactorEnabled]
  );

  const loadRemoteSecurityData = useCallback(async () => {
    setLoadingRemote(true);
    setVaultError(null);
    try {
      const [sessRes, evtRes, vaultRes] = await Promise.allSettled([
        api.security.getSessions(),
        api.security.getEvents(),
        api.vault.get(),
      ]);

      if (sessRes.status === 'fulfilled') setSessions(sessRes.value.data || []);
      if (evtRes.status === 'fulfilled') setEvents(evtRes.value.data || []);
      if (vaultRes.status === 'fulfilled') {
        setVaultMeta(vaultRes.value.data || null);
      } else {
        setVaultError(vaultRes.reason?.message || 'Unable to fetch encrypted vault metadata');
      }
      setLastAnalysisAt(new Date().toISOString());
    } finally {
      setLoadingRemote(false);
    }
  }, []);

  useEffect(() => {
    loadRemoteSecurityData();
  }, [loadRemoteSecurityData]);

  const handleRunBreachScan = async () => {
    setIsScanningBreaches(true);
    try {
      const summary = await checkVaultBreaches(items);
      setBreachSummary(summary);
      setLastAnalysisAt(new Date().toISOString());
      if (summary.exposedCount > 0) {
        addNotification({
          dedupeKey: `exposed-${summary.exposedCount}`,
          type: 'exposed_password',
          title: 'Exposed Passwords Found',
          message: `${summary.exposedCount} password(s) appeared in public breach datasets. Rotate them immediately.`,
          severity: 'critical',
        });
        toast.error(
          'Exposed Passwords Found',
          `${summary.exposedCount} password(s) matched known breach hashes.`
        );
      } else if (summary.errorCount > 0) {
        toast.warning(
          'Partial Breach Scan',
          `Breach lookup failed for ${summary.errorCount} item(s); unchecked items are not marked safe.`
        );
      } else {
        toast.success('Breach Scan Complete', 'No checked passwords matched public breach hashes.');
      }
    } catch (err: any) {
      toast.error('Breach Scan Failed', err.message);
    } finally {
      setIsScanningBreaches(false);
    }
  };

  const handleRevokeSession = async (sessionId: string) => {
    await api.security.revokeSession(sessionId);
    setSessions((prev) => prev.filter((s) => s.id !== sessionId));
    toast.success('Session Revoked', 'Device session has been terminated.');
  };

  const handleRevokeAllOther = async () => {
    const res = await api.security.revokeAllOtherSessions();
    setSessions((prev) => prev.filter((s) => s.isCurrent));
    toast.success('Sessions Revoked', res.data?.message || 'All other sessions revoked.');
  };

  const prioritizedRecommendations = useMemo(() => {
    const order: Record<string, number> = { critical: 0, high: 1, medium: 2, low: 3 };
    return [...health.recommendations].sort(
      (a, b) => (order[a.severity] ?? 4) - (order[b.severity] ?? 4)
    );
  }, [health.recommendations]);

  const statCards = [
    { label: 'Total Passwords', value: health.totalLogins, color: 'text-brand-text' },
    { label: 'Strong Passwords', value: strongCount, color: 'text-emerald-400' },
    {
      label: 'Weak Passwords',
      value: health.weakPasswords.length,
      color: health.weakPasswords.length > 0 ? 'text-red-400' : 'text-emerald-400',
    },
    {
      label: 'Reused Passwords',
      value: health.reusedItemCount,
      color: health.reusedItemCount > 0 ? 'text-amber-400' : 'text-emerald-400',
    },
    {
      label: 'Exposed Passwords',
      value: breachSummary ? breachSummary.exposedCount : '—',
      color:
        breachSummary && breachSummary.exposedCount > 0 ? 'text-red-400' : 'text-brand-muted',
    },
    {
      label: 'Old Passwords (90d+)',
      value: health.oldPasswords.length,
      color: health.oldPasswords.length > 0 ? 'text-amber-400' : 'text-emerald-400',
    },
    {
      label: 'Duplicate Credentials',
      value: health.duplicateCredentials.length,
      color: health.duplicateCredentials.length > 0 ? 'text-amber-400' : 'text-emerald-400',
    },
  ];

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold text-brand-text flex items-center gap-2.5">
            <ShieldCheck className="w-6 h-6 text-brand-accent" />
            Security Center
          </h1>
          <p className="text-sm text-brand-muted mt-1">
            Monitor your vault health, identify security risks, and protect your digital identity.
          </p>
          <p className="text-xs text-brand-muted mt-1">
            Last security scan: {new Date(lastAnalysisAt).toLocaleString()} · Status:{' '}
            <span className="text-brand-accent font-semibold">{scoreResult.grade}</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            onClick={() => setIsRawModalOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-brand-border bg-brand-card text-brand-text hover:border-brand-accent/60 text-xs font-semibold transition-colors"
          >
            <Eye className="w-4 h-4 text-brand-accent" />
            View Raw Encrypted Data
          </button>
          <button
            onClick={loadRemoteSecurityData}
            disabled={loadingRemote}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-brand-border bg-brand-card text-brand-text hover:border-brand-accent/60 text-xs font-semibold transition-colors disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 ${loadingRemote ? 'animate-spin' : ''}`} />
            Refresh Analysis
          </button>
          <button
            onClick={handleRunBreachScan}
            disabled={isScanningBreaches || health.totalLogins === 0}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-brand-accent text-brand-bg font-bold text-xs hover:bg-brand-accentLight disabled:opacity-50 transition-colors shadow-glow-brand"
          >
            <ShieldAlert className={`w-4 h-4 ${isScanningBreaches ? 'animate-pulse' : ''}`} />
            {isScanningBreaches ? 'Scanning HIBP…' : 'Scan Breaches'}
          </button>
        </div>
      </div>

      {/* Score & Vault Posture */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-1">
          <SecurityScoreCard scoreResult={scoreResult} />
        </div>
        <div className="lg:col-span-2 space-y-4">
          <VaultStatusCard
            twoFactorEnabled={user?.twoFactorEnabled}
            syncStatus={syncStatus}
            vaultVersion={vaultVersion}
            activeSessionsCount={sessions.length}
            lastAnalysisAt={lastAnalysisAt}
          />

          {/* 6 Password Health Stat Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {statCards.map((card) => (
              <div
                key={card.label}
                className="p-4 rounded-xl bg-brand-card border border-brand-border"
              >
                <div className={`text-2xl font-display font-bold ${card.color}`}>
                  {card.value}
                </div>
                <div className="text-xs text-brand-muted mt-0.5">{card.label}</div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Charts Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <PasswordHealthChart health={health} items={items} />
        <PasswordReuseChart health={health} items={items} />
        <BreachExposureChart breachSummary={breachSummary} items={items} />
        <PasswordAgeChart items={items} />
      </div>

      {/* Security Recommendations */}
      <div className="rounded-2xl border border-brand-border bg-brand-card p-6 space-y-4">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <h2 className="text-lg font-semibold font-display text-brand-text flex items-center gap-2">
            <AlertTriangle className="w-5 h-5 text-brand-warning" />
            Security Recommendations
          </h2>
          <div className="flex items-center gap-3 text-xs">
            <Link
              to="/security/breach"
              className="text-brand-accent hover:underline inline-flex items-center gap-1"
            >
              Breach Report <ArrowRight className="w-3.5 h-3.5" />
            </Link>
            <Link
              to="/security/activity"
              className="text-brand-accent hover:underline inline-flex items-center gap-1"
            >
              Full Activity <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>

        {!user?.twoFactorEnabled && (
          <div className="rounded-xl border border-red-800/40 bg-red-900/20 p-4 flex items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <KeyRound className="w-5 h-5 text-red-400 mt-0.5 shrink-0" />
              <div>
                <div className="text-xs font-semibold uppercase text-red-400">High Priority</div>
                <p className="text-sm font-medium text-brand-text">
                  Enable Two-Factor Authentication (TOTP)
                </p>
                <p className="text-xs text-brand-muted">
                  Protect your account against credential replay or stolen proof verifiers.
                </p>
              </div>
            </div>
            <Link
              to="/settings"
              className="px-3 py-1.5 rounded-lg bg-brand-accent text-brand-bg text-xs font-semibold shrink-0"
            >
              Enable 2FA
            </Link>
          </div>
        )}

        {prioritizedRecommendations.length === 0 ? (
          <div className="p-5 rounded-xl bg-brand-accent/10 border border-brand-accent/30 flex items-center gap-3">
            <CheckCircle className="w-5 h-5 text-brand-accent shrink-0" />
            <div className="text-sm text-brand-text">
              {items.length === 0
                ? 'Add vault entries to begin continuous password health analysis.'
                : 'No password health issues detected across your unlocked vault.'}
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {prioritizedRecommendations.slice(0, 8).map((rec) => (
              <SecurityRecommendationCard key={rec.id} recommendation={rec} />
            ))}
          </div>
        )}
      </div>

      {/* Zero-Knowledge Architecture & Raw Server Blob */}
      <ZeroKnowledgeDiagram />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <EncryptedDataViewer
          vaultMeta={vaultMeta}
          loading={loadingRemote}
          error={vaultError}
          onOpenModal={() => setIsRawModalOpen(true)}
        />
        <SessionOverview
          sessions={sessions}
          loading={loadingRemote}
          onRevokeSession={handleRevokeSession}
          onRevokeAllOther={handleRevokeAllOther}
        />
      </div>

      <SecurityActivityTimeline events={events} loading={loadingRemote} />

      <RawEncryptedDataModal
        isOpen={isRawModalOpen}
        onClose={() => setIsRawModalOpen(false)}
      />
    </div>
  );
};

import React, { useMemo, useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  ShieldAlert,
  AlertTriangle,
  RefreshCw,
  CheckCircle,
  Monitor,
  Clock,
  Trash2,
  Activity,
  ShieldCheck,
  Info,
  LogOut,
} from 'lucide-react';
import { useVaultStore } from '../store/useVaultStore';
import { useAuthStore } from '../store/useAuthStore';
import { useNotificationStore } from '../store/useNotificationStore';
import { analyzePasswordHealth } from '../lib/security/passwordHealth';
import { checkVaultBreaches, VaultBreachSummary } from '../lib/security/breachMonitor';
import { calculateSecurityScore } from '../lib/security/securityScore';
import { api } from '../services/api';
import { SessionItem, SecurityEventItem } from '../types';
import { toast } from '../store/useToastStore';

const ScoreRing: React.FC<{ score: number }> = ({ score }) => {
  const radius = 44;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (score / 100) * circumference;
  const color =
    score >= 85 ? '#43D17D' : score >= 70 ? '#A5E6BD' : score >= 45 ? '#f59e0b' : '#ef4444';

  return (
    <div className="relative w-32 h-32 mx-auto">
      <svg className="w-full h-full -rotate-90" viewBox="0 0 100 100">
        <circle cx="50" cy="50" r={radius} fill="none" stroke="#2B3A30" strokeWidth="8" />
        <motion.circle
          cx="50"
          cy="50"
          r={radius}
          fill="none"
          stroke={color}
          strokeWidth="8"
          strokeLinecap="round"
          strokeDasharray={circumference}
          initial={{ strokeDashoffset: circumference }}
          animate={{ strokeDashoffset: offset }}
          transition={{ duration: 0.9, ease: 'easeOut' }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-2xl font-display font-bold" style={{ color }}>
          {score}
        </span>
        <span className="text-[11px] text-brand-muted">/ 100</span>
      </div>
    </div>
  );
};

export const SecurityCenterPage: React.FC = () => {
  const { items } = useVaultStore();
  const { user } = useAuthStore();
  const addNotification = useNotificationStore((s) => s.addNotification);

  const [breachSummary, setBreachSummary] = useState<VaultBreachSummary | null>(null);
  const [isScanningBreaches, setIsScanningBreaches] = useState(false);
  const [sessions, setSessions] = useState<SessionItem[]>([]);
  const [events, setEvents] = useState<SecurityEventItem[]>([]);
  const [eventFilter, setEventFilter] = useState<'all' | 'auth' | '2fa' | 'session' | 'vault'>('all');
  const [sessionsLoading, setSessionsLoading] = useState(false);
  const [revoking, setRevoking] = useState<string | null>(null);
  const [revokingAll, setRevokingAll] = useState(false);

  const health = useMemo(() => analyzePasswordHealth(items), [items]);
  const scoreResult = useMemo(
    () =>
      calculateSecurityScore(health, {
        exposedCount: breachSummary?.exposedCount ?? 0,
        twoFactorEnabled: user?.twoFactorEnabled,
      }),
    [health, breachSummary, user?.twoFactorEnabled]
  );

  useEffect(() => {
    const load = async () => {
      setSessionsLoading(true);
      try {
        const [sessRes, evtRes] = await Promise.all([
          api.security.getSessions(),
          api.security.getEvents(),
        ]);
        setSessions(sessRes.data || []);
        setEvents(evtRes.data || []);
      } catch (err: any) {
        toast.error('Load Error', err.message);
      } finally {
        setSessionsLoading(false);
      }
    };
    load();
  }, []);

  const handleRunBreachScan = async () => {
    setIsScanningBreaches(true);
    try {
      const summary = await checkVaultBreaches(items);
      setBreachSummary(summary);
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
          `Breach lookup failed for ${summary.errorCount} item(s) due to service unavailability.`
        );
      } else {
        toast.success('Breach Scan Complete', 'All checked passwords are clean.');
      }
    } catch (err: any) {
      toast.error('Breach Scan Failed', err.message);
    } finally {
      setIsScanningBreaches(false);
    }
  };

  const handleRevoke = async (sessionId: string) => {
    setRevoking(sessionId);
    try {
      await api.security.revokeSession(sessionId);
      setSessions((prev) => prev.filter((s) => s.id !== sessionId));
      toast.success('Session Revoked', 'Device has been logged out.');
    } catch (err: any) {
      toast.error('Revoke Failed', err.message);
    } finally {
      setRevoking(null);
    }
  };

  const handleRevokeAllOther = async () => {
    setRevokingAll(true);
    try {
      const res = await api.security.revokeAllOtherSessions();
      setSessions((prev) => prev.filter((s) => s.isCurrent));
      toast.success('Sessions Revoked', res.data?.message || 'All other sessions revoked.');
    } catch (err: any) {
      toast.error('Revoke Failed', err.message);
    } finally {
      setRevokingAll(false);
    }
  };

  const filteredEvents = useMemo(() => {
    if (eventFilter === 'all') return events;
    return events.filter((e) => {
      const t = e.eventType.toUpperCase();
      if (eventFilter === 'auth') return t.startsWith('AUTH_') || t === 'USER_REGISTERED';
      if (eventFilter === '2fa') return t.includes('TWO_FACTOR') || t.includes('RECOVERY');
      if (eventFilter === 'session') return t.includes('SESSION');
      if (eventFilter === 'vault') return t.includes('VAULT');
      return true;
    });
  }, [events, eventFilter]);

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-display font-bold text-brand-text flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-brand-accent" />
            Security Center
          </h1>
          <p className="text-sm text-brand-muted mt-0.5">
            Local password health, k-Anonymity breach monitoring, active sessions, and audit logs.
          </p>
        </div>
        <button
          onClick={handleRunBreachScan}
          disabled={isScanningBreaches || health.totalLogins === 0}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-brand-accent text-brand-bg font-semibold text-sm hover:bg-brand-accentLight disabled:opacity-50 transition-colors shadow-glow-brand shrink-0"
        >
          <RefreshCw className={`w-4 h-4 ${isScanningBreaches ? 'animate-spin' : ''}`} />
          {isScanningBreaches ? 'Scanning…' : 'Scan for Breaches'}
        </button>
      </div>

      {/* Score + Summary Cards */}
      <div className="grid sm:grid-cols-3 gap-4">
        <div className="sm:col-span-1 p-6 rounded-2xl bg-brand-card border border-brand-border flex flex-col items-center gap-3">
          <ScoreRing score={scoreResult.score} />
          <div className="text-center">
            <div className="text-sm font-semibold text-brand-text">{scoreResult.grade}</div>
            <div className="text-xs text-brand-muted mt-0.5">Vault Security Score</div>
          </div>
          <p className="text-[11px] text-brand-muted text-center leading-relaxed">
            {scoreResult.disclaimer}
          </p>
        </div>

        <div className="sm:col-span-2 grid grid-cols-2 gap-3">
          {[
            {
              label: 'Weak Passwords',
              value: health.weakPasswords.length,
              color: health.weakPasswords.length > 0 ? 'text-brand-warning' : 'text-brand-accent',
            },
            {
              label: 'Reused Groups',
              value: health.reusedGroups.length,
              color: health.reusedGroups.length > 0 ? 'text-red-400' : 'text-brand-accent',
            },
            {
              label: 'Old Passwords (90d+)',
              value: health.oldPasswords.length,
              color: health.oldPasswords.length > 0 ? 'text-amber-400' : 'text-brand-accent',
            },
            {
              label: 'Missing URLs',
              value: health.missingWebsiteUrls.length,
              color: health.missingWebsiteUrls.length > 0 ? 'text-brand-muted' : 'text-brand-accent',
            },
          ].map(({ label, value, color }) => (
            <div key={label} className="p-4 rounded-xl bg-brand-card border border-brand-border">
              <div className={`text-2xl font-display font-bold ${color}`}>{value}</div>
              <div className="text-xs text-brand-muted mt-0.5">{label}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Explainable Score Factors */}
      <div className="p-5 rounded-2xl bg-brand-card border border-brand-border space-y-3">
        <h2 className="text-sm font-semibold text-brand-text">Score Breakdown</h2>
        <div className="grid sm:grid-cols-2 gap-2.5">
          {scoreResult.factors.map((f) => (
            <div
              key={f.id}
              className="p-3 rounded-xl bg-brand-surface border border-brand-border flex items-center justify-between gap-3"
            >
              <div className="min-w-0">
                <div className="text-xs font-semibold text-brand-text">{f.label}</div>
                <div className="text-[11px] text-brand-muted truncate">{f.detail}</div>
              </div>
              <span
                className={`text-xs font-mono font-bold shrink-0 ${
                  f.impact < 0 ? 'text-amber-400' : 'text-brand-accent'
                }`}
              >
                {f.impact === 0 ? '✓' : f.impact}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Breach Monitoring Summary */}
      <div className="p-5 rounded-2xl bg-brand-card border border-brand-border space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-brand-text flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-brand-accent" />
            k-Anonymity Breach Monitoring
          </h2>
          {breachSummary && (
            <span className="text-[11px] text-brand-muted">
              Last checked: {new Date(breachSummary.lastCheckedAt).toLocaleTimeString()}
            </span>
          )}
        </div>
        <p className="text-xs text-brand-muted flex items-start gap-2">
          <Info className="w-3.5 h-3.5 text-brand-accent shrink-0 mt-0.5" />
          Only the first 5 characters of a local SHA-1 hash are sent to Have I Been Pwned. Your plaintext passwords and email addresses are never transmitted.
        </p>
        {breachSummary && (
          <div className="grid grid-cols-3 gap-3 pt-1">
            <div className="p-3 rounded-xl bg-brand-surface border border-brand-border">
              <div className="text-lg font-bold text-red-400">{breachSummary.exposedCount}</div>
              <div className="text-[11px] text-brand-muted">Exposed Passwords</div>
            </div>
            <div className="p-3 rounded-xl bg-brand-surface border border-brand-border">
              <div className="text-lg font-bold text-brand-accent">{breachSummary.safeCount}</div>
              <div className="text-[11px] text-brand-muted">Safe Passwords</div>
            </div>
            <div className="p-3 rounded-xl bg-brand-surface border border-brand-border">
              <div className="text-lg font-bold text-brand-muted">{breachSummary.errorCount}</div>
              <div className="text-[11px] text-brand-muted">Lookup Errors</div>
            </div>
          </div>
        )}
      </div>

      {/* Recommendations */}
      {health.recommendations.length > 0 ? (
        <div className="p-5 rounded-2xl bg-brand-card border border-brand-warning/30 space-y-3">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-brand-warning" />
            <h3 className="font-semibold text-brand-text text-sm">
              Security Recommendations ({health.recommendations.length})
            </h3>
          </div>
          <div className="space-y-2 max-h-72 overflow-y-auto">
            {health.recommendations.slice(0, 12).map((rec) => (
              <div
                key={rec.id}
                className="flex items-center justify-between gap-3 p-3 rounded-xl bg-brand-surface"
              >
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-brand-text truncate">
                    {rec.itemTitle} — <span className="text-brand-warning">{rec.issue}</span>
                  </div>
                  <div className="text-[11px] text-brand-muted mt-0.5">{rec.recommendation}</div>
                </div>
                <Link
                  to="/passwords"
                  className="px-3 py-1.5 rounded-lg text-xs font-medium bg-brand-card border border-brand-border text-brand-muted hover:border-brand-accent/40 hover:text-brand-accent transition-colors shrink-0"
                >
                  Fix
                </Link>
              </div>
            ))}
          </div>
        </div>
      ) : (
        items.length > 0 && (
          <div className="p-6 rounded-2xl bg-brand-accent/10 border border-brand-accent/30 flex items-center gap-4">
            <div className="p-3 rounded-xl bg-brand-accent/20">
              <CheckCircle className="w-6 h-6 text-brand-accent" />
            </div>
            <div>
              <div className="font-semibold text-brand-text">No Password Health Issues</div>
              <div className="text-sm text-brand-muted mt-0.5">
                All vault credentials meet strength, uniqueness, and URL guidelines.
              </div>
            </div>
          </div>
        )
      )}

      {/* Active Sessions */}
      <div className="p-5 rounded-2xl bg-brand-card border border-brand-border space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Monitor className="w-4 h-4 text-brand-accent" />
            <h3 className="font-semibold text-brand-text text-sm">Active Sessions</h3>
          </div>
          {sessions.some((s) => !s.isCurrent) && (
            <button
              onClick={handleRevokeAllOther}
              disabled={revokingAll}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-red-500/10 border border-red-500/30 text-red-400 hover:bg-red-500/20 disabled:opacity-50 transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" />
              {revokingAll ? 'Revoking…' : 'Revoke All Other Sessions'}
            </button>
          )}
        </div>
        {sessionsLoading ? (
          <div className="flex items-center gap-2 text-brand-muted text-sm">
            <RefreshCw className="w-4 h-4 animate-spin" /> Loading sessions…
          </div>
        ) : sessions.length === 0 ? (
          <p className="text-sm text-brand-muted">No active sessions found.</p>
        ) : (
          <div className="space-y-2">
            {sessions.map((s) => (
              <div key={s.id} className="flex items-center justify-between p-3 rounded-xl bg-brand-surface">
                <div className="min-w-0">
                  <div className="text-xs font-medium text-brand-text truncate">
                    {s.userAgent || 'Unknown device'}
                  </div>
                  <div className="text-[11px] text-brand-muted mt-0.5">
                    IP: {s.ipAddress || 'Unknown'} · Login: {new Date(s.createdAt).toLocaleDateString()}
                    {s.lastActiveAt && ` · Last active: ${new Date(s.lastActiveAt).toLocaleTimeString()}`}
                    {s.isCurrent && (
                      <span className="ml-2 px-1.5 py-0.5 rounded bg-brand-accent/20 text-brand-accent text-[10px]">
                        Current
                      </span>
                    )}
                  </div>
                </div>
                {!s.isCurrent && (
                  <button
                    onClick={() => handleRevoke(s.id)}
                    disabled={revoking === s.id}
                    className="ml-3 p-1.5 rounded-lg text-brand-muted hover:text-red-400 hover:bg-red-500/10 transition-colors"
                    title="Revoke session"
                  >
                    {revoking === s.id ? (
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Trash2 className="w-3.5 h-3.5" />
                    )}
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Security Activity */}
      <div className="p-5 rounded-2xl bg-brand-card border border-brand-border space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Activity className="w-4 h-4 text-brand-accent" />
            <h3 className="font-semibold text-brand-text text-sm">Security Activity</h3>
          </div>
          <div className="flex gap-1.5 overflow-x-auto">
            {(['all', 'auth', '2fa', 'session', 'vault'] as const).map((f) => (
              <button
                key={f}
                onClick={() => setEventFilter(f)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-medium uppercase transition-colors ${
                  eventFilter === f
                    ? 'bg-brand-accent text-brand-bg'
                    : 'bg-brand-surface text-brand-muted hover:text-brand-text'
                }`}
              >
                {f}
              </button>
            ))}
          </div>
        </div>
        {filteredEvents.length === 0 ? (
          <p className="text-xs text-brand-muted">No matching security events recorded.</p>
        ) : (
          <div className="space-y-2">
            {filteredEvents.slice(0, 15).map((evt) => (
              <div key={evt.id} className="flex items-center gap-3 p-3 rounded-xl bg-brand-surface">
                <Clock className="w-3.5 h-3.5 text-brand-muted shrink-0" />
                <div className="flex-1 min-w-0">
                  <div className="text-xs font-medium text-brand-text">{evt.eventType.replace(/_/g, ' ')}</div>
                  <div className="text-[11px] text-brand-muted">
                    {new Date(evt.timestamp).toLocaleString()}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

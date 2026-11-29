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
} from 'lucide-react';
import { useVaultStore } from '../store/useVaultStore';
import { auditVaultHealth, checkPwnedPasswordKAnonymity } from '../lib/crypto/auditor';
import { api } from '../services/api';
import { SessionItem, SecurityEventItem } from '../types';
import { toast } from '../store/useToastStore';

// Security Score Ring
const ScoreRing: React.FC<{ score: number }> = ({ score }) => {
  const radius = 44;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (score / 100) * circumference;
  const color = score >= 80 ? '#43D17D' : score >= 60 ? '#f59e0b' : '#ef4444';

  return (
    <div className="relative w-32 h-32 mx-auto">
      <svg className="w-full h-full -rotate-90" viewBox="0 0 100 100">
        <circle cx="50" cy="50" r={radius} fill="none" stroke="#2B3A30" strokeWidth="8" />
        <motion.circle
          cx="50" cy="50" r={radius}
          fill="none"
          stroke={color}
          strokeWidth="8"
          strokeLinecap="round"
          strokeDasharray={circumference}
          initial={{ strokeDashoffset: circumference }}
          animate={{ strokeDashoffset: offset }}
          transition={{ duration: 1, ease: 'easeOut' }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-2xl font-display font-bold" style={{ color }}>{score}</span>
        <span className="text-[11px] text-brand-muted">/ 100</span>
      </div>
    </div>
  );
};

export const SecurityCenterPage: React.FC = () => {
  const { items } = useVaultStore();
  const [breachCheckingId, setBreachCheckingId] = useState<string | null>(null);
  const [breachResults, setBreachResults] = useState<Record<string, number>>({});
  const [sessions, setSessions] = useState<SessionItem[]>([]);
  const [events, setEvents] = useState<SecurityEventItem[]>([]);
  const [sessionsLoading, setSessionsLoading] = useState(false);
  const [revoking, setRevoking] = useState<string | null>(null);

  const report = useMemo(() => auditVaultHealth(items), [items]);

  const securityScore = report.overallScore;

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

  const handleBreachCheck = async (itemId: string, password?: string) => {
    if (!password) return;
    setBreachCheckingId(itemId);
    try {
      const count = await checkPwnedPasswordKAnonymity(password);
      setBreachResults((prev) => ({ ...prev, [itemId]: count }));
      if (count > 0) {
        toast.error('Breach Detected', `Appeared in ${count.toLocaleString()} breaches. Change immediately.`);
      } else {
        toast.success('No Breach', 'Password not found in known breaches.');
      }
    } catch (err: any) {
      toast.error('Check Failed', err.message);
    } finally {
      setBreachCheckingId(null);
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

  const weakItems = report.weakItems;
  const reusedGroups = report.reusedGroups;
  const itemById = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      {/* Header */}
      <div>
        <h1 className="text-xl font-display font-bold text-brand-text">Security Center</h1>
        <p className="text-sm text-brand-muted mt-0.5">Monitor and improve your vault&apos;s security posture.</p>
      </div>

      {/* Score + summary cards */}
      <div className="grid sm:grid-cols-3 gap-4">
        {/* Score ring */}
        <div className="sm:col-span-1 p-6 rounded-2xl bg-brand-card border border-brand-border flex flex-col items-center gap-4">
          <ScoreRing score={securityScore} />
          <div className="text-center">
            <div className="text-sm font-semibold text-brand-text">
              {securityScore >= 80 ? 'Excellent' : securityScore >= 60 ? 'Needs Attention' : 'At Risk'}
            </div>
            <div className="text-xs text-brand-muted mt-0.5">Security Score</div>
          </div>
        </div>

        {/* Issue counts */}
        <div className="sm:col-span-2 grid grid-cols-2 gap-3">
          {[
            { label: 'Weak Passwords', value: report.weakCount, color: report.weakCount > 0 ? 'text-brand-warning' : 'text-brand-accent' },
            { label: 'Reused Passwords', value: report.reusedCount, color: report.reusedCount > 0 ? 'text-red-400' : 'text-brand-accent' },
            { label: 'Total Items', value: items.length, color: 'text-brand-accent' },
            { label: 'Login Credentials', value: report.totalCredentials, color: 'text-brand-accent' },
          ].map(({ label, value, color }) => (
            <div key={label} className="p-4 rounded-xl bg-brand-surface border border-brand-border">
              <div className={`text-2xl font-display font-bold ${color}`}>{value}</div>
              <div className="text-xs text-brand-muted mt-0.5">{label}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Weak Passwords */}
      {weakItems.length > 0 && (
        <div className="p-5 rounded-2xl bg-brand-card border border-brand-warning/30">
          <div className="flex items-center gap-2 mb-4">
            <AlertTriangle className="w-4 h-4 text-brand-warning" />
            <h3 className="font-semibold text-brand-text text-sm">Weak Passwords ({weakItems.length})</h3>
          </div>
          <div className="space-y-2">
            {weakItems.slice(0, 5).map((weak) => {
              const fullItem = itemById.get(weak.id);
              return (
                <div key={weak.id} className="flex items-center justify-between p-3 rounded-xl bg-brand-surface">
                  <div>
                    <div className="text-sm font-medium text-brand-text">{weak.title}</div>
                    <div className="text-xs text-brand-muted">
                      {fullItem?.username || weak.label} · Score {weak.score}/100
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <button
                      onClick={() => handleBreachCheck(weak.id, fullItem?.password)}
                      disabled={breachCheckingId === weak.id || !fullItem?.password}
                      className="px-3 py-1.5 rounded-lg text-xs font-medium bg-brand-accent/15 text-brand-accent border border-brand-accent/30 hover:bg-brand-accent/25 transition-colors disabled:opacity-50"
                    >
                      {breachCheckingId === weak.id ? (
                        <span className="flex items-center gap-1"><RefreshCw className="w-3 h-3 animate-spin" /> Checking…</span>
                      ) : breachResults[weak.id] != null ? (
                        breachResults[weak.id] > 0 ? `Breached (${breachResults[weak.id].toLocaleString()})` : 'Clean'
                      ) : 'Check Breach'}
                    </button>
                    <Link
                      to="/passwords"
                      className="px-3 py-1.5 rounded-lg text-xs font-medium bg-brand-surface border border-brand-border text-brand-muted hover:border-brand-accent/40 hover:text-brand-accent transition-colors"
                    >
                      Fix
                    </Link>
                  </div>
                </div>
              );
            })}
            {weakItems.length > 5 && (
              <p className="text-xs text-brand-muted text-center pt-1">+{weakItems.length - 5} more weak passwords</p>
            )}
          </div>
        </div>
      )}

      {/* Reused Passwords */}
      {reusedGroups.length > 0 && (
        <div className="p-5 rounded-2xl bg-brand-card border border-red-500/30">
          <div className="flex items-center gap-2 mb-4">
            <ShieldAlert className="w-4 h-4 text-red-400" />
            <h3 className="font-semibold text-brand-text text-sm">Reused Passwords ({reusedGroups.length} groups)</h3>
          </div>
          <p className="text-xs text-brand-muted mb-3">
            The same password is used across multiple accounts. If one is breached, all are at risk.
          </p>
          <Link
            to="/passwords"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-red-500/15 border border-red-500/30 text-red-400 text-sm font-medium hover:bg-red-500/25 transition-colors"
          >
            Review &amp; Fix Reused Passwords
          </Link>
        </div>
      )}

      {/* All good */}
      {weakItems.length === 0 && reusedGroups.length === 0 && items.length > 0 && (
        <div className="p-6 rounded-2xl bg-brand-accent/10 border border-brand-accent/30 flex items-center gap-4">
          <div className="p-3 rounded-xl bg-brand-accent/20">
            <CheckCircle className="w-6 h-6 text-brand-accent" />
          </div>
          <div>
            <div className="font-semibold text-brand-text">Your vault looks secure!</div>
            <div className="text-sm text-brand-muted mt-0.5">No weak or reused passwords detected. Keep it up.</div>
          </div>
        </div>
      )}

      {/* Active Sessions */}
      <div className="p-5 rounded-2xl bg-brand-card border border-brand-border">
        <div className="flex items-center gap-2 mb-4">
          <Monitor className="w-4 h-4 text-brand-accent" />
          <h3 className="font-semibold text-brand-text text-sm">Active Sessions</h3>
        </div>
        {sessionsLoading ? (
          <div className="flex items-center gap-2 text-brand-muted text-sm">
            <RefreshCw className="w-4 h-4 animate-spin" /> Loading sessions…
          </div>
        ) : sessions.length === 0 ? (
          <p className="text-sm text-brand-muted">No active sessions found.</p>
        ) : (
          <div className="space-y-2">
            {sessions.slice(0, 5).map((s) => (
              <div key={s.id} className="flex items-center justify-between p-3 rounded-xl bg-brand-surface">
                <div className="min-w-0">
                  <div className="text-xs font-medium text-brand-text truncate">{s.userAgent || 'Unknown device'}</div>
                  <div className="text-[11px] text-brand-muted mt-0.5">
                    {s.ipAddress || 'Unknown IP'} · Expires {new Date(s.expiresAt).toLocaleDateString()}
                    {s.isCurrent && <span className="ml-2 px-1.5 py-0.5 rounded bg-brand-accent/20 text-brand-accent text-[10px]">Current</span>}
                  </div>
                </div>
                {!s.isCurrent && (
                  <button
                    onClick={() => handleRevoke(s.id)}
                    disabled={revoking === s.id}
                    className="ml-3 p-1.5 rounded-lg text-brand-muted hover:text-red-400 hover:bg-red-500/10 transition-colors"
                    title="Revoke session"
                  >
                    {revoking === s.id ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Recent Security Events */}
      {events.length > 0 && (
        <div className="p-5 rounded-2xl bg-brand-card border border-brand-border">
          <div className="flex items-center gap-2 mb-4">
            <Activity className="w-4 h-4 text-brand-accent" />
            <h3 className="font-semibold text-brand-text text-sm">Recent Security Events</h3>
          </div>
          <div className="space-y-2">
            {events.slice(0, 10).map((evt) => (
              <div key={evt.id} className="flex items-center gap-3 p-3 rounded-xl bg-brand-surface">
                <Clock className="w-3.5 h-3.5 text-brand-muted shrink-0" />
                <div className="flex-1 min-w-0">
                  <div className="text-xs font-medium text-brand-text">{evt.eventType.replace(/_/g, ' ')}</div>
                  <div className="text-[11px] text-brand-muted">{new Date(evt.timestamp).toLocaleString()}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

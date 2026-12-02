import React, { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, RefreshCw, Activity } from 'lucide-react';
import { api } from '../../services/api';
import { SessionItem, SecurityEventItem } from '../../types';
import { SecurityActivityTimeline } from '../../components/security/SecurityActivityTimeline';
import { SessionOverview } from '../../components/security/SessionOverview';
import { toast } from '../../store/useToastStore';

export const SecurityActivity: React.FC = () => {
  const [events, setEvents] = useState<SecurityEventItem[]>([]);
  const [sessions, setSessions] = useState<SessionItem[]>([]);
  const [loading, setLoading] = useState(true);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [evtRes, sessRes] = await Promise.all([
        api.security.getEvents(),
        api.security.getSessions(),
      ]);
      setEvents(evtRes.data || []);
      setSessions(sessRes.data || []);
    } catch (err: any) {
      toast.error('Load Failed', err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleRevokeSession = async (sessionId: string) => {
    await api.security.revokeSession(sessionId);
    setSessions((prev) => prev.filter((s) => s.id !== sessionId));
    toast.success('Session Revoked', 'Device session terminated.');
  };

  const handleRevokeAllOther = async () => {
    const res = await api.security.revokeAllOtherSessions();
    setSessions((prev) => prev.filter((s) => s.isCurrent));
    toast.success('Sessions Revoked', res.data?.message || 'All other sessions revoked.');
  };

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <Link
            to="/security"
            className="inline-flex items-center gap-1.5 text-xs text-brand-muted hover:text-brand-accent mb-2"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Back to Security Center
          </Link>
          <h1 className="text-2xl font-display font-bold text-brand-text flex items-center gap-2">
            <Activity className="w-6 h-6 text-brand-accent" />
            Security Activity &amp; Sessions
          </h1>
          <p className="text-sm text-brand-muted mt-0.5">
            Inspect authentication logs, vault events, and active device sessions.
          </p>
        </div>
        <button
          onClick={loadData}
          disabled={loading}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-brand-border bg-brand-card text-xs font-semibold text-brand-text hover:border-brand-accent/60 transition-colors"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      <SessionOverview
        sessions={sessions}
        loading={loading}
        onRevokeSession={handleRevokeSession}
        onRevokeAllOther={handleRevokeAllOther}
      />

      <SecurityActivityTimeline events={events} loading={loading} maxItems={100} />
    </div>
  );
};


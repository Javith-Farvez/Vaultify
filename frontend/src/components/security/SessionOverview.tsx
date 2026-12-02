import React from 'react';
import { Monitor, Trash2, RefreshCw, LogOut } from 'lucide-react';
import { SessionItem } from '../../types';

interface SessionOverviewProps {
  sessions: SessionItem[];
  loading?: boolean;
  onRevokeSession: (sessionId: string) => Promise<void>;
  onRevokeAllOther: () => Promise<void>;
}

export const SessionOverview: React.FC<SessionOverviewProps> = ({
  sessions,
  loading,
  onRevokeSession,
  onRevokeAllOther,
}) => {
  const [revokingId, setRevokingId] = React.useState<string | null>(null);
  const [revokingAll, setRevokingAll] = React.useState(false);

  const handleRevoke = async (id: string) => {
    setRevokingId(id);
    try {
      await onRevokeSession(id);
    } finally {
      setRevokingId(null);
    }
  };

  const handleRevokeAll = async () => {
    setRevokingAll(true);
    try {
      await onRevokeAllOther();
    } finally {
      setRevokingAll(false);
    }
  };

  return (
    <div className="rounded-2xl border border-brand-border bg-brand-card p-6 space-y-4">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2">
          <Monitor className="w-4 h-4 text-brand-accent" />
          <h3 className="text-base font-semibold font-display text-brand-text">
            Active Sessions ({sessions.length})
          </h3>
        </div>
        {sessions.some((s) => !s.isCurrent) && (
          <button
            onClick={handleRevokeAll}
            disabled={revokingAll}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-red-500/10 border border-red-500/30 text-red-400 hover:bg-red-500/20 disabled:opacity-50 transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            {revokingAll ? 'Revoking…' : 'Revoke All Other'}
          </button>
        )}
      </div>

      {loading ? (
        <div className="flex items-center gap-2 text-brand-muted text-sm py-4">
          <RefreshCw className="w-4 h-4 animate-spin" /> Loading active sessions…
        </div>
      ) : sessions.length === 0 ? (
        <p className="text-sm text-brand-muted py-4">No active sessions found.</p>
      ) : (
        <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
          {sessions.map((s) => (
            <div
              key={s.id}
              className="flex items-center justify-between p-3 rounded-xl bg-brand-surface border border-brand-border"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-medium text-brand-text truncate">
                    {s.userAgent || 'Unknown Device / Browser'}
                  </span>
                  {s.isCurrent && (
                    <span className="px-2 py-0.5 rounded-full bg-brand-accent/20 text-brand-accent text-[10px] font-semibold shrink-0">
                      Current
                    </span>
                  )}
                </div>
                <div className="text-[11px] text-brand-muted mt-0.5">
                  IP: {s.ipAddress || 'Unknown'} · Created:{' '}
                  {new Date(s.createdAt).toLocaleDateString()}
                  {s.lastActiveAt && ` · Active: ${new Date(s.lastActiveAt).toLocaleTimeString()}`}
                </div>
              </div>
              {!s.isCurrent && (
                <button
                  onClick={() => handleRevoke(s.id)}
                  disabled={revokingId === s.id}
                  aria-label="Revoke session"
                  className="ml-3 p-1.5 rounded-lg text-brand-muted hover:text-red-400 hover:bg-red-500/10 transition-colors shrink-0"
                >
                  {revokingId === s.id ? (
                    <RefreshCw className="w-4 h-4 animate-spin" />
                  ) : (
                    <Trash2 className="w-4 h-4" />
                  )}
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};


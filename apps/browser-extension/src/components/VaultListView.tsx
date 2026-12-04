import React, { useMemo, useState } from 'react';
import {
  Search,
  Copy,
  Eye,
  EyeOff,
  Globe,
  RefreshCw,
  Check,
  LogIn,
  ShieldCheck,
} from 'lucide-react';
import { ExtensionCredential } from '../types/extension';
import { copyToClipboardBestEffort } from '../lib/runtime';

interface VaultListViewProps {
  activeTabUrl: string | null;
  matchingCredentials: ExtensionCredential[];
  allCredentials: ExtensionCredential[];
  onFillCredential: (credentialId: string) => Promise<{ filled: boolean; message: string }>;
  onSyncVault: () => Promise<void>;
}

export const VaultListView: React.FC<VaultListViewProps> = ({
  activeTabUrl,
  matchingCredentials,
  allCredentials,
  onFillCredential,
  onSyncVault,
}) => {
  const [search, setSearch] = useState('');
  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [fillingId, setFillingId] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [feedback, setFeedback] = useState<{ text: string; isError?: boolean } | null>(null);

  const activeOrigin = useMemo(() => {
    if (!activeTabUrl) return null;
    try {
      return new URL(activeTabUrl).origin;
    } catch {
      return null;
    }
  }, [activeTabUrl]);

  const matchingIds = useMemo(
    () => new Set(matchingCredentials.map((c) => c.id)),
    [matchingCredentials]
  );

  const filterItem = (c: ExtensionCredential) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      c.title.toLowerCase().includes(q) ||
      c.username.toLowerCase().includes(q) ||
      (c.url || '').toLowerCase().includes(q)
    );
  };

  const filteredMatches = matchingCredentials.filter(filterItem);
  const filteredOthers = allCredentials.filter(
    (c) => !matchingIds.has(c.id) && filterItem(c)
  );

  const handleCopy = async (id: string, value: string, label: string) => {
    const ok = await copyToClipboardBestEffort(value, 30);
    if (ok) {
      setCopiedId(id);
      setFeedback({ text: `${label} copied (best-effort clear in 30s)` });
      setTimeout(() => setCopiedId(null), 1800);
    } else {
      setFeedback({ text: 'Clipboard write denied', isError: true });
    }
  };

  const handleFill = async (credentialId: string) => {
    setFillingId(credentialId);
    setFeedback(null);
    try {
      const res = await onFillCredential(credentialId);
      setFeedback({
        text: res?.message || 'Credentials filled on active tab (never auto-submitted)',
        isError: res ? !res.filled : false,
      });
    } catch (err: any) {
      setFeedback({ text: err.message || 'Autofill blocked', isError: true });
    } finally {
      setFillingId(null);
    }
  };

  const handleSync = async () => {
    setSyncing(true);
    setFeedback(null);
    try {
      await onSyncVault();
      setFeedback({ text: 'Encrypted vault synchronized' });
    } catch (err: any) {
      setFeedback({ text: err.message || 'Sync failed', isError: true });
    } finally {
      setSyncing(false);
    }
  };

  const renderCard = (cred: ExtensionCredential, isMatch: boolean) => {
    const revealed = !!revealedIds[cred.id];
    return (
      <div
        key={cred.id}
        className={`p-3 rounded-xl border space-y-2 ${
          isMatch
            ? 'bg-brand-card border-brand-accent/40'
            : 'bg-brand-surface border-brand-border'
        }`}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="text-xs font-semibold text-brand-text truncate">{cred.title}</div>
            <div className="text-[11px] text-brand-muted truncate">
              {cred.username || 'No username'}
            </div>
          </div>
          {isMatch && (
            <button
              type="button"
              onClick={() => handleFill(cred.id)}
              disabled={fillingId === cred.id}
              className="px-2.5 py-1 rounded-lg bg-brand-accent hover:bg-brand-accentLight text-brand-bg text-[11px] font-semibold flex items-center gap-1 shrink-0 disabled:opacity-50"
            >
              <LogIn className="w-3 h-3" />
              {fillingId === cred.id ? 'Filling…' : 'Autofill'}
            </button>
          )}
        </div>

        <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-brand-bg/70 border border-brand-border/80 text-[11px]">
          <span className="font-mono text-brand-text truncate">
            {revealed ? cred.password : '••••••••••••'}
          </span>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setRevealedIds((p) => ({ ...p, [cred.id]: !p[cred.id] }))}
              className="p-1 text-brand-muted hover:text-brand-text"
              title={revealed ? 'Hide password' : 'Show password'}
            >
              {revealed ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            </button>
            <button
              type="button"
              onClick={() => handleCopy(`u-${cred.id}`, cred.username, 'Username')}
              disabled={!cred.username}
              className="px-1.5 py-0.5 rounded text-[10px] border border-brand-border text-brand-muted hover:text-brand-accent disabled:opacity-40"
              title="Copy username"
            >
              {copiedId === `u-${cred.id}` ? 'Copied' : 'User'}
            </button>
            <button
              type="button"
              onClick={() => handleCopy(`p-${cred.id}`, cred.password, 'Password')}
              disabled={!cred.password}
              className="p-1 text-brand-muted hover:text-brand-accent disabled:opacity-40"
              title="Copy password"
            >
              {copiedId === `p-${cred.id}` ? (
                <Check className="w-3.5 h-3.5 text-brand-accent" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
            </button>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="flex flex-col h-full">
      {/* Search + Sync */}
      <div className="px-3 pt-3 pb-2 flex items-center gap-2">
        <div className="relative flex-1">
          <Search className="w-3.5 h-3.5 text-brand-muted absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search saved logins..."
            className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-brand-surface border border-brand-border text-xs text-brand-text focus:outline-none focus:border-brand-accent"
          />
        </div>
        <button
          type="button"
          onClick={handleSync}
          disabled={syncing}
          title="Sync encrypted vault"
          className="p-1.5 rounded-lg bg-brand-card border border-brand-border text-brand-muted hover:text-brand-accent"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {feedback && (
        <div
          className={`mx-3 mb-2 px-2.5 py-1.5 rounded-lg border text-[11px] ${
            feedback.isError
              ? 'bg-red-500/10 border-red-500/40 text-red-300'
              : 'bg-brand-accent/10 border-brand-accent/30 text-brand-accentLight'
          }`}
        >
          {feedback.text}
        </div>
      )}

      <div className="flex-1 overflow-y-auto px-3 pb-3 space-y-3">
        {/* Current Site Matches */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-[11px] text-brand-muted">
            <span className="font-semibold uppercase tracking-wider flex items-center gap-1 text-brand-accent">
              <Globe className="w-3 h-3" />
              Matching Current Site ({filteredMatches.length})
            </span>
            {activeOrigin && <span className="font-mono truncate max-w-[150px]">{activeOrigin}</span>}
          </div>
          {filteredMatches.length === 0 ? (
            <div className="p-3 rounded-xl bg-brand-surface/60 border border-brand-border text-[11px] text-brand-muted">
              No credentials match this exact origin.
            </div>
          ) : (
            <div className="space-y-2">
              {filteredMatches.map((c) => renderCard(c, true))}
            </div>
          )}
        </div>

        {/* Remaining Vault Logins */}
        <div className="space-y-2">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-brand-muted">
            All Logins ({filteredOthers.length})
          </div>
          {filteredOthers.length === 0 && filteredMatches.length === 0 ? (
            <div className="p-6 text-center text-xs text-brand-muted space-y-1">
              <ShieldCheck className="w-6 h-6 text-brand-accent mx-auto" />
              <div>No matching credentials found.</div>
            </div>
          ) : (
            <div className="space-y-2">
              {filteredOthers.map((c) => renderCard(c, false))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};


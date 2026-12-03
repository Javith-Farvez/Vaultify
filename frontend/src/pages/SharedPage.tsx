import React, { useEffect, useState, useCallback } from 'react';
import {
  Share2,
  Inbox,
  Send,
  Copy,
  Eye,
  EyeOff,
  Trash2,
  ShieldCheck,
  Clock,
  Ban,
  CheckCircle2,
  Plus,
  RefreshCw,
} from 'lucide-react';
import { api } from '../services/api';
import {
  decryptFromSender,
  decryptVault,
  ephemeralKeyManager,
} from '../lib/crypto';
import { useVaultStore } from '../store/useVaultStore';
import { copyToClipboardWithAutoClear } from '../utils/clipboard';
import { toast } from '../store/useToastStore';
import { Button } from '../components/ui/Button';
import { Loading } from '../components/ui/Loading';

interface DecryptedReceivedShare {
  id: string;
  status: 'active' | 'expired' | 'revoked';
  sender: { id: string; name: string; email: string };
  expiresAt: string | null;
  createdAt: string;
  payload?: {
    type: string;
    title: string;
    username?: string;
    password?: string;
    url?: string;
    notes?: string;
    category?: string;
  };
  decryptError?: string;
}

interface DecryptedSentShare {
  id: string;
  vaultItemId: string;
  status: 'active' | 'expired' | 'revoked';
  recipient: { id: string; name: string; email: string };
  expiresAt: string | null;
  revokedAt: string | null;
  createdAt: string;
  summary?: { title: string; type: string; recipientEmail: string };
}

function StatusBadge({ status }: { status: 'active' | 'expired' | 'revoked' }) {
  if (status === 'active') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-brand-accent/15 text-brand-accent border border-brand-accent/30">
        <CheckCircle2 className="w-3 h-3" /> Active
      </span>
    );
  }
  if (status === 'expired') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-amber-500/15 text-amber-400 border border-amber-500/30">
        <Clock className="w-3 h-3" /> Expired
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-red-500/15 text-red-400 border border-red-500/30">
      <Ban className="w-3 h-3" /> Revoked
    </span>
  );
}

export const SharedPage: React.FC = () => {
  const { saveItem } = useVaultStore();
  const [activeTab, setActiveTab] = useState<'received' | 'sent'>('received');
  const [receivedShares, setReceivedShares] = useState<DecryptedReceivedShare[]>([]);
  const [sentShares, setSentShares] = useState<DecryptedSentShare[]>([]);
  const [loading, setLoading] = useState(true);
  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'expired' | 'revoked'>('all');

  const loadShares = useCallback(async () => {
    setLoading(true);
    try {
      const [recRes, sentRes, meRes] = await Promise.all([
        api.shares.listReceived(),
        api.shares.listSent(),
        api.auth.me(),
      ]);

      const privKey = ephemeralKeyManager.getSharingPrivateKey();
      const mek = ephemeralKeyManager.isUnlocked() ? ephemeralKeyManager.getKey() : null;
      const myId = meRes.data?.id || '';

      const decodedReceived: DecryptedReceivedShare[] = await Promise.all(
        (recRes.data || []).map(async (row: any) => {
          const base: DecryptedReceivedShare = {
            id: row.id,
            status: row.status,
            sender: row.sender,
            expiresAt: row.expiresAt,
            createdAt: row.createdAt,
          };
          if (row.status !== 'active' || !row.ciphertext || !privKey || !myId) {
            return base;
          }
          try {
            const payload = await decryptFromSender<DecryptedReceivedShare['payload']>(
              {
                ephemeralPublicKey: row.ephemeralPublicKey,
                hkdfSalt: row.hkdfSalt,
                iv: row.iv,
                ciphertext: row.ciphertext,
                contextNonce: row.shareNonce,
              },
              privKey,
              myId,
              'share'
            );
            return { ...base, payload };
          } catch (err: any) {
            return { ...base, decryptError: err.message || 'Unable to decrypt share' };
          }
        })
      );

      const decodedSent: DecryptedSentShare[] = await Promise.all(
        (sentRes.data || []).map(async (row: any) => {
          const base: DecryptedSentShare = {
            id: row.id,
            vaultItemId: row.vaultItemId,
            status: row.status,
            recipient: row.recipient,
            expiresAt: row.expiresAt,
            revokedAt: row.revokedAt,
            createdAt: row.createdAt,
          };
          if (!mek || !row.senderSummaryBlob) return base;
          try {
            const summary = await decryptVault<DecryptedSentShare['summary']>(
              JSON.parse(row.senderSummaryBlob),
              mek,
              { expectedAad: `vaultify-share-summary-v1:${row.vaultItemId}` }
            );
            return { ...base, summary };
          } catch {
            return base;
          }
        })
      );

      setReceivedShares(decodedReceived);
      setSentShares(decodedSent);
    } catch (err: any) {
      toast.error('Load Failed', err.message || 'Could not load shared credentials.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadShares();
  }, [loadShares]);

  const handleRevoke = async (id: string) => {
    try {
      await api.shares.revoke(id);
      toast.success('Share Revoked', 'Recipient access terminated and ciphertext wiped.');
      await loadShares();
    } catch (err: any) {
      toast.error('Revoke Failed', err.message);
    }
  };

  const handleSaveToVault = async (share: DecryptedReceivedShare) => {
    if (!share.payload) return;
    try {
      await saveItem({
        type: (share.payload.type as any) || 'login',
        title: `${share.payload.title} (Shared)`,
        username: share.payload.username || '',
        password: share.payload.password || '',
        url: share.payload.url || '',
        notes: share.payload.notes || '',
        category: share.payload.category || 'Shared',
        tags: ['shared'],
        favorite: false,
      });
      toast.success('Saved to Vault', 'Encrypted copy saved into your personal vault.');
    } catch (err: any) {
      toast.error('Save Failed', err.message);
    }
  };

  const filteredReceived = receivedShares.filter(
    (s) => statusFilter === 'all' || s.status === statusFilter
  );
  const filteredSent = sentShares.filter(
    (s) => statusFilter === 'all' || s.status === statusFilter
  );

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-display font-bold text-brand-text flex items-center gap-2">
            <Share2 className="w-5 h-5 text-brand-accent" />
            Zero-Knowledge Credential Sharing
          </h1>
          <p className="text-xs text-brand-muted mt-0.5">
            End-to-end encrypted sharing using Ephemeral ECDH P-256 + HKDF-SHA-256 + AES-256-GCM.
          </p>
        </div>
        <Button
          variant="secondary"
          size="sm"
          onClick={loadShares}
          leftIcon={<RefreshCw className="w-3.5 h-3.5" />}
        >
          Refresh
        </Button>
      </div>

      {/* Tabs & Status Filter */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-2">
          <button
            onClick={() => setActiveTab('received')}
            className={`px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 border transition-all ${
              activeTab === 'received'
                ? 'bg-brand-accent/15 border-brand-accent/40 text-brand-accent'
                : 'bg-brand-card border-brand-border text-brand-muted hover:text-brand-text'
            }`}
          >
            <Inbox className="w-4 h-4" />
            Received With Me ({receivedShares.length})
          </button>
          <button
            onClick={() => setActiveTab('sent')}
            className={`px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 border transition-all ${
              activeTab === 'sent'
                ? 'bg-brand-accent/15 border-brand-accent/40 text-brand-accent'
                : 'bg-brand-card border-brand-border text-brand-muted hover:text-brand-text'
            }`}
          >
            <Send className="w-4 h-4" />
            Shared By Me ({sentShares.length})
          </button>
        </div>

        <div className="flex gap-1.5">
          {(['all', 'active', 'expired', 'revoked'] as const).map((status) => (
            <button
              key={status}
              onClick={() => setStatusFilter(status)}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-medium capitalize transition-colors ${
                statusFilter === status
                  ? 'bg-brand-accent text-brand-bg'
                  : 'bg-brand-card border border-brand-border text-brand-muted hover:text-brand-text'
              }`}
            >
              {status}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <Loading size="md" label="Decrypting shared credentials locally..." />
      ) : activeTab === 'received' ? (
        filteredReceived.length === 0 ? (
          <div className="p-12 rounded-2xl bg-brand-card border border-brand-border text-center space-y-2">
            <ShieldCheck className="w-8 h-8 text-brand-accent mx-auto" />
            <div className="text-sm font-semibold text-brand-text">No received shares</div>
            <p className="text-xs text-brand-muted">
              Credentials shared with your email will appear here and decrypt in your browser.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {filteredReceived.map((share) => {
              const revealed = !!revealedIds[share.id];
              return (
                <div
                  key={share.id}
                  className="p-5 rounded-2xl bg-brand-card border border-brand-border space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="text-sm font-semibold text-brand-text">
                        {share.payload?.title || 'Encrypted Shared Item'}
                      </div>
                      <div className="text-xs text-brand-muted mt-0.5">
                        From: <span className="text-brand-text">{share.sender.name}</span> ({share.sender.email})
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      {share.expiresAt && (
                        <span className="text-[11px] text-brand-muted">
                          Expires {new Date(share.expiresAt).toLocaleString()}
                        </span>
                      )}
                      <StatusBadge status={share.status} />
                    </div>
                  </div>

                  {share.status === 'active' && share.payload && (
                    <div className="grid sm:grid-cols-2 gap-3 pt-2 border-t border-brand-border text-xs">
                      {share.payload.username && (
                        <div className="p-2.5 rounded-xl bg-brand-surface border border-brand-border flex items-center justify-between gap-2">
                          <span className="text-brand-muted">User: <span className="text-brand-text font-mono">{share.payload.username}</span></span>
                          <button
                            onClick={() => copyToClipboardWithAutoClear(share.payload!.username!, 'Username')}
                            className="text-brand-muted hover:text-brand-accent"
                            title="Copy username"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                      {share.payload.password && (
                        <div className="p-2.5 rounded-xl bg-brand-surface border border-brand-border flex items-center justify-between gap-2">
                          <span className="text-brand-muted">
                            Pass:{' '}
                            <span className="text-brand-text font-mono">
                              {revealed ? share.payload.password : '••••••••••••'}
                            </span>
                          </span>
                          <div className="flex items-center gap-2">
                            <button
                              onClick={() => setRevealedIds((p) => ({ ...p, [share.id]: !p[share.id] }))}
                              className="text-brand-muted hover:text-brand-text"
                              title={revealed ? 'Hide' : 'Show'}
                            >
                              {revealed ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                            </button>
                            <button
                              onClick={() => copyToClipboardWithAutoClear(share.payload!.password!, 'Password')}
                              className="text-brand-muted hover:text-brand-accent"
                              title="Copy password"
                            >
                              <Copy className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      )}
                      <div className="sm:col-span-2 flex justify-end">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => handleSaveToVault(share)}
                          leftIcon={<Plus className="w-3.5 h-3.5" />}
                        >
                          Save Copy to My Vault
                        </Button>
                      </div>
                    </div>
                  )}

                  {share.decryptError && (
                    <p className="text-xs text-red-400">{share.decryptError}</p>
                  )}
                </div>
              );
            })}
          </div>
        )
      ) : filteredSent.length === 0 ? (
        <div className="p-12 rounded-2xl bg-brand-card border border-brand-border text-center space-y-2">
          <Send className="w-8 h-8 text-brand-accent mx-auto" />
          <div className="text-sm font-semibold text-brand-text">No outgoing shares</div>
          <p className="text-xs text-brand-muted">
            Click the Share button on any password item to send it end-to-end encrypted.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredSent.map((share) => (
            <div
              key={share.id}
              className="p-5 rounded-2xl bg-brand-card border border-brand-border flex flex-wrap items-center justify-between gap-4"
            >
              <div>
                <div className="text-sm font-semibold text-brand-text">
                  {share.summary?.title || 'Shared Credential'}
                </div>
                <div className="text-xs text-brand-muted mt-0.5">
                  Shared with <span className="text-brand-text">{share.recipient.name}</span> ({share.recipient.email})
                </div>
                <div className="text-[11px] text-brand-muted mt-1">
                  Created {new Date(share.createdAt).toLocaleString()}
                  {share.expiresAt ? ` · Expires ${new Date(share.expiresAt).toLocaleString()}` : ' · No expiration'}
                </div>
              </div>
              <div className="flex items-center gap-3">
                <StatusBadge status={share.status} />
                {share.status === 'active' && (
                  <Button
                    variant="danger"
                    size="sm"
                    onClick={() => handleRevoke(share.id)}
                    leftIcon={<Trash2 className="w-3.5 h-3.5" />}
                  >
                    Revoke
                  </Button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};


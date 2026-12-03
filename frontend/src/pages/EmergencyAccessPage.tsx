import React, { useEffect, useState, useCallback } from 'react';
import {
  UserCheck,
  ShieldAlert,
  Clock,
  CheckCircle2,
  XCircle,
  Lock,
  Unlock,
  Plus,
  RefreshCw,
  Eye,
  EyeOff,
  Copy,
  AlertTriangle,
} from 'lucide-react';
import { api } from '../services/api';
import { useVaultStore } from '../store/useVaultStore';
import { useAuthStore } from '../store/useAuthStore';
import { useNotificationStore } from '../store/useNotificationStore';
import {
  decryptFromSender,
  encryptForRecipient,
  ephemeralKeyManager,
} from '../lib/crypto';
import { copyToClipboardWithAutoClear } from '../utils/clipboard';
import { toast } from '../store/useToastStore';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { Loading } from '../components/ui/Loading';
import { VaultItem } from '../types';

const WAITING_OPTIONS = [
  { label: '1 Hour', seconds: 3600 },
  { label: '24 Hours', seconds: 86400 },
  { label: '3 Days', seconds: 259200 },
  { label: '7 Days', seconds: 604800 },
  { label: '30 Days', seconds: 2592000 },
];

function formatDuration(sec: number): string {
  if (sec < 3600) return `${Math.max(1, Math.round(sec / 60))}m`;
  if (sec < 86400) return `${Math.round(sec / 3600)}h`;
  return `${Math.round(sec / 86400)} day(s)`;
}

function GrantStatusBadge({ status }: { status: string }) {
  const styles: Record<string, string> = {
    PENDING_ACCEPTANCE: 'bg-brand-surface text-brand-muted border-brand-border',
    ACCEPTED: 'bg-amber-500/15 text-amber-400 border-amber-500/30',
    CONFIRMED: 'bg-brand-accent/15 text-brand-accent border-brand-accent/30',
    REQUESTED: 'bg-red-500/15 text-red-400 border-red-500/30',
    GRANTED: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
    REVOKED: 'bg-red-500/10 text-red-400 border-red-500/20',
  };
  return (
    <span
      className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
        styles[status] || styles.PENDING_ACCEPTANCE
      }`}
    >
      {status.replace(/_/g, ' ')}
    </span>
  );
}

export const EmergencyAccessPage: React.FC = () => {
  const { items } = useVaultStore();
  const { user } = useAuthStore();
  const addNotification = useNotificationStore((s) => s.addNotification);

  const [ownedGrants, setOwnedGrants] = useState<any[]>([]);
  const [receivedGrants, setReceivedGrants] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const [contactEmail, setContactEmail] = useState('');
  const [waitingSeconds, setWaitingSeconds] = useState(604800);
  const [inviting, setInviting] = useState(false);

  // Item authorization modal state
  const [authorizingGrant, setAuthorizingGrant] = useState<any | null>(null);
  const [selectedItemIds, setSelectedItemIds] = useState<Record<string, boolean>>({});
  const [arming, setArming] = useState(false);

  // Decrypted emergency payload view
  const [decryptedItemsByGrant, setDecryptedItemsByGrant] = useState<Record<string, VaultItem[]>>({});
  const [revealedPass, setRevealedPass] = useState<Record<string, boolean>>({});

  const loadGrants = useCallback(async () => {
    setLoading(true);
    try {
      const [ownRes, recRes] = await Promise.all([
        api.emergency.listOwned(),
        api.emergency.listReceived(),
      ]);
      const owned = ownRes.data || [];
      const rec = recRes.data || [];
      setOwnedGrants(owned);
      setReceivedGrants(rec);

      for (const g of owned) {
        if (g.status === 'REQUESTED') {
          addNotification({
            dedupeKey: `emg-req-${g.id}-${g.requestedAt}`,
            type: 'emergency_access',
            title: 'Emergency Access Requested',
            message: `${g.contact?.email || 'Trusted contact'} requested emergency access. Review before ${new Date(
              g.unlocksAt
            ).toLocaleString()}.`,
            severity: 'critical',
          });
        }
      }
    } catch (err: any) {
      toast.error('Load Failed', err.message || 'Could not load emergency access grants.');
    } finally {
      setLoading(false);
    }
  }, [addNotification]);

  useEffect(() => {
    loadGrants();
  }, [loadGrants]);

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!contactEmail.trim()) return;
    setInviting(true);
    try {
      await api.emergency.invite({
        contactEmail: contactEmail.trim(),
        waitingPeriodSeconds: waitingSeconds,
      });
      setContactEmail('');
      toast.success('Invitation Sent', 'Trusted contact must accept and unlock their vault to initialize keys.');
      await loadGrants();
    } catch (err: any) {
      toast.error('Invite Failed', err.message);
    } finally {
      setInviting(false);
    }
  };

  const openAuthorizePicker = (grant: any) => {
    const initial: Record<string, boolean> = {};
    items.forEach((it) => {
      initial[it.id] = false;
    });
    setSelectedItemIds(initial);
    setAuthorizingGrant(grant);
  };

  const handleConfirmGrant = async () => {
    if (!authorizingGrant) return;
    const chosenItems = items.filter((it) => selectedItemIds[it.id]);
    if (chosenItems.length === 0) {
      toast.error('Selection Required', 'Select at least one vault item to authorize.');
      return;
    }
    if (!authorizingGrant.contact?.ecdhPublicKey) {
      toast.error('Key Missing', 'Trusted contact has not initialized their ECDH public key yet.');
      return;
    }

    setArming(true);
    try {
      const sanitizedPayload = chosenItems.map((it) => ({
        id: it.id,
        type: it.type,
        title: it.title,
        username: it.username,
        password: it.password,
        url: it.url,
        notes: it.notes,
        cardholderName: it.cardholderName,
        cardNumber: it.cardNumber,
        cardExpiry: it.cardExpiry,
        cardCvv: it.cardCvv,
        fullName: it.fullName,
        email: it.email,
      }));

      const ecies = await encryptForRecipient(
        sanitizedPayload,
        authorizingGrant.contact.ecdhPublicKey,
        authorizingGrant.contact.id,
        'emergency'
      );

      await api.emergency.confirm(authorizingGrant.id, {
        authorizedItemCount: chosenItems.length,
        ephemeralPublicKey: ecies.ephemeralPublicKey,
        hkdfSalt: ecies.hkdfSalt,
        iv: ecies.iv,
        encryptedPayload: ecies.ciphertext,
        grantNonce: ecies.contextNonce,
      });

      toast.success(
        'Emergency Access Armed',
        `${chosenItems.length} item(s) encrypted exclusively for ${authorizingGrant.contact.email}.`
      );
      setAuthorizingGrant(null);
      await loadGrants();
    } catch (err: any) {
      toast.error('Authorization Failed', err.message);
    } finally {
      setArming(false);
    }
  };

  const handleDecryptGranted = async (grant: any) => {
    try {
      const privKey = ephemeralKeyManager.getSharingPrivateKey();
      if (!privKey || !user?.id) {
        throw new Error('Unlock your vault to access your ECDH private key.');
      }
      const res = await api.emergency.fetchPayload(grant.id);
      const data = res.data;
      const decrypted = await decryptFromSender<VaultItem[]>(
        {
          ephemeralPublicKey: data.ephemeralPublicKey,
          hkdfSalt: data.hkdfSalt,
          iv: data.iv,
          ciphertext: data.encryptedPayload,
          contextNonce: data.grantNonce,
        },
        privKey,
        user.id,
        'emergency'
      );
      setDecryptedItemsByGrant((prev) => ({ ...prev, [grant.id]: decrypted }));
      toast.success('Emergency Vault Decrypted', `Unlocked ${decrypted.length} authorized item(s).`);
    } catch (err: any) {
      toast.error('Access Blocked', err.message || 'Unable to decrypt emergency payload.');
    }
  };

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-display font-bold text-brand-text flex items-center gap-2">
            <UserCheck className="w-5 h-5 text-brand-accent" />
            Emergency Access
          </h1>
          <p className="text-xs text-brand-muted mt-0.5">
            Designate trusted contacts with configurable waiting periods and explicit per-item cryptographic authorization.
          </p>
        </div>
        <Button
          variant="secondary"
          size="sm"
          onClick={loadGrants}
          leftIcon={<RefreshCw className="w-3.5 h-3.5" />}
        >
          Refresh
        </Button>
      </div>

      {/* Zero-Knowledge Limitation Disclosure */}
      <div className="p-4 rounded-xl bg-brand-surface border border-brand-border flex items-start gap-3 text-xs text-brand-muted">
        <ShieldAlert className="w-4 h-4 text-brand-accent shrink-0 mt-0.5" />
        <div>
          <span className="font-semibold text-brand-text">Zero-Knowledge Boundary:</span>{' '}
          Emergency Access transmits <span className="text-brand-text">only</span> the items you explicitly encrypt for your contact&apos;s ECDH P-256 public key after they accept. It never shares your Master Password and cannot recover a forgotten Master Password.
        </div>
      </div>

      {/* Invite Trusted Contact */}
      <form
        onSubmit={handleInvite}
        className="p-5 rounded-2xl bg-brand-card border border-brand-border grid sm:grid-cols-12 gap-3 items-end"
      >
        <div className="sm:col-span-6">
          <Input
            label="Trusted Contact Email"
            type="email"
            placeholder="trusted.contact@example.com"
            value={contactEmail}
            onChange={(e) => setContactEmail(e.target.value)}
            required
          />
        </div>
        <div className="sm:col-span-3 space-y-1.5">
          <label className="block text-xs font-semibold uppercase tracking-wider text-brand-muted">
            Waiting Period
          </label>
          <select
            value={waitingSeconds}
            onChange={(e) => setWaitingSeconds(Number(e.target.value))}
            aria-label="Waiting period"
            className="w-full px-3 py-2.5 rounded-lg bg-brand-surface border border-brand-border text-sm text-brand-text focus:outline-none focus:border-brand-accent"
          >
            {WAITING_OPTIONS.map((w) => (
              <option key={w.seconds} value={w.seconds}>
                {w.label}
              </option>
            ))}
          </select>
        </div>
        <div className="sm:col-span-3">
          <Button
            type="submit"
            variant="primary"
            isLoading={inviting}
            leftIcon={<Plus className="w-4 h-4" />}
            className="w-full"
          >
            Invite Contact
          </Button>
        </div>
      </form>

      {loading ? (
        <Loading size="md" label="Loading emergency access grants..." />
      ) : (
        <div className="grid lg:grid-cols-2 gap-6">
          {/* Owner Section */}
          <div className="p-5 rounded-2xl bg-brand-card border border-brand-border space-y-4">
            <h2 className="font-display font-semibold text-brand-text flex items-center gap-2 text-sm">
              <Lock className="w-4 h-4 text-brand-accent" />
              My Trusted Contacts ({ownedGrants.length})
            </h2>
            {ownedGrants.length === 0 ? (
              <p className="text-xs text-brand-muted">No emergency contacts designated yet.</p>
            ) : (
              <div className="space-y-3">
                {ownedGrants.map((g) => (
                  <div
                    key={g.id}
                    className="p-4 rounded-xl bg-brand-surface border border-brand-border space-y-3 text-xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-semibold text-brand-text">{g.contact?.name}</div>
                        <div className="text-brand-muted">{g.contact?.email}</div>
                      </div>
                      <GrantStatusBadge status={g.status} />
                    </div>
                    <div className="flex items-center gap-4 text-[11px] text-brand-muted">
                      <span>
                        <Clock className="w-3 h-3 inline mr-1" />
                        Wait: {formatDuration(g.waitingPeriodSeconds)}
                      </span>
                      <span>Authorized items: {g.authorizedItemCount}</span>
                    </div>
                    {g.status === 'REQUESTED' && (
                      <div className="p-2.5 rounded-lg bg-red-500/10 border border-red-500/30 text-red-300 flex items-start gap-2">
                        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                        <span>
                          Pending access request! Auto-unlocks at{' '}
                          {new Date(g.unlocksAt).toLocaleString()} unless cancelled.
                        </span>
                      </div>
                    )}
                    <div className="flex flex-wrap gap-2">
                      {(g.status === 'ACCEPTED' || g.status === 'CONFIRMED') && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => openAuthorizePicker(g)}
                        >
                          {g.status === 'ACCEPTED' ? 'Authorize Items' : 'Update Authorized Items'}
                        </Button>
                      )}
                      {g.status === 'REQUESTED' && (
                        <>
                          <Button
                            size="sm"
                            variant="primary"
                            onClick={async () => {
                              await api.emergency.approve(g.id);
                              toast.success('Approved', 'Emergency access granted.');
                              loadGrants();
                            }}
                          >
                            Approve Now
                          </Button>
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={async () => {
                              await api.emergency.reject(g.id);
                              toast.success('Cancelled', 'Pending request cancelled.');
                              loadGrants();
                            }}
                          >
                            Cancel Request
                          </Button>
                        </>
                      )}
                      {g.status !== 'REVOKED' && (
                        <Button
                          size="sm"
                          variant="danger"
                          onClick={async () => {
                            await api.emergency.revoke(g.id);
                            toast.success('Revoked', 'Emergency grant revoked and payload wiped.');
                            loadGrants();
                          }}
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

          {/* Contact Section */}
          <div className="p-5 rounded-2xl bg-brand-card border border-brand-border space-y-4">
            <h2 className="font-display font-semibold text-brand-text flex items-center gap-2 text-sm">
              <Unlock className="w-4 h-4 text-brand-highlight" />
              Delegated To Me ({receivedGrants.length})
            </h2>
            {receivedGrants.length === 0 ? (
              <p className="text-xs text-brand-muted">Nobody has designated you as an emergency contact.</p>
            ) : (
              <div className="space-y-3">
                {receivedGrants.map((g) => {
                  const unlockedList = decryptedItemsByGrant[g.id];
                  return (
                    <div
                      key={g.id}
                      className="p-4 rounded-xl bg-brand-surface border border-brand-border space-y-3 text-xs"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="font-semibold text-brand-text">{g.owner?.name}</div>
                          <div className="text-brand-muted">{g.owner?.email}</div>
                        </div>
                        <GrantStatusBadge status={g.status} />
                      </div>
                      <div className="text-[11px] text-brand-muted">
                        Waiting period: {formatDuration(g.waitingPeriodSeconds)} · Authorized items:{' '}
                        {g.authorizedItemCount}
                      </div>
                      {g.status === 'REQUESTED' && g.unlocksAt && (
                        <div className="text-[11px] text-amber-400">
                          Waiting period active until {new Date(g.unlocksAt).toLocaleString()}
                        </div>
                      )}
                      <div className="flex flex-wrap gap-2">
                        {g.status === 'PENDING_ACCEPTANCE' && (
                          <Button
                            size="sm"
                            variant="primary"
                            leftIcon={<CheckCircle2 className="w-3.5 h-3.5" />}
                            onClick={async () => {
                              try {
                                await api.emergency.accept(g.id);
                                toast.success('Accepted', 'Owner can now authorize emergency items.');
                                loadGrants();
                              } catch (err: any) {
                                toast.error('Accept Failed', err.message);
                              }
                            }}
                          >
                            Accept Invitation
                          </Button>
                        )}
                        {g.status === 'CONFIRMED' && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={async () => {
                              try {
                                await api.emergency.requestAccess(g.id);
                                toast.warning('Access Requested', 'Owner notified. Waiting period started.');
                                loadGrants();
                              } catch (err: any) {
                                toast.error('Request Failed', err.message);
                              }
                            }}
                          >
                            Request Emergency Access
                          </Button>
                        )}
                        {g.status === 'GRANTED' && (
                          <Button
                            size="sm"
                            variant="primary"
                            onClick={() => handleDecryptGranted(g)}
                          >
                            Decrypt Authorized Items
                          </Button>
                        )}
                      </div>

                      {unlockedList && (
                        <div className="pt-3 border-t border-brand-border space-y-2">
                          <div className="font-semibold text-brand-accent">
                            Authorized Emergency Items ({unlockedList.length})
                          </div>
                          {unlockedList.map((it) => (
                            <div
                              key={it.id}
                              className="p-2.5 rounded-lg bg-brand-card border border-brand-border flex items-center justify-between gap-2"
                            >
                              <div className="min-w-0">
                                <div className="font-medium text-brand-text truncate">{it.title}</div>
                                <div className="text-[11px] text-brand-muted truncate">
                                  {it.username || it.email || it.url || it.type}
                                </div>
                                {it.password && (
                                  <div className="font-mono text-[11px] text-brand-text mt-1">
                                    {revealedPass[it.id] ? it.password : '••••••••••••'}
                                  </div>
                                )}
                              </div>
                              {it.password && (
                                <div className="flex gap-1.5 shrink-0">
                                  <button
                                    onClick={() =>
                                      setRevealedPass((p) => ({ ...p, [it.id]: !p[it.id] }))
                                    }
                                    className="p-1 text-brand-muted hover:text-brand-text"
                                  >
                                    {revealedPass[it.id] ? (
                                      <EyeOff className="w-3.5 h-3.5" />
                                    ) : (
                                      <Eye className="w-3.5 h-3.5" />
                                    )}
                                  </button>
                                  <button
                                    onClick={() =>
                                      copyToClipboardWithAutoClear(it.password!, 'Emergency Password')
                                    }
                                    className="p-1 text-brand-muted hover:text-brand-accent"
                                  >
                                    <Copy className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Select Items Modal */}
      {authorizingGrant && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setAuthorizingGrant(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-2xl bg-brand-card border border-brand-border p-6 space-y-4 max-h-[85vh] flex flex-col"
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-display font-bold text-brand-text text-base">
                  Authorize Items for {authorizingGrant.contact?.email}
                </h3>
                <p className="text-xs text-brand-muted">
                  Only checked items are encrypted under your contact&apos;s ECDH public key.
                </p>
              </div>
              <button
                onClick={() => setAuthorizingGrant(null)}
                className="text-brand-muted hover:text-brand-text"
              >
                <XCircle className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto space-y-2 pr-1">
              {items.length === 0 ? (
                <p className="text-xs text-brand-muted">Your vault is empty. Add items before authorizing.</p>
              ) : (
                items.map((it) => (
                  <label
                    key={it.id}
                    className="flex items-center gap-3 p-3 rounded-xl bg-brand-surface border border-brand-border cursor-pointer hover:border-brand-accent/40 text-xs"
                  >
                    <input
                      type="checkbox"
                      checked={!!selectedItemIds[it.id]}
                      onChange={(e) =>
                        setSelectedItemIds((prev) => ({ ...prev, [it.id]: e.target.checked }))
                      }
                      className="rounded border-brand-border accent-brand-accent"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="font-semibold text-brand-text truncate">{it.title}</div>
                      <div className="text-brand-muted truncate">
                        {it.type} {it.username ? `· ${it.username}` : ''}
                      </div>
                    </div>
                  </label>
                ))
              )}
            </div>

            <div className="flex gap-3 pt-2 border-t border-brand-border">
              <Button variant="ghost" onClick={() => setAuthorizingGrant(null)} className="flex-1">
                Cancel
              </Button>
              <Button
                variant="primary"
                isLoading={arming}
                onClick={handleConfirmGrant}
                className="flex-1"
              >
                Encrypt &amp; Authorize
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};


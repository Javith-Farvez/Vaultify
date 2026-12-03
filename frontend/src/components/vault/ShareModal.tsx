import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { Share2, X, ShieldCheck, Key, Clock, AlertTriangle } from 'lucide-react';
import { VaultItem } from '../../types';
import { api } from '../../services/api';
import { encryptForRecipient, encryptVault, ephemeralKeyManager } from '../../lib/crypto';
import { useNotificationStore } from '../../store/useNotificationStore';
import { toast } from '../../store/useToastStore';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';

interface ShareModalProps {
  item: VaultItem | null;
  onClose: () => void;
  onShared?: () => void;
}

const EXPIRATION_OPTIONS = [
  { label: '1 Hour', hours: 1 },
  { label: '24 Hours', hours: 24 },
  { label: '7 Days', hours: 168 },
  { label: '30 Days', hours: 720 },
  { label: 'Never Expire', hours: 0 },
];

export const ShareModal: React.FC<ShareModalProps> = ({ item, onClose, onShared }) => {
  const addNotification = useNotificationStore((s) => s.addNotification);
  const [recipientEmail, setRecipientEmail] = useState('');
  const [recipientInfo, setRecipientInfo] = useState<{
    id: string;
    name: string;
    email: string;
    ecdhPublicKey: string;
    keyFingerprint: string | null;
  } | null>(null);
  const [expiresInHours, setExpiresInHours] = useState<number>(24);
  const [isLookingUp, setIsLookingUp] = useState(false);
  const [isSharing, setIsSharing] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);

  if (!item) return null;

  const handleLookupRecipient = async () => {
    setLookupError(null);
    setRecipientInfo(null);
    if (!recipientEmail.trim()) {
      setLookupError('Enter the recipient’s Vaultify email address.');
      return;
    }
    setIsLookingUp(true);
    try {
      const res = await api.shares.getRecipientKey(recipientEmail.trim());
      if (res.data) {
        setRecipientInfo(res.data);
      }
    } catch (err: any) {
      setLookupError(err.message || 'Unable to verify recipient public key.');
    } finally {
      setIsLookingUp(false);
    }
  };

  const handleShareSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!recipientInfo) {
      await handleLookupRecipient();
      return;
    }

    setIsSharing(true);
    try {
      const mek = ephemeralKeyManager.getKey();

      // Package only credential payload (no local history/IDs needed)
      const sharedPayload = {
        type: item.type,
        title: item.title,
        username: item.username,
        password: item.password,
        url: item.url,
        notes: item.notes,
        category: item.category,
      };

      const ecies = await encryptForRecipient(
        sharedPayload,
        recipientInfo.ecdhPublicKey,
        recipientInfo.id,
        'share'
      );

      // Sender-only encrypted summary so server never knows credential title
      const senderSummary = await encryptVault(
        { title: item.title, type: item.type, recipientEmail: recipientInfo.email },
        mek,
        { aad: `vaultify-share-summary-v1:${item.id}` }
      );

      await api.shares.create({
        recipientEmail: recipientInfo.email,
        vaultItemId: item.id,
        ephemeralPublicKey: ecies.ephemeralPublicKey,
        hkdfSalt: ecies.hkdfSalt,
        iv: ecies.iv,
        ciphertext: ecies.ciphertext,
        shareNonce: ecies.contextNonce,
        senderSummaryBlob: JSON.stringify(senderSummary),
        expiresInHours: expiresInHours > 0 ? expiresInHours : null,
      });

      addNotification({
        type: 'share_event',
        title: 'Credential Shared Securely',
        message: `Encrypted credential share created for ${recipientInfo.email}.`,
        severity: 'info',
      });

      toast.success('Credential Shared', `Encrypted for ${recipientInfo.email}. Server holds ciphertext only.`);
      onShared?.();
      onClose();
    } catch (err: any) {
      toast.error('Share Failed', err.message || 'Could not encrypt credential share.');
    } finally {
      setIsSharing(false);
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <motion.div
        initial={{ scale: 0.95, y: 12 }}
        animate={{ scale: 1, y: 0 }}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-2xl bg-brand-card border border-brand-border p-6 space-y-5 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-display font-bold text-brand-text flex items-center gap-2">
              <Share2 className="w-5 h-5 text-brand-accent" />
              Zero-Knowledge Share
            </h2>
            <p className="text-xs text-brand-muted mt-0.5">
              Encrypting <span className="text-brand-text font-medium">{item.title}</span> with recipient ECIES key wrapping.
            </p>
          </div>
          <button
            onClick={onClose}
            aria-label="Close share dialog"
            className="p-1.5 rounded-lg text-brand-muted hover:text-brand-text"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleShareSubmit} className="space-y-4">
          <div className="space-y-2">
            <Input
              label="Recipient Vaultify Email"
              type="email"
              placeholder="teammate@example.com"
              value={recipientEmail}
              onChange={(e) => {
                setRecipientEmail(e.target.value);
                setRecipientInfo(null);
                setLookupError(null);
              }}
              required
            />
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={handleLookupRecipient}
              isLoading={isLookingUp}
              leftIcon={<Key className="w-3.5 h-3.5" />}
            >
              Verify Recipient Public Key
            </Button>
          </div>

          {lookupError && (
            <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-400 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{lookupError}</span>
            </div>
          )}

          {recipientInfo && (
            <div className="p-3.5 rounded-xl bg-brand-surface border border-brand-accent/30 space-y-1.5 text-xs">
              <div className="flex items-center gap-1.5 text-brand-accent font-semibold">
                <ShieldCheck className="w-4 h-4" />
                Verified ECDH P-256 Key for {recipientInfo.name}
              </div>
              {recipientInfo.keyFingerprint && (
                <div className="font-mono text-[10px] text-brand-muted break-all">
                  SHA-256 Fingerprint: {recipientInfo.keyFingerprint.slice(0, 32)}…
                </div>
              )}
            </div>
          )}

          <div className="space-y-1.5">
            <label className="block text-xs font-semibold uppercase tracking-wider text-brand-muted">
              <Clock className="w-3.5 h-3.5 inline mr-1.5 text-brand-accent" />
              Share Expiration
            </label>
            <select
              value={expiresInHours}
              onChange={(e) => setExpiresInHours(Number(e.target.value))}
              aria-label="Share expiration"
              className="w-full px-3 py-2.5 rounded-lg bg-brand-surface border border-brand-border text-sm text-brand-text focus:outline-none focus:border-brand-accent"
            >
              {EXPIRATION_OPTIONS.map((opt) => (
                <option key={opt.hours} value={opt.hours}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex gap-3 pt-2">
            <Button type="button" variant="ghost" onClick={onClose} className="flex-1">
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              isLoading={isSharing}
              disabled={!recipientInfo}
              leftIcon={<Share2 className="w-4 h-4" />}
              className="flex-1"
            >
              Encrypt &amp; Share
            </Button>
          </div>
        </form>
      </motion.div>
    </motion.div>
  );
};


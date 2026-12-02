import React, { useState, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  X,
  Copy,
  Download,
  RefreshCw,
  ShieldCheck,
  Lock,
  Check,
  AlertCircle,
} from 'lucide-react';
import { api } from '../../services/api';
import { VaultMetadata } from '../../types';
import { toast } from '../../store/useToastStore';

interface RawEncryptedDataModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const RawEncryptedDataModal: React.FC<RawEncryptedDataModalProps> = ({
  isOpen,
  onClose,
}) => {
  const [vaultMeta, setVaultMeta] = useState<VaultMetadata | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const fetchRawPayload = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.vault.get();
      if (!res.data) {
        throw new Error('Server returned an empty vault response');
      }
      setVaultMeta(res.data);
    } catch (err: any) {
      setError(err?.message || 'Failed to fetch raw encrypted vault from server');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isOpen) {
      fetchRawPayload();
    }
  }, [isOpen, fetchRawPayload]);

  if (!isOpen) return null;

  const rawPayload = vaultMeta?.encryptedPayload ?? null;
  const formattedJson = vaultMeta ? JSON.stringify(rawPayload, null, 2) : '';

  const encryptionObj = rawPayload?.encryption || rawPayload || {};
  const algorithm = encryptionObj?.algorithm || 'AES-256-GCM';
  const iv = encryptionObj?.iv || 'Not yet encrypted (empty vault)';
  const ciphertext = encryptionObj?.ciphertext || '';
  const salt = rawPayload?.kdf?.salt || 'Managed client-side per user account';
  const kdfLabel = rawPayload?.kdf
    ? `${rawPayload.kdf.algorithm}-${rawPayload.kdf.hash} (${rawPayload.kdf.iterations.toLocaleString()} iterations)`
    : 'PBKDF2-SHA-256 (600,000 iterations)';

  const truncatedCiphertext =
    ciphertext.length > 96
      ? `${ciphertext.slice(0, 48)}...${ciphertext.slice(-32)}`
      : ciphertext || 'Empty vault (no ciphertext stored yet)';

  const handleCopy = async () => {
    if (!formattedJson) return;
    try {
      await navigator.clipboard.writeText(formattedJson);
      setCopied(true);
      toast.success('Copied Encrypted JSON', 'Only encrypted ciphertext & public metadata copied.');
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error('Copy Failed', 'Unable to write encrypted JSON to clipboard.');
    }
  };

  const handleDownload = () => {
    if (!formattedJson) return;
    const blob = new Blob([formattedJson], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `vaultify-encrypted-vault-v${vaultMeta?.version ?? 1}.json`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success('Downloaded', 'Encrypted JSON backup exported.');
  };

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm"
        onClick={onClose}
      >
        <motion.div
          initial={{ scale: 0.95, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          exit={{ scale: 0.95, opacity: 0 }}
          onClick={(e) => e.stopPropagation()}
          className="bg-brand-card border border-brand-border rounded-2xl p-6 max-w-3xl w-full shadow-card-hover max-h-[90vh] overflow-y-auto space-y-5"
        >
          {/* Header */}
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="p-2.5 rounded-xl bg-brand-accent/15 border border-brand-accent/30">
                <Lock className="w-5 h-5 text-brand-accent" />
              </div>
              <div>
                <h2 className="text-lg font-display font-bold text-brand-text">
                  Raw Encrypted Server Data
                </h2>
                <p className="text-xs text-brand-muted">
                  Direct un-decrypted payload retrieved from backend PostgreSQL storage
                </p>
              </div>
            </div>
            <button
              onClick={onClose}
              className="p-2 rounded-lg text-brand-muted hover:text-brand-text transition-colors"
              aria-label="Close modal"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Zero-Knowledge Explanation */}
          <div className="p-3.5 rounded-xl bg-emerald-950/30 border border-brand-accent/30 flex items-start gap-3 text-xs text-brand-muted">
            <ShieldCheck className="w-4 h-4 text-brand-accent shrink-0 mt-0.5" />
            <p className="leading-relaxed">
              This is your encrypted vault data stored on Vaultify&apos;s server. Your Master
              Password and encryption key never leave your browser, so the backend can only see
              authenticated AES-256-GCM ciphertext and non-secret metadata.
            </p>
          </div>

          {loading ? (
            <div className="flex items-center justify-center py-12 gap-3 text-brand-muted text-sm">
              <RefreshCw className="w-5 h-5 animate-spin text-brand-accent" />
              Fetching raw payload from backend…
            </div>
          ) : error ? (
            <div className="p-4 rounded-xl bg-red-500/10 border border-red-500/30 text-red-400 text-sm flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          ) : (
            <>
              {/* Metadata Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="p-3 rounded-xl bg-brand-surface border border-brand-border">
                  <div className="text-brand-muted uppercase tracking-wider text-[10px]">
                    Encryption Algorithm
                  </div>
                  <div className="font-mono font-semibold text-brand-accent mt-0.5">
                    {algorithm}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-brand-surface border border-brand-border">
                  <div className="text-brand-muted uppercase tracking-wider text-[10px]">
                    Vault Version / Updated
                  </div>
                  <div className="font-mono text-brand-text mt-0.5">
                    v{vaultMeta?.version ?? 1} ·{' '}
                    {vaultMeta?.updatedAt
                      ? new Date(vaultMeta.updatedAt).toLocaleString()
                      : 'N/A'}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-brand-surface border border-brand-border">
                  <div className="text-brand-muted uppercase tracking-wider text-[10px]">
                    Initialization Vector (96-bit IV)
                  </div>
                  <div className="font-mono text-brand-text truncate mt-0.5">{iv}</div>
                </div>
                <div className="p-3 rounded-xl bg-brand-surface border border-brand-border">
                  <div className="text-brand-muted uppercase tracking-wider text-[10px]">
                    KDF &amp; Public Salt
                  </div>
                  <div className="font-mono text-brand-text truncate mt-0.5" title={salt}>
                    {kdfLabel}
                  </div>
                </div>
                <div className="sm:col-span-2 p-3 rounded-xl bg-brand-surface border border-brand-border">
                  <div className="text-brand-muted uppercase tracking-wider text-[10px]">
                    Ciphertext Preview ({ciphertext.length} Base64 chars)
                  </div>
                  <div className="font-mono text-brand-muted break-all mt-0.5">
                    {truncatedCiphertext}
                  </div>
                </div>
              </div>

              {/* Raw JSON Output */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-semibold text-brand-text">
                    Full Encrypted JSON Payload
                  </span>
                  <span className="text-[11px] font-mono text-brand-muted">
                    {new Blob([formattedJson]).size.toLocaleString()} bytes
                  </span>
                </div>
                <pre className="p-4 rounded-xl bg-[#0B110E] border border-brand-border text-xs font-mono text-emerald-300 overflow-x-auto max-h-64 overflow-y-auto leading-relaxed">
                  {formattedJson}
                </pre>
              </div>
            </>
          )}

          {/* Footer Actions */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-brand-border">
            <button
              onClick={fetchRawPayload}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-brand-border text-xs font-medium text-brand-muted hover:text-brand-text hover:border-brand-accent/40 transition-colors"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
            <div className="flex items-center gap-2 flex-wrap">
              <button
                onClick={handleCopy}
                disabled={!formattedJson}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-brand-border text-xs font-medium text-brand-text hover:border-brand-accent/50 disabled:opacity-50 transition-colors"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-brand-accent" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? 'Copied' : 'Copy Encrypted JSON'}
              </button>
              <button
                onClick={handleDownload}
                disabled={!formattedJson}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-brand-accent text-brand-bg text-xs font-semibold hover:bg-brand-accentLight disabled:opacity-50 transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                Download Encrypted JSON
              </button>
              <button
                onClick={onClose}
                className="px-3.5 py-2 rounded-xl border border-brand-border text-xs font-medium text-brand-muted hover:text-brand-text transition-colors"
              >
                Close
              </button>
            </div>
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
};


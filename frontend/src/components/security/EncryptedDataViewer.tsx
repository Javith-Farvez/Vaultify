import React, { useState } from 'react';
import { Database, ChevronDown, ChevronUp, Copy, Download, Eye, ShieldCheck } from 'lucide-react';
import { VaultMetadata } from '../../types';
import { toast } from '../../store/useToastStore';

interface EncryptedDataViewerProps {
  vaultMeta: VaultMetadata | null;
  loading?: boolean;
  error?: string | null;
  onOpenModal?: () => void;
}

export const EncryptedDataViewer: React.FC<EncryptedDataViewerProps> = ({
  vaultMeta,
  loading,
  error,
  onOpenModal,
}) => {
  const [expanded, setExpanded] = useState(false);

  const formattedJson = vaultMeta ? JSON.stringify(vaultMeta.encryptedPayload, null, 2) : '';
  const byteSize = formattedJson ? new Blob([formattedJson]).size : 0;

  const handleCopy = async () => {
    if (!formattedJson) return;
    try {
      await navigator.clipboard.writeText(formattedJson);
      toast.success('Copied Encrypted JSON', 'Ciphertext envelope copied.');
    } catch {
      toast.error('Copy Failed', 'Clipboard unavailable.');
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
  };

  return (
    <div className="rounded-2xl border border-brand-border bg-brand-card p-6 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <Database className="w-5 h-5 text-brand-accent" />
          <div>
            <h3 className="text-base font-semibold font-display text-brand-text">
              Server Encrypted Blob Inspector
            </h3>
            <p className="text-xs text-brand-muted">
              Verify zero-knowledge storage directly from backend ciphertext
            </p>
          </div>
        </div>
        {onOpenModal && (
          <button
            onClick={onOpenModal}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-brand-accent/15 border border-brand-accent/30 text-brand-accent text-xs font-semibold hover:bg-brand-accent/25 transition-colors"
          >
            <Eye className="w-3.5 h-3.5" />
            View Raw Encrypted Data
          </button>
        )}
      </div>

      {loading ? (
        <p className="text-xs text-brand-muted">Loading backend vault metadata…</p>
      ) : error ? (
        <p className="text-xs text-red-400">{error}</p>
      ) : vaultMeta ? (
        <>
          <div className="grid grid-cols-3 gap-3 text-xs">
            <div className="p-3 rounded-xl bg-brand-surface border border-brand-border">
              <div className="text-brand-muted text-[10px] uppercase">Payload Size</div>
              <div className="font-mono font-bold text-brand-text mt-0.5">
                {byteSize.toLocaleString()} B
              </div>
            </div>
            <div className="p-3 rounded-xl bg-brand-surface border border-brand-border">
              <div className="text-brand-muted text-[10px] uppercase">Sync Version</div>
              <div className="font-mono font-bold text-brand-accent mt-0.5">
                v{vaultMeta.version}
              </div>
            </div>
            <div className="p-3 rounded-xl bg-brand-surface border border-brand-border">
              <div className="text-brand-muted text-[10px] uppercase">Last Stored</div>
              <div className="font-mono text-brand-text truncate mt-0.5">
                {new Date(vaultMeta.updatedAt).toLocaleDateString()}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 flex-wrap">
            <button
              onClick={() => setExpanded((prev) => !prev)}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-brand-accent hover:underline"
            >
              {expanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              {expanded ? 'Hide Raw JSON' : 'Inspect Raw Encrypted JSON'}
            </button>
            <div className="flex gap-2">
              <button
                onClick={handleCopy}
                className="inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded-lg border border-brand-border text-brand-muted hover:text-brand-text"
              >
                <Copy className="w-3 h-3" /> Copy JSON
              </button>
              <button
                onClick={handleDownload}
                className="inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded-lg border border-brand-border text-brand-muted hover:text-brand-text"
              >
                <Download className="w-3 h-3" /> Download JSON
              </button>
            </div>
          </div>

          {expanded && (
            <pre className="p-4 rounded-xl bg-[#0B110E] border border-brand-border text-[11px] font-mono text-emerald-300 overflow-x-auto max-h-60 overflow-y-auto">
              {formattedJson}
            </pre>
          )}

          <div className="flex items-center gap-2 text-[11px] text-brand-muted pt-1">
            <ShieldCheck className="w-3.5 h-3.5 text-brand-accent shrink-0" />
            <span>Zero plaintext credentials are present in the server payload.</span>
          </div>
        </>
      ) : (
        <p className="text-xs text-brand-muted">No encrypted vault payload loaded yet.</p>
      )}
    </div>
  );
};


import React, { useEffect, useState, useCallback } from 'react';
import { Paperclip, Upload, Download, Trash2, AlertCircle, Lock } from 'lucide-react';
import { api } from '../../services/api';
import {
  decryptAttachmentMetadata,
  decryptFileAttachment,
  encryptFileAttachment,
  ephemeralKeyManager,
  MAX_ATTACHMENT_RAW_BYTES,
} from '../../lib/crypto';
import { toast } from '../../store/useToastStore';

interface AttachmentRow {
  id: string;
  vaultItemId: string;
  encryptedSizeBytes: number;
  createdAt: string;
  fileName: string;
  mimeType: string;
  originalSizeBytes: number;
}

export const AttachmentsSection: React.FC<{ itemId: string }> = ({ itemId }) => {
  const [attachments, setAttachments] = useState<AttachmentRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadAttachments = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await api.attachments.listByItem(itemId);
      const mek = ephemeralKeyManager.getKey();
      const decoded = await Promise.all(
        (res.data || []).map(async (row: any) => {
          const meta = await decryptAttachmentMetadata(row.encryptedMetadata, itemId, mek);
          return {
            id: row.id,
            vaultItemId: row.vaultItemId,
            encryptedSizeBytes: row.encryptedSizeBytes,
            createdAt: row.createdAt,
            ...meta,
          };
        })
      );
      setAttachments(decoded);
    } catch (err: any) {
      setErrorMsg(err.message || 'Unable to load encrypted attachments.');
    } finally {
      setLoading(false);
    }
  }, [itemId]);

  useEffect(() => {
    loadAttachments();
  }, [loadAttachments]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErrorMsg(null);

    if (file.size === 0) {
      setErrorMsg('Cannot encrypt and upload an empty file.');
      return;
    }
    if (file.size > MAX_ATTACHMENT_RAW_BYTES) {
      setErrorMsg(
        `File exceeds maximum attachment limit (${Math.round(MAX_ATTACHMENT_RAW_BYTES / 1024)} KB).`
      );
      return;
    }

    setUploadProgress(5);
    let rawBytes: Uint8Array | null = null;
    try {
      const mek = ephemeralKeyManager.getKey();
      const buf = await file.arrayBuffer();
      rawBytes = new Uint8Array(buf);

      const encryptedPayload = await encryptFileAttachment(
        { name: file.name, type: file.type || 'application/octet-stream', bytes: rawBytes },
        itemId,
        mek
      );

      setUploadProgress(20);
      await api.attachments.upload(encryptedPayload, (pct) =>
        setUploadProgress(Math.max(20, pct))
      );

      toast.success('Attachment Encrypted & Uploaded', `${file.name} stored as ciphertext only.`);
      await loadAttachments();
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to encrypt or upload attachment.');
      toast.error('Upload Failed', err.message || 'Attachment upload error.');
    } finally {
      if (rawBytes) rawBytes.fill(0);
      setUploadProgress(null);
    }
  };

  const handleDownload = async (att: AttachmentRow) => {
    try {
      const res = await api.attachments.download(att.id);
      const mek = ephemeralKeyManager.getKey();
      const decrypted = await decryptFileAttachment(res.data, mek);

      const copyBuffer = new Uint8Array(decrypted.bytes);
      const blob = new Blob([copyBuffer], { type: decrypted.mimeType });
      decrypted.bytes.fill(0);
      copyBuffer.fill(0);

      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = decrypted.fileName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err: any) {
      toast.error('Download Failed', err.message || 'Could not decrypt attachment.');
    }
  };

  const handleDelete = async (att: AttachmentRow) => {
    try {
      await api.attachments.remove(att.id);
      setAttachments((prev) => prev.filter((a) => a.id !== att.id));
      toast.success('Deleted', 'Encrypted attachment removed from server.');
    } catch (err: any) {
      toast.error('Delete Failed', err.message);
    }
  };

  return (
    <div className="pt-3 border-t border-brand-border space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <div className="text-xs font-semibold text-brand-text flex items-center gap-1.5">
          <Paperclip className="w-3.5 h-3.5 text-brand-accent" />
          Encrypted Attachments
          <span className="text-[10px] text-brand-muted font-normal">
            (Max {Math.round(MAX_ATTACHMENT_RAW_BYTES / 1024)} KB)
          </span>
        </div>
        <label className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-brand-surface border border-brand-border hover:border-brand-accent/40 text-[11px] font-medium text-brand-accent cursor-pointer transition-colors">
          <Upload className="w-3 h-3" />
          <span>Attach File</span>
          <input type="file" onChange={handleFileChange} className="hidden" />
        </label>
      </div>

      {uploadProgress !== null && (
        <div className="space-y-1">
          <div className="flex justify-between text-[10px] text-brand-muted">
            <span>Encrypting &amp; uploading…</span>
            <span>{uploadProgress}%</span>
          </div>
          <div className="h-1.5 rounded-full bg-brand-surface overflow-hidden">
            <div
              className="h-full bg-brand-accent transition-all duration-150"
              style={{ width: `${uploadProgress}%` }}
            />
          </div>
        </div>
      )}

      {errorMsg && (
        <div className="p-2 rounded-lg bg-red-500/10 border border-red-500/30 text-[11px] text-red-400 flex items-start gap-1.5">
          <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {loading ? (
        <div className="text-[11px] text-brand-muted">Decrypting attachment metadata…</div>
      ) : attachments.length === 0 ? (
        <div className="text-[11px] text-brand-muted flex items-center gap-1.5">
          <Lock className="w-3 h-3 text-brand-accent/70" />
          No encrypted files attached. Files are encrypted with a unique AES-256-GCM key before upload.
        </div>
      ) : (
        <div className="space-y-1.5 max-h-36 overflow-y-auto">
          {attachments.map((att) => (
            <div
              key={att.id}
              className="p-2 rounded-lg bg-brand-surface border border-brand-border flex items-center justify-between gap-2 text-xs"
            >
              <div className="min-w-0">
                <div className="font-medium text-brand-text truncate">{att.fileName}</div>
                <div className="text-[10px] text-brand-muted">
                  {(att.originalSizeBytes / 1024).toFixed(1)} KB · AES-256-GCM
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => handleDownload(att)}
                  className="p-1 rounded text-brand-muted hover:text-brand-accent"
                  title="Decrypt & download"
                >
                  <Download className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => handleDelete(att)}
                  className="p-1 rounded text-brand-muted hover:text-red-400"
                  title="Delete attachment"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};


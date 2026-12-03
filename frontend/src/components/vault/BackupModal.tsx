import React, { useState } from 'react';
import { X, Download, Upload, Shield, AlertTriangle } from 'lucide-react';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
import { Card, CardHeader, CardTitle, CardContent } from '../ui/Card';
import { useVaultStore } from '../../store/useVaultStore';
import {
  exportEncryptedBackup,
  importEncryptedBackup,
  importFromCSV,
  deduplicateImportedItems,
} from '../../lib/crypto/backup';
import { toast } from '../../store/useToastStore';

interface Props {
  isOpen: boolean;
  onClose: () => void;
}

export const BackupModal: React.FC<Props> = ({ isOpen, onClose }) => {
  const { items, saveItem } = useVaultStore();
  const [activeTab, setActiveTab] = useState<'export' | 'import'>('export');

  // Export States
  const [exportPassword, setExportPassword] = useState('');
  const [isExporting, setIsExporting] = useState(false);

  // Import States
  const [importFile, setImportFile] = useState<File | null>(null);
  const [importPassword, setImportPassword] = useState('');
  const [skipDuplicates, setSkipDuplicates] = useState(true);
  const [isImporting, setIsImporting] = useState(false);

  if (!isOpen) return null;

  const handleExport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (exportPassword.length < 8) {
      toast.error('Validation Error', 'Backup password must be at least 8 characters.');
      return;
    }

    setIsExporting(true);
    try {
      const backupJson = await exportEncryptedBackup(items, exportPassword);

      // Trigger browser download
      const blob = new Blob([backupJson], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `vaultify-backup-${new Date().toISOString().slice(0, 10)}.vaultify.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);

      toast.success('Backup Exported', 'Zero-knowledge encrypted backup file downloaded.');
      onClose();
    } catch (err: any) {
      toast.error('Export Failed', err.message);
    } finally {
      setIsExporting(false);
    }
  };

  const handleImport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!importFile) {
      toast.error('Validation Error', 'Please select a file to import.');
      return;
    }

    setIsImporting(true);
    let text = '';
    try {
      text = await importFile.text();

      if (importFile.name.endsWith('.csv')) {
        const parsedRows = importFromCSV(text);
        if (parsedRows.length === 0) {
          throw new Error('No valid credentials recognized in CSV');
        }
        const { uniqueToImport, skippedDuplicates } = skipDuplicates
          ? deduplicateImportedItems(items, parsedRows)
          : { uniqueToImport: parsedRows, skippedDuplicates: 0 };

        for (const row of uniqueToImport) {
          await saveItem(row);
        }
        toast.success(
          'Import Successful',
          `Imported & encrypted ${uniqueToImport.length} CSV items${
            skippedDuplicates > 0 ? ` (${skippedDuplicates} duplicate(s) skipped)` : ''
          }.`
        );
      } else {
        if (!importPassword) {
          throw new Error('Please enter the password used to encrypt this backup');
        }
        const restoredItems = await importEncryptedBackup(text, importPassword);
        const sanitized = restoredItems.map(({ id: _id, createdAt: _c, updatedAt: _u, ...rest }) => rest);
        const { uniqueToImport, skippedDuplicates } = skipDuplicates
          ? deduplicateImportedItems(items, sanitized)
          : { uniqueToImport: sanitized, skippedDuplicates: 0 };

        for (const it of uniqueToImport) {
          await saveItem(it);
        }
        toast.success(
          'Restored Backup',
          `Restored ${uniqueToImport.length} items${
            skippedDuplicates > 0 ? ` (${skippedDuplicates} existing identical item(s) preserved)` : ''
          }.`
        );
      }

      setImportPassword('');
      onClose();
    } catch (err: any) {
      toast.error('Import Failed', err.message);
    } finally {
      text = '';
      setIsImporting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-brand-bg/85 backdrop-blur-sm flex items-center justify-center p-4">
      <Card variant="glow" className="max-w-md w-full border-brand-accent/30">
        <CardHeader className="flex flex-row items-center justify-between pb-3">
          <CardTitle className="text-base flex items-center gap-2">
            <Shield className="w-4 h-4 text-brand-accent" />
            Vault Backup &amp; Portability
          </CardTitle>
          <button
            onClick={onClose}
            aria-label="Close backup dialog"
            className="text-brand-muted hover:text-brand-text p-1 rounded-lg focus:outline-none"
          >
            <X className="w-4 h-4" />
          </button>
        </CardHeader>

        {/* Tab Headers */}
        <div className="flex border-b border-brand-border text-xs font-semibold px-4">
          <button
            type="button"
            onClick={() => setActiveTab('export')}
            className={`py-2 px-3 border-b-2 transition-all flex items-center gap-1.5 ${
              activeTab === 'export'
                ? 'border-brand-accent text-brand-accent'
                : 'border-transparent text-brand-muted hover:text-brand-text'
            }`}
          >
            <Download className="w-3.5 h-3.5" />
            <span>Encrypted Export</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('import')}
            className={`py-2 px-3 border-b-2 transition-all flex items-center gap-1.5 ${
              activeTab === 'import'
                ? 'border-brand-accent text-brand-accent'
                : 'border-transparent text-brand-muted hover:text-brand-text'
            }`}
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Import (JSON / CSV)</span>
          </button>
        </div>

        <CardContent className="pt-4">
          {activeTab === 'export' ? (
            <form onSubmit={handleExport} className="space-y-4">
              <p className="text-xs text-brand-muted leading-relaxed">
                Exports all {items.length} vault items as a password-protected, AES-256-GCM encrypted backup file.
              </p>

              <Input
                label="Backup Decryption Password"
                placeholder="Choose a strong password for this backup file"
                value={exportPassword}
                onChange={(e) => setExportPassword(e.target.value)}
                isPasswordToggleable
                required
                helperText="Must be entered whenever restoring this backup."
              />

              <div className="pt-2">
                <Button
                  type="submit"
                  variant="primary"
                  size="md"
                  className="w-full font-bold"
                  isLoading={isExporting}
                  leftIcon={<Download className="w-4 h-4" />}
                >
                  Generate &amp; Download Backup
                </Button>
              </div>
            </form>
          ) : (
            <form onSubmit={handleImport} className="space-y-4">
              <p className="text-xs text-brand-muted leading-relaxed">
                Restore items from an encrypted Vaultify backup (`.vaultify.json`) or CSV export from another password manager.
              </p>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-brand-muted mb-1.5">
                  Select Backup or CSV File
                </label>
                <input
                  type="file"
                  accept=".json,.csv"
                  onChange={(e) => setImportFile(e.target.files?.[0] || null)}
                  className="w-full text-xs text-brand-muted file:mr-3 file:py-2 file:px-4 file:rounded-lg file:border file:border-brand-border file:bg-brand-surface file:text-brand-accent file:font-semibold hover:file:bg-brand-card cursor-pointer"
                  required
                />
              </div>

              {importFile && importFile.name.endsWith('.csv') && (
                <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-[11px] text-amber-300 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>
                    Plaintext CSV Warning: CSV files store credentials unencrypted. Parsing happens locally only — delete the CSV file from disk after import completes.
                  </span>
                </div>
              )}

              <label className="flex items-center gap-2 text-xs text-brand-muted cursor-pointer">
                <input
                  type="checkbox"
                  checked={skipDuplicates}
                  onChange={(e) => setSkipDuplicates(e.target.checked)}
                  className="accent-[#43D17D] rounded"
                />
                <span>Non-destructive merge (skip identical existing entries)</span>
              </label>

              {importFile && !importFile.name.endsWith('.csv') && (
                <Input
                  label="Backup File Password"
                  placeholder="Password chosen when backup was created"
                  value={importPassword}
                  onChange={(e) => setImportPassword(e.target.value)}
                  isPasswordToggleable
                  required
                />
              )}

              <div className="pt-2">
                <Button
                  type="submit"
                  variant="primary"
                  size="md"
                  className="w-full font-bold"
                  isLoading={isImporting}
                  leftIcon={<Upload className="w-4 h-4" />}
                >
                  Decrypt &amp; Import Items
                </Button>
              </div>
            </form>
          )}
        </CardContent>
      </Card>
    </div>
  );
};

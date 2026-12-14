import { VaultItem } from '../../types/vault';
import {
  BackupRestoreError,
  DecryptedBackupInspection,
  inspectAndDecryptMobileBackup,
} from '../crypto/backup';
import type { BackupFileIo } from './backupFileService';

export type RestoreStage =
  | 'Selecting backup file'
  | 'Reading backup'
  | 'Validating backup'
  | 'Verifying backup passphrase'
  | 'Decrypting backup'
  | 'Restoring records'
  | 'Refreshing vault';

export interface StagedBackupPreview {
  filename: string;
  inspection: DecryptedBackupInspection;
  existingVaultCount: number;
  overlappingCount: number;
}

export interface RestoreCompletionSummary {
  filename: string;
  exportedAt: string;
  restoredCount: number;
  addedCount: number;
  updatedCount: number;
  totalVaultCount: number;
  duplicateIdsInBackup: number;
  synced: boolean;
  requiresUnlock: boolean;
}

export function formatReadableRestoreError(err: unknown): string {
  if (err instanceof BackupRestoreError) {
    return `${err.message} Existing vault data was preserved.`;
  }
  const msg = err instanceof Error ? err.message : '';
  const lower = msg.toLowerCase();
  if (lower.includes('unlocked')) {
    return 'Vault was locked during restore. Unlock your vault and try again; existing vault data was preserved.';
  }
  if (lower.includes('permission') || lower.includes('storage')) {
    return 'Storage permission or access failure. Restore failed; existing vault data was preserved.';
  }
  if (msg) {
    return `${msg}${msg.endsWith('.') ? '' : '.'} Existing vault data was preserved.`;
  }
  return 'Restore failed; existing vault data was preserved.';
}

/**
 * Stage 1 of Restore: Picks, reads, validates, verifies passphrase, and decrypts backup into memory
 * without modifying any existing vault data.
 */
export async function prepareBackupForRestore(params: {
  backupPassword: string;
  existingItems: readonly VaultItem[];
  fileIo: BackupFileIo;
  onStage: (stage: RestoreStage) => void;
}): Promise<StagedBackupPreview | null> {
  if (!params.backupPassword || params.backupPassword.length === 0) {
    throw new BackupRestoreError(
      'INCORRECT_PASSPHRASE',
      'Incorrect backup passphrase: enter the passphrase used when exporting.'
    );
  }

  params.onStage('Selecting backup file');
  const picked = await params.fileIo.pickBackupDocument();
  if (!picked) {
    return null;
  }

  params.onStage('Reading backup');
  const rawJson = await params.fileIo.readBackupUriText(picked.uri);

  const inspection = await inspectAndDecryptMobileBackup(rawJson, params.backupPassword, {
    onStage: (cryptoStage) => {
      if (cryptoStage === 'validating') params.onStage('Validating backup');
      else if (cryptoStage === 'verifying_passphrase') params.onStage('Verifying backup passphrase');
      else if (cryptoStage === 'decrypting') params.onStage('Decrypting backup');
    },
  });

  const existingIds = new Set(params.existingItems.map((i) => i.id));
  const overlappingCount = inspection.items.filter((i) => existingIds.has(i.id)).length;

  return {
    filename: picked.name,
    inspection,
    existingVaultCount: params.existingItems.length,
    overlappingCount,
  };
}

/**
 * Stage 2 of Restore: Commits validated records transactionally after confirmation,
 * refreshes persisted vault state, and returns summary metadata.
 */
export async function commitStagedBackupRestore(params: {
  staged: StagedBackupPreview;
  mode: 'merge' | 'replace';
  restoreBackup: (input: {
    items: VaultItem[];
    mode: 'merge' | 'replace';
  }) => Promise<{ added: number; updated: number; total: number; synced: boolean }>;
  isLockedAfterRestore: () => boolean;
  onStage: (stage: RestoreStage) => void;
}): Promise<RestoreCompletionSummary> {
  params.onStage('Restoring records');
  const result = await params.restoreBackup({
    items: params.staged.inspection.items,
    mode: params.mode,
  });

  params.onStage('Refreshing vault');
  return {
    filename: params.staged.filename,
    exportedAt: params.staged.inspection.exportedAt,
    restoredCount: params.staged.inspection.itemCount,
    addedCount: result.added,
    updatedCount: result.updated,
    totalVaultCount: result.total,
    duplicateIdsInBackup: params.staged.inspection.duplicateIdsInBackup,
    synced: result.synced,
    requiresUnlock: params.isLockedAfterRestore(),
  };
}

import { VaultItem } from '../../types/vault';
import {
  BackupRestoreError,
  DecryptedBackupInspection,
  inspectAndDecryptMobileBackup,
} from '../crypto/backup';
import { getActivePbkdf2Engine, sha256Hex, utf8ToBytes } from '../crypto/core';
import { logRestoreStage } from '../diagnostics/devLogger';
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
  fileSizeBytes: number;
  sha256: string;
  inspection: DecryptedBackupInspection;
  existingVaultCount: number;
  overlappingCount: number;
}

export interface RestoreCompletionSummary {
  filename: string;
  fileSizeBytes: number;
  sha256: string;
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
  const stageTag =
    err && typeof err === 'object' && typeof (err as any).restoreStage === 'string'
      ? `[${(err as any).restoreStage}] `
      : '';
  const fileTag =
    err && typeof err === 'object' && typeof (err as any).restoreFileSummary === 'string'
      ? `(${(err as any).restoreFileSummary}) `
      : '';
  const prefix = `${stageTag}${fileTag}`;
  if (err instanceof BackupRestoreError) {
    return `${prefix}${err.message} Existing vault data was preserved.`;
  }
  const msg = err instanceof Error ? err.message : '';
  const lower = msg.toLowerCase();
  if (lower.includes('unlocked')) {
    return `${prefix}Vault was locked during restore. Unlock your vault and try again; existing vault data was preserved.`;
  }
  if (lower.includes('permission') || lower.includes('storage')) {
    return `${prefix}Storage permission or access failure. Restore failed; existing vault data was preserved.`;
  }
  if (msg) {
    return `${prefix}${msg}${msg.endsWith('.') ? '' : '.'} Existing vault data was preserved.`;
  }
  return `${prefix}Restore failed; existing vault data was preserved.`;
}

function attachStageAndLog(stage: RestoreStage, err: unknown, fileSummary?: string): never {
  logRestoreStage('restore_stage_failed', {
    stage,
    selectedFile: fileSummary ?? null,
    code: err instanceof BackupRestoreError ? err.code : undefined,
    message: err instanceof Error ? err.message : String(err),
  });
  if (err && typeof err === 'object') {
    try {
      if (!(err as any).restoreStage) {
        (err as any).restoreStage = stage;
      }
      if (fileSummary && !(err as any).restoreFileSummary) {
        (err as any).restoreFileSummary = fileSummary;
      }
    } catch {
      // Ignore frozen error objects
    }
  }
  throw err;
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

  let currentStage: RestoreStage = 'Selecting backup file';
  let fileSummary: string | undefined;
  const advance = (stage: RestoreStage) => {
    currentStage = stage;
    params.onStage(stage);
  };

  try {
    advance('Selecting backup file');
    const picked = await params.fileIo.pickBackupDocument();
    if (!picked) {
      logRestoreStage('picker_cancelled');
      return null;
    }

    const pickedBytes = picked.cachedSize ?? picked.size;
    fileSummary =
      typeof pickedBytes === 'number' ? `${picked.name}, ${pickedBytes} bytes` : picked.name;

    advance('Reading backup');
    const rawJson = await params.fileIo.readBackupUriText(picked.uri);
    const bytesRead = utf8ToBytes(rawJson).byteLength;
    const contentSha256 = sha256Hex(rawJson);
    fileSummary = `${picked.name}, ${bytesRead} bytes`;

    const isBomStrippedMatch =
      typeof picked.cachedSize === 'number' && picked.cachedSize === bytesRead + 3;
    if (
      picked.sha256 &&
      !isBomStrippedMatch &&
      picked.sha256.toLowerCase() !== contentSha256.toLowerCase()
    ) {
      throw new BackupRestoreError(
        'CORRUPTED_OR_MODIFIED',
        'Selected backup file SHA-256 verification failed: read content does not match file bytes.'
      );
    }

    logRestoreStage('backup_text_loaded', {
      selectedFilename: picked.name,
      originalAssetSize: typeof picked.size === 'number' ? picked.size : null,
      cachedFileSizeBytes: typeof picked.cachedSize === 'number' ? picked.cachedSize : null,
      fileSha256: picked.sha256 ?? null,
      bytesRead,
      charCount: rawJson.length,
      contentSha256,
      pbkdf2Engine: getActivePbkdf2Engine(),
    });

    const inspection = await inspectAndDecryptMobileBackup(rawJson, params.backupPassword, {
      onStage: (cryptoStage) => {
        if (cryptoStage === 'validating') {
          advance('Validating backup');
          logRestoreStage('backup_validating_json_integrity', {
            selectedFilename: picked.name,
            bytesRead,
          });
        } else if (cryptoStage === 'verifying_passphrase') {
          advance('Verifying backup passphrase');
          logRestoreStage('backup_verifying_passphrase', {
            selectedFilename: picked.name,
          });
        } else if (cryptoStage === 'decrypting') {
          advance('Decrypting backup');
          logRestoreStage('backup_decrypting_aes_gcm', {
            selectedFilename: picked.name,
          });
        }
      },
    });

    logRestoreStage('backup_decrypted_ok', {
      selectedFilename: picked.name,
      itemCount: inspection.itemCount,
      duplicateIdsInBackup: inspection.duplicateIdsInBackup,
      formatVersion: inspection.formatVersion,
      schemaVersion: inspection.schemaVersion,
    });

    const existingIds = new Set(params.existingItems.map((i) => i.id));
    const overlappingCount = inspection.items.filter((i) => existingIds.has(i.id)).length;

    return {
      filename: picked.name,
      fileSizeBytes: bytesRead,
      sha256: contentSha256,
      inspection,
      existingVaultCount: params.existingItems.length,
      overlappingCount,
    };
  } catch (err) {
    attachStageAndLog(currentStage, err, fileSummary);
  }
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
  let currentStage: RestoreStage = 'Restoring records';
  try {
    params.onStage('Restoring records');
    logRestoreStage('commit_restore_start', {
      mode: params.mode,
      candidateCount: params.staged.inspection.itemCount,
    });
    const result = await params.restoreBackup({
      items: params.staged.inspection.items,
      mode: params.mode,
    });

    currentStage = 'Refreshing vault';
    params.onStage('Refreshing vault');
    const summary: RestoreCompletionSummary = {
      filename: params.staged.filename,
      fileSizeBytes: params.staged.fileSizeBytes,
      sha256: params.staged.sha256,
      exportedAt: params.staged.inspection.exportedAt,
      restoredCount: params.staged.inspection.itemCount,
      addedCount: result.added,
      updatedCount: result.updated,
      totalVaultCount: result.total,
      duplicateIdsInBackup: params.staged.inspection.duplicateIdsInBackup,
      synced: result.synced,
      requiresUnlock: params.isLockedAfterRestore(),
    };
    logRestoreStage('commit_restore_done', {
      addedCount: summary.addedCount,
      updatedCount: summary.updatedCount,
      totalVaultCount: summary.totalVaultCount,
      synced: summary.synced,
      requiresUnlock: summary.requiresUnlock,
    });
    return summary;
  } catch (err) {
    attachStageAndLog(currentStage, err);
  }
}

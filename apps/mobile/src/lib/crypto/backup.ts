import { EncryptedVaultEnvelope, VaultItem } from '../../types/vault';
import {
  base64ToBytes,
  bytesToBase64,
  decryptVault,
  deriveEncryptionKeyBytes,
  encryptVault,
  generateSalt,
  scrubBytes,
  sha256Hex,
} from './core';
import { normalizeDecryptedVault, validateVaultItem, vaultDataToItems } from '../vault/vaultData';

export const BACKUP_FORMAT_VERSION = 1;
export const BACKUP_RECORD_SCHEMA_VERSION = 1;
export const DEFAULT_APP_VERSION = '1.0.0';

export interface BackupCategoryCounts {
  logins: number;
  notes: number;
  identities: number;
  cards: number;
}

export interface MobileVaultifyBackup {
  vaultifyBackup: true;
  formatVersion: number;
  schemaVersion?: number;
  appVersion?: string;
  exportedAt: string;
  itemCount: number;
  categories?: BackupCategoryCounts;
  integritySha256: string;
  salt: string;
  iterations: number;
  envelope: EncryptedVaultEnvelope;
}

export type BackupErrorCode =
  | 'INVALID_BACKUP_FILE'
  | 'UNSUPPORTED_VERSION'
  | 'MISSING_ENCRYPTION_METADATA'
  | 'CORRUPTED_OR_MODIFIED'
  | 'INCORRECT_PASSPHRASE'
  | 'EMPTY_BACKUP'
  | 'INVALID_RECORD_SCHEMA'
  | 'STORAGE_ACCESS_ERROR'
  | 'CANCELLED';

export class BackupRestoreError extends Error {
  constructor(
    public readonly code: BackupErrorCode,
    message: string
  ) {
    super(message);
    this.name = 'BackupRestoreError';
  }
}

export interface DecryptedBackupInspection {
  items: VaultItem[];
  itemCount: number;
  duplicateIdsInBackup: number;
  formatVersion: number;
  schemaVersion: number;
  appVersion: string;
  exportedAt: string;
  categories: BackupCategoryCounts;
}

export function computeBackupCategoryCounts(items: readonly VaultItem[]): BackupCategoryCounts {
  return {
    logins: items.filter((i) => i.type === 'login').length,
    notes: items.filter((i) => i.type === 'note').length,
    identities: items.filter((i) => i.type === 'identity').length,
    cards: items.filter((i) => i.type === 'card').length,
  };
}

export function buildBackupFilename(date: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const stamp = `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}-${pad(
    date.getUTCHours()
  )}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())}`;
  return `vaultify-backup-${stamp}.vaultify.json`;
}

function safeDecodeFilename(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

export function isSupportedBackupFilename(
  filename?: string | null,
  mimeType?: string | null
): boolean {
  if (!filename) return true; // Some Android providers omit filename metadata on content:// streams
  const clean = safeDecodeFilename(filename).trim().toLowerCase();
  if (
    clean.endsWith('.vaultify.json') ||
    clean.endsWith('.json') ||
    clean.endsWith('.vaultify')
  ) {
    return true;
  }
  // Handle OS duplicate download suffixes like `backup.vaultify.json (1)` or `backup.json(2)`
  const withoutDupSuffix = clean.replace(/\s*\(\d+\)\s*$/, '');
  if (
    withoutDupSuffix.endsWith('.vaultify.json') ||
    withoutDupSuffix.endsWith('.json') ||
    withoutDupSuffix.endsWith('.vaultify')
  ) {
    return true;
  }
  if (mimeType && mimeType.toLowerCase().includes('json')) {
    return true;
  }
  return false;
}

function normalizeCandidateBackupItem(raw: any): VaultItem {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return raw;
  }
  const now = new Date().toISOString();
  const sanitized: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (v !== null) {
      sanitized[k] = v;
    }
  }

  // Normalize web/legacy PasswordEntry, NoteEntry, IdentityEntry, or CardEntry fields into VaultItem
  const inferredType =
    sanitized.type ||
    (sanitized.cardNumber !== undefined
      ? 'card'
      : sanitized.fullName !== undefined
        ? 'identity'
        : sanitized.content !== undefined && sanitized.password === undefined
          ? 'note'
          : 'login');

  const resolvedTitle =
    sanitized.title ||
    sanitized.websiteName ||
    (typeof sanitized.fullName === 'string' && sanitized.fullName) ||
    'Untitled';

  return {
    ...sanitized,
    id: typeof sanitized.id === 'string' && sanitized.id.trim() ? sanitized.id : `restored-${now}`,
    type: inferredType as VaultItem['type'],
    title: String(resolvedTitle),
    url: sanitized.url ?? sanitized.websiteUrl,
    notes: sanitized.notes ?? sanitized.content,
    cardCvv: sanitized.cardCvv ?? sanitized.cvv,
    category:
      typeof sanitized.category === 'string' && sanitized.category.trim()
        ? sanitized.category.trim()
        : inferredType === 'card'
          ? 'Finance'
          : inferredType === 'identity'
            ? 'Personal'
            : 'General',
    tags: Array.isArray(sanitized.tags)
      ? sanitized.tags.filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
      : [],
    favorite: Boolean(sanitized.favorite),
    createdAt:
      typeof sanitized.createdAt === 'string' && sanitized.createdAt.trim()
        ? sanitized.createdAt
        : now,
    updatedAt:
      typeof sanitized.updatedAt === 'string' && sanitized.updatedAt.trim()
        ? sanitized.updatedAt
        : now,
  } as VaultItem;
}

function digestEnvelope(
  salt: string,
  iterations: number,
  env: EncryptedVaultEnvelope
): string {
  return sha256Hex(
    `${BACKUP_FORMAT_VERSION}:${salt}:${iterations}:${env.iv}:${env.ciphertext}:${env.tag}`
  );
}

export async function exportMobileEncryptedBackup(
  items: VaultItem[],
  backupPassword: string,
  iterations = 600000,
  options: { appVersion?: string } = {}
): Promise<string> {
  if (!backupPassword || backupPassword.length < 8) {
    throw new BackupRestoreError(
      'INVALID_BACKUP_FILE',
      'Backup passphrase must be at least 8 characters'
    );
  }
  if (!Number.isInteger(iterations) || iterations < 1000) {
    throw new BackupRestoreError(
      'MISSING_ENCRYPTION_METADATA',
      'PBKDF2 iterations must be at least 1000'
    );
  }

  for (const item of items) {
    validateVaultItem(item);
  }
  const categories = computeBackupCategoryCounts(items);
  const salt = generateSalt(32);
  const saltB64 = bytesToBase64(salt);
  const keyBytes = await deriveEncryptionKeyBytes(backupPassword, salt, iterations);

  try {
    const envelope = encryptVault(items, keyBytes, { aad: 'vaultify-backup-v1' });
    const payload: MobileVaultifyBackup = {
      vaultifyBackup: true,
      formatVersion: BACKUP_FORMAT_VERSION,
      schemaVersion: BACKUP_RECORD_SCHEMA_VERSION,
      appVersion: options.appVersion || DEFAULT_APP_VERSION,
      exportedAt: new Date().toISOString(),
      itemCount: items.length,
      categories,
      integritySha256: digestEnvelope(saltB64, iterations, envelope),
      salt: saltB64,
      iterations,
      envelope,
    };
    return JSON.stringify(payload, null, 2);
  } finally {
    scrubBytes(salt);
    scrubBytes(keyBytes);
  }
}

export async function inspectAndDecryptMobileBackup(
  jsonText: string,
  backupPassword: string,
  options: {
    onStage?: (stage: 'validating' | 'verifying_passphrase' | 'decrypting') => void;
  } = {}
): Promise<DecryptedBackupInspection> {
  options.onStage?.('validating');

  if (!jsonText || !jsonText.trim()) {
    throw new BackupRestoreError('INVALID_BACKUP_FILE', 'Invalid backup file: file is empty.');
  }

  let parsed: MobileVaultifyBackup;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    throw new BackupRestoreError('INVALID_BACKUP_FILE', 'Invalid backup file: malformed JSON.');
  }

  if (!parsed || typeof parsed !== 'object' || parsed.vaultifyBackup !== true) {
    throw new BackupRestoreError(
      'INVALID_BACKUP_FILE',
      'Invalid backup file: unrecognized Vaultify backup format.'
    );
  }

  if (parsed.formatVersion !== BACKUP_FORMAT_VERSION) {
    throw new BackupRestoreError(
      'UNSUPPORTED_VERSION',
      `Unsupported backup version (${String(parsed.formatVersion)}).`
    );
  }

  if (parsed.schemaVersion !== undefined && parsed.schemaVersion !== BACKUP_RECORD_SCHEMA_VERSION) {
    throw new BackupRestoreError(
      'UNSUPPORTED_VERSION',
      `Unsupported backup record schema version (${String(parsed.schemaVersion)}).`
    );
  }

  if (
    typeof parsed.salt !== 'string' ||
    parsed.salt.trim().length < 16 ||
    typeof parsed.iterations !== 'number' ||
    !Number.isInteger(parsed.iterations) ||
    parsed.iterations < 1000 ||
    !parsed.envelope ||
    typeof parsed.envelope !== 'object' ||
    parsed.envelope.algorithm !== 'AES-256-GCM' ||
    typeof parsed.envelope.iv !== 'string' ||
    parsed.envelope.iv.length === 0 ||
    typeof parsed.envelope.ciphertext !== 'string' ||
    parsed.envelope.ciphertext.length === 0 ||
    typeof parsed.envelope.tag !== 'string' ||
    parsed.envelope.tag.length === 0
  ) {
    throw new BackupRestoreError(
      'MISSING_ENCRYPTION_METADATA',
      'Invalid backup file: missing required encryption metadata.'
    );
  }

  if (!parsed.exportedAt || typeof parsed.exportedAt !== 'string') {
    throw new BackupRestoreError(
      'INVALID_BACKUP_FILE',
      'Invalid backup file: missing export timestamp metadata.'
    );
  }

  if (parsed.integritySha256) {
    const expected = digestEnvelope(parsed.salt, parsed.iterations, parsed.envelope);
    if (expected !== String(parsed.integritySha256).toLowerCase()) {
      throw new BackupRestoreError(
        'CORRUPTED_OR_MODIFIED',
        'Backup integrity check failed: backup file corrupted or modified.'
      );
    }
  }

  // Reject declared empty backups before running 600,000 PBKDF2 rounds or AES-GCM decryption
  // so an empty 0-record file is never misreported as an incorrect passphrase.
  if (typeof parsed.itemCount === 'number' && parsed.itemCount === 0) {
    throw new BackupRestoreError(
      'EMPTY_BACKUP',
      'No records found in backup: this backup contains 0 records. Please select another .vaultify.json backup file.'
    );
  }

  if (!backupPassword || backupPassword.length === 0) {
    throw new BackupRestoreError(
      'INCORRECT_PASSPHRASE',
      'Backup passphrase is required to decrypt this backup.'
    );
  }

  let saltBytes: Uint8Array;
  try {
    saltBytes = base64ToBytes(parsed.salt);
    if (saltBytes.byteLength < 16) {
      throw new Error('Salt too short');
    }
  } catch {
    throw new BackupRestoreError(
      'CORRUPTED_OR_MODIFIED',
      'Backup file corrupted or modified: invalid salt encoding.'
    );
  }

  options.onStage?.('verifying_passphrase');
  const keyBytes = await deriveEncryptionKeyBytes(backupPassword, saltBytes, parsed.iterations);

  try {
    options.onStage?.('decrypting');
    let rawDecrypted: unknown;
    try {
      rawDecrypted = decryptVault<unknown>(parsed.envelope, keyBytes, {
        expectedAad: 'vaultify-backup-v1',
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('AAD')) {
        throw new BackupRestoreError(
          'CORRUPTED_OR_MODIFIED',
          'Backup file corrupted or modified: authentication context mismatch.'
        );
      }
      throw new BackupRestoreError(
        'INCORRECT_PASSPHRASE',
        'Incorrect backup passphrase or tampered backup ciphertext.'
      );
    }

    let rawItems: unknown[];
    if (Array.isArray(rawDecrypted)) {
      rawItems = rawDecrypted;
    } else if (rawDecrypted && typeof rawDecrypted === 'object') {
      try {
        rawItems = vaultDataToItems(normalizeDecryptedVault(rawDecrypted));
      } catch {
        throw new BackupRestoreError(
          'INVALID_BACKUP_FILE',
          'Invalid backup file: decrypted payload is not a valid vault record list.'
        );
      }
    } else {
      throw new BackupRestoreError(
        'INVALID_BACKUP_FILE',
        'Invalid backup file: decrypted payload is not a vault record list.'
      );
    }

    if (typeof parsed.itemCount === 'number' && parsed.itemCount !== rawItems.length) {
      throw new BackupRestoreError(
        'CORRUPTED_OR_MODIFIED',
        'Backup file corrupted or incomplete: record count mismatch.'
      );
    }

    if (rawItems.length === 0) {
      throw new BackupRestoreError(
        'EMPTY_BACKUP',
        'No records found in backup. This .vaultify.json file is an empty vault backup (0 records).'
      );
    }

    const dedupMap = new Map<string, VaultItem>();
    let duplicateIdsInBackup = 0;

    for (const raw of rawItems) {
      let validated: VaultItem;
      let resolvedItem: VaultItem;
      try {
        validated = validateVaultItem(raw as VaultItem);
        resolvedItem = raw as VaultItem;
      } catch {
        try {
          validated = validateVaultItem(normalizeCandidateBackupItem(raw));
          resolvedItem = validated;
        } catch {
          throw new BackupRestoreError(
            'INVALID_RECORD_SCHEMA',
            'Invalid backup file: one or more vault records failed schema validation.'
          );
        }
      }

      if (dedupMap.has(validated.id)) {
        duplicateIdsInBackup += 1;
      }
      dedupMap.set(validated.id, resolvedItem);
    }

    const items = Array.from(dedupMap.values());
    return {
      items,
      itemCount: items.length,
      duplicateIdsInBackup,
      formatVersion: parsed.formatVersion,
      schemaVersion: parsed.schemaVersion ?? BACKUP_RECORD_SCHEMA_VERSION,
      appVersion: parsed.appVersion || DEFAULT_APP_VERSION,
      exportedAt: parsed.exportedAt,
      categories: computeBackupCategoryCounts(items),
    };
  } finally {
    scrubBytes(saltBytes);
    scrubBytes(keyBytes);
  }
}

export async function importMobileEncryptedBackup(
  jsonText: string,
  backupPassword: string
): Promise<VaultItem[]> {
  const inspected = await inspectAndDecryptMobileBackup(jsonText, backupPassword);
  return inspected.items;
}

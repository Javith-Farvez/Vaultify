import { VaultItem } from '../../types';
import { generateSalt } from './random';
import { deriveEncryptionKey } from './deriveKey';
import { encryptVault } from './encrypt';
import { decryptVault } from './decrypt';
import { bytesToBase64, base64ToBytes, bytesToHex, toBufferSource, utf8ToBytes } from './encoding';
import { EncryptedVaultEnvelope, CryptographicError } from './cryptoTypes';

export const CURRENT_BACKUP_FORMAT_VERSION = 1;

export interface VaultifyEncryptedBackup {
  vaultifyBackup: true;
  formatVersion: number;
  exportedAt: string;
  itemCount?: number;
  integritySha256?: string;
  salt: string; // Base64
  iterations: number;
  envelope: EncryptedVaultEnvelope;
}

async function computeBackupIntegrityDigest(
  salt: string,
  iterations: number,
  envelope: EncryptedVaultEnvelope
): Promise<string> {
  if (!globalThis.crypto?.subtle) {
    throw new CryptographicError('Web Crypto API unavailable for backup integrity verification');
  }
  const canonical = `${CURRENT_BACKUP_FORMAT_VERSION}:${salt}:${iterations}:${envelope.iv}:${envelope.ciphertext}:${envelope.tag || ''}`;
  const digest = await globalThis.crypto.subtle.digest(
    'SHA-256',
    toBufferSource(utf8ToBytes(canonical))
  );
  return bytesToHex(new Uint8Array(digest));
}

/**
 * Creates an encrypted, password-protected zero-knowledge backup of the vault
 * with explicit format versioning and SHA-256 envelope integrity binding.
 */
export async function exportEncryptedBackup(
  items: VaultItem[],
  backupPassword: string,
  iterations = 600000
): Promise<string> {
  if (!backupPassword || backupPassword.length < 8) {
    throw new CryptographicError('Backup password must be at least 8 characters');
  }

  const saltBytes = generateSalt(32);
  const saltBase64 = bytesToBase64(saltBytes);
  const backupKey = await deriveEncryptionKey(backupPassword, saltBytes, iterations);

  const envelope = await encryptVault(items, backupKey, {
    aad: 'vaultify-backup-v1',
  });

  const integritySha256 = await computeBackupIntegrityDigest(saltBase64, iterations, envelope);

  const backupPayload: VaultifyEncryptedBackup = {
    vaultifyBackup: true,
    formatVersion: CURRENT_BACKUP_FORMAT_VERSION,
    exportedAt: new Date().toISOString(),
    itemCount: items.length,
    integritySha256,
    salt: saltBase64,
    iterations,
    envelope,
  };

  return JSON.stringify(backupPayload, null, 2);
}

/**
 * Decrypts and verifies vault items from a Vaultify password-protected encrypted backup file.
 */
export async function importEncryptedBackup(
  backupJsonContent: string,
  backupPassword: string
): Promise<VaultItem[]> {
  let parsed: VaultifyEncryptedBackup;
  try {
    parsed = JSON.parse(backupJsonContent);
  } catch {
    throw new CryptographicError('Invalid backup file: not valid JSON');
  }

  if (!parsed.vaultifyBackup || !parsed.salt || !parsed.envelope) {
    throw new CryptographicError('Unrecognized backup format or corrupted backup envelope');
  }

  if (parsed.formatVersion !== CURRENT_BACKUP_FORMAT_VERSION) {
    throw new CryptographicError(
      `Unsupported backup formatVersion (${parsed.formatVersion}). Supported version: ${CURRENT_BACKUP_FORMAT_VERSION}.`
    );
  }

  const iterations = parsed.iterations || 600000;

  if (parsed.integritySha256) {
    const computed = await computeBackupIntegrityDigest(
      parsed.salt,
      iterations,
      parsed.envelope
    );
    if (computed !== parsed.integritySha256.toLowerCase()) {
      throw new CryptographicError(
        'Backup integrity check failed: file appears modified or corrupted.'
      );
    }
  }

  const saltBytes = base64ToBytes(parsed.salt);
  const backupKey = await deriveEncryptionKey(backupPassword, saltBytes, iterations);

  const items = await decryptVault<VaultItem[]>(parsed.envelope, backupKey, {
    expectedAad: 'vaultify-backup-v1',
  });

  if (!Array.isArray(items)) {
    throw new CryptographicError('Decrypted backup did not contain a valid vault items list');
  }

  if (typeof parsed.itemCount === 'number' && parsed.itemCount !== items.length) {
    throw new CryptographicError('Backup item count mismatch detected');
  }

  return items;
}

/**
 * RFC 4180 compliant CSV line tokenizer supporting quoted commas & escaped doubled quotes ("").
 */
function parseCsvRows(csvText: string): string[][] {
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentField = '';
  let inQuotes = false;

  for (let i = 0; i < csvText.length; i++) {
    const ch = csvText[i];
    const next = csvText[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        currentField += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        currentField += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      currentRow.push(currentField.trim());
      currentField = '';
    } else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && next === '\n') i++;
      currentRow.push(currentField.trim());
      if (currentRow.some((cell) => cell.length > 0)) {
        rows.push(currentRow);
      }
      currentRow = [];
      currentField = '';
    } else {
      currentField += ch;
    }
  }

  if (currentField.length > 0 || currentRow.length > 0) {
    currentRow.push(currentField.trim());
    if (currentRow.some((cell) => cell.length > 0)) {
      rows.push(currentRow);
    }
  }

  return rows;
}

/**
 * Parses a standard CSV export (e.g. Chrome, Bitwarden, 1Password) locally in browser memory.
 * Never transmits raw CSV contents to the backend.
 */
export function importFromCSV(csvContent: string): Omit<VaultItem, 'id' | 'createdAt' | 'updatedAt'>[] {
  const rows = parseCsvRows(csvContent);
  if (rows.length < 2) return [];

  const headers = rows[0].map((h) => h.trim().toLowerCase());
  const titleIdx = headers.findIndex((h) => h.includes('name') || h.includes('title'));
  const urlIdx = headers.findIndex((h) => h.includes('url') || h.includes('website'));
  const userIdx = headers.findIndex((h) => h.includes('user') || h.includes('login') || h.includes('email'));
  const passIdx = headers.findIndex((h) => h.includes('pass'));
  const notesIdx = headers.findIndex((h) => h.includes('note'));

  const results: Omit<VaultItem, 'id' | 'createdAt' | 'updatedAt'>[] = [];
  for (let i = 1; i < rows.length; i++) {
    const row = rows[i];
    const title = titleIdx !== -1 && row[titleIdx] ? row[titleIdx] : `Imported Account ${i}`;
    const url = urlIdx !== -1 ? row[urlIdx] || '' : '';
    const username = userIdx !== -1 ? row[userIdx] || '' : '';
    const password = passIdx !== -1 ? row[passIdx] || '' : '';
    const notes = notesIdx !== -1 ? row[notesIdx] || '' : '';

    if (title || username || password) {
      results.push({
        type: 'login',
        title,
        url,
        username,
        password,
        notes,
        tags: ['imported'],
        favorite: false,
      });
    }
  }

  return results;
}

/**
 * Non-destructive import filter: prevents silently overwriting or duplicating
 * existing entries with matching (type, title, username, password).
 */
export function deduplicateImportedItems<
  T extends Omit<VaultItem, 'id' | 'createdAt' | 'updatedAt'>
>(
  existingItems: VaultItem[],
  incomingItems: T[]
): { uniqueToImport: T[]; skippedDuplicates: number } {
  const seen = new Set(
    existingItems.map(
      (it) =>
        `${it.type}|${it.title.trim().toLowerCase()}|${(it.username || '').trim().toLowerCase()}|${it.password || ''}`
    )
  );

  const uniqueToImport: T[] = [];
  let skippedDuplicates = 0;

  for (const item of incomingItems) {
    const sig = `${item.type}|${item.title.trim().toLowerCase()}|${(item.username || '').trim().toLowerCase()}|${item.password || ''}`;
    if (seen.has(sig)) {
      skippedDuplicates++;
    } else {
      seen.add(sig);
      uniqueToImport.push(item);
    }
  }

  return { uniqueToImport, skippedDuplicates };
}

import { VaultItem } from '../../types';
import { generateSalt } from './random';
import { deriveEncryptionKey } from './deriveKey';
import { encryptVault } from './encrypt';
import { decryptVault } from './decrypt';
import { bytesToBase64, base64ToBytes } from './encoding';
import { EncryptedVaultEnvelope, CryptographicError } from './cryptoTypes';

export interface VaultifyEncryptedBackup {
  vaultifyBackup: true;
  formatVersion: 1;
  exportedAt: string;
  salt: string; // Base64
  iterations: number;
  envelope: EncryptedVaultEnvelope;
}

/**
 * Creates an encrypted, password-protected zero-knowledge backup of the vault.
 * Even if the backup file is leaked, it cannot be decrypted without the chosen backup password.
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
  const backupKey = await deriveEncryptionKey(backupPassword, saltBytes, iterations);

  const envelope = await encryptVault(items, backupKey, {
    aad: 'vaultify-backup-v1',
  });

  const backupPayload: VaultifyEncryptedBackup = {
    vaultifyBackup: true,
    formatVersion: 1,
    exportedAt: new Date().toISOString(),
    salt: bytesToBase64(saltBytes),
    iterations,
    envelope,
  };

  return JSON.stringify(backupPayload, null, 2);
}

/**
 * Decrypts and restores vault items from a Vaultify password-protected encrypted backup file.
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

  if (!parsed.vaultifyBackup || parsed.formatVersion !== 1 || !parsed.salt || !parsed.envelope) {
    throw new CryptographicError('Unrecognized backup format or corrupted backup envelope');
  }

  const saltBytes = base64ToBytes(parsed.salt);
  const backupKey = await deriveEncryptionKey(backupPassword, saltBytes, parsed.iterations || 600000);

  const items = await decryptVault<VaultItem[]>(parsed.envelope, backupKey, {
    expectedAad: 'vaultify-backup-v1',
  });

  if (!Array.isArray(items)) {
    throw new CryptographicError('Decrypted backup did not contain a valid vault items list');
  }

  return items;
}

/**
 * Parses a standard CSV export (e.g. from Chrome, Bitwarden, 1Password)
 * and maps rows to VaultItem objects.
 */
export function importFromCSV(csvContent: string): Omit<VaultItem, 'id' | 'createdAt' | 'updatedAt'>[] {
  const lines = csvContent.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) return [];

  const headers = lines[0].split(',').map((h) => h.trim().toLowerCase().replace(/["']/g, ''));
  const results: Omit<VaultItem, 'id' | 'createdAt' | 'updatedAt'>[] = [];

  const titleIdx = headers.findIndex((h) => h.includes('name') || h.includes('title'));
  const urlIdx = headers.findIndex((h) => h.includes('url') || h.includes('website'));
  const userIdx = headers.findIndex((h) => h.includes('user') || h.includes('login') || h.includes('email'));
  const passIdx = headers.findIndex((h) => h.includes('pass'));
  const notesIdx = headers.findIndex((h) => h.includes('note'));

  for (let i = 1; i < lines.length; i++) {
    // Basic CSV row parsing
    const row = lines[i].split(',').map((col) => col.trim().replace(/^["']|["']$/g, ''));
    const title = titleIdx !== -1 && row[titleIdx] ? row[titleIdx] : `Imported Account ${i}`;
    const url = urlIdx !== -1 ? row[urlIdx] : '';
    const username = userIdx !== -1 ? row[userIdx] : '';
    const password = passIdx !== -1 ? row[passIdx] : '';
    const notes = notesIdx !== -1 ? row[notesIdx] : '';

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


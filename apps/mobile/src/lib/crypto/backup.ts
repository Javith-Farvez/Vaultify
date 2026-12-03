import { VaultItem } from '../../types/vault';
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
import { EncryptedVaultEnvelope } from '../../types/vault';

export const BACKUP_FORMAT_VERSION = 1;

export interface MobileVaultifyBackup {
  vaultifyBackup: true;
  formatVersion: number;
  exportedAt: string;
  itemCount: number;
  integritySha256: string;
  salt: string;
  iterations: number;
  envelope: EncryptedVaultEnvelope;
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
  iterations = 600000
): Promise<string> {
  if (!backupPassword || backupPassword.length < 8) {
    throw new Error('Backup password must be at least 8 characters');
  }
  const salt = generateSalt(32);
  const saltB64 = bytesToBase64(salt);
  const keyBytes = await deriveEncryptionKeyBytes(backupPassword, salt, iterations);
  try {
    const envelope = encryptVault(items, keyBytes, { aad: 'vaultify-backup-v1' });
    const payload: MobileVaultifyBackup = {
      vaultifyBackup: true,
      formatVersion: BACKUP_FORMAT_VERSION,
      exportedAt: new Date().toISOString(),
      itemCount: items.length,
      integritySha256: digestEnvelope(saltB64, iterations, envelope),
      salt: saltB64,
      iterations,
      envelope,
    };
    return JSON.stringify(payload, null, 2);
  } finally {
    scrubBytes(keyBytes);
  }
}

export async function importMobileEncryptedBackup(
  jsonText: string,
  backupPassword: string
): Promise<VaultItem[]> {
  let parsed: MobileVaultifyBackup;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    throw new Error('Invalid backup file: malformed JSON');
  }

  if (!parsed?.vaultifyBackup || !parsed.salt || !parsed.envelope) {
    throw new Error('Unrecognized Vaultify backup format');
  }
  if (parsed.formatVersion !== BACKUP_FORMAT_VERSION) {
    throw new Error(`Unsupported backup format version (${parsed.formatVersion})`);
  }
  const iters = parsed.iterations || 600000;
  if (parsed.integritySha256) {
    const expected = digestEnvelope(parsed.salt, iters, parsed.envelope);
    if (expected !== parsed.integritySha256.toLowerCase()) {
      throw new Error('Backup integrity check failed: file appears modified');
    }
  }

  const keyBytes = await deriveEncryptionKeyBytes(
    backupPassword,
    base64ToBytes(parsed.salt),
    iters
  );
  try {
    const items = decryptVault<VaultItem[]>(parsed.envelope, keyBytes, {
      expectedAad: 'vaultify-backup-v1',
    });
    if (!Array.isArray(items)) {
      throw new Error('Decrypted backup payload is not a valid items list');
    }
    return items;
  } finally {
    scrubBytes(keyBytes);
  }
}


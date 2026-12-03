import { CryptographicError, EncryptedVaultEnvelope } from './cryptoTypes';
import { encryptVault } from './encrypt';
import { decryptVault } from './decrypt';
import { generateIV, generateRandomBytes } from './random';
import { base64ToBytes, bytesToBase64, toBufferSource, utf8ToBytes } from './encoding';

export const MAX_ATTACHMENT_RAW_BYTES = 512 * 1024; // 512 KB raw file cap

export interface AttachmentMetadataPayload {
  fileName: string;
  mimeType: string;
  originalSizeBytes: number;
  wrappedFileKeyBase64: string;
}

export interface EncryptedAttachmentUploadPayload {
  vaultItemId: string;
  encryptedMetadata: string;
  ciphertextBlob: string;
  iv: string;
  encryptedSizeBytes: number;
}

function getSubtle(): SubtleCrypto {
  if (typeof globalThis !== 'undefined' && globalThis.crypto?.subtle) {
    return globalThis.crypto.subtle;
  }
  throw new CryptographicError('Web Crypto API unavailable for file attachment encryption');
}

function metaAad(vaultItemId: string): string {
  return `vaultify-attachment-meta-v1:${vaultItemId}`;
}

function contentAad(
  vaultItemId: string,
  fileName: string,
  mimeType: string,
  originalSizeBytes: number
): Uint8Array {
  return utf8ToBytes(
    `vaultify-attachment-file-v1:${vaultItemId}:${fileName}:${mimeType}:${originalSizeBytes}`
  );
}

/**
 * Encrypts a file strictly in browser memory with a fresh 256-bit random file key and 96-bit IV.
 * File metadata + key are authenticated under the user's MEK; file bytes bind metadata via AES-GCM AAD.
 */
export async function encryptFileAttachment(
  file: { name: string; type: string; bytes: Uint8Array },
  vaultItemId: string,
  mek: CryptoKey
): Promise<EncryptedAttachmentUploadPayload> {
  if (!vaultItemId) {
    throw new CryptographicError('vaultItemId is required to bind attachment');
  }
  if (file.bytes.byteLength === 0) {
    throw new CryptographicError('Cannot attach an empty file');
  }
  if (file.bytes.byteLength > MAX_ATTACHMENT_RAW_BYTES) {
    throw new CryptographicError(
      `File exceeds maximum allowed size (${Math.round(MAX_ATTACHMENT_RAW_BYTES / 1024)} KB)`
    );
  }

  const fileName = file.name.slice(0, 200) || 'attachment.bin';
  const mimeType = file.type || 'application/octet-stream';
  const originalSizeBytes = file.bytes.byteLength;

  const subtle = getSubtle();
  const rawFileKeyBytes = generateRandomBytes(32); // 256-bit unique per-file key
  const iv = generateIV(12);

  try {
    const fileCryptoKey = await subtle.importKey(
      'raw',
      toBufferSource(rawFileKeyBytes),
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt']
    );

    const aad = contentAad(vaultItemId, fileName, mimeType, originalSizeBytes);
    const cipherBuffer = await subtle.encrypt(
      {
        name: 'AES-GCM',
        iv: toBufferSource(iv),
        tagLength: 128,
        additionalData: toBufferSource(aad),
      },
      fileCryptoKey,
      toBufferSource(file.bytes)
    );

    const cipherBytes = new Uint8Array(cipherBuffer);
    const metaPayload: AttachmentMetadataPayload = {
      fileName,
      mimeType,
      originalSizeBytes,
      wrappedFileKeyBase64: bytesToBase64(rawFileKeyBytes),
    };

    const encryptedMetaEnvelope = await encryptVault(metaPayload, mek, {
      aad: metaAad(vaultItemId),
    });

    return {
      vaultItemId,
      encryptedMetadata: JSON.stringify(encryptedMetaEnvelope),
      ciphertextBlob: bytesToBase64(cipherBytes),
      iv: bytesToBase64(iv),
      encryptedSizeBytes: cipherBytes.byteLength,
    };
  } finally {
    rawFileKeyBytes.fill(0);
    file.bytes.fill(0);
  }
}

/**
 * Decrypts attachment metadata only (used to list attachments in UI without downloading full ciphertext).
 */
export async function decryptAttachmentMetadata(
  encryptedMetadataJson: string,
  vaultItemId: string,
  mek: CryptoKey
): Promise<Omit<AttachmentMetadataPayload, 'wrappedFileKeyBase64'>> {
  const envelope = JSON.parse(encryptedMetadataJson) as EncryptedVaultEnvelope;
  const decoded = await decryptVault<AttachmentMetadataPayload>(envelope, mek, {
    expectedAad: metaAad(vaultItemId),
  });
  return {
    fileName: decoded.fileName,
    mimeType: decoded.mimeType,
    originalSizeBytes: decoded.originalSizeBytes,
  };
}

/**
 * Decrypts full attachment ciphertext in memory and verifies AES-GCM AAD integrity binding.
 */
export async function decryptFileAttachment(
  record: {
    vaultItemId: string;
    encryptedMetadata: string;
    ciphertextBlob: string;
    iv: string;
  },
  mek: CryptoKey
): Promise<{ fileName: string; mimeType: string; bytes: Uint8Array }> {
  const metaEnvelope = JSON.parse(record.encryptedMetadata) as EncryptedVaultEnvelope;
  const meta = await decryptVault<AttachmentMetadataPayload>(metaEnvelope, mek, {
    expectedAad: metaAad(record.vaultItemId),
  });

  const rawFileKeyBytes = base64ToBytes(meta.wrappedFileKeyBase64);
  const iv = base64ToBytes(record.iv);
  const cipherBytes = base64ToBytes(record.ciphertextBlob);

  try {
    const fileCryptoKey = await getSubtle().importKey(
      'raw',
      toBufferSource(rawFileKeyBytes),
      { name: 'AES-GCM', length: 256 },
      false,
      ['decrypt']
    );

    const aad = contentAad(
      record.vaultItemId,
      meta.fileName,
      meta.mimeType,
      meta.originalSizeBytes
    );

    const plainBuffer = await getSubtle().decrypt(
      {
        name: 'AES-GCM',
        iv: toBufferSource(iv),
        tagLength: 128,
        additionalData: toBufferSource(aad),
      },
      fileCryptoKey,
      toBufferSource(cipherBytes)
    );

    return {
      fileName: meta.fileName,
      mimeType: meta.mimeType,
      bytes: new Uint8Array(plainBuffer),
    };
  } catch (err: any) {
    if (err instanceof CryptographicError) throw err;
    throw new CryptographicError(
      'Attachment decryption failed: tampered file or wrong encryption key',
      'DECRYPTION_FAILED'
    );
  } finally {
    rawFileKeyBytes.fill(0);
  }
}


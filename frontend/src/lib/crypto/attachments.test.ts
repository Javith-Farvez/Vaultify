import { describe, it, expect } from 'vitest';
import { deriveEncryptionKey } from './deriveKey';
import { generateSalt } from './random';
import {
  encryptFileAttachment,
  decryptAttachmentMetadata,
  decryptFileAttachment,
  MAX_ATTACHMENT_RAW_BYTES,
} from './attachments';

describe('Phase 12 – Secure File Attachments Cryptography', () => {
  it('encrypts file with unique key & IV, verifies AAD binding, and rejects tampering/oversize', async () => {
    const mek = await deriveEncryptionKey('FileMasterPass#2026!', generateSalt(32), 1000);
    const wrongMek = await deriveEncryptionKey('OtherMasterPass#2026!', generateSalt(32), 1000);

    const sampleText = 'CONFIDENTIAL_SSH_PRIVATE_KEY_HEADER_LINE';
    const rawBytes = new TextEncoder().encode(sampleText);

    const enc1 = await encryptFileAttachment(
      { name: 'id_ed25519.key', type: 'application/x-pem-file', bytes: new Uint8Array(rawBytes) },
      'item-1',
      mek
    );
    const enc2 = await encryptFileAttachment(
      { name: 'id_ed25519.key', type: 'application/x-pem-file', bytes: new Uint8Array(rawBytes) },
      'item-1',
      mek
    );

    // Unique IV and ciphertext per upload
    expect(enc1.iv).not.toBe(enc2.iv);
    expect(enc1.ciphertextBlob).not.toBe(enc2.ciphertextBlob);
    expect(enc1.ciphertextBlob).not.toContain('CONFIDENTIAL_SSH');
    expect(enc1.encryptedMetadata).not.toContain('id_ed25519');

    // Metadata decrypts cleanly
    const meta = await decryptAttachmentMetadata(enc1.encryptedMetadata, 'item-1', mek);
    expect(meta).toEqual({
      fileName: 'id_ed25519.key',
      mimeType: 'application/x-pem-file',
      originalSizeBytes: rawBytes.byteLength,
    });

    // Wrong vaultItemId AAD or wrong MEK fails
    await expect(
      decryptAttachmentMetadata(enc1.encryptedMetadata, 'item-other', mek)
    ).rejects.toThrow();
    await expect(
      decryptAttachmentMetadata(enc1.encryptedMetadata, 'item-1', wrongMek)
    ).rejects.toThrow();

    // Full download decryption round-trip succeeds
    const dec = await decryptFileAttachment(enc1, mek);
    expect(dec.fileName).toBe('id_ed25519.key');
    expect(new TextDecoder().decode(dec.bytes)).toBe(sampleText);

    // Tampered ciphertext rejected
    await expect(
      decryptFileAttachment(
        {
          ...enc1,
          ciphertextBlob: enc1.ciphertextBlob.slice(0, -4) + 'AAAA',
        },
        mek
      )
    ).rejects.toThrow(/Attachment decryption failed/);

    // Oversized file rejected cleanly
    const oversized = new Uint8Array(MAX_ATTACHMENT_RAW_BYTES + 1);
    await expect(
      encryptFileAttachment({ name: 'big.bin', type: 'application/octet-stream', bytes: oversized }, 'item-1', mek)
    ).rejects.toThrow(/exceeds maximum allowed size/);
  });
});


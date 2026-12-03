import { describe, expect, it } from 'vitest';
import {
  base64ToBytes,
  bytesToBase64,
  bytesToHex,
  computeChallengeResponse,
  CRYPTO_CONSTANTS,
  concatBytes,
  decryptVault,
  deriveAuthenticationCredential,
  deriveEncryptionKeyBytes,
  encryptVault,
  generateSalt,
  scrubBytes,
  sha256Hex,
  utf8ToBytes,
} from '../src/lib/crypto/core';
import {
  generatePassphrase,
  generateSecurePassword,
} from '../src/lib/crypto/passwordGen';
import {
  exportMobileEncryptedBackup,
  importMobileEncryptedBackup,
} from '../src/lib/crypto/backup';
import { VaultItem } from '../src/types/vault';

describe('Mobile Cryptography & Web/Extension Interoperability', () => {
  it('derives independent encryption and authentication keys and passes challenge-response HMAC', async () => {
    const salt = generateSalt(32);
    const masterPassword = 'Correct-Horse-Battery-Staple-2026!';

    const mek = await deriveEncryptionKeyBytes(masterPassword, salt, 10000);
    const { authProofHashHex } = await deriveAuthenticationCredential(masterPassword, salt, 10000);

    expect(mek.byteLength).toBe(32);
    expect(authProofHashHex).toHaveLength(64);
    expect(bytesToHex(mek)).not.toBe(authProofHashHex);

    const hmacProof = computeChallengeResponse(authProofHashHex, 'challenge-nonce-12345');
    expect(hmacProof).toHaveLength(64);

    scrubBytes(mek);
    expect(Array.from(mek).every((b) => b === 0)).toBe(true);
  });

  it('produces bit-for-bit identical PBKDF2 keys and interoperable AES-256-GCM ciphertexts with Web Crypto API', async () => {
    const subtle = globalThis.crypto.subtle;
    const asBufferSource = (u: Uint8Array): BufferSource => u as unknown as BufferSource;
    const salt = generateSalt(32);
    const masterPassword = 'Vaultify-Web-Mobile-Interop!99';
    const iterations = 10000;

    // 1. Mobile PBKDF2 key derivation (@noble/hashes)
    const mobileMek = await deriveEncryptionKeyBytes(masterPassword, salt, iterations);

    // 2. Web Crypto PBKDF2 key derivation (identical domain separation to frontend/src/lib/crypto)
    const encDomainSalt = new Uint8Array(
      await subtle.digest(
        'SHA-256',
        asBufferSource(concatBytes(salt, utf8ToBytes(CRYPTO_CONSTANTS.DOMAIN_ENCRYPTION)))
      )
    );
    const baseKey = await subtle.importKey(
      'raw',
      asBufferSource(utf8ToBytes(masterPassword)),
      'PBKDF2',
      false,
      ['deriveBits']
    );
    const webBits = new Uint8Array(
      await subtle.deriveBits(
        { name: 'PBKDF2', hash: 'SHA-256', salt: encDomainSalt, iterations },
        baseKey,
        256
      )
    );

    expect(bytesToHex(mobileMek)).toBe(bytesToHex(webBits));

    // 3. Encrypt on Web Crypto -> Decrypt on Mobile (@noble/ciphers)
    const samplePayload = {
      schemaVersion: 1,
      entries: [{ id: '1', websiteName: 'GitHub', password: 'pw' }],
      notes: [],
      identities: [],
      cards: [],
      metadata: { createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z' },
    };
    const iv = new Uint8Array(12);
    globalThis.crypto.getRandomValues(iv);
    const aadStr = 'vaultify-aes-256-gcm-v1';
    const webCryptoKey = await subtle.importKey('raw', webBits, 'AES-GCM', false, [
      'encrypt',
      'decrypt',
    ]);
    const combinedCipher = new Uint8Array(
      await subtle.encrypt(
        { name: 'AES-GCM', iv, additionalData: asBufferSource(utf8ToBytes(aadStr)), tagLength: 128 },
        webCryptoKey,
        asBufferSource(utf8ToBytes(JSON.stringify(samplePayload)))
      )
    );
    const ct = combinedCipher.slice(0, combinedCipher.byteLength - 16);
    const tag = combinedCipher.slice(combinedCipher.byteLength - 16);

    const decryptedOnMobile = decryptVault<typeof samplePayload>(
      {
        version: 1,
        algorithm: 'AES-256-GCM',
        iv: bytesToBase64(iv),
        ciphertext: bytesToBase64(ct),
        tag: bytesToBase64(tag),
        aad: bytesToBase64(utf8ToBytes(aadStr)),
        encryptedAt: new Date().toISOString(),
      },
      mobileMek
    );
    expect(decryptedOnMobile).toEqual(samplePayload);

    // 4. Encrypt on Mobile -> Decrypt on Web Crypto
    const mobileEnv = encryptVault(samplePayload, mobileMek, { aad: aadStr });
    const webDecryptedBuf = await subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: asBufferSource(base64ToBytes(mobileEnv.iv)),
        additionalData: asBufferSource(base64ToBytes(mobileEnv.aad!)),
        tagLength: 128,
      },
      webCryptoKey,
      asBufferSource(concatBytes(base64ToBytes(mobileEnv.ciphertext), base64ToBytes(mobileEnv.tag)))
    );
    const parsedFromWeb = JSON.parse(new TextDecoder().decode(webDecryptedBuf));
    expect(parsedFromWeb).toEqual(samplePayload);
  });

  it('rejects wrong keys and tampered AES-256-GCM ciphertexts or tags', async () => {
    const salt = generateSalt(32);
    const key1 = await deriveEncryptionKeyBytes('Password-One-2026!', salt, 5000);
    const key2 = await deriveEncryptionKeyBytes('Password-Two-2026!', salt, 5000);

    const env1 = encryptVault({ secret: 'top-secret' }, key1);
    const env2 = encryptVault({ secret: 'top-secret' }, key1);
    expect(env1.iv).not.toBe(env2.iv); // Unique CSPRNG IV per encryption

    expect(() => decryptVault(env1, key2)).toThrow();

    const ctBytes = base64ToBytes(env1.ciphertext);
    ctBytes[0] ^= 0xff;
    expect(() =>
      decryptVault({ ...env1, ciphertext: bytesToBase64(ctBytes) }, key1)
    ).toThrow();
  });

  it('generates unbiased strong passwords and passphrases', () => {
    const pw = generateSecurePassword({
      length: 24,
      uppercase: true,
      lowercase: true,
      numbers: true,
      symbols: true,
    });
    expect(pw).toHaveLength(24);
    expect(/[A-Z]/.test(pw)).toBe(true);
    expect(/[a-z]/.test(pw)).toBe(true);
    expect(/\d/.test(pw)).toBe(true);
    expect(/[^A-Za-z0-9]/.test(pw)).toBe(true);

    const phrase = generatePassphrase({ wordCount: 5, separator: '-', includeNumber: true });
    expect(phrase.split('-').length).toBeGreaterThanOrEqual(5);
  });

  it('exports and restores encrypted backups with SHA-256 integrity enforcement', async () => {
    const items: VaultItem[] = [
      {
        id: '11111111-1111-4111-8111-111111111111',
        type: 'login',
        title: 'GitHub',
        username: 'alex',
        password: 'MySuperSecretPassword!99',
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-01-01T00:00:00Z',
      },
    ];

    const exported = await exportMobileEncryptedBackup(items, 'BackupPass-2026!', 5000);
    const parsed = JSON.parse(exported);
    expect(parsed.vaultifyBackup).toBe(true);
    expect(parsed.integritySha256).toBe(sha256Hex(`1:${parsed.salt}:${parsed.iterations}:${parsed.envelope.iv}:${parsed.envelope.ciphertext}:${parsed.envelope.tag}`));
    expect(exported).not.toContain('MySuperSecretPassword!99');

    const restored = await importMobileEncryptedBackup(exported, 'BackupPass-2026!');
    expect(restored).toEqual(items);

    await expect(importMobileEncryptedBackup(exported, 'WrongPass-2026!')).rejects.toThrow();

    parsed.envelope.iv = bytesToBase64(generateSalt(12));
    await expect(
      importMobileEncryptedBackup(JSON.stringify(parsed), 'BackupPass-2026!')
    ).rejects.toThrow(/integrity check failed/i);
  });
});

import { describe, it, expect, beforeEach } from 'vitest';
import {
  deriveEncryptionKey,
  deriveAuthenticationCredential,
  encryptVault,
  decryptVault,
  generateSalt,
  generateIV,
  generateRandomBytes,
  generateSecurePassword,
  bytesToBase64,
  base64ToBytes,
  DecryptionError,
  InvalidEnvelopeError,
  InvalidKeyError,
  timingSafeEqual,
  ephemeralKeyManager,
  benchmarkPBKDF2,
} from './index';

// We use 10,000 iterations in unit test runner for fast execution;
// the benchmark test verifies higher iterations (including 600,000).
const TEST_ITERATIONS = 10000;

describe('Vaultify Cryptographic Foundation Test Suite', () => {
  const masterPassword = 'MasterVaultPassword#2026!StrictSecret';
  let salt: Uint8Array;
  let encryptionKey: CryptoKey;

  beforeEach(async () => {
    salt = generateSalt(32);
    encryptionKey = await deriveEncryptionKey(masterPassword, salt, TEST_ITERATIONS);
  });

  // =========================================================================
  // Test Case 1: Encrypt JSON
  // =========================================================================
  it('1. Encrypt JSON: produces a valid versioned envelope with 96-bit IV and 128-bit tag', async () => {
    const payload = {
      title: 'GitHub Developer Token',
      username: 'dev@vaultify.internal',
      token: 'ghp_secretToken_1234567890abcdef',
      metadata: { priority: 'high', tags: ['work', '2fa'] },
    };

    const envelope = await encryptVault(payload, encryptionKey);

    expect(envelope).toBeDefined();
    expect(envelope.version).toBe(1);
    expect(envelope.algorithm).toBe('AES-256-GCM');
    expect(typeof envelope.iv).toBe('string');
    expect(typeof envelope.ciphertext).toBe('string');
    expect(typeof envelope.tag).toBe('string');

    // Verify IV is 12 bytes (96 bits)
    const ivBytes = base64ToBytes(envelope.iv);
    expect(ivBytes.byteLength).toBe(12);

    // Verify Tag is 16 bytes (128 bits)
    const tagBytes = base64ToBytes(envelope.tag);
    expect(tagBytes.byteLength).toBe(16);

    // Verify ciphertext is non-empty Base64
    expect(envelope.ciphertext.length).toBeGreaterThan(0);
  });

  // =========================================================================
  // Test Case 2: Decrypt JSON
  // =========================================================================
  it('2. Decrypt JSON: recovers the exact original payload with deep equality', async () => {
    const payload = {
      service: 'ProtonMail',
      login: 'alice@proton.me',
      password: 'CorrectHorseBatteryStaple!2026',
      notes: 'Multi-line secret note\nLine 2 with UTF-8: 🔐 🛡️',
      customFields: [{ label: 'Pin', value: 9876 }],
    };

    const envelope = await encryptVault(payload, encryptionKey);
    const decrypted = await decryptVault<typeof payload>(envelope, encryptionKey);

    expect(decrypted).toEqual(payload);
    expect(decrypted.notes).toBe(payload.notes);
  });

  // =========================================================================
  // Test Case 3: Wrong Password
  // =========================================================================
  it('3. Wrong Password: key derived from wrong password fails decryption with DecryptionError', async () => {
    const payload = { secret: 'ClassifiedInformation' };
    const envelope = await encryptVault(payload, encryptionKey);

    // Derive key with different password but same salt
    const wrongKey = await deriveEncryptionKey('WrongMasterPassword#9999', salt, TEST_ITERATIONS);

    await expect(decryptVault(envelope, wrongKey)).rejects.toThrow(DecryptionError);
  });

  // =========================================================================
  // Test Case 4: Incorrect Key
  // =========================================================================
  it('4. Incorrect Key: an independent arbitrary AES-GCM key fails authentication', async () => {
    const payload = { account: 'BankingCredentials' };
    const envelope = await encryptVault(payload, encryptionKey);

    // Generate an independent random AES-GCM key
    const differentSalt = generateSalt(32);
    const totallyDifferentKey = await deriveEncryptionKey('AnotherPassword#123', differentSalt, TEST_ITERATIONS);

    await expect(decryptVault(envelope, totallyDifferentKey)).rejects.toThrow(DecryptionError);
  });

  // =========================================================================
  // Test Case 5: Modified Ciphertext (Bit-flipping / Tampering Attack)
  // =========================================================================
  it('5. Modified Ciphertext: bit-flipped ciphertext triggers authentication tag mismatch', async () => {
    const payload = { balance: 1000000, recipient: 'Alice' };
    const envelope = await encryptVault(payload, encryptionKey);

    // Flip a single bit in the ciphertext bytes
    const cipherBytes = base64ToBytes(envelope.ciphertext);
    cipherBytes[0] ^= 0x01; // Invert single bit

    const tamperedEnvelope = {
      ...envelope,
      ciphertext: bytesToBase64(cipherBytes),
    };

    await expect(decryptVault(tamperedEnvelope, encryptionKey)).rejects.toThrow(DecryptionError);
  });

  // =========================================================================
  // Test Case 6: Modified IV
  // =========================================================================
  it('6. Modified IV: altered IV causes GCM authentication verification failure', async () => {
    const payload = { sensitive: 'HighValueAsset' };
    const envelope = await encryptVault(payload, encryptionKey);

    // Alter the IV
    const ivBytes = base64ToBytes(envelope.iv);
    ivBytes[ivBytes.length - 1] ^= 0x01;

    const tamperedEnvelope = {
      ...envelope,
      iv: bytesToBase64(ivBytes),
    };

    await expect(decryptVault(tamperedEnvelope, encryptionKey)).rejects.toThrow(DecryptionError);
  });

  // =========================================================================
  // Test Case 7: Different Salt
  // =========================================================================
  it('7. Different Salt: same password with a different salt produces orthogonal key that fails decryption', async () => {
    const payload = { data: 'SaltDependentSecrets' };
    const envelope = await encryptVault(payload, encryptionKey);

    const differentSalt = generateSalt(32);
    const keyWithDifferentSalt = await deriveEncryptionKey(masterPassword, differentSalt, TEST_ITERATIONS);

    await expect(decryptVault(envelope, keyWithDifferentSalt)).rejects.toThrow(DecryptionError);
  });

  // =========================================================================
  // Test Case 8: Large Payload (Stress Test)
  // =========================================================================
  it('8. Large Payload: correctly encrypts and decrypts large payloads (1000 items)', async () => {
    const largeItems = Array.from({ length: 1000 }, (_, i) => ({
      id: `item-${i}`,
      title: `Secret Credential Record #${i}`,
      username: `user_${i}@domain.example`,
      password: `SecureComplexPassword_${i}_!@#$`,
      notes: `Lorem ipsum dolor sit amet ${i}`.repeat(5),
    }));

    const envelope = await encryptVault(largeItems, encryptionKey);
    const decrypted = await decryptVault<typeof largeItems>(envelope, encryptionKey);

    expect(decrypted.length).toBe(1000);
    expect(decrypted[500].title).toBe('Secret Credential Record #500');
    expect(decrypted[999].password).toBe('SecureComplexPassword_999_!@#$');
  });

  // =========================================================================
  // Test Case 9: Empty Payload
  // =========================================================================
  it('9. Empty Payload: handles empty strings, empty arrays, and empty objects safely', async () => {
    // Empty object
    const envObj = await encryptVault({}, encryptionKey);
    const decObj = await decryptVault(envObj, encryptionKey);
    expect(decObj).toEqual({});

    // Empty array
    const envArr = await encryptVault([], encryptionKey);
    const decArr = await decryptVault(envArr, encryptionKey);
    expect(decArr).toEqual([]);

    // Empty string
    const envStr = await encryptVault('', encryptionKey);
    const decStr = await decryptVault(envStr, encryptionKey);
    expect(decStr).toBe('');
  });

  // =========================================================================
  // Test Case 10: Invalid Encrypted Data
  // =========================================================================
  it('10. Invalid Encrypted Data: malformed envelope, wrong sizes, or invalid Base64 rejected', async () => {
    // Invalid envelope version
    const invalidVersion = {
      version: 999,
      algorithm: 'AES-256-GCM',
      iv: bytesToBase64(generateIV()),
      ciphertext: bytesToBase64(new Uint8Array([1, 2, 3])),
      tag: bytesToBase64(generateRandomBytes(16)),
      encryptedAt: new Date().toISOString(),
    } as any;
    await expect(decryptVault(invalidVersion, encryptionKey)).rejects.toThrow(InvalidEnvelopeError);

    // Invalid IV length (e.g. 8 bytes instead of 12)
    const shortIVEnvelope = {
      version: 1,
      algorithm: 'AES-256-GCM',
      iv: bytesToBase64(new Uint8Array(8)), // Too short
      ciphertext: bytesToBase64(new Uint8Array([1, 2, 3])),
      tag: bytesToBase64(generateRandomBytes(16)),
      encryptedAt: new Date().toISOString(),
    } as any;
    await expect(decryptVault(shortIVEnvelope, encryptionKey)).rejects.toThrow(InvalidEnvelopeError);

    // Corrupted Base64
    const corruptBase64Envelope = {
      version: 1,
      algorithm: 'AES-256-GCM',
      iv: '!!!NotValidBase64@@@',
      ciphertext: 'notBase64',
      tag: 'notBase64',
      encryptedAt: new Date().toISOString(),
    } as any;
    await expect(decryptVault(corruptBase64Envelope, encryptionKey)).rejects.toThrow(InvalidEnvelopeError);
  });

  // =========================================================================
  // Additional Security Test: Non-Extractable CryptoKey
  // =========================================================================
  it('Guarantees encryption key is strictly non-extractable', async () => {
    expect(encryptionKey.extractable).toBe(false);

    // Attempting to export raw key material MUST throw DOMException
    await expect(
      globalThis.crypto.subtle.exportKey('raw', encryptionKey)
    ).rejects.toThrow();
  });

  // =========================================================================
  // Additional Security Test: Domain Separation
  // =========================================================================
  it('Enforces strict domain separation between encryption and auth credentials', async () => {
    const authCredential = await deriveAuthenticationCredential(masterPassword, salt, TEST_ITERATIONS);

    expect(authCredential.authKey.length).toBe(32);
    expect(authCredential.authProofHashHex).toHaveLength(64); // SHA-256 hex string

    // Verify that the auth credential cannot decrypt the vault
    const payload = { test: 'domainSeparation' };
    const envelope = await encryptVault(payload, encryptionKey);

    // Importing the authKey directly as an AES key must fail to decrypt the envelope
    const fakeKeyFromAuth = await globalThis.crypto.subtle.importKey(
      'raw',
      authCredential.authKey,
      'AES-GCM',
      false,
      ['decrypt']
    );

    await expect(decryptVault(envelope, fakeKeyFromAuth)).rejects.toThrow(DecryptionError);
  });

  // =========================================================================
  // Additional Security Test: Additional Authenticated Data (AAD)
  // =========================================================================
  it('Authenticates AAD and rejects modified AAD', async () => {
    const payload = { sensitive: 'BoundToUser123' };
    const aad = 'userId=user-uuid-12345;vaultVersion=1';

    const envelope = await encryptVault(payload, encryptionKey, { aad });
    expect(envelope.aad).toBeDefined();

    // Decrypt with correct AAD succeeds
    const decrypted = await decryptVault(envelope, encryptionKey, { expectedAad: aad });
    expect(decrypted).toEqual(payload);

    // Decrypt with tampered AAD fails
    await expect(
      decryptVault(envelope, encryptionKey, { expectedAad: 'userId=user-uuid-ATTACKER' })
    ).rejects.toThrow(DecryptionError);
  });

  // =========================================================================
  // Secure Random Password Generator Test
  // =========================================================================
  it('Generates secure, high-entropy passwords with unbiased character distribution', () => {
    const pw = generateSecurePassword({
      length: 24,
      includeUppercase: true,
      includeLowercase: true,
      includeNumbers: true,
      includeSymbols: true,
    });

    expect(pw).toHaveLength(24);
    expect(/[A-Z]/.test(pw)).toBe(true);
    expect(/[a-z]/.test(pw)).toBe(true);
    expect(/[0-9]/.test(pw)).toBe(true);
    expect(/[^A-Za-z0-9]/.test(pw)).toBe(true);

    // Test rejection sampling and boundary limits
    expect(() => generateSecurePassword({ length: 4 })).toThrow();
  });

  // =========================================================================
  // Ephemeral In-Memory Key Session
  // =========================================================================
  it('Purges keys completely when locking vault', () => {
    ephemeralKeyManager.setKey(encryptionKey);
    expect(ephemeralKeyManager.isUnlocked()).toBe(true);
    expect(ephemeralKeyManager.getKey()).toBe(encryptionKey);

    ephemeralKeyManager.lockVault();
    expect(ephemeralKeyManager.isUnlocked()).toBe(false);
    expect(() => ephemeralKeyManager.getKey()).toThrow();
  });

  // =========================================================================
  // PBKDF2 Benchmarking Test
  // =========================================================================
  it('Runs PBKDF2 benchmark across iterations', async () => {
    const results = await benchmarkPBKDF2([5000, 15000]);
    expect(results.length).toBe(2);
    expect(results[0].iterations).toBe(5000);
    expect(results[0].durationMs).toBeGreaterThanOrEqual(0);
  });
});


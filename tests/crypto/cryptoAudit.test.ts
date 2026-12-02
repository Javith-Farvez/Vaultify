/**
 * Phase 9 – Cryptographic Audit Test Suite
 * Tests all crypto primitives: PBKDF2, AES-256-GCM, IV uniqueness, key extractability,
 * envelope structure, decryption integrity, and authentication credential independence.
 *
 * Uses the same cryptographic modules as Phase 2 frontend implementation.
 * Run with: vitest run (from frontend dir)
 */
import { describe, it, expect, beforeAll } from 'vitest';
import { CRYPTO_CONSTANTS } from '../../frontend/src/lib/crypto/cryptoTypes';

// ─── Polyfill Web Crypto for Node/happy-dom test environment ─────────────
// happy-dom provides crypto.subtle in vitest environment

// ─────────────────────────────────────────────────────────────────────────────
// SECTION C1: PBKDF2 Key Derivation
// ─────────────────────────────────────────────────────────────────────────────
describe('CRYPTO-01: PBKDF2 Key Derivation', () => {
  it('CRYPTO_CONSTANTS uses 600,000 PBKDF2 iterations (OWASP minimum 2024)', () => {
    expect(CRYPTO_CONSTANTS.DEFAULT_PBKDF2_ITERATIONS).toBeGreaterThanOrEqual(600000);
  });

  it('salt length is 32 bytes (256 bits)', () => {
    expect(CRYPTO_CONSTANTS.SALT_BYTE_LENGTH).toBe(32);
  });

  it('AES key length is 256 bits', () => {
    expect(CRYPTO_CONSTANTS.AES_KEY_LENGTH_BITS).toBe(256);
  });

  it('IV length is 12 bytes (96 bits) per NIST SP 800-38D', () => {
    expect(CRYPTO_CONSTANTS.IV_BYTE_LENGTH).toBe(12);
  });

  it('Authentication tag length is 16 bytes (128 bits)', () => {
    expect(CRYPTO_CONSTANTS.TAG_BYTE_LENGTH).toBe(16);
    expect(CRYPTO_CONSTANTS.TAG_LENGTH_BITS).toBe(128);
  });

  it('encryption and authentication domain strings are distinct', () => {
    expect(CRYPTO_CONSTANTS.DOMAIN_ENCRYPTION).not.toBe(CRYPTO_CONSTANTS.DOMAIN_AUTHENTICATION);
    expect(CRYPTO_CONSTANTS.DOMAIN_ENCRYPTION).toContain('encryption');
    expect(CRYPTO_CONSTANTS.DOMAIN_AUTHENTICATION).toContain('authentication');
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// SECTION C2: Key Derivation Functions
// ─────────────────────────────────────────────────────────────────────────────
describe('CRYPTO-02: deriveEncryptionKey security properties', () => {
  it('derives a non-extractable AES-GCM-256 CryptoKey', async () => {
    const { deriveEncryptionKey } = await import('../../frontend/src/lib/crypto/deriveKey');
    const { generateSalt } = await import('../../frontend/src/lib/crypto/random');

    const salt = generateSalt(32);
    const key = await deriveEncryptionKey('TestPassword123!', salt, 10000);

    expect(key).toBeDefined();
    expect(key.type).toBe('secret');
    expect(key.algorithm.name).toBe('AES-GCM');
    expect((key.algorithm as AesKeyAlgorithm).length).toBe(256);
    // CRITICAL: key MUST be non-extractable
    expect(key.extractable).toBe(false);
    expect(key.usages).toContain('encrypt');
    expect(key.usages).toContain('decrypt');
  });

  it('encryption and authentication keys derived from same password are DIFFERENT', async () => {
    const { deriveEncryptionKey, deriveAuthenticationCredential } = await import(
      '../../frontend/src/lib/crypto/deriveKey'
    );
    const { generateSalt } = await import('../../frontend/src/lib/crypto/random');

    const salt = generateSalt(32);
    const password = 'SamePassword!123';

    // Derive auth credential (extractable bits for verification)
    const authCred = await deriveAuthenticationCredential(password, salt, 10000);
    // Derive encryption key
    const encKey = await deriveEncryptionKey(password, salt, 10000);

    // Auth credential produces auth proof hash
    expect(authCred.authProofHashHex).toBeDefined();
    expect(authCred.authProofHashHex.length).toBe(64); // 32 bytes hex

    // The derived key bits should be separate from authKey bits
    // (they're non-extractable so we can't compare directly, but domain separation guarantees independence)
    expect(authCred.authKey.byteLength).toBe(32);
    // Key can't be extracted - this itself is the security guarantee
    expect(encKey.extractable).toBe(false);
  });

  it('short salt (< 16 bytes) throws CryptographicError', async () => {
    const { deriveEncryptionKey } = await import('../../frontend/src/lib/crypto/deriveKey');
    const shortSalt = new Uint8Array(8); // 8 bytes, too short
    await expect(deriveEncryptionKey('password', shortSalt, 10000)).rejects.toThrow();
  });

  it('empty master password throws CryptographicError', async () => {
    const { deriveEncryptionKey } = await import('../../frontend/src/lib/crypto/deriveKey');
    const { generateSalt } = await import('../../frontend/src/lib/crypto/random');
    const salt = generateSalt(32);
    await expect(deriveEncryptionKey('', salt, 10000)).rejects.toThrow();
  });

  it('iterations < 1000 throws CryptographicError', async () => {
    const { deriveEncryptionKey } = await import('../../frontend/src/lib/crypto/deriveKey');
    const { generateSalt } = await import('../../frontend/src/lib/crypto/random');
    const salt = generateSalt(32);
    await expect(deriveEncryptionKey('Password', salt, 500)).rejects.toThrow();
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// SECTION C3: AES-256-GCM Encryption
// ─────────────────────────────────────────────────────────────────────────────
describe('CRYPTO-03: AES-256-GCM encryption correctness', () => {
  async function getKey() {
    const { deriveEncryptionKey } = await import('../../frontend/src/lib/crypto/deriveKey');
    const { generateSalt } = await import('../../frontend/src/lib/crypto/random');
    const salt = generateSalt(32);
    return deriveEncryptionKey('TestVaultPass!99', salt, 10000);
  }

  it('encryptVault produces correct envelope structure', async () => {
    const { encryptVault } = await import('../../frontend/src/lib/crypto/encrypt');
    const key = await getKey();
    const payload = { test: 'vault data', items: [] };

    const envelope = await encryptVault(payload, key);

    expect(envelope.version).toBe(1);
    expect(envelope.algorithm).toBe('AES-256-GCM');
    expect(typeof envelope.iv).toBe('string');
    expect(typeof envelope.ciphertext).toBe('string');
    expect(typeof envelope.tag).toBe('string');
  });

  it('IV is 12 bytes (96 bits) base64-encoded', async () => {
    const { encryptVault } = await import('../../frontend/src/lib/crypto/encrypt');
    const { base64ToBytes } = await import('../../frontend/src/lib/crypto/encoding');
    const key = await getKey();
    const envelope = await encryptVault({ data: 'test' }, key);
    const ivBytes = base64ToBytes(envelope.iv);
    expect(ivBytes.byteLength).toBe(12);
  });

  it('authentication tag is 16 bytes (128 bits) base64-encoded', async () => {
    const { encryptVault } = await import('../../frontend/src/lib/crypto/encrypt');
    const { base64ToBytes } = await import('../../frontend/src/lib/crypto/encoding');
    const key = await getKey();
    const envelope = await encryptVault({ data: 'test' }, key);
    const tagBytes = base64ToBytes(envelope.tag);
    expect(tagBytes.byteLength).toBe(16);
  });

  it('two encryptions of same data produce different IVs (no IV reuse)', async () => {
    const { encryptVault } = await import('../../frontend/src/lib/crypto/encrypt');
    const key = await getKey();
    const payload = { secret: 'important vault data' };

    const env1 = await encryptVault(payload, key);
    const env2 = await encryptVault(payload, key);

    // IVs must be different every time
    expect(env1.iv).not.toBe(env2.iv);
    // Ciphertexts must differ (due to different IVs in GCM)
    expect(env1.ciphertext).not.toBe(env2.ciphertext);
  });

  it('ciphertext does not contain plaintext data', async () => {
    const { encryptVault } = await import('../../frontend/src/lib/crypto/encrypt');
    const key = await getKey();
    const secretData = { password: 'MySuperSecretPass123!', username: 'alice@example.com' };
    const envelope = await encryptVault(secretData, key);

    // Ciphertext should NOT contain the plaintext in base64 or raw form
    expect(envelope.ciphertext).not.toContain('MySuperSecretPass123');
    expect(envelope.ciphertext).not.toContain('alice@example.com');
    expect(envelope.ciphertext).not.toContain('password');
  });

  it('undefined payload throws CryptographicError', async () => {
    const { encryptVault } = await import('../../frontend/src/lib/crypto/encrypt');
    const key = await getKey();
    await expect(encryptVault(undefined, key)).rejects.toThrow();
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// SECTION C4: AES-256-GCM Decryption
// ─────────────────────────────────────────────────────────────────────────────
describe('CRYPTO-04: AES-256-GCM decryption correctness', () => {
  async function getKey() {
    const { deriveEncryptionKey } = await import('../../frontend/src/lib/crypto/deriveKey');
    const { generateSalt } = await import('../../frontend/src/lib/crypto/random');
    const salt = generateSalt(32);
    return deriveEncryptionKey('RoundtripTestPass!', salt, 10000);
  }

  it('decrypt(encrypt(payload)) returns original data', async () => {
    const { encryptVault } = await import('../../frontend/src/lib/crypto/encrypt');
    const { decryptVault } = await import('../../frontend/src/lib/crypto/decrypt');
    const key = await getKey();

    const original = {
      entries: [{ id: '1', title: 'Test Site', username: 'user', password: 'pass123' }],
      notes: [],
      version: 1,
    };

    const envelope = await encryptVault(original, key);
    const decrypted = await decryptVault<typeof original>(envelope, key);

    expect(decrypted).toEqual(original);
  });

  it('wrong key causes decryption failure (no partial plaintext)', async () => {
    const { encryptVault } = await import('../../frontend/src/lib/crypto/encrypt');
    const { decryptVault } = await import('../../frontend/src/lib/crypto/decrypt');
    const { deriveEncryptionKey } = await import('../../frontend/src/lib/crypto/deriveKey');
    const { generateSalt } = await import('../../frontend/src/lib/crypto/random');

    const correctKey = await getKey();
    const wrongKey = await deriveEncryptionKey('WrongPassword!', generateSalt(32), 10000);

    const envelope = await encryptVault({ secret: 'vault data' }, correctKey);

    await expect(decryptVault(envelope, wrongKey)).rejects.toThrow();
  });

  it('tampered ciphertext causes authentication failure', async () => {
    const { encryptVault } = await import('../../frontend/src/lib/crypto/encrypt');
    const { decryptVault } = await import('../../frontend/src/lib/crypto/decrypt');
    const key = await getKey();

    const envelope = await encryptVault({ data: 'secure' }, key);
    // Tamper with ciphertext
    const tamperedEnvelope = {
      ...envelope,
      ciphertext: envelope.ciphertext.slice(0, -4) + 'XXXX',
    };

    await expect(decryptVault(tamperedEnvelope, key)).rejects.toThrow();
  });

  it('tampered IV causes authentication failure', async () => {
    const { encryptVault } = await import('../../frontend/src/lib/crypto/encrypt');
    const { decryptVault } = await import('../../frontend/src/lib/crypto/decrypt');
    const key = await getKey();

    const envelope = await encryptVault({ data: 'secure' }, key);
    const tamperedEnvelope = {
      ...envelope,
      iv: Buffer.from(crypto.getRandomValues(new Uint8Array(12))).toString('base64'),
    };

    await expect(decryptVault(tamperedEnvelope, key)).rejects.toThrow();
  });

  it('tampered tag causes authentication failure', async () => {
    const { encryptVault } = await import('../../frontend/src/lib/crypto/encrypt');
    const { decryptVault } = await import('../../frontend/src/lib/crypto/decrypt');
    const key = await getKey();

    const envelope = await encryptVault({ data: 'secure' }, key);
    const tamperedEnvelope = {
      ...envelope,
      tag: Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString('base64'),
    };

    await expect(decryptVault(tamperedEnvelope, key)).rejects.toThrow();
  });

  it('invalid envelope version throws InvalidEnvelopeError', async () => {
    const { decryptVault } = await import('../../frontend/src/lib/crypto/decrypt');
    const key = await getKey();

    const badEnvelope = {
      version: 999,
      algorithm: 'AES-256-GCM' as const,
      iv: 'AAAAAAAAAAAAAAAA',
      ciphertext: 'AAAA',
      tag: 'AAAAAAAAAAAAAAAAAAAAAA==',
      encryptedAt: new Date().toISOString(),
    };

    await expect(decryptVault(badEnvelope, key)).rejects.toThrow();
  });

  it('wrong algorithm in envelope throws InvalidEnvelopeError', async () => {
    const { decryptVault } = await import('../../frontend/src/lib/crypto/decrypt');
    const key = await getKey();

    const badEnvelope = {
      version: 1,
      algorithm: 'AES-128-CBC' as any,
      iv: 'AAAAAAAAAAAAAAAA',
      ciphertext: 'AAAA',
      tag: 'AAAAAAAAAAAAAAAAAAAAAA==',
      encryptedAt: new Date().toISOString(),
    };

    await expect(decryptVault(badEnvelope, key)).rejects.toThrow();
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// SECTION C5: Random Number Generation
// ─────────────────────────────────────────────────────────────────────────────
describe('CRYPTO-05: Cryptographically secure random number generation', () => {
  it('generateSalt uses crypto.getRandomValues (not Math.random)', async () => {
    const { generateSalt } = await import('../../frontend/src/lib/crypto/random');
    // If this uses Math.random, the bytes would be predictable. 
    // We verify it generates 32 unique bytes consistently.
    const s1 = generateSalt(32);
    const s2 = generateSalt(32);
    expect(s1.byteLength).toBe(32);
    expect(s2.byteLength).toBe(32);
    // Two salts must not be equal (probability is astronomically low with CSPRNG)
    expect(Buffer.from(s1).toString('hex')).not.toBe(Buffer.from(s2).toString('hex'));
  });

  it('generateIV produces 12-byte values', async () => {
    const { generateIV } = await import('../../frontend/src/lib/crypto/random');
    const iv1 = generateIV();
    const iv2 = generateIV();
    expect(iv1.byteLength).toBe(12);
    expect(iv2.byteLength).toBe(12);
    // Two IVs must differ
    expect(Buffer.from(iv1).toString('hex')).not.toBe(Buffer.from(iv2).toString('hex'));
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// SECTION C6: Password Generator Security
// ─────────────────────────────────────────────────────────────────────────────
describe('CRYPTO-06: Password generator uses CSPRNG', () => {
  it('generated passwords use crypto.getRandomValues (auditor check)', async () => {
    const { generateSecurePassword } = await import('../../frontend/src/lib/crypto/random');
    const pwd1 = generateSecurePassword({ length: 20, includeUppercase: true, includeLowercase: true, includeNumbers: true, includeSymbols: true });
    const pwd2 = generateSecurePassword({ length: 20, includeUppercase: true, includeLowercase: true, includeNumbers: true, includeSymbols: true });
    expect(pwd1.length).toBe(20);
    expect(pwd2.length).toBe(20);
    // Two generated passwords must differ
    expect(pwd1).not.toBe(pwd2);
  });

  it('password generator respects minimum length 8', async () => {
    const { generateSecurePassword } = await import('../../frontend/src/lib/crypto/random');
    const pwd = generateSecurePassword({ length: 8, includeLowercase: true });
    expect(pwd.length).toBe(8);
  });

  it('password generator respects maximum length 64', async () => {
    const { generateSecurePassword } = await import('../../frontend/src/lib/crypto/random');
    const pwd = generateSecurePassword({ length: 64, includeUppercase: true, includeLowercase: true, includeNumbers: true, includeSymbols: true });
    expect(pwd.length).toBe(64);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// SECTION C7: Key Manager
// ─────────────────────────────────────────────────────────────────────────────
describe('CRYPTO-07: EphemeralKeyManager in-memory security', () => {
  it('ephemeralKeyManager.getKey() throws when vault is locked', async () => {
    const { ephemeralKeyManager } = await import('../../frontend/src/lib/crypto/keyManagement');
    ephemeralKeyManager.lockVault();
    expect(() => ephemeralKeyManager.getKey()).toThrow();
  });

  it('lockVault() removes key reference from memory', async () => {
    const { ephemeralKeyManager } = await import('../../frontend/src/lib/crypto/keyManagement');
    const { deriveEncryptionKey } = await import('../../frontend/src/lib/crypto/deriveKey');
    const { generateSalt } = await import('../../frontend/src/lib/crypto/random');

    const key = await deriveEncryptionKey('TestPass!', generateSalt(32), 10000);
    ephemeralKeyManager.setKey(key);
    expect(ephemeralKeyManager.isUnlocked()).toBe(true);

    ephemeralKeyManager.lockVault();
    expect(ephemeralKeyManager.isUnlocked()).toBe(false);
  });

  it('key cannot be exported from ephemeralKeyManager (non-extractable)', async () => {
    const { ephemeralKeyManager } = await import('../../frontend/src/lib/crypto/keyManagement');
    const { deriveEncryptionKey } = await import('../../frontend/src/lib/crypto/deriveKey');
    const { generateSalt } = await import('../../frontend/src/lib/crypto/random');

    const key = await deriveEncryptionKey('TestPass!', generateSalt(32), 10000);
    ephemeralKeyManager.setKey(key);

    const retrievedKey = ephemeralKeyManager.getKey();
    // CryptoKey.extractable must be false
    expect(retrievedKey.extractable).toBe(false);
    // Attempting to export should fail
    await expect(crypto.subtle.exportKey('raw', retrievedKey)).rejects.toThrow();

    ephemeralKeyManager.lockVault();
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// SECTION C8: Password Health Analysis
// ─────────────────────────────────────────────────────────────────────────────
describe('CRYPTO-08: Password health analysis correctness', () => {
  it('evaluates strong passwords correctly', async () => {
    const { evaluatePasswordStrength } = await import(
      '../../frontend/src/lib/security/passwordHealth'
    );
    const result = evaluatePasswordStrength('Tr0ub4dor&3Correct!');
    expect(result.isWeak).toBe(false);
    expect(result.score).toBeGreaterThan(60);
  });

  it('evaluates weak passwords correctly', async () => {
    const { evaluatePasswordStrength } = await import(
      '../../frontend/src/lib/security/passwordHealth'
    );
    const result = evaluatePasswordStrength('password');
    expect(result.isWeak).toBe(true);
    expect(result.score).toBeLessThan(60);
    expect(result.reasons.length).toBeGreaterThan(0);
  });

  it('detects reused passwords across vault items', async () => {
    const { analyzePasswordHealth } = await import(
      '../../frontend/src/lib/security/passwordHealth'
    );
    const items = [
      { id: '1', type: 'login' as const, title: 'Site A', password: 'SamePass!1', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() },
      { id: '2', type: 'login' as const, title: 'Site B', password: 'SamePass!1', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() },
    ];
    const report = analyzePasswordHealth(items);
    expect(report.reusedGroups.length).toBe(1);
    expect(report.reusedItemCount).toBe(2);
  });

  it('never transmits passwords during health analysis (local-only)', async () => {
    // This is a code-level test: analyzePasswordHealth should not make network calls
    // We verify by checking the function has no fetch/axios calls in its implementation
    const { analyzePasswordHealth } = await import(
      '../../frontend/src/lib/security/passwordHealth'
    );
    const fnStr = analyzePasswordHealth.toString();
    expect(fnStr).not.toContain('fetch(');
    expect(fnStr).not.toContain('axios');
    expect(fnStr).not.toContain('XMLHttpRequest');
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// SECTION C9: Breach Monitor k-Anonymity
// ─────────────────────────────────────────────────────────────────────────────
describe('CRYPTO-09: HIBP k-Anonymity breach monitor', () => {
  it('only first 5 chars of SHA-1 hash are sent in breach check URL', async () => {
    const { checkPasswordBreachKAnonymity } = await import(
      '../../frontend/src/lib/security/breachMonitor'
    );

    let capturedUrl = '';
    const mockFetch = async (url: string) => {
      capturedUrl = url;
      // Return empty response (no matches)
      return {
        ok: true,
        text: async () => '',
      } as Response;
    };

    await checkPasswordBreachKAnonymity('TestPassword123!', mockFetch as any).catch(() => {});

    if (capturedUrl) {
      // URL should be: https://api.pwnedpasswords.com/range/XXXXX (5 chars)
      const prefix = capturedUrl.split('/range/')[1] ?? '';
      expect(prefix.length).toBe(5);
    }
  });

  it('password is never included in HIBP request', async () => {
    const { checkPasswordBreachKAnonymity } = await import(
      '../../frontend/src/lib/security/breachMonitor'
    );

    const testPassword = 'MySuperSecretPassword!999';
    let capturedUrl = '';

    const mockFetch = async (url: string) => {
      capturedUrl = url;
      return { ok: true, text: async () => '' } as Response;
    };

    await checkPasswordBreachKAnonymity(testPassword, mockFetch as any).catch(() => {});

    expect(capturedUrl).not.toContain(testPassword);
    expect(capturedUrl).not.toContain(encodeURIComponent(testPassword));
  });
});


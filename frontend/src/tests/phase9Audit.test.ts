import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  deriveEncryptionKey,
  deriveAuthenticationCredential,
  encryptVault,
  decryptVault,
  generateSalt,
  bytesToBase64,
  generateSecurePassword,
  ephemeralKeyManager,
  CRYPTO_CONSTANTS,
} from '../lib/crypto';
import { useAuthStore } from '../store/useAuthStore';
import { encryptAndSyncVault, createEmptyVaultData, addPassword } from '../services/vaultService';
import { api } from '../services/api';

describe('Phase 9 – Frontend Cryptographic, Master Password & Security Audit', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    ephemeralKeyManager.lockVault();
    localStorage.clear();
    sessionStorage.clear();
  });

  afterEach(() => {
    ephemeralKeyManager.lockVault();
  });

  it('1. Key derivation enforces OWASP 600,000 PBKDF2 default, non-extractability, and domain separation', async () => {
    expect(CRYPTO_CONSTANTS.DEFAULT_PBKDF2_ITERATIONS).toBeGreaterThanOrEqual(600000);
    expect(CRYPTO_CONSTANTS.DOMAIN_ENCRYPTION).not.toBe(CRYPTO_CONSTANTS.DOMAIN_AUTHENTICATION);

    const salt = generateSalt(32);
    const pw = 'AuditMaster#Pass2026!';
    const mek = await deriveEncryptionKey(pw, salt, 10000);
    const authCred = await deriveAuthenticationCredential(pw, salt, 10000);

    expect(mek.extractable).toBe(false);
    expect(mek.algorithm.name).toBe('AES-GCM');
    expect((mek.algorithm as AesKeyAlgorithm).length).toBe(256);
    expect(authCred.authProofHashHex).toHaveLength(64);
    await expect(crypto.subtle.exportKey('raw', mek)).rejects.toThrow();
  });

  it('2. Master password edge cases: empty rejected, unicode & long passwords encrypt/decrypt accurately', async () => {
    const salt = generateSalt(32);
    await expect(deriveEncryptionKey('', salt, 10000)).rejects.toThrow();

    const unicodePw = 'P@ssw0rd-🔐-日本語-Ελληνικά-VeryLongMasterPasswordForZeroKnowledgeAudit2026!';
    const mek = await deriveEncryptionKey(unicodePw, salt, 10000);
    const env = await encryptVault({ secret: 'unicode-ok' }, mek);
    const dec = await decryptVault<{ secret: string }>(env, mek);
    expect(dec.secret).toBe('unicode-ok');
  });

  it('3. Key rotation / master password change re-encrypts vault with new salt & invalidates old key', async () => {
    const oldSalt = generateSalt(32);
    const newSalt = generateSalt(32);
    const oldKey = await deriveEncryptionKey('OldMaster#1', oldSalt, 10000);
    const newKey = await deriveEncryptionKey('NewMaster#2', newSalt, 10000);

    const payload = { entries: [{ id: '1', title: 'Bank', password: 'SecretPassword' }] };
    const env1 = await encryptVault(payload, oldKey);
    const decrypted = await decryptVault<typeof payload>(env1, oldKey);
    const env2 = await encryptVault(decrypted, newKey);

    await expect(decryptVault(env2, oldKey)).rejects.toThrow();
    const reDecrypted = await decryptVault<typeof payload>(env2, newKey);
    expect(reDecrypted).toEqual(payload);
  });

  it('4. Corrupted vault & wrong-password decryption fail safely without leaking partial plaintext', async () => {
    const key = await deriveEncryptionKey('Correct#Pass1', generateSalt(32), 10000);
    const wrongKey = await deriveEncryptionKey('Wrong#Pass2', generateSalt(32), 10000);
    const env = await encryptVault({ sensitive: 'top-secret-data' }, key);

    await expect(decryptVault(env, wrongKey)).rejects.toThrow();
    await expect(
      decryptVault({ ...env, ciphertext: env.ciphertext.slice(0, -4) + 'AAAA' }, key)
    ).rejects.toThrow();
    await expect(decryptVault({ ...env, iv: 'invalid!' }, key)).rejects.toThrow();
  });

  it('5. unlockVault rejects wrong Master Password BEFORE setting isVaultUnlocked=true (LockScreen fix)', async () => {
    const salt = generateSalt(32);
    const saltBase64 = bytesToBase64(salt);
    const realKey = await deriveEncryptionKey('RealMaster#Password1', salt, CRYPTO_CONSTANTS.DEFAULT_PBKDF2_ITERATIONS);
    const realEnvelope = await encryptVault({ entries: [], notes: [], identities: [], cards: [] }, realKey);

    useAuthStore.setState({
      user: { id: 'u1', name: 'Alice', email: 'alice@vaultify.local' },
      isAuthenticated: true,
      isVaultUnlocked: false,
      authSalt: saltBase64,
    });

    vi.spyOn(api.vault, 'get').mockResolvedValue({
      success: true,
      data: {
        id: 'v1',
        userId: 'u1',
        version: 1,
        encryptedPayload: {
          version: 1,
          encryption: {
            algorithm: 'AES-256-GCM',
            iv: realEnvelope.iv,
            ciphertext: realEnvelope.ciphertext,
            tag: realEnvelope.tag,
          },
        },
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    });

    await expect(useAuthStore.getState().unlockVault('WrongMasterPassword!')).rejects.toThrow(
      /Incorrect Master Password/i
    );
    expect(useAuthStore.getState().isVaultUnlocked).toBe(false);
    expect(ephemeralKeyManager.isUnlocked()).toBe(false);
  });

  it('6. encryptAndSyncVault attaches public KDF metadata & never writes secrets to browser storage', async () => {
    const salt = generateSalt(32);
    const saltBase64 = bytesToBase64(salt);
    const key = await deriveEncryptionKey('SyncAudit#2026', salt, 10000);

    let capturedPayload: any = null;
    vi.spyOn(api.vault, 'update').mockImplementation(async (_v, payload) => {
      capturedPayload = payload;
      return {
        success: true,
        data: { id: 'v1', version: 2, updatedAt: new Date().toISOString() },
      };
    });

    let vault = createEmptyVaultData();
    vault = addPassword(vault, {
      websiteName: 'Proton',
      password: 'UltraSecretPlaintextPassword!',
      category: 'Personal',
      tags: [],
      favorite: false,
    }).vault;

    await encryptAndSyncVault(vault, 1, key, saltBase64);

    expect(capturedPayload.kdf).toEqual({
      algorithm: 'PBKDF2',
      hash: 'SHA-256',
      iterations: CRYPTO_CONSTANTS.DEFAULT_PBKDF2_ITERATIONS,
      salt: saltBase64,
    });
    expect(capturedPayload.encryption.algorithm).toBe('AES-256-GCM');
    expect(JSON.stringify(capturedPayload)).not.toContain('UltraSecretPlaintextPassword!');
    expect(JSON.stringify(capturedPayload)).not.toContain('Proton');
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
  });

  it('7. Password generator enforces CSPRNG and respects length & character constraints', () => {
    const p1 = generateSecurePassword({
      length: 32,
      includeUppercase: true,
      includeLowercase: true,
      includeNumbers: true,
      includeSymbols: true,
      excludeAmbiguous: true,
    });
    const p2 = generateSecurePassword({
      length: 32,
      includeUppercase: true,
      includeLowercase: true,
      includeNumbers: true,
      includeSymbols: true,
      excludeAmbiguous: true,
    });
    expect(p1).toHaveLength(32);
    expect(p1).not.toBe(p2);
    expect(/[0O1lI]/.test(p1)).toBe(false);
  });

  it('8. Large vault performance: 200-item encrypt + decrypt completes well under 2 seconds', async () => {
    const key = await deriveEncryptionKey('PerfTest#2026', generateSalt(32), 10000);
    let vault = createEmptyVaultData();
    for (let i = 0; i < 200; i++) {
      vault = addPassword(vault, {
        websiteName: `Service ${i}`,
        username: `user${i}@example.com`,
        password: `Generated#Pass_${i}_XYZ!`,
        category: 'Work',
        tags: ['bulk'],
        favorite: i % 10 === 0,
      }).vault;
    }

    const start = performance.now();
    const env = await encryptVault(vault, key);
    const dec = await decryptVault<typeof vault>(env, key);
    const elapsedMs = performance.now() - start;

    expect(dec.entries).toHaveLength(200);
    expect(elapsedMs).toBeLessThan(2000);
  });
});


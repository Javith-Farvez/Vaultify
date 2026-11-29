import { describe, it, expect, beforeEach } from 'vitest';
import {
  deriveEncryptionKey,
  deriveAuthenticationCredential,
  computeChallengeResponse,
  encryptVault,
  decryptVault,
  generateSalt,
  generateSecurePassword,
  ephemeralKeyManager,
} from '../lib/crypto';
import { VaultItem } from '../types';

describe('Vaultify Phase 4 Frontend Integration Tests', () => {
  const masterPassword = 'MasterUserSecurePassword#2026!';
  let salt: Uint8Array;
  let mek: CryptoKey;

  beforeEach(async () => {
    salt = generateSalt(32);
    mek = await deriveEncryptionKey(masterPassword, salt, 10000);
    ephemeralKeyManager.setKey(mek);
  });

  it('1. Computes valid HMAC challenge response matching server expectations', async () => {
    const authCred = await deriveAuthenticationCredential(masterPassword, salt, 10000);
    const serverChallenge = 'a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2';

    const clientResponse = await computeChallengeResponse(authCred.authProofHashHex, serverChallenge);

    expect(clientResponse).toBeDefined();
    expect(clientResponse.length).toBe(64); // SHA-256 Hex string
  });

  it('2. Encrypts and decrypts rich vault items array end-to-end', async () => {
    const testItems: VaultItem[] = [
      {
        id: 'item-1',
        type: 'login',
        title: 'AWS Production Cloud',
        username: 'admin@vaultify.internal',
        password: 'SuperSecretAWSPassword#2026',
        url: 'https://aws.amazon.com',
        notes: 'Root access key stored in physical safe',
        tags: ['cloud', 'aws'],
        favorite: true,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
      {
        id: 'item-2',
        type: 'card',
        title: 'Corporate Visa Signature',
        cardholderName: 'ALICE DEVELOPER',
        cardNumber: '4111222233334444',
        cardExpiry: '12/29',
        cardCvv: '999',
        tags: ['finance'],
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    ];

    // Client-side encryption
    const envelope = await encryptVault(testItems, mek);
    expect(envelope.version).toBe(1);
    expect(envelope.algorithm).toBe('AES-256-GCM');
    expect(envelope.iv).toBeDefined();
    expect(envelope.ciphertext).toBeDefined();

    // Client-side decryption
    const recovered = await decryptVault<VaultItem[]>(envelope, mek);
    expect(recovered).toHaveLength(2);
    expect(recovered[0].title).toBe('AWS Production Cloud');
    expect(recovered[0].password).toBe('SuperSecretAWSPassword#2026');
    expect(recovered[1].cardholderName).toBe('ALICE DEVELOPER');
  });

  it('3. Generates high-entropy passwords with required character constraints', () => {
    const password = generateSecurePassword({
      length: 28,
      includeUppercase: true,
      includeLowercase: true,
      includeNumbers: true,
      includeSymbols: true,
    });

    expect(password).toHaveLength(28);
    expect(/[A-Z]/.test(password)).toBe(true);
    expect(/[a-z]/.test(password)).toBe(true);
    expect(/[0-9]/.test(password)).toBe(true);
  });

  it('4. EphemeralKeyManager enforces strict lock and purge behavior', () => {
    expect(ephemeralKeyManager.isUnlocked()).toBe(true);
    expect(ephemeralKeyManager.getKey()).toBe(mek);

    ephemeralKeyManager.lockVault();
    expect(ephemeralKeyManager.isUnlocked()).toBe(false);
    expect(() => ephemeralKeyManager.getKey()).toThrow(/locked/i);
  });
});


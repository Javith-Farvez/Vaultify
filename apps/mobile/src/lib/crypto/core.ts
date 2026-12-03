import { pbkdf2Async } from '@noble/hashes/pbkdf2';
import { sha256 } from '@noble/hashes/sha256';
import { hmac } from '@noble/hashes/hmac';
import { sha1 } from '@noble/hashes/sha1';
import { gcm } from '@noble/ciphers/aes';
import { EncryptedVaultEnvelope } from '../../types/vault';

export const CRYPTO_CONSTANTS = {
  DEFAULT_PBKDF2_ITERATIONS: 600000,
  SALT_BYTE_LENGTH: 32,
  AES_KEY_LENGTH_BYTES: 32,
  IV_BYTE_LENGTH: 12,
  TAG_BYTE_LENGTH: 16,
  ENVELOPE_VERSION: 1,
  DOMAIN_ENCRYPTION: 'vaultify-v1:client-encryption-domain',
  DOMAIN_AUTHENTICATION: 'vaultify-v1:client-authentication-domain',
  DOMAIN_AUTH_HASH_PREFIX: 'vaultify-auth-proof-v1:',
} as const;

/**
 * Retrieves cryptographically secure random bytes.
 * Uses runtime CSPRNG (Expo Crypto polyfill in React Native or Node/Web Crypto in tests).
 */
export function generateRandomBytes(length: number): Uint8Array {
  if (!Number.isInteger(length) || length <= 0 || length > 65536) {
    throw new Error('Invalid byte length for CSPRNG');
  }
  const out = new Uint8Array(length);
  if (typeof globalThis !== 'undefined' && globalThis.crypto?.getRandomValues) {
    globalThis.crypto.getRandomValues(out);
    return out;
  }
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const expoCrypto = require('expo-crypto');
    if (expoCrypto?.getRandomValues) {
      expoCrypto.getRandomValues(out);
      return out;
    }
  } catch {
    // Fall through cleanly
  }
  throw new Error('CSPRNG unavailable on this runtime');
}

export function utf8ToBytes(str: string): Uint8Array {
  return new TextEncoder().encode(str);
}

export function bytesToUtf8(bytes: Uint8Array): string {
  return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
}

export function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function bytesToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes).toString('base64');
  }
  let bin = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin);
}

export function base64ToBytes(b64: string): Uint8Array {
  const clean = b64.trim();
  if (typeof Buffer !== 'undefined') {
    return new Uint8Array(Buffer.from(clean, 'base64'));
  }
  const bin = atob(clean);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

export function concatBytes(...arrays: Uint8Array[]): Uint8Array {
  const total = arrays.reduce((acc, a) => acc + a.byteLength, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const a of arrays) {
    out.set(a, offset);
    offset += a.byteLength;
  }
  return out;
}

export function scrubBytes(buf?: Uint8Array | null): void {
  if (buf && buf.byteLength > 0) {
    buf.fill(0);
  }
}

export function sha1Hex(input: string): string {
  return bytesToHex(sha1(utf8ToBytes(input))).toUpperCase();
}

export function sha256Hex(input: string): string {
  return bytesToHex(sha256(utf8ToBytes(input)));
}

function deriveDomainSalt(baseSalt: Uint8Array, domain: string): Uint8Array {
  if (!baseSalt || baseSalt.byteLength < 16) {
    throw new Error('Cryptographic salt must be at least 16 bytes');
  }
  return sha256(concatBytes(baseSalt, utf8ToBytes(domain)));
}

export function generateSalt(length: number = CRYPTO_CONSTANTS.SALT_BYTE_LENGTH): Uint8Array {
  return generateRandomBytes(length);
}

/**
 * Derives the 256-bit Master Encryption Key (MEK) using PBKDF2-HMAC-SHA256 (600,000 passes),
 * bit-for-bit identical to Vaultify Web Crypto engine.
 */
export async function deriveEncryptionKeyBytes(
  masterPassword: string,
  salt: Uint8Array,
  iterations: number = CRYPTO_CONSTANTS.DEFAULT_PBKDF2_ITERATIONS
): Promise<Uint8Array> {
  if (!masterPassword) throw new Error('Master password is required');
  if (!Number.isInteger(iterations) || iterations < 1000) {
    throw new Error('PBKDF2 iterations must be >= 1000');
  }
  const domainSalt = deriveDomainSalt(salt, CRYPTO_CONSTANTS.DOMAIN_ENCRYPTION);
  return pbkdf2Async(sha256, utf8ToBytes(masterPassword), domainSalt, {
    c: iterations,
    dkLen: CRYPTO_CONSTANTS.AES_KEY_LENGTH_BYTES,
  });
}

/**
 * Derives the orthogonal Authentication Credential & proof hash using PBKDF2-HMAC-SHA256.
 */
export async function deriveAuthenticationCredential(
  masterPassword: string,
  salt: Uint8Array,
  iterations: number = CRYPTO_CONSTANTS.DEFAULT_PBKDF2_ITERATIONS
): Promise<{ authProofHashHex: string }> {
  if (!masterPassword) throw new Error('Master password is required');
  const domainSalt = deriveDomainSalt(salt, CRYPTO_CONSTANTS.DOMAIN_AUTHENTICATION);
  const authKey = await pbkdf2Async(sha256, utf8ToBytes(masterPassword), domainSalt, {
    c: iterations,
    dkLen: CRYPTO_CONSTANTS.AES_KEY_LENGTH_BYTES,
  });
  try {
    const proof = sha256(
      concatBytes(utf8ToBytes(CRYPTO_CONSTANTS.DOMAIN_AUTH_HASH_PREFIX), authKey)
    );
    return { authProofHashHex: bytesToHex(proof) };
  } finally {
    scrubBytes(authKey);
  }
}

export function computeChallengeResponse(authProofHashHex: string, challenge: string): string {
  return bytesToHex(hmac(sha256, utf8ToBytes(authProofHashHex), utf8ToBytes(challenge)));
}

/**
 * Encrypts arbitrary JSON payload using AES-256-GCM (NIST SP 800-38D) with fresh 96-bit CSPRNG IV.
 */
export function encryptVault(
  payload: unknown,
  keyBytes: Uint8Array,
  options: { aad?: string } = {}
): EncryptedVaultEnvelope {
  if (!(keyBytes instanceof Uint8Array) || keyBytes.byteLength !== 32) {
    throw new Error('AES-256-GCM requires a valid 32-byte key');
  }
  const iv = generateRandomBytes(CRYPTO_CONSTANTS.IV_BYTE_LENGTH);
  const aadBytes = options.aad !== undefined ? utf8ToBytes(options.aad) : undefined;
  const plainBytes = utf8ToBytes(JSON.stringify(payload));

  try {
    const cipher = gcm(keyBytes, iv, aadBytes);
    const sealed = cipher.encrypt(plainBytes);
    const ciphertextBytes = sealed.slice(0, sealed.length - CRYPTO_CONSTANTS.TAG_BYTE_LENGTH);
    const tagBytes = sealed.slice(sealed.length - CRYPTO_CONSTANTS.TAG_BYTE_LENGTH);

    return {
      version: CRYPTO_CONSTANTS.ENVELOPE_VERSION,
      algorithm: 'AES-256-GCM',
      iv: bytesToBase64(iv),
      ciphertext: bytesToBase64(ciphertextBytes),
      tag: bytesToBase64(tagBytes),
      ...(aadBytes ? { aad: bytesToBase64(aadBytes) } : {}),
      encryptedAt: new Date().toISOString(),
    };
  } finally {
    scrubBytes(plainBytes);
  }
}

/**
 * Decrypts and authenticates an EncryptedVaultEnvelope via AES-256-GCM.
 */
export function decryptVault<T = unknown>(
  envelope: EncryptedVaultEnvelope,
  keyBytes: Uint8Array,
  options: { expectedAad?: string } = {}
): T {
  if (!(keyBytes instanceof Uint8Array) || keyBytes.byteLength !== 32) {
    throw new Error('AES-256-GCM requires a valid 32-byte key');
  }
  if (!envelope || envelope.version !== 1 || envelope.algorithm !== 'AES-256-GCM') {
    throw new Error('Unsupported or malformed encrypted vault envelope');
  }

  const iv = base64ToBytes(envelope.iv);
  const cipherBytes = base64ToBytes(envelope.ciphertext);
  const tagBytes = envelope.tag ? base64ToBytes(envelope.tag) : new Uint8Array(0);
  const combined = tagBytes.byteLength > 0 ? concatBytes(cipherBytes, tagBytes) : cipherBytes;

  let aadBytes: Uint8Array | undefined;
  if (envelope.aad) {
    aadBytes = base64ToBytes(envelope.aad);
  }
  if (options.expectedAad !== undefined) {
    const expected = utf8ToBytes(options.expectedAad);
    if (
      !aadBytes ||
      aadBytes.length !== expected.length ||
      aadBytes.some((b, i) => b !== expected[i])
    ) {
      throw new Error('Additional Authenticated Data (AAD) mismatch');
    }
  }

  let plainBytes: Uint8Array;
  try {
    const cipher = gcm(keyBytes, iv, aadBytes);
    plainBytes = cipher.decrypt(combined);
  } catch {
    throw new Error('Decryption failed: wrong Master Password or tampered ciphertext');
  }

  try {
    return JSON.parse(bytesToUtf8(plainBytes)) as T;
  } finally {
    scrubBytes(plainBytes);
  }
}


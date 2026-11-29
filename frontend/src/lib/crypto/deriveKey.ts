import { CRYPTO_CONSTANTS, CryptographicError, DerivedAuthCredential } from './cryptoTypes';
import { utf8ToBytes, concatBytes, bytesToBase64, bytesToHex, toBufferSource } from './encoding';

/**
 * Validates availability of the Web Crypto API.
 */
function getSubtleCrypto(): SubtleCrypto {
  if (typeof globalThis !== 'undefined' && globalThis.crypto && globalThis.crypto.subtle) {
    return globalThis.crypto.subtle;
  }
  throw new CryptographicError('Web Crypto API unavailable: crypto.subtle is not supported in this runtime');
}

/**
 * Imports a raw password string into a non-extractable PBKDF2 CryptoKey.
 */
async function importPasswordKey(masterPassword: string): Promise<CryptoKey> {
  if (!masterPassword || typeof masterPassword !== 'string') {
    throw new CryptographicError('Master password must be a non-empty string');
  }
  const passwordBytes = utf8ToBytes(masterPassword);
  const subtle = getSubtleCrypto();

  return subtle.importKey(
    'raw',
    toBufferSource(passwordBytes),
    'PBKDF2',
    false, // Base password key is non-extractable
    ['deriveKey', 'deriveBits']
  );
}

/**
 * Derives a domain-separated salt for cryptographically independent key trees.
 * Ensures the derived encryption key and authentication credential are mathematically orthogonal.
 */
async function deriveDomainSalt(baseSalt: Uint8Array, domainIdentifier: string): Promise<Uint8Array> {
  if (!baseSalt || baseSalt.byteLength < 16) {
    throw new CryptographicError('Cryptographic salt must be at least 16 bytes (32 bytes recommended)');
  }
  const subtle = getSubtleCrypto();
  const domainBytes = utf8ToBytes(domainIdentifier);
  const combined = concatBytes(baseSalt, domainBytes);
  const digestBuffer = await subtle.digest('SHA-256', toBufferSource(combined));
  return new Uint8Array(digestBuffer);
}

/**
 * Derives the Master Encryption Key (MEK) for AES-256-GCM vault encryption.
 *
 * Security Guarantees:
 * 1. Uses PBKDF2-HMAC-SHA256 with domain-separated salt.
 * 2. Produces a 256-bit AES-GCM CryptoKey.
 * 3. CRITICAL: The derived key is strictly NON-EXTRACTABLE (`extractable: false`).
 *    The raw key bytes cannot be inspected, exported, or leaked via JavaScript APIs.
 * 4. Stored exclusively in volatile memory; never sent to server or saved to local storage.
 *
 * @param masterPassword Plaintext master password from user input (in-memory only)
 * @param salt 32-byte unique user cryptographic salt
 * @param iterations PBKDF2 iteration count (defaults to 600,000 passes)
 * @returns Non-extractable AES-GCM 256-bit CryptoKey
 */
export async function deriveEncryptionKey(
  masterPassword: string,
  salt: Uint8Array,
  iterations: number = CRYPTO_CONSTANTS.DEFAULT_PBKDF2_ITERATIONS
): Promise<CryptoKey> {
  if (!Number.isInteger(iterations) || iterations < 1000) {
    throw new CryptographicError('PBKDF2 iterations must be an integer >= 1000');
  }

  const subtle = getSubtleCrypto();
  const baseKey = await importPasswordKey(masterPassword);
  const domainSalt = await deriveDomainSalt(salt, CRYPTO_CONSTANTS.DOMAIN_ENCRYPTION);

  return subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: toBufferSource(domainSalt),
      iterations,
      hash: 'SHA-256',
    },
    baseKey,
    {
      name: 'AES-GCM',
      length: CRYPTO_CONSTANTS.AES_KEY_LENGTH_BITS,
    },
    false, // Strictly non-extractable
    ['encrypt', 'decrypt']
  );
}

/**
 * Derives the Master Authentication Credential (MAK) and its proof hash for blind authentication.
 *
 * Security Guarantees:
 * 1. Uses PBKDF2-HMAC-SHA256 with an independent domain-separated salt.
 * 2. Orthogonal to the Master Encryption Key: Compromise of the auth hash leaks ZERO information
 *    about the encryption key.
 * 3. The raw auth key is further hashed via SHA-256 before network transmission (`authProofHashHex`).
 *    The server verifies the proof hash and never sees the raw auth key or master password.
 *
 * @param masterPassword Plaintext master password
 * @param salt 32-byte user cryptographic salt
 * @param iterations PBKDF2 iteration count (defaults to 600,000 passes)
 */
export async function deriveAuthenticationCredential(
  masterPassword: string,
  salt: Uint8Array,
  iterations: number = CRYPTO_CONSTANTS.DEFAULT_PBKDF2_ITERATIONS
): Promise<DerivedAuthCredential> {
  if (!Number.isInteger(iterations) || iterations < 1000) {
    throw new CryptographicError('PBKDF2 iterations must be an integer >= 1000');
  }

  const subtle = getSubtleCrypto();
  const baseKey = await importPasswordKey(masterPassword);
  const domainSalt = await deriveDomainSalt(salt, CRYPTO_CONSTANTS.DOMAIN_AUTHENTICATION);

  // Derive 256 bits (32 bytes) of raw auth key material
  const authBits = await subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: toBufferSource(domainSalt),
      iterations,
      hash: 'SHA-256',
    },
    baseKey,
    CRYPTO_CONSTANTS.AES_KEY_LENGTH_BITS
  );

  const authKey = new Uint8Array(authBits);

  // Compute one-way blind authentication proof hash
  const proofBuffer = await subtle.digest(
    'SHA-256',
    toBufferSource(concatBytes(utf8ToBytes(CRYPTO_CONSTANTS.DOMAIN_AUTH_HASH_PREFIX), authKey))
  );

  return {
    authKey,
    authKeyBase64: bytesToBase64(authKey),
    authProofHashHex: bytesToHex(new Uint8Array(proofBuffer)),
    salt,
    iterations,
  };
}

/**
 * Computes an ephemeral single-use challenge response: HMAC-SHA256(authProofHash, challenge).
 * Directly matches the backend server's verification logic.
 */
export async function computeChallengeResponse(authProofHash: string, challenge: string): Promise<string> {
  const subtle = getSubtleCrypto();
  const keyBuffer = utf8ToBytes(authProofHash);
  const dataBuffer = utf8ToBytes(challenge);

  const hmacKey = await subtle.importKey(
    'raw',
    toBufferSource(keyBuffer),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );

  const signature = await subtle.sign('HMAC', hmacKey, toBufferSource(dataBuffer));
  return bytesToHex(new Uint8Array(signature));
}

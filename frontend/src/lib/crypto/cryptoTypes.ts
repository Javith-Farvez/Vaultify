/**
 * Vaultify Cryptographic Type Definitions & Configurations
 * Follows NIST SP 800-132, NIST SP 800-38D, and OWASP Cryptographic Storage Guidelines.
 */

export const CRYPTO_CONSTANTS = {
  /**
   * OWASP recommended iteration count for PBKDF2-HMAC-SHA256 (600,000 passes).
   * Configurable per operation or environment.
   */
  DEFAULT_PBKDF2_ITERATIONS: 600000,
  /**
   * Fast iteration count for integration unit test suites to prevent test runner timeouts.
   */
  TEST_PBKDF2_ITERATIONS: 10000,
  /**
   * Cryptographic Salt size: 256 bits (32 bytes) of CSPRNG entropy.
   */
  SALT_BYTE_LENGTH: 32,
  /**
   * AES-GCM standard Initialization Vector length: 96 bits (12 bytes).
   * NIST SP 800-38D Section 5.2.1.1 strictly mandates 96 bits for optimal performance
   * and collision resistance.
   */
  IV_BYTE_LENGTH: 12,
  /**
   * Symmetric Key Length: 256 bits (32 bytes).
   */
  AES_KEY_LENGTH_BITS: 256,
  /**
   * AES-GCM Authentication Tag Length: 128 bits (16 bytes).
   */
  TAG_LENGTH_BITS: 128,
  TAG_BYTE_LENGTH: 16,
  /**
   * Domain separation constants to guarantee cryptographically independent keys
   * derived from the same master password.
   */
  DOMAIN_ENCRYPTION: 'vaultify-v1:client-encryption-domain',
  DOMAIN_AUTHENTICATION: 'vaultify-v1:client-authentication-domain',
  DOMAIN_AUTH_HASH_PREFIX: 'vaultify-auth-proof-v1:',
  /**
   * Envelope format version
   */
  ENVELOPE_VERSION: 1,
} as const;

export interface EncryptedVaultEnvelope {
  /** Schema format version for future-proof cryptographic agility */
  version: number;
  /** Cryptographic algorithm identifier */
  algorithm: 'AES-256-GCM';
  /** Base64-encoded 96-bit (12-byte) initialization vector */
  iv: string;
  /** Base64-encoded ciphertext */
  ciphertext: string;
  /** Base64-encoded 128-bit (16-byte) authentication tag */
  tag: string;
  /** Base64-encoded Additional Authenticated Data (AAD), if supplied */
  aad?: string;
  /** Metadata timestamp of encryption (client-side) */
  encryptedAt: string;
}

export interface DerivedAuthCredential {
  /** 256-bit raw derived authentication key bytes (kept in client memory) */
  authKey: Uint8Array;
  /** Base64-encoded auth key */
  authKeyBase64: string;
  /** Hex-encoded SHA-256 proof hash sent to server for blind authentication */
  authProofHashHex: string;
  /** Salt used in derivation */
  salt: Uint8Array;
  /** Iterations applied */
  iterations: number;
}

export interface PasswordGenerationOptions {
  length?: number;
  includeUppercase?: boolean;
  includeLowercase?: boolean;
  includeNumbers?: boolean;
  includeSymbols?: boolean;
  excludeAmbiguous?: boolean;
}

export interface BenchmarkResult {
  iterations: number;
  durationMs: number;
  timestamp: string;
}

export class CryptographicError extends Error {
  public readonly code: string;
  constructor(message: string, code = 'CRYPTO_ERROR') {
    super(message);
    this.name = 'CryptographicError';
    this.code = code;
  }
}

export class DecryptionError extends CryptographicError {
  constructor(message = 'Vault decryption failed: authentication tag mismatch or corrupted ciphertext') {
    super(message, 'DECRYPTION_FAILED');
  }
}

export class InvalidKeyError extends CryptographicError {
  constructor(message = 'Invalid cryptographic key supplied') {
    super(message, 'INVALID_KEY');
  }
}

export class InvalidEnvelopeError extends CryptographicError {
  constructor(message = 'Invalid or unsupported encrypted vault envelope') {
    super(message, 'INVALID_ENVELOPE');
  }
}


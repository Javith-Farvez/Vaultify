import {
  CRYPTO_CONSTANTS,
  CryptographicError,
  EncryptedVaultEnvelope,
  InvalidKeyError,
} from './cryptoTypes';
import { generateIV } from './random';
import { utf8ToBytes, bytesToBase64, toBufferSource } from './encoding';

export interface EncryptOptions {
  /**
   * Optional Additional Authenticated Data (AAD) bound to the ciphertext.
   * If provided, the exact same AAD must be provided during decryption, or authentication fails.
   */
  aad?: string | Uint8Array;
  /**
   * Explicit IV override strictly for deterministic test vectors.
   * IN PRODUCTION: Always omitted so a fresh 96-bit CSPRNG IV is generated.
   */
  explicitIV?: Uint8Array;
}

/**
 * Validates that the provided CryptoKey is an active AES-GCM 256-bit key.
 */
function validateEncryptionKey(key: CryptoKey): void {
  if (!key || typeof key !== 'object') {
    throw new InvalidKeyError('Key must be a valid CryptoKey object');
  }
  if (key.type !== 'secret') {
    throw new InvalidKeyError(`Expected secret key, received ${key.type}`);
  }
  if (key.algorithm.name !== 'AES-GCM') {
    throw new InvalidKeyError(`Expected AES-GCM algorithm, received ${key.algorithm.name}`);
  }
  if (!key.usages.includes('encrypt')) {
    throw new InvalidKeyError('CryptoKey does not permit "encrypt" usage');
  }
}

/**
 * Encrypts arbitrary vault payload data (object, string, array) using AES-256-GCM.
 *
 * Security Invariants:
 * 1. Generates a fresh, cryptographically unique 96-bit (12 bytes) IV for every encryption call.
 * 2. Authenticated encryption (AEAD) with full 128-bit authentication tag.
 * 3. Supports Additional Authenticated Data (AAD) for contextual cryptographic binding.
 * 4. Outputs a versioned, Base64-encoded structured envelope.
 *
 * @param payload Plaintext JavaScript data to encrypt (will be JSON-serialized)
 * @param key AES-GCM 256-bit CryptoKey
 * @param options Optional AAD or test parameters
 * @returns EncryptedVaultEnvelope containing version, IV, ciphertext, tag, and metadata
 */
export async function encryptVault(
  payload: unknown,
  key: CryptoKey,
  options: EncryptOptions = {}
): Promise<EncryptedVaultEnvelope> {
  validateEncryptionKey(key);

  if (payload === undefined) {
    throw new CryptographicError('Payload cannot be undefined');
  }

  // 1. Serialize payload to JSON UTF-8 bytes
  const serialized = JSON.stringify(payload);
  const plaintextBytes = utf8ToBytes(serialized);

  // 2. Generate unique 96-bit (12 bytes) IV (or use explicitIV for test vectors only)
  const iv = options.explicitIV || generateIV();
  if (iv.byteLength !== CRYPTO_CONSTANTS.IV_BYTE_LENGTH) {
    throw new CryptographicError(`IV must be exactly ${CRYPTO_CONSTANTS.IV_BYTE_LENGTH} bytes (96 bits)`);
  }

  // 3. Prepare Additional Authenticated Data (AAD) if provided
  let aadBytes: Uint8Array | undefined;
  if (options.aad !== undefined) {
    aadBytes = typeof options.aad === 'string' ? utf8ToBytes(options.aad) : options.aad;
  }

  // 4. Perform AES-256-GCM encryption
  const subtle = globalThis.crypto.subtle;
  let cipherBuffer: ArrayBuffer;
  try {
    cipherBuffer = await subtle.encrypt(
      {
        name: 'AES-GCM',
        iv: toBufferSource(iv),
        ...(aadBytes ? { additionalData: toBufferSource(aadBytes) } : {}),
        tagLength: CRYPTO_CONSTANTS.TAG_LENGTH_BITS,
      },
      key,
      toBufferSource(plaintextBytes)
    );
  } catch (error) {
    throw new CryptographicError(`Encryption operation failed: ${(error as Error).message}`);
  }

  // 5. Web Crypto appends the 16-byte authentication tag to the end of the ciphertext
  const cipherWithTag = new Uint8Array(cipherBuffer);
  const tagLength = CRYPTO_CONSTANTS.TAG_BYTE_LENGTH;
  const ciphertextLength = cipherWithTag.length - tagLength;

  if (ciphertextLength < 0) {
    throw new CryptographicError('Ciphertext buffer smaller than authentication tag');
  }

  const ciphertextBytes = cipherWithTag.slice(0, ciphertextLength);
  const tagBytes = cipherWithTag.slice(ciphertextLength);

  return {
    version: CRYPTO_CONSTANTS.ENVELOPE_VERSION,
    algorithm: 'AES-256-GCM',
    iv: bytesToBase64(iv),
    ciphertext: bytesToBase64(ciphertextBytes),
    tag: bytesToBase64(tagBytes),
    ...(aadBytes ? { aad: bytesToBase64(aadBytes) } : {}),
    encryptedAt: new Date().toISOString(),
  };
}

import {
  CRYPTO_CONSTANTS,
  CryptographicError,
  DecryptionError,
  EncryptedVaultEnvelope,
  InvalidEnvelopeError,
  InvalidKeyError,
} from './cryptoTypes';
import { base64ToBytes, bytesToUtf8, concatBytes, utf8ToBytes, toBufferSource } from './encoding';

export interface DecryptOptions {
  /**
   * Expected Additional Authenticated Data (AAD) that must match the envelope AAD.
   */
  expectedAad?: string | Uint8Array;
}

/**
 * Validates that the provided CryptoKey is authorized for AES-GCM decryption.
 */
function validateDecryptionKey(key: CryptoKey): void {
  if (!key || typeof key !== 'object') {
    throw new InvalidKeyError('Key must be a valid CryptoKey object');
  }
  if (key.type !== 'secret') {
    throw new InvalidKeyError(`Expected secret key, received ${key.type}`);
  }
  if (key.algorithm.name !== 'AES-GCM') {
    throw new InvalidKeyError(`Expected AES-GCM algorithm, received ${key.algorithm.name}`);
  }
  if (!key.usages.includes('decrypt')) {
    throw new InvalidKeyError('CryptoKey does not permit "decrypt" usage');
  }
}

/**
 * Validates the structure and cryptographic parameters of the encrypted vault envelope.
 */
function validateEnvelope(envelope: EncryptedVaultEnvelope): void {
  if (!envelope || typeof envelope !== 'object') {
    throw new InvalidEnvelopeError('Envelope must be a non-null object');
  }
  if (envelope.version !== CRYPTO_CONSTANTS.ENVELOPE_VERSION) {
    throw new InvalidEnvelopeError(`Unsupported envelope version: ${envelope.version}`);
  }
  if (envelope.algorithm !== 'AES-256-GCM') {
    throw new InvalidEnvelopeError(`Unsupported algorithm: ${envelope.algorithm}`);
  }
  if (!envelope.iv || typeof envelope.iv !== 'string') {
    throw new InvalidEnvelopeError('Envelope missing valid Base64 IV');
  }
  if (typeof envelope.ciphertext !== 'string') {
    throw new InvalidEnvelopeError('Envelope missing valid Base64 ciphertext');
  }
  if (!envelope.tag || typeof envelope.tag !== 'string') {
    throw new InvalidEnvelopeError('Envelope missing valid Base64 authentication tag');
  }
}

/**
 * Decrypts a versioned AES-256-GCM encrypted vault envelope.
 *
 * Security Invariants:
 * 1. Strictly verifies 128-bit authentication tag before returning any plaintext.
 * 2. Validates 96-bit IV and AAD parameters.
 * 3. Any modification to ciphertext, tag, IV, or AAD causes immediate failure.
 * 4. Safe error handling: Does not leak plaintext fragments or padding oracle information.
 *
 * @param envelope The encrypted vault envelope to decrypt
 * @param key AES-GCM 256-bit CryptoKey
 * @param options Decryption options (e.g. expected AAD)
 * @returns Decrypted and parsed JavaScript object of type T
 */
export async function decryptVault<T = unknown>(
  envelope: EncryptedVaultEnvelope,
  key: CryptoKey,
  options: DecryptOptions = {}
): Promise<T> {
  validateDecryptionKey(key);
  validateEnvelope(envelope);

  // 1. Decode Base64 cryptographic primitives
  let iv: Uint8Array;
  let ciphertext: Uint8Array;
  let tag: Uint8Array;

  try {
    iv = base64ToBytes(envelope.iv);
    ciphertext = base64ToBytes(envelope.ciphertext);
    tag = base64ToBytes(envelope.tag);
  } catch (error) {
    throw new InvalidEnvelopeError(`Base64 decoding failed: ${(error as Error).message}`);
  }

  // 2. Validate cryptographic primitive sizes
  if (iv.byteLength !== CRYPTO_CONSTANTS.IV_BYTE_LENGTH) {
    throw new InvalidEnvelopeError(
      `Invalid IV length: expected ${CRYPTO_CONSTANTS.IV_BYTE_LENGTH} bytes, got ${iv.byteLength}`
    );
  }
  if (tag.byteLength !== CRYPTO_CONSTANTS.TAG_BYTE_LENGTH) {
    throw new InvalidEnvelopeError(
      `Invalid authentication tag length: expected ${CRYPTO_CONSTANTS.TAG_BYTE_LENGTH} bytes, got ${tag.byteLength}`
    );
  }

  // 3. Resolve Additional Authenticated Data (AAD)
  let aadBytes: Uint8Array | undefined;
  if (envelope.aad !== undefined) {
    try {
      aadBytes = base64ToBytes(envelope.aad);
    } catch {
      throw new InvalidEnvelopeError('Failed to decode envelope AAD Base64');
    }
  }

  if (options.expectedAad !== undefined) {
    const expectedBytes =
      typeof options.expectedAad === 'string'
        ? utf8ToBytes(options.expectedAad)
        : options.expectedAad;

    if (!aadBytes || !timingSafeEqual(aadBytes, expectedBytes)) {
      throw new DecryptionError('Additional Authenticated Data (AAD) mismatch');
    }
  }

  // 4. Reconstruct Web Crypto cipher buffer: [ciphertext + 16-byte tag]
  const fullCipherBuffer = concatBytes(ciphertext, tag);

  // 5. Decrypt using Web Crypto API
  const subtle = globalThis.crypto.subtle;
  let decryptedBuffer: ArrayBuffer;
  try {
    decryptedBuffer = await subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: toBufferSource(iv),
        ...(aadBytes ? { additionalData: toBufferSource(aadBytes) } : {}),
        tagLength: CRYPTO_CONSTANTS.TAG_LENGTH_BITS,
      },
      key,
      toBufferSource(fullCipherBuffer)
    );
  } catch (err) {
    // Web Crypto throws DOMException / OperationError on authentication tag mismatch or corrupted data
    throw new DecryptionError(
      'Decryption authentication failed: key mismatch, altered ciphertext, or invalid tag'
    );
  }

  // 6. Decode UTF-8 string and deserialize JSON
  let jsonString: string;
  try {
    jsonString = bytesToUtf8(new Uint8Array(decryptedBuffer));
  } catch (error) {
    throw new CryptographicError('Decrypted payload is not valid UTF-8 string');
  }

  try {
    return JSON.parse(jsonString) as T;
  } catch (error) {
    throw new CryptographicError('Decrypted payload is not valid JSON');
  }
}

/**
 * Constant-time comparison helper for AAD equality check
 */
function timingSafeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

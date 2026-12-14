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

const BASE64_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function getNativeVaultifyCrypto(): {
  derivePbkdf2Sha256?: (
    passwordB64: string,
    saltB64: string,
    iterations: number,
    keyLengthBytes: number
  ) => Promise<string>;
} | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const rn = require('react-native');
    const mod = rn?.NativeModules?.VaultifyCrypto;
    if (mod && typeof mod.derivePbkdf2Sha256 === 'function') {
      return mod;
    }
  } catch {
    // Not in React Native runtime (e.g. Node/Vitest or Web)
  }
  return null;
}

/**
 * Retrieves cryptographically secure random bytes.
 * Uses runtime CSPRNG (Web Crypto or Expo Crypto native module).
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
    if (expoCrypto?.getRandomBytes) {
      const random = expoCrypto.getRandomBytes(length);
      if (random instanceof Uint8Array && random.byteLength === length) {
        return random;
      }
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
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i];
    const hasB1 = i + 1 < bytes.length;
    const hasB2 = i + 2 < bytes.length;
    const b1 = hasB1 ? bytes[i + 1] : 0;
    const b2 = hasB2 ? bytes[i + 2] : 0;
    const triplet = (b0 << 16) | (b1 << 8) | b2;
    out += BASE64_ALPHABET[(triplet >>> 18) & 0x3f];
    out += BASE64_ALPHABET[(triplet >>> 12) & 0x3f];
    out += hasB1 ? BASE64_ALPHABET[(triplet >>> 6) & 0x3f] : '=';
    out += hasB2 ? BASE64_ALPHABET[triplet & 0x3f] : '=';
  }
  return out;
}

export function base64ToBytes(b64: string): Uint8Array {
  const clean = b64.trim().replace(/\s+/g, '');
  if (typeof Buffer !== 'undefined') {
    return new Uint8Array(Buffer.from(clean, 'base64'));
  }
  if (clean.length % 4 !== 0) {
    throw new Error('Invalid Base64 string length');
  }
  let padding = 0;
  if (clean.endsWith('==')) padding = 2;
  else if (clean.endsWith('=')) padding = 1;
  const outLen = (clean.length / 4) * 3 - padding;
  const out = new Uint8Array(outLen);
  let outIdx = 0;

  for (let i = 0; i < clean.length; i += 4) {
    const c0 = BASE64_ALPHABET.indexOf(clean[i]);
    const c1 = BASE64_ALPHABET.indexOf(clean[i + 1]);
    const c2 = clean[i + 2] === '=' ? 0 : BASE64_ALPHABET.indexOf(clean[i + 2]);
    const c3 = clean[i + 3] === '=' ? 0 : BASE64_ALPHABET.indexOf(clean[i + 3]);
    if (c0 < 0 || c1 < 0 || c2 < 0 || c3 < 0) {
      throw new Error('Invalid Base64 character');
    }
    const triplet = (c0 << 18) | (c1 << 12) | (c2 << 6) | c3;
    if (outIdx < outLen) out[outIdx++] = (triplet >>> 16) & 0xff;
    if (outIdx < outLen) out[outIdx++] = (triplet >>> 8) & 0xff;
    if (outIdx < outLen) out[outIdx++] = triplet & 0xff;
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

const yieldMacrotask = (): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, 0);
  });

/**
 * Macrotask-yielding RFC 2898 PBKDF2-HMAC-SHA256 pure-JS implementation.
 * Unlike @noble/hashes's microtask-only asyncLoop, yielding via setTimeout(0)
 * returns control to React Native UI animations, touch events, and state updates.
 */
export async function derivePbkdf2Sha256ChunkedJs(
  passwordBytes: Uint8Array,
  salt: Uint8Array,
  iterations: number,
  dkLen: number = CRYPTO_CONSTANTS.AES_KEY_LENGTH_BYTES,
  yieldBudgetMs = 12
): Promise<Uint8Array> {
  const dk = new Uint8Array(dkLen);
  const prf = hmac.create(sha256, passwordBytes);
  const prfSalt = prf._cloneInto().update(salt);
  let prfW: ReturnType<typeof hmac.create> | undefined;
  const blockCounter = new Uint8Array(4);
  const blockView = new DataView(blockCounter.buffer);
  const u = new Uint8Array(prf.outputLen);

  try {
    let sliceStart = Date.now();
    for (let ti = 1, pos = 0; pos < dkLen; ti++, pos += prf.outputLen) {
      const Ti = dk.subarray(pos, pos + prf.outputLen);
      blockView.setInt32(0, ti, false);
      prfW = prfSalt._cloneInto(prfW);
      prfW.update(blockCounter).digestInto(u);
      Ti.set(u.subarray(0, Ti.length));

      for (let ui = 1; ui < iterations; ui++) {
        prf._cloneInto(prfW).update(u).digestInto(u);
        for (let i = 0; i < Ti.length; i++) {
          Ti[i] ^= u[i];
        }
        if ((ui & 1023) === 0 && Date.now() - sliceStart >= yieldBudgetMs) {
          await yieldMacrotask();
          sliceStart = Date.now();
        }
      }
    }
    return dk;
  } finally {
    prf.destroy();
    prfSalt.destroy();
    if (prfW) prfW.destroy();
    scrubBytes(u);
    scrubBytes(blockCounter);
  }
}

export type Pbkdf2Engine = 'native' | 'webcrypto' | 'js';

let lastPbkdf2EngineUsed: Pbkdf2Engine | null = null;

export function getActivePbkdf2Engine(): Pbkdf2Engine {
  const nativeCrypto = getNativeVaultifyCrypto();
  if (nativeCrypto?.derivePbkdf2Sha256) {
    return 'native';
  }
  const subtle = typeof globalThis !== 'undefined' ? globalThis.crypto?.subtle : undefined;
  if (subtle && typeof subtle.importKey === 'function' && typeof subtle.deriveBits === 'function') {
    return 'webcrypto';
  }
  return 'js';
}

export function getLastPbkdf2EngineUsed(): Pbkdf2Engine | null {
  return lastPbkdf2EngineUsed;
}

async function derivePbkdf2Sha256(
  passwordBytes: Uint8Array,
  salt: Uint8Array,
  iterations: number,
  dkLen: number = CRYPTO_CONSTANTS.AES_KEY_LENGTH_BYTES
): Promise<Uint8Array> {
  const nativeCrypto = getNativeVaultifyCrypto();
  if (nativeCrypto?.derivePbkdf2Sha256) {
    lastPbkdf2EngineUsed = 'native';
    const pwB64 = bytesToBase64(passwordBytes);
    const saltB64 = bytesToBase64(salt);
    const derivedB64 = await nativeCrypto.derivePbkdf2Sha256(pwB64, saltB64, iterations, dkLen);
    return base64ToBytes(derivedB64);
  }

  const subtle = typeof globalThis !== 'undefined' ? globalThis.crypto?.subtle : undefined;
  if (subtle && typeof subtle.importKey === 'function' && typeof subtle.deriveBits === 'function') {
    lastPbkdf2EngineUsed = 'webcrypto';
    const pwCopy = new Uint8Array(passwordBytes);
    const saltCopy = new Uint8Array(salt);
    try {
      const baseKey = await subtle.importKey('raw', pwCopy, 'PBKDF2', false, ['deriveBits']);
      const bits = await subtle.deriveBits(
        { name: 'PBKDF2', salt: saltCopy, iterations, hash: 'SHA-256' },
        baseKey,
        dkLen * 8
      );
      return new Uint8Array(bits);
    } finally {
      scrubBytes(pwCopy);
      scrubBytes(saltCopy);
    }
  }

  lastPbkdf2EngineUsed = 'js';
  return derivePbkdf2Sha256ChunkedJs(passwordBytes, salt, iterations, dkLen);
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
  const passwordBytes = utf8ToBytes(masterPassword);
  try {
    return await derivePbkdf2Sha256(
      passwordBytes,
      domainSalt,
      iterations,
      CRYPTO_CONSTANTS.AES_KEY_LENGTH_BYTES
    );
  } finally {
    scrubBytes(passwordBytes);
    scrubBytes(domainSalt);
  }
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
  if (!Number.isInteger(iterations) || iterations < 1000) {
    throw new Error('PBKDF2 iterations must be >= 1000');
  }
  const domainSalt = deriveDomainSalt(salt, CRYPTO_CONSTANTS.DOMAIN_AUTHENTICATION);
  const passwordBytes = utf8ToBytes(masterPassword);
  let authKey: Uint8Array | null = null;
  try {
    authKey = await derivePbkdf2Sha256(
      passwordBytes,
      domainSalt,
      iterations,
      CRYPTO_CONSTANTS.AES_KEY_LENGTH_BYTES
    );
    const proof = sha256(
      concatBytes(utf8ToBytes(CRYPTO_CONSTANTS.DOMAIN_AUTH_HASH_PREFIX), authKey)
    );
    return { authProofHashHex: bytesToHex(proof) };
  } finally {
    scrubBytes(passwordBytes);
    scrubBytes(domainSalt);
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


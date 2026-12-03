import { CryptographicError, EncryptedVaultEnvelope } from './cryptoTypes';
import { encryptVault } from './encrypt';
import { decryptVault } from './decrypt';
import { generateIV, generateRandomBytes } from './random';
import {
  base64ToBytes,
  bytesToBase64,
  bytesToHex,
  bytesToUtf8,
  toBufferSource,
  utf8ToBytes,
} from './encoding';

export type EciesDomain = 'share' | 'emergency';

export interface SharingKeyBundle {
  publicKeySpkiBase64: string;
  encryptedPrivateKey: string;
  keyFingerprint: string;
  privateKey: CryptoKey;
}

export interface EciesEncryptedPayload {
  ephemeralPublicKey: string; // SPKI Base64
  hkdfSalt: string; // 16-byte random salt Base64
  iv: string; // 12-byte AES-GCM IV Base64
  ciphertext: string; // AES-256-GCM ciphertext+tag Base64
  contextNonce: string; // Bound in AAD
}

function getSubtle(): SubtleCrypto {
  if (typeof globalThis !== 'undefined' && globalThis.crypto?.subtle) {
    return globalThis.crypto.subtle;
  }
  throw new CryptographicError('Web Crypto API unavailable for asymmetric key operations');
}

function privateKeyAad(userId: string): string {
  return `vaultify-ecdh-private-v1:${userId}`;
}

function eciesAad(domain: EciesDomain, contextNonce: string, recipientId: string): Uint8Array {
  return utf8ToBytes(`${domain}:${contextNonce}:${recipientId}`);
}

/**
 * Computes a deterministic SHA-256 hex fingerprint of a recipient's ECDH P-256 SPKI public key.
 */
export async function computeKeyFingerprint(publicKeySpkiBase64: string): Promise<string> {
  const spkiBytes = base64ToBytes(publicKeySpkiBase64);
  const digest = await getSubtle().digest('SHA-256', toBufferSource(spkiBytes));
  return bytesToHex(new Uint8Array(digest));
}

/**
 * Generates an ECDH P-256 keypair for recipient-specific key wrapping (zero-knowledge sharing
 * and emergency access), encrypts the PKCS#8 private key client-side with the user's MEK,
 * and returns a non-extractable runtime private CryptoKey for immediate session use.
 */
export async function generateSharingKeyBundle(
  mek: CryptoKey,
  userId: string
): Promise<SharingKeyBundle> {
  if (!userId) {
    throw new CryptographicError('userId is required to bind sharing private key');
  }

  const subtle = getSubtle();
  const keyPair = await subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveBits']
  );

  const spkiBuffer = await subtle.exportKey('spki', keyPair.publicKey);
  const spkiBytes = new Uint8Array(spkiBuffer);
  const publicKeySpkiBase64 = bytesToBase64(spkiBytes);
  const keyFingerprint = await computeKeyFingerprint(publicKeySpkiBase64);

  const pkcs8Buffer = await subtle.exportKey('pkcs8', keyPair.privateKey);
  const pkcs8Bytes = new Uint8Array(pkcs8Buffer);

  try {
    const encryptedEnvelope = await encryptVault(
      bytesToBase64(pkcs8Bytes),
      mek,
      { aad: privateKeyAad(userId) }
    );

    const runtimePrivateKey = await subtle.importKey(
      'pkcs8',
      toBufferSource(pkcs8Bytes),
      { name: 'ECDH', namedCurve: 'P-256' },
      false, // Strictly non-extractable in runtime memory
      ['deriveBits']
    );

    return {
      publicKeySpkiBase64,
      encryptedPrivateKey: JSON.stringify(encryptedEnvelope),
      keyFingerprint,
      privateKey: runtimePrivateKey,
    };
  } finally {
    pkcs8Bytes.fill(0);
  }
}

/**
 * Decrypts and imports the user's non-extractable ECDH P-256 private key using their MEK.
 */
export async function unlockSharingPrivateKey(
  encryptedPrivateKeyJson: string,
  mek: CryptoKey,
  userId: string
): Promise<CryptoKey> {
  let envelope: EncryptedVaultEnvelope;
  try {
    envelope = JSON.parse(encryptedPrivateKeyJson);
  } catch {
    throw new CryptographicError('Malformed encrypted sharing private key envelope');
  }

  const pkcs8Base64 = await decryptVault<string>(envelope, mek, {
    expectedAad: privateKeyAad(userId),
  });

  const pkcs8Bytes = base64ToBytes(pkcs8Base64);
  try {
    return await getSubtle().importKey(
      'pkcs8',
      toBufferSource(pkcs8Bytes),
      { name: 'ECDH', namedCurve: 'P-256' },
      false,
      ['deriveBits']
    );
  } finally {
    pkcs8Bytes.fill(0);
  }
}

async function deriveEciesAesKey(
  privateKey: CryptoKey,
  peerPublicKey: CryptoKey,
  hkdfSalt: Uint8Array,
  domain: EciesDomain,
  recipientId: string,
  usages: KeyUsage[]
): Promise<CryptoKey> {
  const subtle = getSubtle();
  const sharedBuffer = await subtle.deriveBits(
    { name: 'ECDH', public: peerPublicKey },
    privateKey,
    256
  );
  const sharedBytes = new Uint8Array(sharedBuffer);

  try {
    const hkdfKey = await subtle.importKey(
      'raw',
      toBufferSource(sharedBytes),
      'HKDF',
      false,
      ['deriveKey']
    );

    return await subtle.deriveKey(
      {
        name: 'HKDF',
        hash: 'SHA-256',
        salt: toBufferSource(hkdfSalt),
        info: toBufferSource(utf8ToBytes(`vaultify-ecies-v1:${domain}:${recipientId}`)),
      },
      hkdfKey,
      { name: 'AES-GCM', length: 256 },
      false,
      usages
    );
  } finally {
    sharedBytes.fill(0);
  }
}

/**
 * Encrypts an arbitrary secret payload exclusively for a target recipient using
 * Ephemeral ECDH P-256 + HKDF-SHA-256 + AES-256-GCM (NIST SP 800-56A / RFC 5869 / SP 800-38D).
 */
export async function encryptForRecipient<T>(
  payload: T,
  recipientPublicKeySpkiBase64: string,
  recipientId: string,
  domain: EciesDomain,
  explicitContextNonce?: string
): Promise<EciesEncryptedPayload> {
  if (!recipientPublicKeySpkiBase64 || !recipientId) {
    throw new CryptographicError('Recipient public key and ID are required');
  }

  const subtle = getSubtle();
  const recipientPubBytes = base64ToBytes(recipientPublicKeySpkiBase64);
  const recipientPublicKey = await subtle.importKey(
    'spki',
    toBufferSource(recipientPubBytes),
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    []
  );

  // Ephemeral sender keypair ensures fresh key agreement on every share/grant
  const ephemeralPair = await subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveBits']
  );

  const ephemeralSpkiBuffer = await subtle.exportKey('spki', ephemeralPair.publicKey);
  const ephemeralPublicKey = bytesToBase64(new Uint8Array(ephemeralSpkiBuffer));

  const hkdfSalt = generateRandomBytes(16);
  const iv = generateIV(12);
  const contextNonce = explicitContextNonce || bytesToHex(generateRandomBytes(16));

  const aesKey = await deriveEciesAesKey(
    ephemeralPair.privateKey,
    recipientPublicKey,
    hkdfSalt,
    domain,
    recipientId,
    ['encrypt']
  );

  const plaintextBytes = utf8ToBytes(JSON.stringify(payload));
  try {
    const aad = eciesAad(domain, contextNonce, recipientId);
    const cipherBuffer = await subtle.encrypt(
      {
        name: 'AES-GCM',
        iv: toBufferSource(iv),
        tagLength: 128,
        additionalData: toBufferSource(aad),
      },
      aesKey,
      toBufferSource(plaintextBytes)
    );

    return {
      ephemeralPublicKey,
      hkdfSalt: bytesToBase64(hkdfSalt),
      iv: bytesToBase64(iv),
      ciphertext: bytesToBase64(new Uint8Array(cipherBuffer)),
      contextNonce,
    };
  } finally {
    plaintextBytes.fill(0);
  }
}

/**
 * Decrypts an ECIES-protected payload using the recipient's in-memory ECDH private key.
 * Rejects tampered ciphertext, wrong recipient key, or mismatched domain/nonce AAD.
 */
export async function decryptFromSender<T>(
  envelope: EciesEncryptedPayload,
  recipientPrivateKey: CryptoKey,
  recipientId: string,
  domain: EciesDomain
): Promise<T> {
  if (
    !envelope?.ephemeralPublicKey ||
    !envelope?.hkdfSalt ||
    !envelope?.iv ||
    !envelope?.ciphertext ||
    !envelope?.contextNonce
  ) {
    throw new CryptographicError('Malformed encrypted recipient payload');
  }

  const subtle = getSubtle();
  const ephemPubBytes = base64ToBytes(envelope.ephemeralPublicKey);
  const ephemPublicKey = await subtle.importKey(
    'spki',
    toBufferSource(ephemPubBytes),
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    []
  );

  const hkdfSalt = base64ToBytes(envelope.hkdfSalt);
  const iv = base64ToBytes(envelope.iv);
  const cipherBytes = base64ToBytes(envelope.ciphertext);

  const aesKey = await deriveEciesAesKey(
    recipientPrivateKey,
    ephemPublicKey,
    hkdfSalt,
    domain,
    recipientId,
    ['decrypt']
  );

  try {
    const aad = eciesAad(domain, envelope.contextNonce, recipientId);
    const plainBuffer = await subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: toBufferSource(iv),
        tagLength: 128,
        additionalData: toBufferSource(aad),
      },
      aesKey,
      toBufferSource(cipherBytes)
    );
    const plainBytes = new Uint8Array(plainBuffer);
    try {
      return JSON.parse(bytesToUtf8(plainBytes)) as T;
    } finally {
      plainBytes.fill(0);
    }
  } catch (err: any) {
    if (err instanceof CryptographicError) throw err;
    throw new CryptographicError(
      'Decryption failed: wrong recipient key or tampered payload',
      'DECRYPTION_FAILED'
    );
  }
}


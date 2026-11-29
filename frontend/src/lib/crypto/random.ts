import { CRYPTO_CONSTANTS, PasswordGenerationOptions, CryptographicError } from './cryptoTypes';

/**
 * Validates availability of the Cryptographically Secure Pseudo-Random Number Generator (CSPRNG).
 * Never falls back to Math.random().
 */
function getCSPRNG(): Crypto {
  if (typeof globalThis !== 'undefined' && globalThis.crypto && typeof globalThis.crypto.getRandomValues === 'function') {
    return globalThis.crypto;
  }
  throw new CryptographicError('CSPRNG unavailable: crypto.getRandomValues is not supported in this runtime');
}

/**
 * Generates an array of cryptographically secure random bytes using CSPRNG.
 *
 * @param byteLength Number of random bytes to generate (1 to 65536)
 * @returns Uint8Array populated with CSPRNG entropy
 */
export function generateRandomBytes(byteLength: number): Uint8Array {
  if (!Number.isInteger(byteLength) || byteLength <= 0 || byteLength > 65536) {
    throw new CryptographicError('Invalid byteLength requested: must be an integer between 1 and 65536');
  }
  const buffer = new Uint8Array(byteLength);
  getCSPRNG().getRandomValues(buffer);
  return buffer;
}

/**
 * Generates a 256-bit (32 bytes) cryptographically secure salt for PBKDF2 key derivation.
 */
export function generateSalt(byteLength: number = CRYPTO_CONSTANTS.SALT_BYTE_LENGTH): Uint8Array {
  return generateRandomBytes(byteLength);
}

/**
 * Generates a 96-bit (12 bytes) Initialization Vector (IV) for AES-GCM.
 * Mandated by NIST SP 800-38D. Must NEVER be reused under the same key.
 */
export function generateIV(byteLength: number = CRYPTO_CONSTANTS.IV_BYTE_LENGTH): Uint8Array {
  return generateRandomBytes(byteLength);
}

/**
 * Selects an unbiased random integer in the range [0, maxExclusive) using rejection sampling.
 * Eliminates modulo bias entirely by discarding bytes that fall beyond the largest multiple of maxExclusive.
 */
export function getUnbiasedRandomInt(maxExclusive: number): number {
  if (maxExclusive <= 0 || maxExclusive > 256) {
    throw new CryptographicError('maxExclusive must be between 1 and 256');
  }
  if (maxExclusive === 1) return 0;

  // The largest multiple of maxExclusive <= 256
  const limit = 256 - (256 % maxExclusive);
  const randomBuffer = new Uint8Array(1);
  const csprng = getCSPRNG();

  while (true) {
    csprng.getRandomValues(randomBuffer);
    const value = randomBuffer[0];
    if (value < limit) {
      return value % maxExclusive;
    }
    // Rejection: value falls in biased remainder range, draw next random byte
  }
}

const CHAR_SETS = {
  uppercase: 'ABCDEFGHJKLMNPQRSTUVWXYZ', // Ambiguous excluded option handled below
  uppercaseAll: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
  lowercase: 'abcdefghijkmnopqrstuvwxyz',
  lowercaseAll: 'abcdefghijklmnopqrstuvwxyz',
  numbers: '23456789',
  numbersAll: '0123456789',
  symbols: '!@#$%^&*()_+-=[]{}|;:,.<>?',
  symbolsSafe: '!@#$%^&*-_+=?',
};

/**
 * Generates a high-entropy, unbiased random password using CSPRNG.
 * Ensures strict uniform distribution via rejection sampling and guarantees
 * inclusion of at least one character from each selected character class.
 */
export function generateSecurePassword(options: PasswordGenerationOptions = {}): string {
  const {
    length = 20,
    includeUppercase = true,
    includeLowercase = true,
    includeNumbers = true,
    includeSymbols = true,
    excludeAmbiguous = false,
  } = options;

  if (length < 8 || length > 256) {
    throw new CryptographicError('Password length must be between 8 and 256 characters');
  }

  const pools: string[] = [];
  if (includeUppercase) {
    pools.push(excludeAmbiguous ? CHAR_SETS.uppercase : CHAR_SETS.uppercaseAll);
  }
  if (includeLowercase) {
    pools.push(excludeAmbiguous ? CHAR_SETS.lowercase : CHAR_SETS.lowercaseAll);
  }
  if (includeNumbers) {
    pools.push(excludeAmbiguous ? CHAR_SETS.numbers : CHAR_SETS.numbersAll);
  }
  if (includeSymbols) {
    pools.push(excludeAmbiguous ? CHAR_SETS.symbolsSafe : CHAR_SETS.symbols);
  }

  if (pools.length === 0) {
    throw new CryptographicError('At least one character class must be selected for password generation');
  }

  const fullPool = pools.join('');
  const passwordChars: string[] = [];

  // Guarantee at least one character from each selected character class
  for (const pool of pools) {
    const idx = getUnbiasedRandomInt(pool.length);
    passwordChars.push(pool[idx]);
  }

  // Fill the remaining length with unbiased draws from the combined pool
  while (passwordChars.length < length) {
    const idx = getUnbiasedRandomInt(fullPool.length);
    passwordChars.push(fullPool[idx]);
  }

  // Cryptographically unbiased Fisher-Yates shuffle of the password characters
  for (let i = passwordChars.length - 1; i > 0; i--) {
    const j = getUnbiasedRandomInt(i + 1);
    const temp = passwordChars[i];
    passwordChars[i] = passwordChars[j];
    passwordChars[j] = temp;
  }

  return passwordChars.join('');
}


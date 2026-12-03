import { CRYPTO_CONSTANTS, CryptographicError, BenchmarkResult } from './cryptoTypes';
import { deriveEncryptionKey } from './deriveKey';
import { generateSalt } from './random';

/**
 * Ephemeral In-Memory Key Session
 *
 * Security Invariants:
 * 1. ZERO persistence: Keys are never written to localStorage, sessionStorage, IndexedDB, or cookies.
 * 2. Non-extractable: The underlying CryptoKey cannot be exported or inspected in plaintext.
 * 3. Lockout timer: Inactive sessions automatically wipe the active key reference from memory.
 * 4. Explicit wiping: Memory can be explicitly flushed on sign-out or manual vault lock.
 */
class EphemeralKeyManager {
  private activeKey: CryptoKey | null = null;
  private sharingPrivateKey: CryptoKey | null = null;
  private autoLockTimeoutId: any = null;
  private autoLockMinutes = 15;
  private onLockListeners: Set<() => void> = new Set();

  /**
   * Sets the active encryption key in volatile memory and arms the auto-lock timer.
   */
  public setKey(key: CryptoKey, autoLockMinutes = 15): void {
    if (!key || key.type !== 'secret') {
      throw new CryptographicError('Invalid CryptoKey provided to key manager');
    }
    this.activeKey = key;
    this.autoLockMinutes = autoLockMinutes;
    this.resetAutoLockTimer();
  }

  /**
   * Retrieves the active in-memory encryption key.
   * Throws if the vault is locked or key was purged.
   */
  public getKey(): CryptoKey {
    if (!this.activeKey) {
      throw new CryptographicError('Vault is locked: no encryption key in memory', 'VAULT_LOCKED');
    }
    this.resetAutoLockTimer();
    return this.activeKey;
  }

  /**
   * Checks whether an encryption key is currently resident in memory.
   */
  public isUnlocked(): boolean {
    return this.activeKey !== null;
  }

  /**
   * Stores the decrypted non-extractable ECDH P-256 private key in volatile memory.
   */
  public setSharingPrivateKey(key: CryptoKey): void {
    if (!key || key.type !== 'private') {
      throw new CryptographicError('Invalid ECDH private CryptoKey');
    }
    this.sharingPrivateKey = key;
  }

  /**
   * Returns the decrypted ECDH P-256 private key if unlocked and initialized.
   */
  public getSharingPrivateKey(): CryptoKey | null {
    if (!this.activeKey) return null;
    return this.sharingPrivateKey;
  }

  /**
   * Securely purges all cryptographic key references from volatile memory.
   */
  public lockVault(): void {
    this.activeKey = null;
    this.sharingPrivateKey = null;
    if (this.autoLockTimeoutId) {
      clearTimeout(this.autoLockTimeoutId);
      this.autoLockTimeoutId = null;
    }
    this.notifyLockListeners();
  }

  /**
   * Subscribes to vault lock events (e.g. for UI transitions).
   */
  public onLock(listener: () => void): () => void {
    this.onLockListeners.add(listener);
    return () => this.onLockListeners.delete(listener);
  }

  private notifyLockListeners(): void {
    for (const listener of this.onLockListeners) {
      try {
        listener();
      } catch (err) {
        console.error('Error in onLock listener:', err);
      }
    }
  }

  /**
   * Updates the inactivity auto-lock timeout and resets the timer if unlocked.
   */
  public setAutoLockMinutes(minutes: number): void {
    this.autoLockMinutes = minutes;
    if (this.activeKey) {
      this.resetAutoLockTimer();
    }
  }

  private resetAutoLockTimer(): void {
    if (this.autoLockTimeoutId) {
      clearTimeout(this.autoLockTimeoutId);
    }
    if (this.autoLockMinutes > 0) {
      this.autoLockTimeoutId = setTimeout(
        () => {
          this.lockVault();
        },
        this.autoLockMinutes * 60 * 1000
      );
    }
  }
}

export const ephemeralKeyManager = new EphemeralKeyManager();

/**
 * Empirically benchmarks PBKDF2-HMAC-SHA256 key derivation across various iteration counts.
 * Allows client environments to assess cryptographic resistance vs UI responsiveness.
 *
 * @param iterationsList Array of iteration counts to evaluate (e.g. [50000, 100000, 300000, 600000])
 * @returns BenchmarkResult array containing duration in milliseconds for each iteration count
 */
export async function benchmarkPBKDF2(
  iterationsList: number[] = [50000, 100000, 300000, CRYPTO_CONSTANTS.DEFAULT_PBKDF2_ITERATIONS]
): Promise<BenchmarkResult[]> {
  const dummyPassword = 'VaultifyBenchmarkPassword#2026';
  const dummySalt = generateSalt(32);
  const results: BenchmarkResult[] = [];

  for (const iters of iterationsList) {
    const startTime = performance.now();
    await deriveEncryptionKey(dummyPassword, dummySalt, iters);
    const durationMs = Math.round(performance.now() - startTime);

    results.push({
      iterations: iters,
      durationMs,
      timestamp: new Date().toISOString(),
    });
  }

  return results;
}


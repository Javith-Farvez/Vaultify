# Vaultify Mobile Security Model

## 1. Zero-Knowledge Guarantees
- **Master Password Isolation**: The Master Password never leaves the device, is never logged, and is never saved to `AsyncStorage` or `expo-secure-store`.
- **Key Separation**:
  - `deriveEncryptionKeyBytes` (`PBKDF2-HMAC-SHA256`, 600,000 iterations, domain `vaultify-v1:client-encryption-domain`) derives the 256-bit Master Encryption Key (MEK).
  - `deriveAuthenticationCredential` (`PBKDF2-HMAC-SHA256`, 600,000 iterations, domain `vaultify-v1:client-authentication-domain`, domain-prefixed SHA-256 verifier) produces the HMAC challenge proof.
- **Volatile MEK**: `activeMek: Uint8Array | null` exists strictly in process RAM and is explicitly zero-filled (`scrubBytes`) on manual lock, auto-lock, logout, Master Password rotation, or `401` session expiration.

## 2. Biometric Unlock Cryptography
Biometric unlock NEVER stores the Master Password or raw unencrypted MEK on disk:
1. During enrollment (`enableBiometricUnlock(userId, mekBytes)`), Vaultify requires immediate OS biometric authentication (`expo-local-authentication`).
2. It generates a random 256-bit `bioWrapSecret` using CSPRNG and encrypts `mekBytes` using AES-256-GCM with `aad = "vaultify-mobile-bio-wrap-v1:" + userId`.
3. `bioWrapSecret` is written to `expo-secure-store` under `{ requireAuthentication: true }` (Android Keystore / iOS Keychain hardware protection). The AES-GCM ciphertext envelope (`WRAPPED_MEK`) is stored separately.
4. Unlocking requires OS biometric confirmation and Keystore/Keychain authentication release before unwrapping `mekBytes` in RAM.

## 3. Mobile Runtime Hardening
- **Screen Capture Defense**: `useMobileSecurityLifecycle` calls `preventScreenCaptureAsync` when `settings.screenshotProtection` is enabled (enforcing Android `FLAG_SECURE`; iOS screenshot prevention is OS-restricted for stills while hiding sensitive UI snapshots appropriately where supported).
- **Background & Inactivity Lock**: Immediate lock on `AppState` transition to `background` / `inactive` (when enabled) plus configurable idle timeout (`1`, `5`, `10`, `15`, `30` minutes).
- **Clipboard Auto-Clear**: `copySensitiveWithAutoClear` sets sensitive text and attempts clearing after 30s if clipboard still holds that secret (documented best-effort behavior under Android 13+ / iOS 16+ background clipboard limits).
- **Encrypted Local Backup**: `.vaultify.json` exports enforce a backup passphrase (`PBKDF2-HMAC-SHA256` 600k + `AES-256-GCM` with `aad: vaultify-backup-v1`) plus a `integritySha256` digest check before decryption.
- **Privacy-Safe Notifications**: Require explicit OS permission opt-in and only emit generic event alerts (never credentials, titles, or secrets).
- **HIBP k-Anonymity Check**: Computes SHA-1 on device and queries `https://api.pwnedpasswords.com/range/<5-char-prefix>` with `Add-Padding: true`; suffix matching happens locally and offline/rate-limited failures are surfaced as unchecked rather than marked safe.


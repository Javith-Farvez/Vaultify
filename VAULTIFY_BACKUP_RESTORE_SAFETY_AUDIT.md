# VAULTIFY – ENCRYPTED BACKUP & RESTORE SAFETY AUDIT

**Project:** `C:\Project\VAULTIFY`  
**Audit Type:** Strictly Read-Only Static Code & Architecture Audit  
**Target Migration:** Existing Debug/LAN Android App → Newly Built Production Release APK (`apps/mobile/android/app/build/outputs/apk/release/app-release.apk`) connected to `https://vaultify-qs6r.onrender.com/api`

---

## Executive Conclusion

**VERDICT: SAFE TO PROCEED** (conditional on verifying a **non-empty exported backup while unlocked** and **saving a verified copy to device storage** before uninstalling the existing debug app).

Vaultify's `.vaultify.json` backup format is **completely self-contained, zero-knowledge, authenticated, and portable across devices, app reinstalls, Android signing certificates, and different backend accounts**. It encrypts vault records strictly using a user-supplied **Backup Passphrase** (`PBKDF2-HMAC-SHA256` with `600,000` iterations + `AES-256-GCM` + `SHA-256` integrity digest) and bundles the random 32-byte salt, iteration count, IV, authentication tag, AAD, and ciphertext directly inside the exported JSON file. Restoring on a newly registered production account does **not** depend on the original installation's `SecureStore` keys (`AUTH_SALT`, `BIO_WRAP_SECRET`, `WRAPPED_MEK`, `SESSION_TOKEN`) and automatically re-encrypts the restored items under the new account's active Master Encryption Key (`activeMek`) before syncing them via `PUT /api/vault` to the Render PostgreSQL backend.

---

## Detailed Findings (10 Audit Checks)

### 1. Settings → Encrypted Backup & Restore Navigation — **PASS**
- **Verified in:** `apps/mobile/app/(tabs)/settings.tsx#L134-L139` and `apps/mobile/app/settings/backup.tsx`
- Settings renders the navigation card:
  - Title: `Encrypted Backup & Restore`
  - Subtitle: `Export or import .vaultify.json backups locally`
  - Action: `router.push('/settings/backup')`, loading `BackupRestoreScreen`.
- The screen displays live `Vault Records: {items.length}` broken down by `Logins`, `Notes`, `Identities`, and `Cards` (`backup.tsx#L316-L320`), a `Warning: Your vault currently has 0 records. Exporting now creates an empty backup.` alert if `items.length === 0` (`backup.tsx#L321-L325`), and the current vault lock state (`Unlocked` vs `Locked`) (`backup.tsx#L371-L372`).

---

### 2. Exact Export Procedure and `.vaultify.json` File Format — **PASS**
- **Verified in:** `apps/mobile/app/settings/backup.tsx`, `apps/mobile/src/lib/crypto/backup.ts#L186-L233`, `apps/mobile/src/lib/backup/backupFileService.ts#L200-L351`
- **Export Procedure:**
  1. Reads in-memory decrypted records `items = useAppStore((s) => s.items)` (`backup.tsx#L39`). *(The existing vault must be unlocked so `items` contains all decrypted entries.)*
  2. Validates Backup Passphrase length (`>= 8` characters).
  3. Calls `exportMobileEncryptedBackup(items, exportPassword)` (`backup.ts#L186`), producing serialized JSON.
  4. Writes `.vaultify.json` via `writeAndExportBackupFile(json, { saveToFolder })`:
     - **Android Folder Save (`Save Directly to Device Folder`, `backup.tsx#L353-L360`):** Uses Android Storage Access Framework (`StorageAccessFramework.requestDirectoryPermissionsAsync()` → `createFileAsync(..., filename, 'application/json')` → `writeSafContentUri`), falling back to native `VaultifyCrypto.writeContentUriUtf8` (`ContentResolver.openOutputStream`) if Expo `FileSystem` rejects a scoped storage provider (`backupFileService.ts#L200-L243`). Auto-lock is bypassed during the system picker via `runWithSystemPickerBypass`.
     - **Share Sheet Export (`Export & Share`, `backup.tsx#L344-L350`):** Writes `.vaultify.json` to `cacheDirectory` / `documentDirectory` and invokes `Sharing.shareAsync(..., { mimeType: 'application/json' })` (`backupFileService.ts#L323-L345`).
  5. Clears `exportPassword` in UI state after export and displays a confirmation banner including `(filename, items.length records, locationLabel)`.
- **File Format (`MobileVaultifyBackup`, JSON):**
  - `vaultifyBackup`: `true`
  - `formatVersion`: `1` (`BACKUP_FORMAT_VERSION`)
  - `schemaVersion`: `1` (`BACKUP_RECORD_SCHEMA_VERSION`)
  - `appVersion`: `'1.0.0'` (`DEFAULT_APP_VERSION`, or passed option)
  - `exportedAt`: ISO-8601 timestamp
  - `itemCount`: integer record count
  - `categories`: `{ logins, notes, identities, cards }`
  - `integritySha256`: SHA-256 hex digest over `"1:${salt}:${iterations}:${iv}:${ciphertext}:${tag}"`
  - `salt`: Base64-encoded 32-byte CSPRNG salt
  - `iterations`: `600000`
  - `envelope`: `{ version: 1, algorithm: 'AES-256-GCM', iv, ciphertext, tag, aad, encryptedAt }`

---

### 3. Inclusion of All Vault Entries — **PASS**
- **Verified in:** `apps/mobile/src/lib/vault/vaultData.ts#L177-L247`, `apps/mobile/src/lib/crypto/backup.ts#L186-L233`
- When unlocked, `useAppStore.items` is populated by `vaultDataToItems(vaultData)`, which flattens all four `VaultData` record collections:
  - `entries` → `type: 'login'` (`websiteName`, `websiteUrl`, `username`, `email`, `password`, `category`, `notes`, `tags`, `favorite`, `createdAt`, `updatedAt`)
  - `notes` → `type: 'note'` (`title`, `content` ↔ `notes`, `category`, `tags`, `favorite`, `createdAt`, `updatedAt`)
  - `identities` → `type: 'identity'` (`title`, `fullName`, `email`, `phone`, `address`, `city`, `state`, `postalCode`, `country`, `dateOfBirth`, `category`, `notes`, `favorite`, `createdAt`, `updatedAt`)
  - `cards` → `type: 'card'` (`title`, `cardholderName`, `cardNumber`, `expirationMonth`, `expirationYear`, `cvv`, `cardType`, `category`, `notes`, `favorite`, `createdAt`, `updatedAt`)
- `exportMobileEncryptedBackup` validates every item with `validateVaultItem` and serializes the complete `items` array inside the `AES-256-GCM` ciphertext envelope.
- **Important Pre-Export Precaution:** Because export reads `items` from unlocked app state (`backup.tsx#L39`), **you must unlock the existing app first** and confirm `Vault Records: N` (where `N` matches your dashboard count) before tapping Export. If `items.length === 0`, the UI prints a yellow warning that exporting will create an empty backup.

---

### 4. AES-256-GCM Encryption & Backup Passphrase Protection — **PASS**
- **Verified in:** `apps/mobile/src/lib/crypto/backup.ts#L186-L233`, `apps/mobile/src/lib/crypto/core.ts#L250-L420`
- **Key Derivation:** Generates a fresh 32-byte CSPRNG salt (`generateSalt(32)`), applies domain separation (`deriveDomainSalt(salt, DOMAIN_ENCRYPTION)`), and runs **PBKDF2-HMAC-SHA256** at **600,000 iterations** (`deriveEncryptionKeyBytes` → Android native `VaultifyCrypto.derivePbkdf2Sha256` when available, with WebCrypto/JS fallback) to derive a 256-bit (32-byte) key from the user-entered `backupPassword`.
- **Authenticated Encryption:** Calls `encryptVault(items, keyBytes, { aad: 'vaultify-backup-v1' })` using `@noble/ciphers` AES-256-GCM with a fresh 96-bit CSPRNG IV (`CRYPTO_CONSTANTS.IV_BYTE_LENGTH`) and 128-bit authentication tag (`CRYPTO_CONSTANTS.TAG_BYTE_LENGTH`).
- **Tamper Detection & Key Hygiene:** Computes `integritySha256` across the version, salt, iterations, IV, ciphertext, and tag; scrubs temporary password bytes, domain salt, raw salt, and derived AES key bytes (`scrubBytes(...)`) in `finally` blocks after export and restore.
- **Zero-Knowledge Isolation:** The Backup Passphrase does **not** need to match the old or new Master Password, and neither the Backup Passphrase nor the derived backup key is ever transmitted to the backend or stored in `SecureStore`.

---

### 5. Encryption Material Included for Restoration — **PASS**
- **Verified in:** `apps/mobile/src/lib/crypto/backup.ts#L209-L233` and `#L296-L357`
- The `.vaultify.json` JSON structure stores every cryptographic parameter required to re-derive the backup decryption key and verify/decrypt the payload:
  - `salt` (Base64 random 32-byte salt)
  - `iterations` (`600000`)
  - `envelope.iv`, `envelope.ciphertext`, `envelope.tag`, `envelope.aad` (`vaultify-backup-v1` encoded), `envelope.algorithm` (`AES-256-GCM`)
  - `integritySha256`
- Only the user's **Backup Passphrase** is external to the file.

---

### 6. Restoration After Registering a New Account on Production Render Backend — **PASS (with Unlocked Requirement)**
- **Verified in:** `apps/mobile/app/settings/backup.tsx`, `apps/mobile/src/lib/backup/restoreController.ts#L59-L132`, `apps/mobile/src/store/useAppStore.ts#L1201-L1286`
- **Requirement:** `useAppStore.restoreBackup` (`useAppStore.ts#L1204-L1206`) enforces:
  ```ts
  if (state.status !== 'unlocked' || !state.activeMek || !state.user || !state.token) {
    throw new Error('Vault must be unlocked before restoring a backup.');
  }
  ```
- **Why Registration First Works Cleanly:**
  1. After installing the production `app-release.apk`, register your new account on `https://vaultify-qs6r.onrender.com/api` and unlock the vault with your new Master Password. That creates your new server account, sets `token`, derives your new account's `activeMek` in memory, and sets `status = 'unlocked'`.
  2. Navigate to **Settings → Encrypted Backup & Restore**, enter the Backup Passphrase used during export, and tap **Select Backup File & Restore**.
  3. `prepareBackupForRestore` opens Android's Document Picker (`mobileBackupFileIo.pickBackupDocument()` with auto-lock bypass), reads the `content://` URI (`VaultifyCrypto.readContentUriUtf8` / Expo FileSystem), and runs `inspectAndDecryptMobileBackup`.
  4. On a brand-new empty vault (`existingVaultCount === 0`), it commits directly without overwrite risk; if entries already exist (`existingVaultCount > 0`), it displays `Confirm Restore Into Existing Vault` (`backup.tsx#L265-L306`) offering **Confirm Non-Destructive Merge**, **Overwrite Existing Vault With Backup**, or **Cancel Restore (Keep Existing Vault)**.
  5. `useAppStore.restoreBackup` converts the restored `VaultItem[]` via `itemsToVaultData`, encrypts the local snapshot with the **new account's `activeMek`**, verifies round-trip reload via `storage.loadEncryptedVaultSnapshot(state.user.id, state.activeMek)` (`useAppStore.ts#L1242`), updates Zustand state, and pushes the vault remotely.

---

### 7. Synchronization of Restored Entries With the New Backend — **PASS**
- **Verified in:** `apps/mobile/src/store/useAppStore.ts#L375-L489` and `#L1277-L1285`, `backend/src/routes/vault.routes.ts#L13`, `backend/src/services/vault.service.ts#L42`
- After saving and verifying the encrypted local snapshot under the new account's `activeMek`, `restoreBackup` calls:
  `await pushVaultData(stagedData, { strictLocalWrite: true })` (`useAppStore.ts#L1277`).
- `pushVaultData` encrypts `stagedData` using AES-256-GCM under the **new account's `activeMek`**, packs it (`packRemoteVaultPayload`), and issues `api.updateVault` (`PUT /api/vault`) with `expectedVersion` (`vaultVersion`) and the Bearer `token` against the configured production Render API (`https://vaultify-qs6r.onrender.com/api`).
- **On success:** Re-writes the local encrypted snapshot with `hasUnsyncedChanges = false`, updates `vaultVersion`, sets `syncState: 'synced'`, and returns `{ added, updated, total, synced: true }`.
- **On transient offline / Render cold-start error:** `pushVaultData` (`useAppStore.ts#L474-L487`) catches non-conflict network/server failures cleanly **without rolling back or losing the restored local encrypted vault**, marks `hasUnsyncedChanges: true` (`syncState: 'offline' | 'error'`), and shows a deferred-sync alert so entries retry safely once the Render instance is reachable. *(Operational note: if Render free-tier was sleeping, waking it or opening the app for ~30 seconds allows `PUT /api/vault` to complete and reach `synced`.)*

---

### 8. Restoration Without Original Phone's `SecureStore` Keys — **PASS**
- **Verified in:** `apps/mobile/src/lib/storage/secureVaultStorage.ts#L17-L24`, `apps/mobile/src/lib/crypto/backup.ts#L186-L434`
- `SecureStore` (`secureVaultStorage.ts#L17-L24`) stores account- and install-bound secrets: `SESSION_TOKEN`, `AUTH_SALT`, `USER_META`, `SETTINGS`, `BIO_WRAP_SECRET`, and `WRAPPED_MEK`.
- The `.vaultify.json` backup pipeline **never reads or depends on any of those keys**.
- Decryption relies **solely** on the file's embedded `salt` + `iterations` + `envelope` + the user's `backupPassword`. Once decrypted, `restoreBackup` re-encrypts the data using the **newly installed app's** `activeMek` and new `SecureStore` local storage namespace. Therefore, uninstalling the old debug APK (which wipes the old `SecureStore` sandbox and Android Keystore keys) does **not** affect your ability to restore the `.vaultify.json` file.

---

### 9. Known Limitations & Non-Backed-Up Data — **NEEDS ATTENTION (Expected Scope)**
Verified against `apps/mobile/src/types/vault.ts` and `apps/mobile/src/lib/storage/secureVaultStorage.ts`:
1. **File Attachments:** `VaultItem` and `VaultData` (`vault.ts#L21-L123`) contain no attachment fields; attachments are not part of the vault schema or backups.
2. **Account Profile, Credentials & Auth State:** Account `UserProfile` (`email`, `name`), Master Password, `AUTH_SALT`, active `SESSION_TOKEN`, `SessionItem[]`, `SecurityEventItem[]`, and **2FA (TOTP) enrollment/secrets** are **not** included in `.vaultify.json`. You will register a fresh account on `https://vaultify-qs6r.onrender.com` and re-enable 2FA if desired.
3. **Biometric Settings & Hardware Key Wrap:** `biometricEnabled`, `BIO_WRAP_SECRET`, and `WRAPPED_MEK` are device/install-local secrets and are **not** backed up. Re-enable biometric unlock in `Settings -> Biometric Unlock` after registering and unlocking on the new APK.
4. **App Preferences (`MobileSettings`):** `theme`, `autoLockMinutes`, `lockOnBackground`, `screenshotProtection`, and `notificationPrefs` (`vault.ts#L142-L157`) are **not** backed up and reset to defaults (`DEFAULT_MOBILE_SETTINGS`) upon clean install.
5. **Top-Level Vault Metadata & Server Version:** Individual item `id`, `createdAt`, `updatedAt`, `tags`, `favorite`, `category`, and `notes` **are preserved**, while top-level `VaultData.metadata.createdAt` belongs to the destination vault (`itemsToVaultData(stagedItems, prevVaultData?.metadata)` at `useAppStore.ts#L1237`) and backend `vaultVersion` starts from the new Render account's version sequence.
6. **Deleted-Item History:** Only active items present in the unlocked vault (`useAppStore.items`) are exported; previously deleted entries are not preserved.
7. **Empty Vault Backups:** Exporting with `0` items produces a valid encrypted file with `itemCount: 0`, and importing a `0`-item backup intentionally throws `EMPTY_BACKUP` (`backup.ts#L385-L390`) rather than silently clearing a vault.

---

### 10. Protection Against Incorrect Backup Passphrase & Corrupt/Tampered Files — **PASS**
- **Verified in:** `apps/mobile/src/lib/crypto/backup.ts#L235-L434`, `apps/mobile/src/lib/backup/restoreController.ts#L11-L132`, `apps/mobile/src/store/useAppStore.ts#L1239-L1275`
- **Multi-Stage Validation Before Any State or Storage Mutation:**
  1. **Empty Passphrase Guard:** Throws `INCORRECT_PASSPHRASE` (`"Please enter the backup passphrase before restoring."`) before reading or modifying anything.
  2. **Structural & Format Checks:** Validates non-empty input, valid JSON, `vaultifyBackup === true`, `formatVersion === 1`, `schemaVersion === 1`, `algorithm === 'AES-256-GCM'`, valid `iv`/`ciphertext`/`tag`/`exportedAt`, `salt >= 16` bytes, and `iterations >= 1000`. Throws `INVALID_BACKUP_FILE`, `UNSUPPORTED_VERSION`, or `MISSING_ENCRYPTION_METADATA` cleanly.
  3. **Digest Check:** Recomputes `integritySha256` and rejects mismatched digests with `CORRUPTED_OR_MODIFIED`.
  4. **AES-256-GCM Tag Authentication:** Derives key via PBKDF2-HMAC-SHA256 (`parsed.iterations`) and decrypts with `decryptVault(..., { expectedAad: 'vaultify-backup-v1' })`. Any wrong passphrase derives a different 256-bit key, causing GCM authentication tag verification to fail immediately and throw `INCORRECT_PASSPHRASE` (`"Incorrect backup passphrase, or the backup file does not match this passphrase."`). It **cannot** return garbage bytes or silently clear the vault.
  5. **Post-Decryption Count & Schema Validation:** Enforces `parsed.itemCount === rawItems.length` (`CORRUPTED_OR_MODIFIED`), rejects `0`-item decrypted arrays (`EMPTY_BACKUP`), and validates every single record against `validateVaultItem` (`INVALID_RECORD_SCHEMA`) **before** `commitStagedBackupRestore` is reached.
  6. **Atomic Rollback on Storage Failure:** Even after decryption succeeds, `useAppStore.restoreBackup` writes locally, reads back (`loadEncryptedVaultSnapshot`) to verify decryption/persistence, and on any storage failure restores `prevVaultData`/`prevItems` (`useAppStore.ts#L1252-L1274`) and appends `"Existing vault data was preserved."` (`restoreController.ts#L54`) in the red error banner.

---

## Automated Test Coverage Observed (`apps/mobile/tests/backupRestore.test.ts`)
Confirmed test cases defined in `apps/mobile/tests/backupRestore.test.ts` (read-only inspection):
- `#L277`: Exports empty, single-entry, and multi-category vaults with metadata and zero plaintext secrets.
- `#L307`: Rejects incorrect passphrase, empty backup, corrupted JSON, invalid schema, unsupported version, tampered data, and missing metadata.
- `#L394`: Prevents background auto-lock while Android `DocumentPicker` is open and supports `content://` URI restore stages.
- `#L452`: Preserves existing vault on storage write failure and rolls back cleanly.
- `#L486`: End-to-end restore (`VAULTIFY_RESTORE_TEST`), export, entry deletion, restore, unlock, and survival across app restart.
- `#L581`: Android duplicate download filenames, Web/legacy item schemas, `content://` reads, and SAF folder write fallbacks.

---

## Recommended Safe Migration Procedure (User Checklist)

1. **Pre-Export Verification (Existing Debug App):**
   - Open the currently installed Vaultify app and **unlock** your vault with your Master Password (or biometrics).
   - Confirm your expected entries are visible on the dashboard.
   - Go to **Settings → Encrypted Backup & Restore**.
   - Verify **Vault Records** shows your full non-zero count (e.g., `Vault Records: N`, no `0 records` warning).
2. **Export Encrypted Backup:**
   - Enter a strong Backup Passphrase (`>= 8` chars) and **record/remember it carefully** (do not lose it, because the old `SecureStore` keys will be deleted when uninstalling the debug build).
   - Tap **Save Directly to Device Folder** and choose an easily accessible persistent folder (such as `Downloads` or `Documents`), **and verify the confirmation message shows the exact non-zero record count and `.vaultify.json` filename**. *(Optionally verify via file manager that the `.vaultify.json` file exists and is non-empty, or also export a second copy via **Export & Share** for redundancy.)*
3. **Verify Production Backend Readiness:**
   - Ensure `https://vaultify-qs6r.onrender.com/api/health` is awake (`200 OK`, `database: "connected"` — free-tier cold start can take ~30 seconds).
4. **Switch to Production Release APK:**
   - Uninstall the old debug APK (`com.vaultify.mobile` signed with debug keystore) so Android accepts the upload-keystore-signed `app-release.apk`.
   - Install `apps/mobile/android/app/build/outputs/apk/release/app-release.apk`.
5. **Register, Unlock, and Restore:**
   - Launch the release app and register your new account on the production Render backend (`https://vaultify-qs6r.onrender.com/api`).
   - Unlock the new vault (`status === 'unlocked'`).
   - Open **Settings → Encrypted Backup & Restore**, enter your **Backup Passphrase**, tap **Select Backup File & Restore**, and select your saved `.vaultify.json` file.
   - Verify the **Restored Records** summary matches your exported count and that dashboard sync status finishes as **Synced** (wait ~30s or retry sync if Render was waking from cold start).
6. **Reconfigure Local/Account Security Features:**
   - Re-enable **Biometric Unlock**, **Screen-capture protection / auto-lock** preferences in **Settings**, and **2FA** if desired.


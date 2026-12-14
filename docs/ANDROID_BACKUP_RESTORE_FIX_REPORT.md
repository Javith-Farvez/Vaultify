# VAULTIFY — ANDROID ENCRYPTED BACKUP & RESTORE FIX REPORT

## 1. Exact Root Causes Identified

Tracing the full mobile backup pipeline (`Vault Entries → Export Serialization → Share/SAF → Android DocumentPicker → Content URI Read → JSON/Schema Validation → Passphrase KDF → AES-GCM Decryption → Restore Staging/Commit → Encrypted Storage → State Refresh → Dashboard`) identified three root causes behind the `~534`-byte backup file, unexpected redirect to **Vault Locked**, and `0` dashboard entries:

1. **System Document Picker & Share Sheet Triggered Background Auto-Lock (`src/hooks/useMobileSecurityLifecycle.ts`, `app/settings/backup.tsx`, `app/_layout.tsx`)**:
   - `settings.lockOnBackground` defaults to `true`.
   - Launching `DocumentPicker.getDocumentAsync(...)` (for Restore) or `Sharing.shareAsync(...)` (for Export) opens an external Android system Activity (`ACTION_OPEN_DOCUMENT` / Android Sharesheet).
   - Android pauses `MainActivity`, causing `AppState` to emit `'active' -> 'background'`/`'inactive'`. `useMobileSecurityLifecycle` immediately called `lockVault('auto_lock')`, which **wiped `activeMek: null`, `vaultData: null`, and `items: []` in Zustand** and caused `RootLayout` to immediately redirect to `/(auth)/unlock` ("Vault Locked").
   - When the user picked the `.vaultify.json` file and returned, `importItems(restored)` threw `'Vault must be unlocked before saving changes'` underneath `/(auth)/unlock`; unlocking afterwards pulled the unmodified remote vault (`0` entries) and displayed the dashboard with zero restored records and no visible restore error or summary.
2. **Why the Example Export File Was ~534 Bytes (`src/lib/crypto/backup.ts`, `app/settings/backup.tsx`)**:
   - Calculating the exact serialized JSON output of `exportMobileEncryptedBackup([], ...)` confirms an empty encrypted backup (`itemCount: 0`, ciphertext `[]`) is **534 bytes** (because no vault entries were present in memory when exported — either exported before adding records or after auto-lock cleared RAM).
   - Previously, `BackupRestoreScreen` did not warn when exporting an empty vault, omitted `schemaVersion`, `appVersion`, and `categories` metadata, and `importMobileEncryptedBackup` did not reject `items.length === 0` (`No records found in backup.`), verify `itemCount === decryptedItems.length`, or pre-validate individual records.
3. **No Local AES-256-GCM Encrypted Vault Persistence, No Staging-and-Commit Rollback, & Incomplete `content://` URI Fallback (`src/lib/storage/secureVaultStorage.ts`, `src/store/useAppStore.ts`, `VaultifyCryptoModule.kt`)**:
   - Vault items were never persisted locally in encrypted form across locks/restarts (`unlockWithMasterPassword` / `unlockWithBiometrics` fetched only from the backend and discarded offline/unsynced changes).
   - Restoring while existing vault items were present had no explicit confirmation step and no local storage rollback on write failure.
   - `FileSystem.readAsStringAsync` lacked a native `ContentResolver.openInputStream` fallback for provider-backed `content://` URIs when `copyToCacheDirectory` returns a raw `content://` URI.

---

## 2. Modified & Created Files

### Created
- [autoLockGuard.ts](file:///c:/Project/VAULTIFY/apps/mobile/src/lib/security/autoLockGuard.ts) — reference-counted `runWithSystemPickerBypass` and `shouldAutoLockOnAppStateTransition` helper so OS DocumentPicker / SAF / ShareSheet interactions do not falsely lock an active export or restore flow while real backgrounding still locks immediately.
- [backupFileService.ts](file:///c:/Project/VAULTIFY/apps/mobile/src/lib/backup/backupFileService.ts) — SAF DocumentPicker selection, `.vaultify.json`/`.json` filename check, multi-tier `file://` & Android `content://` URI reading, and export via Share Sheet or Android `StorageAccessFramework` folder saving.
- [restoreController.ts](file:///c:/Project/VAULTIFY/apps/mobile/src/lib/backup/restoreController.ts) — staged restore pipeline (`prepareBackupForRestore` -> `commitStagedBackupRestore`), granular progress stage tracking, duplicate/overlap analysis, and readable error formatting.
- [backupRestore.test.ts](file:///c:/Project/VAULTIFY/apps/mobile/tests/backupRestore.test.ts) — comprehensive Vitest suite covering Export, Restore, Error/Tamper rejection, `content://` URI & auto-lock guard, storage rollback, and the full `VAULTIFY_RESTORE_TEST` end-to-end persistence/restart test.

### Modified
- [VaultifyCryptoModule.kt](file:///c:/Project/VAULTIFY/apps/mobile/android/app/src/main/java/com/vaultify/mobile/VaultifyCryptoModule.kt) — added `@ReactMethod readContentUriUtf8(uriString, promise)` reading Android `content://` streams via `ContentResolver` on a background thread with 5 MB limit and clean permission/read error codes.
- [useMobileSecurityLifecycle.ts](file:///c:/Project/VAULTIFY/apps/mobile/src/hooks/useMobileSecurityLifecycle.ts) — integrated `isSystemModalInteractionActive()` & `shouldAutoLockOnAppStateTransition()` plus idle re-check on resume.
- [backup.ts](file:///c:/Project/VAULTIFY/apps/mobile/src/lib/crypto/backup.ts) — preserved web-interoperable `formatVersion: 1`, PBKDF2-HMAC-SHA256 `600,000` iterations, AES-256-GCM (`aad: 'vaultify-backup-v1'`), and SHA-256 integrity digest while adding `schemaVersion`, `appVersion`, `categories` metadata, `BackupRestoreError` codes, strict `itemCount` / non-empty / per-record schema validation, and in-backup deduplication.
- [secureVaultStorage.ts](file:///c:/Project/VAULTIFY/apps/mobile/src/lib/storage/secureVaultStorage.ts) — added atomic AES-256-GCM encrypted local vault snapshot storage (`saveEncryptedVaultSnapshot`, `loadEncryptedVaultSnapshot`, `clearEncryptedVaultSnapshot`) bound to `userId` AAD (zero plaintext on disk).
- [useAppStore.ts](file:///c:/Project/VAULTIFY/apps/mobile/src/store/useAppStore.ts) — added staging-and-commit `restoreBackup` with rollback on local storage failure, persistent storage reload verification, encrypted local snapshot persistence on CRUD/sync/password rotation, and offline/restart reconciliation on unlock.
- [backup.tsx](file:///c:/Project/VAULTIFY/apps/mobile/app/settings/backup.tsx) — added empty-vault warnings, export metadata & direct Android folder save option, live restore stage progress (`Selecting backup file` -> `Reading backup` -> `Validating backup` -> `Verifying backup passphrase` -> `Decrypting backup` -> `Restoring records` -> `Refreshing vault`), explicit merge/overwrite confirmation card when existing vault records exist, detailed success card (`"Backup restored successfully"`, record count, creation date, filename, unlock status), and non-destructive error banners.

---

## 3. Export & Restore Flow Architecture

### Export Flow
1. Validates backup passphrase (`>= 8` chars) and validates every vault record across all 4 categories (`login`, `note`, `identity`, `card`) via `validateVaultItem`.
2. Generates a fresh 32-byte CSPRNG salt and derives a 256-bit backup encryption key via PBKDF2-HMAC-SHA256 (`600,000` iterations).
3. Encrypts the record list with AES-256-GCM (`aad: 'vaultify-backup-v1'`) and computes `integritySha256`.
4. Writes `.vaultify.json` containing `vaultifyBackup`, `formatVersion: 1`, `schemaVersion: 1`, `appVersion`, `exportedAt`, `itemCount`, `categories`, `salt`, `iterations`, `integritySha256`, and `envelope` (zero plaintext secrets).
5. Exports via Android SAF folder selection or Sharesheet under `runWithSystemPickerBypass` so the vault stays unlocked, and displays filename + record count + empty-vault warning if `0` records.

### Restore Flow
1. Prevents duplicate submissions (`actionInFlightRef`) and acquires `runWithSystemPickerBypass` before opening Android `DocumentPicker`.
2. Reads file via `FileSystem.readAsStringAsync`, falling back to native `VaultifyCrypto.readContentUriUtf8` (`ContentResolver.openInputStream`) and `StorageAccessFramework.readAsStringAsync` for `content://` URIs.
3. Parses JSON safely, checks `vaultifyBackup`, `formatVersion`, `schemaVersion`, encryption metadata, `integritySha256`, derives key from passphrase, decrypts AES-256-GCM payload, rejects `0`-record backups (`"No records found in backup."`), checks `itemCount` parity, deduplicates IDs, and validates every record with `validateVaultItem` **before** modifying any vault data.
4. If the active vault already contains records (`existingVaultCount > 0`), pauses on an explicit confirmation prompt (`Merge` / `Replace` / `Cancel`) so existing records are never overwritten without user approval.
5. Commits transactionally via `store.restoreBackup`: encrypts and atomically writes local snapshot under `activeMek`, reloads from persistent storage (rolling back to the preserved pre-restore state on storage error), updates dashboard state immediately, and pushes encrypted payload to the backend (`offline_pending` persisted locally if offline).

---

## 4. Verification Results

- **TypeScript Verification (`npm run typecheck` in `apps/mobile`):** `tsc --noEmit` exited `0`.
- **Automated Tests (`vitest run` executed after final code edits):**
  - **Mobile (`apps/mobile`):** **6 test files passed, 30 tests passed** (`3.51s`):
    - `tests/biometricsStorage.test.ts` (3 passed)
    - `tests/startupNavigation.test.ts` (5 passed)
    - `tests/cryptoInterop.test.ts` (5 passed — including Web Crypto interop and SHA-256 backup check)
    - `tests/backupRestore.test.ts` (5 passed — covers empty/single/multi-category export, incorrect passphrase, empty backup, corrupted JSON, invalid schema, invalid record schema, unsupported version, tampered ciphertext, missing metadata, duplicates, auto-lock guard during DocumentPicker, `content://` URI, storage write failure rollback, and the full `VAULTIFY_RESTORE_TEST` create -> export -> delete -> restore -> lock/unlock -> simulated app restart workflow)
    - `tests/vaultSync.test.ts` (4 passed)
    - `tests/registrationFlow.test.ts` (8 passed)
  - **Backend (`backend`):** **10 test files passed, 69 tests passed** (`38.54s`).
  - **Frontend (`frontend`):** **11 test files passed, 72 tests passed** (`14.46s`).

---

## 5. Android Release Build & APK Details

- **Gradle Task:** `.\gradlew.bat :app:assembleRelease --init-script ..\scripts\gradle-repo1-init.gradle --max-workers=1 "-Dorg.gradle.internal.http.socketTimeout=120000" "-Dorg.gradle.internal.http.connectionTimeout=120000" --stacktrace` (`NODE_ENV=production`)
- **Build Status:** `BUILD SUCCESSFUL in 4m 19s` (`GRADLE_RELEASE_EXIT_CODE=0`, `963 actionable tasks: 77 executed, 886 up-to-date`), executing both `:app:compileReleaseKotlin` and `:app:createBundleReleaseJsAndAssets`.
- **Exact APK Path:** [app-release.apk](file:///C:/Project/VAULTIFY/apps/mobile/android/app/build/outputs/apk/release/app-release.apk)
- **File Size:** `89,024,679` bytes (`84.90 MB`)
- **SHA-256:** `72A60F5DEB544B2EA424E736B624D7F41E381FE4E618788ED86EFE0941978B42`
- **Bundled JS (`assets/index.android.bundle`):** present (`3,902,792` bytes uncompressed / `1,525,244` bytes compressed, Hermes header `C6 1F BC 03 C1 03 19 1F 60 00 00 00 F5 AB BB AE`).
- **Signature Verification (`apksigner.bat verify --verbose`):** `Verifies` (`APKSIGNER_EXIT=0`, APK Signature Scheme v2: `true`, signers: `1`).
- **Physical Device Execution Status:** **Not executed on the OPPO A3x 5G from this session** (`adb devices -l` listed `IJAEYPPFHA59TKZ5`, and no APK install or live UI test was performed against it so existing phone state remained untouched).

---

## 6. Physical-Device Verification Checklist (OPPO A3x 5G, Android 14)

Install the new signed release APK without wiping user data (`adb install -r`):

```powershell
& "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe" install -r "C:\Project\VAULTIFY\apps\mobile\android\app\build\outputs\apk\release\app-release.apk"
```

1. **Create Disposable Record:** Unlock vault -> Add a login titled `VAULTIFY_RESTORE_TEST` with a disposable test password -> confirm Dashboard shows count incremented.
2. **Export Backup:** Open **Settings -> Encrypted Backup & Restore** -> confirm item count > 0 -> enter passphrase -> tap **Export & Share** (save/send `.vaultify.json` to WhatsApp or Downloads) or **Save Directly to Device Folder** -> confirm filename + record count notice appears and app does NOT lock during share/folder picker.
3. **Verify Backup File Contents:** Inspect the saved `.vaultify.json` text -> verify `itemCount >= 1`, `categories`, `integritySha256`, `envelope.ciphertext` are present and neither `VAULTIFY_RESTORE_TEST` nor the test password appears in plaintext.
4. **Delete Test Entry:** Return to Vault -> open `VAULTIFY_RESTORE_TEST` -> delete it -> confirm Dashboard count drops cleanly.
5. **Restore From Downloads & WhatsApp `content://` URI:**
   - First test wrong passphrase -> confirm `"Incorrect backup passphrase..."` error appears and vault does NOT lock or navigate away.
   - Enter correct passphrase -> tap **Select Backup File & Restore** -> pick the `.vaultify.json` from Downloads (and repeat from WhatsApp Documents if applicable).
   - Confirm app stays unlocked during DocumentPicker, displays restore stages, and shows `"Backup restored successfully"` with filename, backup date, and restored record count.
   - If existing entries exist in the vault, confirm the **Confirm Restore Into Existing Vault** prompt appears before committing.
6. **Verify Dashboard & App Restart Persistence:** Tap **View Vault Dashboard** -> confirm `VAULTIFY_RESTORE_TEST` and total counts appear -> force-close Vaultify -> reopen and unlock -> verify `VAULTIFY_RESTORE_TEST` persists cleanly.


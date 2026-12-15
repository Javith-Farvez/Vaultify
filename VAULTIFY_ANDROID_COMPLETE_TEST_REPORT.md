# VAULTIFY ANDROID COMPLETE TEST REPORT & QA PLAN

**Project:** Vaultify – Zero-Knowledge Password Manager (`C:\Project\VAULTIFY`)  
**Android Package:** `com.vaultify.mobile`  
**Production API:** `https://vaultify-qs6r.onrender.com/api`  
**Release Artifact Audited:** `apps/mobile/android/app/build/outputs/apk/release/app-release.apk` (`78,703,524` bytes, built `14-12-2026 23:55:03`)  
**Target Device for Manual Testing:** OPPO A3x 5G (Android 14 / ColorOS 14)

---

## Executive Summary & Test Evidence Scope

This audit strictly separates **verified automated/static evidence** collected in this session from **unverified physical-device behavior**:

| Evidence Category | Verification Run in This Session | Result |
|---|---|---|
| TypeScript Check (`npm run typecheck` → `tsc --noEmit`) | Executed cleanly against `apps/mobile` | **PASS** (exit code `0`) |
| Offline Vitest Suite (`npm test` → `vitest run`) | Executed cleanly across 9 suites (`liveBackendE2E.runner.ts` excluded by naming) | **PASS** (`9/9` files, `40/40` tests) |
| Production Render Health (`GET https://vaultify-qs6r.onrender.com/api/health`) | Executed read-only HTTP request (no mutations) | **PASS** (`HTTP 200`, `database: "connected"`, ~`19s` response time on cold/waking instance) |
| Static Source, Manifest, XML & Native Kotlin Review | Read all 43 TypeScript/TSX modules + Android Gradle/Manifest/XML/Kotlin | **COMPLETE** (identified concrete timeout, Identity edit-loss, session-banner, and accessibility gaps) |
| Physical OPPO A3x 5G (Android 14) Execution of Release APK | **Not executed** (strictly read-only audit; debug app untouched) | **NOT TESTED** on device |

> **Legend Used Below:**  
> - **PASS**: Verified cleanly in static source audit AND covered by passing Vitest/TypeScript checks (or live `GET /api/health`), with on-device physical runtime still explicitly marked as **NOT TESTED** where hardware execution is required.  
> - **NEEDS ATTENTION**: Working core behavior, but concrete code, UX, timeout, incomplete field, or accessibility weaknesses were verified in source.  
> - **FAIL**: Broken flow blocking release (none found in static/automated scope, though cold-start timeout UX warrants review).  
> - **NOT TESTED**: Requires live runtime interaction on physical Android 14 hardware / sleeping backend (`OPPO A3x 5G`).

---

## PHASE 1 – APPLICATION FUNCTIONALITY (17 Core Features)

### 1. App Launch & Splash Screen
- **Status:** **PASS (Code + Automated Navigation Tests)** | Physical Android 14 visual transition: **NOT TESTED**
- **Test Procedure:** Cold launch `com.vaultify.mobile`; observe Android 12+ SplashScreen → React `SplashScreen` (`app/index.tsx`) → `bootstrap()` (`useAppStore.ts#L517-L553`) → `resolveAuthRedirectTarget()` (`authRedirect.ts#L13-L52`).
- **Expected Result:** Displays emerald `#43D17D` / dark `#101713` splash branding cleanly without stalling, then navigates to `/welcome` (logged out) or `/(auth)/unlock` (saved session).
- **Actual Implementation Evidence:** `values-v31/styles.xml#L2-L7` configures Android 12+ `Theme.App.SplashScreen` (`@color/splashscreen_background` `#101713`, `@drawable/splashscreen_logo`); `app/_layout.tsx#L22-L32` gates redirect on `isNavigationReady` + `bootstrap().catch(() => {})` guaranteeing transition out of `booting`; `tests/startupNavigation.test.ts` (5/5 passed).
- **Identified Issues:** None blocking (`app.json` + `AndroidManifest.xml#L16` disable OTA update blocking).
- **Recommended Fixes:** None required.
- **Manual Phone-Testing Instructions:** Force-stop app on OPPO A3x 5G, tap icon from launcher, confirm splash renders cleanly (<2s) and reaches `/welcome` (fresh install) or `Vault Locked` (logged-in install).

### 2. Registration & Login
- **Status:** **NEEDS ATTENTION** *(Logic **PASS** in Vitest; Render cold-start timeout risk on first call)*
- **Test Procedure:** Navigate `/welcome` → `Create New Account` (`/(auth)/register`) and `Sign In` (`/(auth)/login`); test validation errors, duplicate email, valid registration, and challenge-response login.
- **Expected Result:** Immediate UI validation via Zod, non-blocking 600k PBKDF2 derivation, clear errors, redirect to Dashboard or 2FA screen.
- **Actual Implementation Evidence:** `register.tsx`, `registerSchema.ts`, `registerSubmit.ts`, `login.tsx`, `useAppStore.ts#L600-L884`, `tests/registrationFlow.test.ts` (8/8 passed), `tests/authParityAndDiagnostics.test.ts` (3/3 passed).
- **Identified Issues:**
  1. **Render Free-Tier Cold-Start Timeout (`api.ts#L10, #L254`):** `DEFAULT_API_TIMEOUT_MS = 15000` (15s) and `checkHealth` uses `8000` (8s). Live `GET /api/health` took ~19s in this session; if the Render server is asleep when the user first taps **Test Connection** or **Create Account**, the request can fail with `REQUEST_TIMEOUT` on the initial attempt before warming up.
  2. **2FA Management UI Missing on Mobile:** `two-factor.tsx` handles login-time TOTP/recovery verification, and `api.ts#L315-L352` implements `setup2FA`/`enable2FA`/`disable2FA`, but no settings screen exposes 2FA enrollment/disablement (`settings/account.tsx#L118` is read-only status).
- **Recommended Fixes:** Increase mobile API request timeout (especially `checkHealth` to 35s or add automatic cold-start retry notice); add TOTP 2FA setup/disable screen under Settings.
- **Manual Phone-Testing Instructions:** Test invalid email, short (<12 char) password, mismatched confirmation; register a test account against `https://vaultify-qs6r.onrender.com/api`; confirm button stays responsive without freeze; sign out and sign back in; test 2FA login flow if enabled via web.

### 3. Master Password Creation & Verification
- **Status:** **PASS (Code + Crypto Parity Tests)** | Device UI/Native KDF timing: **NOT TESTED**
- **Test Procedure:** Register with >=12-char Master Password (`register.tsx#L222`), rotate Master Password (`settings/account.tsx#L63-L86`), and unlock vault with correct and incorrect Master Passwords (`unlock.tsx`).
- **Expected Result:** Enforces >=12 chars (`<=128`), displays live strength bar, derives orthogonal Auth Proof & MEK locally (PBKDF2-HMAC-SHA256 600k passes), and blocks wrong Master Password without exposing plaintext.
- **Actual Implementation Evidence:** `core.ts#L292-L351`, `VaultifyCryptoModule.kt#L34-L143` (off-thread Kotlin KDF + buffer scrubbing), `useAppStore.ts#L1322-L1392` (`changeMasterPassword`), `tests/cryptoInterop.test.ts` (5/5 passed), `tests/authParityAndDiagnostics.test.ts` (3/3 passed).
- **Identified Issues:** If local snapshot is absent (new device online login) and wrong Master Password is entered on `unlock.tsx`, `resolveVaultOnUnlock` surfaces raw `@noble/ciphers` GCM error text rather than the friendlier `"Decryption failed: wrong Master Password..."` string (`useAppStore.ts#L267, #L368`).
- **Recommended Fixes:** Catch `decryptVault` failures on remote payload in `fetchAndDecryptRemote` and wrap with a uniform user-friendly decryption error message.
- **Manual Phone-Testing Instructions:** Verify live strength meter at <12 chars vs 12+ chars; lock vault and enter a wrong Master Password (verify rejection + red error banner); enter correct Master Password and confirm unlock; rotate password in `Account & Recovery` and verify unlock with new password.

### 4. Dashboard
- **Status:** **PASS (Code Inspection)** | Real Device: **NOT TESTED**
- **Test Procedure:** Open `/(tabs)/dashboard` after unlock; verify record tiles, Security Score card, recent records list, sync conflict/offline banners, manual sync button, and manual lock button.
- **Expected Result:** Accurate per-type counts (`Logins`, `Notes`, `Identities`, `Cards`), Security Score (`0–100`), top 4 recent items, contextual banners for `conflict`, `offline_pending`, and `server_error`.
- **Actual Implementation Evidence:** `app/(tabs)/dashboard.tsx#L1-L267` computes counts via `useMemo`, calls `analyzeVaultHealth(items)`, renders `Recent Records` (`items.slice(0, 4)`), and wires `Retry Sync Now`, `Use Remote`, `Keep Local`, `RefreshCw`, and `Lock` actions.
- **Identified Issues:** Header `RefreshCw` & `Lock` icon pills are `38x38` (below 48dp accessibility touch target) and lack `accessibilityLabel` (`dashboard.tsx#L55-L66`).
- **Recommended Fixes:** Increase hit area (`hitSlop={6}` or `44-48px`) and add `accessibilityLabel`/`accessibilityRole="button"`.
- **Manual Phone-Testing Instructions:** Create one item of each category; confirm dashboard counters increment accurately; verify Security Score updates; tap Refresh icon and Lock icon.

### 5. Password Creation, Viewing, Editing & Deletion
- **Status:** **PASS (Code + Sync Tests)** | Real Device UI: **NOT TESTED**
- **Test Procedure:** Tap `+` / `Add Entry` → create login with inline generator icon → save → open `/vault/[id]` → toggle Eye reveal → copy password → favorite star → edit → confirm delete alert.
- **Expected Result:** Enforces `websiteName`, `password`, optional `http/https` URL & email (`vaultData.ts#L61-L74`); encrypts with AES-256-GCM; masks secret until Eye tap; auto-clears clipboard banner after 30s; deletes on confirm.
- **Actual Implementation Evidence:** `vault/edit.tsx`, `vault/[id].tsx`, `useAppStore.ts#L1171-L1194`, `tests/vaultSync.test.ts` (5/5 passed).
- **Identified Issues:** `vault/edit.tsx` exposes no input for `tags` (`tags: existing?.tags || []`), and `favorite` can only be toggled on the detail screen (`[id].tsx`), not in `edit.tsx`. `email` / `url` formatting errors surface cleanly via `err?.issues?.[0]?.message`.
- **Recommended Fixes:** Optionally add tag chips and favorite toggle to `edit.tsx`.
- **Manual Phone-Testing Instructions:** Create a GitHub-style test login with `https://example.com`, reveal password via Eye icon, tap Copy (verify `30s` green banner), edit username, star favorite, then tap Delete Entry and confirm removal.

### 6. Secure Notes
- **Status:** **PASS (Code Inspection)** | Real Device: **NOT TESTED**
- **Test Procedure:** Navigate Dashboard `Notes` tile (`/vault/notes`) or `Vault` tab (`Notes` filter) → create, view, edit, and delete a secure note.
- **Expected Result:** Requires `title` and non-empty `content` (`notes` field in form), encrypts up to 50,000 chars (`noteEntrySchema` at `vaultData.ts#L76-L85`), renders copyable note content on detail screen.
- **Actual Implementation Evidence:** `app/vault/notes.tsx`, `src/components/TypedVaultList.tsx`, `vault/edit.tsx#L254-L261`, `vault/[id].tsx#L171`.
- **Identified Issues:** `filterVaultItems` (`vaultData.ts#L537-L550`) searches note `title`, `category`, and `tags`—not note body text (`notes`), which limits finding notes by body keyword (acceptable privacy trade-off if intentional).
- **Recommended Fixes:** Document search scope or add optional body search toggle.
- **Manual Phone-Testing Instructions:** Open `Notes`, create a multi-line secure note, save, view full text on detail screen, test Copy button, edit text, and verify persistence after restart.

### 7. Identity Management
- **Status:** **NEEDS ATTENTION (Code Defect Found)**
- **Test Procedure:** Navigate `/vault/identities` → create identity → view detail → edit identity (especially an identity imported from web/backup containing `city`, `state`, `postalCode`, `country`, `dateOfBirth`).
- **Expected Result:** All `IdentityEntry` schema fields (`fullName`, `email`, `phone`, `address`, `city`, `state`, `postalCode`, `country`, `dateOfBirth`, `notes`) can be viewed/edited without data loss.
- **Actual Implementation Evidence:** `identityEntrySchema` (`vaultData.ts#L87-L104`) and `vaultDataToItems` (`vaultData.ts#L206-L224`) support all 9 personal fields. **However**, `vault/edit.tsx#L185-L192` only renders inputs for `fullName`, `email`, `phone`, and `address`, and `handleSave` (`edit.tsx#L50-L77`) **omits** `city`, `state`, `postalCode`, `country`, and `dateOfBirth` when constructing `candidate`! `vault/[id].tsx#L160-L171` also omits rendering those 5 fields.
- **Identified Issues:** Editing any web-created or backup-restored identity that contains `city`, `state`, `postalCode`, `country`, or `dateOfBirth` on mobile **silently erases those 5 fields upon Save**.
- **Recommended Fixes:** Add state + inputs for `city`, `state`, `postalCode`, `country`, and `dateOfBirth` in `vault/edit.tsx` (or at minimum spread/preserve those `existing` fields in `candidate`) and render them in `vault/[id].tsx`.
- **Manual Phone-Testing Instructions:** Create and edit an identity record with `Full Name`, `Email`, `Phone`, `Address`; avoid editing web-imported identities that rely on `city`/`country`/`DOB` on mobile until fixed.

### 8. Card Management
- **Status:** **PASS (Code Inspection)** | Real Device: **NOT TESTED**
- **Test Procedure:** Navigate `/vault/cards` → create payment card → view detail → verify masking (`•••• •••• •••• 1234` + masked CVV) → reveal/copy → validate invalid month/card length.
- **Expected Result:** Validates 12–19 digits (stripping spaces/dashes), `01-12` month, 4-digit year, 3–4 digit CVV (`vaultData.ts#L106-L135`); defaults brand chips (`Visa`, `Mastercard`, `Amex`, `Discover`, `Other`); masks number (`tail: 4`) and CVV until reveal.
- **Actual Implementation Evidence:** `app/vault/cards.tsx`, `vault/edit.tsx#L194-L229`, `vault/[id].tsx#L167-L170`, `maskSecret` (`vaultData.ts#L512-L518`).
- **Identified Issues:** None blocking (note: `expirationMonth`/`Year` validates digits `01-12` and 4-digit year without checking if card is expired—reasonable for storing historical cards).
- **Recommended Fixes:** None required.
- **Manual Phone-Testing Instructions:** Enter card `4242 4242 4242 4242`, Exp `12`/`2029`, CVV `123` (dummy test card only); verify list subtitle shows `•••• 4242`, detail screen masks PAN/CVV until Eye tap, and test validation error on `13` month or `123` card number.

### 9. Password Generator
- **Status:** **PASS (Code + CSPRNG Verification)** | Real Device: **NOT TESTED**
- **Test Procedure:** Open `Generator` tab (`app/(tabs)/generator.tsx`); test `Random Password` length `8–64`, toggles (`Uppercase`, `Lowercase`, `Numbers`, `Symbols`, `Exclude Ambiguous`), `Passphrase` (`4–10` words, capitalize, number suffix), `Regenerate`, and `Copy (30s Clear)`.
- **Expected Result:** Rejection-sampling unbiased CSPRNG (`unbiasedIndex` in `passwordGen.ts#L33-L40`), guarantees >=1 character from each selected pool, shows live strength bar, copies with 30s auto-clear banner.
- **Actual Implementation Evidence:** `app/(tabs)/generator.tsx`, `src/lib/crypto/passwordGen.ts#L1-L98`, `src/lib/crypto/core.ts` (`expo-crypto` CSPRNG).
- **Identified Issues:** `-` / `+` stepper buttons are `34x34` without `accessibilityLabel` (`generator.tsx#L179-L204`); switching toggles (`uppercase`, `lowercase`, etc.) does not auto-regenerate the preview until `Regenerate` is pressed (minor UX quirk).
- **Recommended Fixes:** Enlarge stepper hit targets to `44x44` with labels; optionally regenerate automatically when character-set toggles change.
- **Manual Phone-Testing Instructions:** Toggle each option, step length up/down, switch to Passphrase tab, tap `Copy (30s Clear)`, and confirm green banner disappears after ~30 seconds.

### 10. Search & Filtering
- **Status:** **PASS (Code Inspection)** | Real Device: **NOT TESTED**
- **Test Procedure:** In `Vault` tab (`app/(tabs)/vault.tsx`) and typed lists (`TypedVaultList.tsx`), search by title, username, email, URL, category; toggle Favorites star and category/type pills.
- **Expected Result:** Instant client-side case-insensitive filtering over decrypted in-memory `items`.
- **Actual Implementation Evidence:** `vault.tsx#L29-L178`, `filterVaultItems` (`vaultData.ts#L520-L552`).
- **Identified Issues:** Search excludes `notes` body text and card last-4 digits; `VaultTabScreen` category chips filter nicely across `VAULT_CATEGORIES`, whereas `TypedVaultList` omits category pills (intentional streamlined view).
- **Recommended Fixes:** Optional minor enhancement: include `notes` in `haystack` for Secure Notes search.
- **Manual Phone-Testing Instructions:** Add 3 items across categories, type partial URL/username, toggle Favorites star, and switch type/category pills to verify instant empty state & match count updates.

### 11. Biometric Authentication
- **Status:** **PASS (Code + Storage Tests)** | OPPO A3x 5G Hardware BiometricPrompt: **NOT TESTED**
- **Test Procedure:** Unlock vault → `Settings -> Biometric Unlock` → `Enable Biometric Unlock` → authenticate fingerprint/PIN → `Lock Vault Now` → tap `Unlock with Biometrics`; test disabling biometrics.
- **Expected Result:** Wraps live `activeMek` with random 256-bit `BIO_WRAP_SECRET` stored with `requireAuthentication: true`; unwraps strictly after native `LocalAuthentication` prompt + OS Keystore authentication; disables cleanly on request or logout.
- **Actual Implementation Evidence:** `app/settings/biometrics.tsx`, `app/(auth)/unlock.tsx#L48-L59`, `secureVaultStorage.ts#L260-L359`, `tests/biometricsStorage.test.ts` (3/3 passed), `tests/persistenceRestart.test.ts` (2/2 passed).
- **Identified Issues:** On some Android 14 devices when biometric enrollment changes or OS invalidates `requireAuthentication` keystore entries, `secureStore.getItemAsync(BIO_WRAP_SECRET)` throws and falls back cleanly to Master Password (`unlock.tsx#L54-L56`), though user must manually disable/re-enable in settings to rebind the key.
- **Recommended Fixes:** Detect keystore key-invalidation error cleanly with hint suggesting `"Disable and re-enable Biometric Unlock in Settings after unlocking with your Master Password."`
- **Manual Phone-Testing Instructions:** Enroll fingerprint on OPPO A3x 5G, enable Biometric Unlock, force-stop & reopen app, cancel fingerprint prompt (verify vault stays locked!), then authenticate fingerprint to unlock.

### 12. Auto-Lock
- **Status:** **NEEDS ATTENTION (Minor Closure Bug + Physical Timing Pending)**
- **Test Procedure:** Configure `1m` / `5m` timeout and `Lock Immediately on Background` in Settings; press Android Home / task switcher; also open SAF backup file picker to verify auto-lock bypass; test idle timeout.
- **Expected Result:** Locks immediately when backgrounded (unless system DocumentPicker/SAF modal is open), clears `activeMek` & decrypted `items` from RAM, and redirects to `/(auth)/unlock`.
- **Actual Implementation Evidence:** `useMobileSecurityLifecycle.ts#L74-L148`, `autoLockGuard.ts`, `tests/backupRestore.test.ts#L394` (`DocumentPicker` bypass tested), `tests/persistenceRestart.test.ts`.
- **Identified Issues:** In `useMobileSecurityLifecycle.ts#L105-L132`, the `AppState` transition listener effect depends only on `[settings.lockOnBackground, lockVault]` yet reads `settings.autoLockMinutes` inside `nextState === 'active'` (`#L122`). If `autoLockMinutes` changes without restarting or toggling `lockOnBackground`, the `AppState` resume check uses the previous `autoLockMinutes` closure (mitigated within 5 seconds by the separate `setInterval` effect at `#L134-L147`, which reads live `state.settings.autoLockMinutes`).
- **Recommended Fixes:** Read `currentState.settings.autoLockMinutes` from `useAppStore.getState()` inside the `AppState` callback at line 122.
- **Manual Phone-Testing Instructions:** Set timeout to `1m`, stay idle for 65s on Dashboard (confirm lock); enable `Lock Immediately on Background`, press Home and reopen (confirm `Vault Locked`); open backup file picker and return (confirm NO unexpected lock mid-restore!).

### 13. Encrypted Backup & Restore
- **Status:** **PASS (Code + Automated E2E Pipeline Tests)** | Physical Android 14 SAF Folders: **NOT TESTED on Release APK**
- **Test Procedure:** Navigate `Settings -> Encrypted Backup & Restore`; test `Save Directly to Device Folder` and `Export & Share`; test restore with wrong passphrase, corrupted JSON, empty backup, merge vs overwrite confirmation, and restart persistence.
- **Expected Result:** Produces self-contained `.vaultify.json` (`PBKDF2-HMAC-SHA256` 600k + `AES-256-GCM` + `SHA-256` digest); rejects invalid/tampered/wrong-passphrase backups without data loss; restores & re-encrypts under active account MEK; syncs via `PUT /api/vault`.
- **Actual Implementation Evidence:** `app/settings/backup.tsx`, `src/lib/crypto/backup.ts`, `src/lib/backup/backupFileService.ts`, `src/lib/backup/restoreController.ts`, `VaultifyCryptoModule.kt#L150-L227`, `tests/backupRestore.test.ts` (6/6 passed), plus dedicated [VAULTIFY_BACKUP_RESTORE_SAFETY_AUDIT.md](file:///C:/Project/VAULTIFY/VAULTIFY_BACKUP_RESTORE_SAFETY_AUDIT.md).
- **Identified Issues:** Exporting reads unlocked in-memory `items` and restoring requires `status === 'unlocked'`; biometric wrap, settings, 2FA, and account credentials are not part of `.vaultify.json` backups.
- **Recommended Fixes:** Documented clearly in UI and Backup Safety Audit.
- **Manual Phone-Testing Instructions:** Test on OPPO A3x 5G: save `.vaultify.json` to `Downloads`, open saved file from `Downloads` / Android file manager with wrong passphrase (confirm red alert + data intact), then restore with correct passphrase into fresh production account.

### 14. Cloud Synchronization
- **Status:** **PASS (Code + Sync/Concurrency Tests)** | Live Render Sync: **NOT TESTED on Release APK**
- **Test Procedure:** Create/edit/delete items while online; verify sync from another session triggers `409`/version conflict UI (`Use Remote` / `Keep Local`); verify manual `Refresh` button pulls updates.
- **Expected Result:** Serialized queue (`enqueueSyncOperation`), atomic backend OCC (`expectedVersion`), clear conflict recovery UI, encrypted payload only (`version` + `encryption: { algorithm, iv, ciphertext, tag }`).
- **Actual Implementation Evidence:** `useAppStore.ts#L223-L489, #L1120-L1195, #L1288-L1320`, `tests/vaultSync.test.ts`, `tests/persistenceRestart.test.ts`.
- **Identified Issues:** Free-tier Render cold-start latency (~19s+ vs 15s default client timeout) can defer the very first sync after idle until Retry Sync or foreground wake (`useMobileSecurityLifecycle.ts#L125-L127` auto-retries unsynced changes on return to foreground).
- **Recommended Fixes:** Raise default request timeout above Render cold-start latency (~35s).
- **Manual Phone-Testing Instructions:** Add record -> wait for Dashboard `Synced` -> modify same account via web (or second session) -> pull/save on phone to verify Conflict card (`Use Remote` / `Keep Local`).

### 15. Offline Access
- **Status:** **PASS (Code + Persistence/Restart Tests)** | Real Device Airplane Mode: **NOT TESTED**
- **Test Procedure:** Unlock once online, close/airplane-mode device, reopen app -> unlock with Master Password or Biometrics -> view/create/edit/delete items -> reconnect -> verify queued sync completes without duplicates.
- **Expected Result:** Encrypted snapshot persisted atomically (`.enc.json` + `.bak` recovery) using active MEK; offline edits show yellow `Offline — Changes Waiting to Sync` banner (`syncFailureKind: 'offline'`), survive force-stop, and push on reconnect.
- **Actual Implementation Evidence:** `secureVaultStorage.ts#L366-L522`, `useAppStore.ts#L356-L367, #L474-L488`, `tests/persistenceRestart.test.ts` (2/2 passed).
- **Identified Issues:** Fresh-install offline unlock without at least one prior authenticated online login/unlock is blocked (cannot fetch `authSalt` or verify account session without local snapshot).
- **Recommended Fixes:** Expected zero-knowledge behavior.
- **Manual Phone-Testing Instructions:** While unlocked, turn on Airplane Mode; edit/create a dummy entry (confirm yellow offline banner); force-stop app; reopen & unlock while STILL offline (confirm entry persists!); turn off Airplane Mode -> return foreground / tap `Retry Sync Now` -> confirm banner clears.

### 16. Logout & Session Expiration
- **Status:** **NEEDS ATTENTION (Silent Expiration UX)** | Logic **PASS** in Code & Tests
- **Test Procedure:** Trigger manual `Sign Out` (`settings/account.tsx#L210-L218` or `unlock.tsx#L120-L128`) and simulate expired/revoked token (`401` on `syncVault`/`unlock`/`saveItem` + remote session revocation in `security/sessions.tsx`).
- **Expected Result:** Calls `POST /api/auth/logout`, scrubs `activeMek` & `pendingMek`, wipes `SecureStore` session & biometric keys, clears local `.enc.json`/`.bak` on explicit logout, resets state to `logged_out`, and informs user clearly when redirected after `401`.
- **Actual Implementation Evidence:** `useAppStore.ts#L236-L254` (`handleSessionExpired`), `#L1089-L1118` (`logout`), `app/security/sessions.tsx`, `tests/authParityAndDiagnostics.test.ts`.
- **Identified Issues:**
  1. **Silent `401` Redirect Notice:** `handleSessionExpired()` sets `syncError = 'Session expired. Please sign in again.'`, redirects via `authRedirect.ts` to `/welcome`, and **neither `welcome.tsx` nor `login.tsx` displays `syncError`**, leaving the user unnotified why they were signed out.
  2. **No Silent Token Refresh:** Backend exposes `POST /api/auth/refresh` (`auth.routes.ts#L38`), while `MobileApiClient` does not implement refresh calls and treats any `401` as immediate sign-out.
- **Recommended Fixes:** Display `useAppStore((s) => s.syncError)` as a warning banner on `welcome.tsx` and `login.tsx` (clearing on next login/dismiss).
- **Manual Phone-Testing Instructions:** Revoke the mobile session from `Manage Active Sessions` (via another client/web), trigger `Sync` on phone, confirm redirect to `/welcome` and verify re-sign-in succeeds; also test `Sign Out & Scrub Device Keys` wipes saved credentials.

### 17. Settings & Notification Preferences
- **Status:** **PASS (Code Inspection)** | Real Device OS Permissions & Toggles: **NOT TESTED**
- **Test Procedure:** Toggle `autoLockMinutes`, `lockOnBackground`, `screenshotProtection`, `Dark Theme`, and `Enable Security Notifications` (Android 13+ `POST_NOTIFICATIONS` prompt behavior) in `/(tabs)/settings`.
- **Expected Result:** Settings persist encrypted in `SecureStore` (`KEYS.SETTINGS`); notification toggles sync to `PUT /api/user/notifications/preferences` when logged in; alerts contain zero secrets/plaintext (`notifications.ts#L41-L73`).
- **Actual Implementation Evidence:** `app/(tabs)/settings.tsx#L12-L126`, `src/services/notifications.ts`, `useAppStore.ts#L566-L590`.
- **Identified Issues:** Notification sub-toggles (`sharingEvents`, `emergencyRequests`) defined in `MobileSettings.notificationPrefs` (`vault.ts#L149-L156`) are persisted and sent to backend, but `settings.tsx` only renders toggles for `newLogin`, `securityChanges`, and `syncAlerts` (mobile has no sharing/emergency UI yet—acceptable, though preferences stay synchronized via API). Also `android.permission.POST_NOTIFICATIONS` is not explicitly declared in `AndroidManifest.xml` (injected automatically by `expo-notifications` dependency during manifest merge—verify in merged manifest if notifications are prioritized).
- **Recommended Fixes:** No critical issue; verify notification permission dialog works on Android 14 during device test.
- **Manual Phone-Testing Instructions:** Toggle Light/Dark mode and verify contrast across all tabs; toggle Notification switch and verify Android 14 notification permission dialog appears cleanly; test `Screenshot Protection` toggle blocks hardware screenshots when ON.

---

## PHASE 2 – SECURITY TESTING MATRIX

| Security Control | Status | Actual Code Evidence | Issues / Gaps Identified | Recommended Fixes |
|---|---|---|---|---|
| **Zero-Knowledge Architecture** | **PASS** | `register` (`useAppStore.ts#L636-L652`) derives orthogonal `authCred.authProofHashHex` and `mek`; only `authSalt` & `authVerifier` go to server (`api.ts#L258-L270`); vault payloads send `{ version, encryption: { algorithm, iv, ciphertext, tag } }` (`vaultData.ts#L453-L464`). | None found. | Maintain strict rule never transmitting Master Password or `activeMek`. |
| **AES-256-GCM Encryption** | **PASS** | `encryptVault` / `decryptVault` (`core.ts#L356-L437`) use `@noble/ciphers/aes` `gcm`, 96-bit CSPRNG IV, 128-bit GCM auth tag, and AAD enforcement (`vaultify-backup-v1`, `vaultify-local-vault-v1:<uid>`, `vaultify-mobile-bio-wrap-v1:<uid>`). | Online wrong-password without local snapshot emits raw cipher tag error (`useAppStore.ts#L267`). | Wrap GCM tag failure with clear UX error message. |
| **Master Encryption Key (MEK) Handling** | **PASS** | `activeMek` held strictly in Zustand RAM; scrubbed on lock (`#L1074`), logout (`#L1094`), error (`#L722, #L874, #L1002`), password change (`#L1359`), and native Kotlin buffers zeroed in `finally` (`VaultifyCryptoModule.kt#L72-L76, #L94-L95, #L140-L141`). | None found. | Note JS string immutability (`masterPassword` state) is cleared (`setPassword('')` on unlock/export), as far as RN JS allows. |
| **`expo-secure-store` Implementation** | **PASS** | `MobileSecureStorage` (`secureVaultStorage.ts#L17-L24, #L169-L236`) isolates `SESSION_TOKEN`, `AUTH_SALT`, `USER_META`, `SETTINGS`, `BIO_WRAP_SECRET`, `WRAPPED_MEK`; encrypted snapshots written to `FileSystem.documentDirectory` via atomic `.tmp` + `.bak` pattern (`#L88-L114, #L366-L406`). | None found. | Keep `SecureStore` solely for tokens/wrapped keys, never plaintext vault data. |
| **Biometric Key Protection** | **PASS** | `enableBiometricUnlock` generates random 32-byte `bioWrapSecret`, encrypts `mekBytes` with AAD bound to `userId`, stores `bioWrapSecret` with `requireAuthentication: true`, and validates `LocalAuthentication.authenticateAsync` before reading key (`secureVaultStorage.ts#L260-L352`). | Hardware key invalidation after OS fingerprint change requires manual toggle off/on. | Improve error copy on invalidated keystore entry. |
| **JWT / Session Management** | **NEEDS ATTENTION** | Bearer tokens stored in `SecureStore` (`SESSION_TOKEN`), cleared on `logout()` & `401` (`handleSessionExpired`), and remotely inspectable/revocable (`security/sessions.tsx`). | Silent redirect on `401` expiry (`syncError` ignored on `/welcome`/`login.tsx`); backend `/auth/refresh` unused. | Surface `syncError` notice on `/welcome` & `login.tsx`; optionally wire `/auth/refresh`. |
| **API Authentication** | **PASS** | Challenge-response (`POST /auth/challenge` → HMAC-SHA256 proof via `computeChallengeResponse` → `POST /auth/login`); Bearer header injected centrally in `MobileApiClient.request` (`api.ts#L161`); `validateApiBaseUrl` blocks embedded URL credentials (`apiUrl.ts#L85-L87`). | None found. | Keep challenge-response & Bearer enforcement untouched. |
| **Sensitive Data Exposure** | **PASS** | Clipboard copy (`copySensitiveWithAutoClear` in `useMobileSecurityLifecycle.ts#L34-L66`) schedules 30s best-effort clear; `hibp.ts` sends only first 5 SHA-1 hex chars (`Add-Padding: true`); backup scrubs bytes in `finally`. | None found (note: Android 13+ OS may show toast on clipboard access; `FLAG_SECURE` + auto-clear handle defense). | Test 30s clipboard clear on Android 14 physical phone. |
| **Android Backup Restrictions** | **PASS** | `AndroidManifest.xml#L15` sets `android:allowBackup="false"`, `android:fullBackupContent="false"`, `android:dataExtractionRules="@xml/data_extraction_rules"`; `data_extraction_rules.xml` excludes `root`, `file`, `database`, `sharedpref`, `external` from both `<cloud-backup>` and `<device-transfer>`. | None found. | Verify via `adb backup` (blocked) if desired during testing. |
| **Screenshot Protection** | **PASS** (Code) / **NOT TESTED** (OPPO A3x 5G) | `useMobileSecurityLifecycle.ts#L80-L102` calls `ScreenCapture.preventScreenCaptureAsync('vaultify-mobile-protection')` (`FLAG_SECURE`) when `settings.screenshotProtection` is enabled. | Requires hardware verification on ColorOS 14. | Test Power+VolDown screenshot & Recents app-switcher blanking on OPPO phone. |
| **Debug Logging** | **PASS** | `Select-String` across all `.ts/.tsx` files found **zero** `console.log`/`error`/`warn`; only `console.info` inside `devLogger.ts#L80-L105`, gated by `__DEV__ === true || NODE_ENV === 'development'` and filtered against 25 `FORBIDDEN_LOG_KEYS`. | Release APK (`__DEV__ === false`) suppresses dev logs cleanly. | Inspect `adb logcat` during OPPO release test to confirm clean logs. |
| **Network Security Config** | **PASS** | Release `AndroidManifest.xml#L15` sets `usesCleartextTraffic="false"` & `networkSecurityConfig="@xml/network_security_config"` (`cleartextTrafficPermitted="false"`, system CAs only); cleartext HTTP isolated strictly in `src/debug/`; `validateApiBaseUrl` rejects non-LAN HTTP & loopback on Android (`apiUrl.ts#L89-L100`). | None found (production APK embeds `https://vaultify-qs6r.onrender.com/api`). | Verify via `adb logcat` / proxy test that plain `http://` external URLs are rejected in release APK. |

---

## PHASE 3 – BACKEND INTEGRATION TESTING (`https://vaultify-qs6r.onrender.com/api`)

**Read-Only Live Check Executed:** `GET https://vaultify-qs6r.onrender.com/api/health` → **`HTTP 200`**, `{"success":true,"message":"Vaultify API is running","version":"1.0.0","database":"connected"}` (response duration: **19 seconds**; no production database records modified).

| Integration Area | Status | Code Evidence (`apps/mobile` ↔ `backend/src/routes`) | Issues & Fixes |
|---|---|---|---|
| **Registration (`POST /auth/register`)** | **PASS (Contract + Vitest)**; Live APK **NOT TESTED** | Mobile `api.register` matches `auth.routes.ts#L17-L22`; validates duplicate emails & Zod schema cleanly (`registrationFlow.test.ts`). | May time out on first cold Render wake if server is sleeping >15s. **Fix:** Raise timeout / retry notice. |
| **Login (`POST /auth/login` + 2FA)** | **PASS (Contract + Vitest)**; Live APK **NOT TESTED** | Mobile handles both top-level `{ requires2FA, twoFactorToken }` and error details nesting (`useAppStore.ts#L786-L827`); `/2fa/verify` and `/2fa/recovery/verify` match `totp.routes.ts#L9-L27`. | None in contract (`apiContractCompatibility.test.ts` 3/3 passed). |
| **Auth Challenges (`POST /auth/challenge`)** | **PASS (Contract + Vitest)** | Supports both `authSalt` and `salt` (`api.ts#L24-L30`, `useAppStore.ts#L742`) matching `auth.routes.ts#L24-L29`. | None. |
| **Vault `GET` & `PUT /vault`** | **PASS (Contract + Vitest)** | Matches `vault.routes.ts#L12-L13`; passes `{ expectedVersion, encryptedPayload }` and unpacks remote envelopes cleanly (`vaultData.ts#L453-L485`). | None. |
| **Version Conflict Handling (`409`)** | **PASS (Contract + OCC Tests)** | `classifySyncFailure` detects `status === 409` or `CONFLICT` (`useAppStore.ts#L160-L166`), switches UI to conflict resolution banner (`Use Remote` / `Keep Local`). | None. |
| **Session Management (`/security/sessions`)** | **PASS (Contract)**; Live APK **NOT TESTED** | `GET /security/sessions`, `DELETE /security/sessions/:id`, `DELETE /security/sessions` match `security.routes.ts#L10-L12`; logout calls `/auth/logout`; lock logs `/security/events/vault-locked`. | `401` redirects silently without banner (`syncError` unused on `/welcome`). |
| **Database Connectivity (`/health`)** | **PASS (Verified Live `200`)** | Live endpoint returned `HTTP 200` + `"database":"connected"`. `account.tsx#L44-L49` also distinguishes `database === 'unavailable'`. | **Timeout Issue:** `checkHealth` uses `8000ms` (`api.ts#L254`) while live cold/waking `/health` took **19s**. |
| **Error Handling** | **PASS (Contract)** | `MobileApiClient.request` (`api.ts#L221-L239`) extracts `message`, `error.message`, `error.details`, and maps transport errors (`REQUEST_TIMEOUT`, `TLS_ERROR`, `CLEARTEXT_BLOCKED`, `DNS_ERROR`, `NETWORK_ERROR`). | Clear readable messages verified. |
| **Network Timeout Handling** | **NEEDS ATTENTION** | `AbortController` cleans up `setTimeout` reliably in `finally` (`api.ts#L166-L211`), never hanging buttons forever. | `8s` health & `15s` request timeouts are tighter than Render free-tier wake latency (~19–30s). **Fix:** Raise timeouts to `35000ms` for Render cold-start tolerance. |
| **Offline Sync Recovery** | **PASS (Automated E2E Test)** | `enqueueSyncOperation` serializes mutations; `useMobileSecurityLifecycle.ts#L125-L127` triggers `syncVault()` on foreground return if `hasUnsyncedChanges`; `resolveVaultOnUnlock` detects identical vs diverged offline changes. | Test recovery after Render wake on physical device. |

---

## PHASE 4 – MANUAL TESTING CHECKLIST FOR OPPO A3x 5G (ANDROID 14)

*(Do **not** mark any item below as passed until executed interactively on your OPPO A3x 5G. Status for all hardware checks is currently **NOT TESTED**.)*

1. **Installation (Clean Upgrade Path via Backup):**
   - *(Pre-step on existing debug app)* Unlock existing app -> `Settings -> Encrypted Backup & Restore` -> `Save Directly to Device Folder` (`Downloads`) -> confirm non-zero record count & file saved.
   - Uninstall debug `com.vaultify.mobile` (required due to upload keystore signature difference) -> install `apps/mobile/android/app/build/outputs/apk/release/app-release.apk` (`adb install` or package installer).
   - **Verify:** Clean installation succeeds, app icon/name show `Vaultify`, Android Settings shows only `Biometric` & `Notifications` (when granted), zero storage permissions requested.
2. **First Launch:**
   - Launch `Vaultify`; confirm Android 12+ dark `#101713` + emerald logo splash transitions smoothly into `/welcome` without hanging.
   - Confirm API input defaults to `https://vaultify-qs6r.onrender.com/api`; tap **Test Connection** (if Render was asleep >15m, expect possible cold-start retry after ~20–30s, then green connection confirmation).
3. **Screen Responsiveness:**
   - Scroll Dashboard, Vault list (10+ items), Generator, Security Center, Settings, Backup & Restore; confirm zero stutter (off-thread `VaultifyCryptoModule` keeps 600k PBKDF2 smooth while `"Creating Account..."` / `"Deriving Local Keys..."` indicator animates).
4. **Navigation:**
   - Switch smoothly between all 5 bottom tabs (`Dashboard`, `Vault`, `Generator`, `Security`, `Settings`); open deep routes (`/vault/edit`, `/vault/[id]`, `/settings/backup`, `/settings/biometrics`, `/settings/account`, `/security/sessions`) and test OPPO gesture Back / system Back button on every screen.
   - Verify bottom tab bar sits cleanly above the OPPO gesture bar (`tabs/_layout.tsx` uses `useSafeAreaInsets()`).
5. **Keyboard Behavior (Critical Edge-to-Edge Check):**
   - Tap lower fields on `Register` (`Confirm Master Password`), `VaultEditScreen` (`URL` / `Notes`), `Account & Recovery` (`Change Master Password`), and `Backup` (`Restore Passphrase`).
   - **Verify:** Gboard/ColorOS keyboard does NOT obscure active input or trap the primary submit button off-screen; verify `ScreenShell` scrolls cleanly with `keyboardShouldPersistTaps="handled"`.
6. **Fingerprint Authentication:**
   - On `Vault Locked` & `Biometrics Settings`, test OPPO side/under-display fingerprint sensor: cancel prompt, try wrong finger, then valid finger -> confirm vault unlocks only on valid biometric/device PIN check.
7. **Background & Foreground Transitions:**
   - While unlocked, open Recents/App Switcher: confirm app preview is blank/black (`FLAG_SECURE`); try taking hardware screenshot (blocked toast expected when `Screenshot Protection` is ON); return to foreground and verify `Vault Locked` appears immediately when `Lock on Background` is enabled.
   - Also test tapping `Select Backup File & Restore` to verify the Android file picker does **not** falsely auto-lock the vault before returning.
8. **Network Switching:**
   - Switch Wi-Fi -> 5G Mobile Data -> Airplane Mode -> Wi-Fi while creating/syncing an item; confirm no crash, accurate `Offline — Changes Waiting to Sync` warning, and successful automatic/manual sync recovery on reconnect.
9. **App Restart & Force-Stop:**
   - Save a test item (`VAULTIFY_OPPO_TEST`), swipe app away from Recents AND Settings -> Force Stop, reopen app -> confirm `Vault Locked`, unlock -> confirm entry persists identically.
10. **Battery & Performance (ColorOS Background Behavior):**
    - Leave app backgrounded for 10–15 minutes under default OPPO battery optimization, then resume; confirm session + encrypted snapshot reload cleanly without hang or lost unsynchronized edits.
11. **Crash Handling & Logcat Hygiene:**
    - While running the checks above with USB debugging (`adb logcat -s ReactNativeJS:V VaultifyCrypto:V AndroidRuntime:E`), confirm **zero** fatal exceptions and **zero** logged passwords, tokens, keys, or vault plaintext.

---

## PHASE 5 – UI/UX REVIEW

| UI/UX Area | Status | Code Evidence | Findings & Recommendations |
|---|---|---|---|
| **Layout Consistency** | **PASS** | Shared `ScreenShell`, `BrandCard`, `ScreenHeader`, `BrandButton`, `BrandInput` (`src/components/ScreenShell.tsx`, `src/components/ui.tsx`); consistent `16px` padding and rounded cards (`14–16px`). | Consistent dark emerald brand visual language across all screens. |
| **Typography** | **PASS** | Clear hierarchy (`24px` `800` headers, `15px` bold card titles, `12–13px` muted subtitles). | Generator password text is `selectable` (`generator.tsx#L102`), aiding fallback copy. |
| **Buttons & Icons** | **NEEDS ATTENTION** | `BrandButton` has clean disabled/loading opacity (`0.55`) and `ActivityIndicator` (`ui.tsx#L100-L124`). | Header icon buttons (`38x38` on `[id].tsx`, `dashboard.tsx`, `edit.tsx`, `sessions.tsx`, `account.tsx`, `biometrics.tsx`) and Generator steppers (`34x34`) are smaller than Android's 48dp touch target. **Fix:** Expand touch targets / add `hitSlop`. |
| **Spacing & Safe Areas** | **PASS (Code)** | `SafeAreaProvider` (`_layout.tsx`), edge-aware `ScreenShell` (`includeBottomInset ?? !inTabs`), `TabsLayout` `54 + Math.max(8, insets.bottom)` (`_layout.tsx#L9-L23`). | Watch Android 14 `adjustResize` + `KeyboardAvoidingView behavior="height"` double-resize behavior on physical OPPO device. |
| **Dark / Light Appearance** | **PASS (Code)** | Full semantic palettes `DARK_PALETTE` (`#101713`, `#43D17D`) and `LIGHT_PALETTE` (`#F4F8F5`, `#199A53`) toggled live in `Settings` (`theme.ts#L28-L84`). | Verify Light Mode contrast visually on physical screen (e.g., `warningSoft` cards in light mode). |
| **Loading Indicators** | **PASS** | Async buttons (`Create Account`, `Sign In`, `Verify`, `Unlock`, `Backup`, `Breach Scan`, `Sessions`, `Change Master Password`) show spinners & guard against double-taps (`useRef` locks on `register.tsx`, `login.tsx`, `backup.tsx`). | Registration additionally shows live progress text (`progressText`) during 600k PBKDF2 + server creation. |
| **Empty States** | **PASS** | Explicit empty states on `Dashboard`, `VaultTabScreen`, `TypedVaultList`, `VaultItemDetail` ("not found"), and `SecurityCenter` ("No recent server audit events loaded"). | `VaultTabScreen` includes direct CTA (`Create New Credential`). |
| **Error Messages** | **NEEDS ATTENTION** | Rich inline/field/banner errors across `register.tsx`, `backup.tsx`, `api.ts` (`ApiError`), and `account.tsx`. | `401` session expiration (`handleSessionExpired`) sets `syncError` without displaying it on `/welcome` or `login.tsx`. **Fix:** Render `syncError` alert banner on `/welcome` & `login.tsx`. |
| **Accessibility** | **NEEDS ATTENTION** | `Select-String` across all app/src files found **only 1** accessibility attribute (`register.tsx#L270` `accessibilityRole="alert"`). | Icon-only `Pressable` controls (eye toggles, copy icons, lock, refresh, star, back, `+`/`-`) lack `accessibilityRole="button"` & `accessibilityLabel`, impairing TalkBack navigation. **Fix:** Add explicit `accessibilityLabel` and `accessibilityRole` across `ui.tsx` and icon buttons. |
| **Small-Screen Compatibility** | **PASS (Code)** | All screens wrap content inside `ScreenShell` `ScrollView`; horizontal `ScrollView` used for filter/category/card-brand chips; `numberOfLines={1}` prevents overflow on titles/emails. | Generator row buttons and Card expiration 3-column inputs (`edit.tsx#L198-L208`) should be checked at narrow widths / large OS font scaling (`fontScale`). |

---

## Overall Android Release Readiness Assessment

### **Assessment: CONDITIONALLY READY FOR DEVICE BETA / VALIDATION — FIX 4 RECOMMENDED ITEMS BEFORE PUBLIC GOOGLE PLAY PRODUCTION**

**What Is Strong Today:**
- **Zero-knowledge security & cryptographic foundation are production-grade:** `PBKDF2-HMAC-SHA256` (600k passes via off-thread `VaultifyCryptoModule.kt`), `AES-256-GCM` with AAD isolation, `SecureStore` biometric key-wrapping, atomic `.enc.json`/`.bak` snapshot persistence, `FLAG_SECURE`, release-only HTTPS enforcement, `allowBackup="false"` + full Android 12+ data extraction exclusions, sanitized non-secret logging, and self-contained `.vaultify.json` backup/restore all pass `tsc --noEmit` and `40/40` Vitest tests.
- **Production build & live backend wiring:** `app-release.apk` (`78.7 MB`) is compiled and upload-signed, targets `https://vaultify-qs6r.onrender.com/api`, and live `GET /api/health` responds `200 OK` with PostgreSQL connected.

**Blockers / Gaps Requiring Resolution Before Public Play Store Release:**
1. **[Must Fix – Data Loss Bug] Identity Edit Field Preservation (`apps/mobile/app/vault/edit.tsx`):** Add inputs or preserve `city`, `state`, `postalCode`, `country`, and `dateOfBirth` when editing identities so mobile edits never drop web/backup-imported fields.
2. **[Must Fix – UX / Cold Start] Render Timeout Tolerance (`apps/mobile/src/services/api.ts`):** Raise `checkHealth` (`8s` → `30–35s`) and `DEFAULT_API_TIMEOUT_MS` (`15s` → `35s`) because Render free-tier cold wakes (~`19s` observed) exceed the current timeouts.
3. **[Should Fix – UX] Session Expiration Banner (`apps/mobile/app/welcome.tsx`, `login.tsx`):** Surface `syncError` (`"Session expired. Please sign in again."`) when `handleSessionExpired()` redirects to `/welcome`.
4. **[Should Fix – Accessibility & Polish] TalkBack Labels & Touch Targets (`ui.tsx`, screens):** Add `accessibilityRole="button"` + `accessibilityLabel` on icon-only controls and meet `48dp` minimum hit targets; execute and sign off the **Phase 4 OPPO A3x 5G (Android 14) manual hardware checklist** above before store submission.


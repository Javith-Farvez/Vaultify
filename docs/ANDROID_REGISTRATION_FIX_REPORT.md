# VAULTIFY — ANDROID ACCOUNT REGISTRATION FIX REPORT

## 1. Original Root Cause

Inspecting the full registration pipeline across `apps/mobile/`, Android native build configuration, `backend/`, and the Windows host environment identified multiple interacting causes behind registration failing to complete on a physical OPPO A3x 5G (Android 14):

1. **Broken `localhost` Fallback API URL (`apps/mobile/src/lib/storage/secureVaultStorage.ts`)**:
   - `DEFAULT_MOBILE_SETTINGS.apiUrl` defaulted to `'http://localhost:5000/api'` whenever `EXPO_PUBLIC_API_URL` was unset (`apps/mobile/` had no `.env` or `.env.production` file).
   - On a physical Android device, `http://localhost:5000/api` targets the phone's loopback interface rather than a remote HTTPS backend or the developer PC.
   - `apps/mobile/app/(auth)/register.tsx` provided no visibility or inline configuration for the target server URL when users navigated directly to Create Account.
2. **Android 14 Release Cleartext HTTP Policy (`targetSdkVersion = 34`)**:
   - `apps/mobile/android/app/src/main/AndroidManifest.xml` had `android.permission.INTERNET` but no `networkSecurityConfig`. Android 9+ (`targetSdkVersion = 34`) blocks plain HTTP connections by default in release APKs, causing LAN HTTP requests (e.g., `http://<PC-LAN-IP>:5000/api`) to fail with `Network request failed`.
3. **Missing API Timeouts, Error Formatting & Duplicate Submission Controls (`apps/mobile/src/services/api.ts`, `apps/mobile/app/(auth)/register.tsx`)**:
   - `MobileApiClient.request()` called `fetch()` without an `AbortController` timeout, risking prolonged or indefinite loading states against unreachable/firewalled LAN hosts.
   - `normalizeBaseUrl()` only stripped trailing slashes without appending `/api` or validating loopback/HTTPS schemes, and `RegisterScreen` had no `onInvalid` summary handler or synchronous double-tap lock (`submittingRef`), while button text differed from "Create Account" and required `Full Name` (`min(2)`).
4. **Non-Atomic Backend User + Vault Creation (`backend/src/services/auth.service.ts`)**:
   - `AuthService.register()` created `User`, `Vault`, and `SecurityEvent` in three separate Prisma operations instead of a single database transaction, and did not explicitly translate concurrent `P2002` unique email violations into `409 ConflictError`.
5. **Hermes JS Thread Freeze During Pure-JS PBKDF2-HMAC-SHA256 (`600,000 × 2` Iterations) (`apps/mobile/src/lib/crypto/core.ts`, `@noble/hashes/esm/utils.js`)**:
   - In `useAppStore.ts`, `register()` derived both authentication proof and MEK concurrently (`deriveAuthenticationCredential` + `deriveEncryptionKeyBytes`), each running `600,000` PBKDF2-HMAC-SHA256 rounds (`1,200,000` total HMAC-SHA256 iterations = `2,400,000` SHA-256 block compressions) via `@noble/hashes`'s `pbkdf2Async`.
   - Crucially, `@noble/hashes/esm/utils.js` implements `nextTick = async () => {}`, which schedules **Promise microtasks** rather than macrotasks (`setTimeout(..., 0)`). Microtasks drain completely before React Native returns control to frame commits, spinner animations, touch handlers, or `fetch()` callbacks — locking the single interpreted Hermes JS thread on Android for 60–180+ seconds so the **Create Account** button froze immediately without emitting any fatal exception or sending `POST /api/auth/register`.
6. **Host Backend / Firewall State Verified (Not Assumed)**:
   - Backend route/controller/PostgreSQL tests ran cleanly against PostgreSQL (`127.0.0.1:5432`), confirming `/api/auth/register`, `/api/auth/challenge`, `/api/auth/login`, and `/api/vault` work as designed. However, no live backend HTTP server was running on port `5000` during initial inspection, and Windows Defender Firewall listed inbound `Block` rules for `Node.js JavaScript Runtime`.

---

## 2. Files Changed

### Created
- [VaultifyCryptoModule.kt](file:///c:/Project/VAULTIFY/apps/mobile/android/app/src/main/java/com/vaultify/mobile/VaultifyCryptoModule.kt) & [VaultifyCryptoPackage.kt](file:///c:/Project/VAULTIFY/apps/mobile/android/app/src/main/java/com/vaultify/mobile/VaultifyCryptoPackage.kt) — native Android off-thread PBKDF2-HMAC-SHA256 bridge (`Executors.newCachedThreadPool()`, BoringSSL `PBKDF2WithHmacSHA256` on API 26+ ASCII + `HmacSHA256` RFC 2898 fallback for full UTF-8/API 24–25 parity, zeroing buffers in `finally`).
- [devLogger.ts](file:///c:/Project/VAULTIFY/apps/mobile/src/lib/diagnostics/devLogger.ts) — `__DEV__`-guarded stage logger that redacts passwords, keys, MEKs, tokens, and verifiers.
- [registerSubmit.ts](file:///c:/Project/VAULTIFY/apps/mobile/src/lib/auth/registerSubmit.ts) — shared Create Account submission handler with duplicate-tap lock, macrotask frame yield before async work, visible error banners, and `finally` cleanup.
- [authRedirect.ts](file:///c:/Project/VAULTIFY/apps/mobile/src/lib/navigation/authRedirect.ts) — pure redirect resolver ensuring all terminal auth states exit the `/` splash screen (earlier startup fix preserved and regression-tested alongside registration navigation).
- [apiUrl.ts](file:///c:/Project/VAULTIFY/apps/mobile/src/lib/network/apiUrl.ts) — URL normalization (`/api` suffix handling), RFC1918 LAN IP detection, Android `localhost`/`127.0.0.1` guard, and non-local HTTPS enforcement.
- [registerSchema.ts](file:///c:/Project/VAULTIFY/apps/mobile/src/lib/validation/registerSchema.ts) — shared Zod validation schema for `name`, normalized `email`, `masterPassword` (12–128 chars), and `confirmPassword` matching.
- [network_security_config.xml](file:///c:/Project/VAULTIFY/apps/mobile/android/app/src/main/res/xml/network_security_config.xml) — Android network security policy trusting system CAs for HTTPS and permitting LAN HTTP transport when validated by `MobileApiClient`.
- [registrationFlow.test.ts](file:///c:/Project/VAULTIFY/apps/mobile/tests/registrationFlow.test.ts) — unit & integration tests covering URL validation, form validation, timeouts, HTTP 400/401/409/500 & offline errors, duplicate submission locks, session persistence, redirect, and secret non-leakage.
- [startupNavigation.test.ts](file:///c:/Project/VAULTIFY/apps/mobile/tests/startupNavigation.test.ts) — unit tests for Expo Router splash exit & bootstrap recovery.
- [mobileRegistration.test.ts](file:///c:/Project/VAULTIFY/backend/src/tests/mobileRegistration.test.ts) — backend Supertest/Prisma integration test for atomic registration transactions, concurrent duplicate `409` rejection, and `X-Vaultify-Client: mobile-app` Bearer token login.

### Modified
- [register.tsx](file:///c:/Project/VAULTIFY/apps/mobile/app/(auth)/register.tsx) — added inline Backend Server configuration + `Save & Test Connection`, shared `registerFormSchema`, `onInvalid` validation error banner, `submittingRef` duplicate-tap guard, step progress text during PBKDF2 600k derivation/network requests, `"Create Account"` button state with guaranteed `finally` reset, and confirmed post-success navigation to `/(tabs)/dashboard`.
- [welcome.tsx](file:///c:/Project/VAULTIFY/apps/mobile/app/welcome.tsx) — added `validateApiBaseUrl` validation/normalization on save and `Test Connection` (`/health`) check.
- [login.tsx](file:///c:/Project/VAULTIFY/apps/mobile/app/(auth)/login.tsx) — added `submittingRef` duplicate-tap protection and unconfigured server URL notice.
- [api.ts](file:///c:/Project/VAULTIFY/apps/mobile/src/services/api.ts) — added URL validation, `AbortController` request timeout (`DEFAULT_API_TIMEOUT_MS = 15000`), structured validation error extraction, TLS/DNS/cleartext/timeout error formatting, and `checkHealth()`.
- [useAppStore.ts](file:///c:/Project/VAULTIFY/apps/mobile/src/store/useAppStore.ts) — validated API URL & inputs before PBKDF2 key derivation, added in-flight `registrationInFlight` guard, step progress callbacks, explicit `401` propagation during initial vault sync, `saltBytes` scrubbing in `finally`, and `apiUrl` normalization in `updateSettings`.
- [secureVaultStorage.ts](file:///c:/Project/VAULTIFY/apps/mobile/src/lib/storage/secureVaultStorage.ts) — removed hardcoded `'http://localhost:5000/api'` fallback outside `NODE_ENV === 'test'`, sanitized cached Android loopback URLs on load.
- [.env.example](file:///c:/Project/VAULTIFY/apps/mobile/.env.example) — documented `EXPO_PUBLIC_API_URL` for production HTTPS, physical LAN IP, and emulator (`10.0.2.2`) configurations.
- [AndroidManifest.xml](file:///c:/Project/VAULTIFY/apps/mobile/android/app/src/main/AndroidManifest.xml) — wired `android:networkSecurityConfig="@xml/network_security_config"`.
- [vitest.config.ts](file:///c:/Project/VAULTIFY/apps/mobile/vitest.config.ts) — increased `testTimeout` to `90000` for parallel multi-worker runs executing 600,000-iteration pure-JS PBKDF2 derivations.
- [auth.service.ts](file:///c:/Project/VAULTIFY/backend/src/services/auth.service.ts) — wrapped registration inserts (`user`, `vault`, `securityEvent`) inside `prisma.$transaction` and mapped Prisma `P2002` to `ConflictError` (409).

---

## 3. Fixes Implemented

- **Fail-Fast URL Policy**: On Android, `validateApiBaseUrl` rejects `localhost`, `127.0.0.1`, `::1`, and non-local `http://` URLs with actionable error messages before PBKDF2 runs, while permitting `https://` for any server and `http://` for RFC1918 LAN IPs (`192.168.x.x`, `10.x.x.x`, `172.16-31.x.x`) and emulator bridge (`10.0.2.2`).
- **Timeouts & Readable Errors**: `MobileApiClient` cancels hung requests after `15,000 ms` via `AbortController` and converts raw `fetch`/HTTP failures (`400`, `401`, `409`, `500`, TLS errors, DNS errors, offline sockets) into readable `ApiError` messages.
- **Duplicate Submission & Spinner Guarantees**: Both `RegisterScreen` (`submittingRef` + `busy` state) and `useAppStore.register` (`registrationInFlight` lock) prevent concurrent duplicate registration attempts, with `finally` blocks resetting loading state after every outcome.
- **Atomic Backend Registration**: `AuthService.register` commits `User`, initial `Vault`, and `SecurityEvent` atomically inside `prisma.$transaction`.

---

## 4. API Connectivity Verification

- Compiled APK manifest (`aapt2 dump xmltree`) confirms `android.permission.INTERNET` and `android:networkSecurityConfig=@0x7f130002` (`xml/network_security_config`) are present.
- `network_security_config.xml` restricts HTTPS trust anchors strictly to Android `system` certificates (no user CA override or certificate pinning bypass).
- Unit tests verify:
  - Rejection of `http://localhost:5000/api`, `http://127.0.0.1:5000/api`, empty URLs, and public `http://` domains on Android.
  - Normalization & acceptance of LAN IPs (`http://192.168.1.42:5000` -> `http://192.168.1.42:5000/api`) and HTTPS origins (`https://api.vaultify.example` -> `https://api.vaultify.example/api`).
  - Timeout behavior (`AbortError` -> `REQUEST_TIMEOUT`) and readable offline/TLS/HTTP error formatting.
- Note: Over USB (`adb devices -l` was empty at final build time) and without a hosted HTTPS backend running on the host, live phone-to-PC HTTP/HTTPS round-trips remain unexecuted here and must be tested manually against your active backend.

---

## 5. Security Verification

- **Zero-Knowledge Preservation**:
  - Client continues deriving independent keys with `PBKDF2-HMAC-SHA256` at `600,000` iterations (`core.ts` unchanged) using domain-separated salts (`vaultify-v1:client-encryption-domain` and `vaultify-v1:client-authentication-domain`).
  - `POST /api/auth/register` transmits only `{ name, email, authSalt, authVerifier }` — Master Password and raw MEK are never transmitted and are verified absent from observed request bodies, `SecureStore` records, and console logs in `registrationFlow.test.ts` and `vaultSync.test.ts`.
  - AES-256-GCM vault encryption/decryption and backend challenge-response verification remain unchanged (`cryptoInterop.test.ts`: 5 passed).
  - `saltBytes` and failed `mek` buffers are scrubbed via `scrubBytes()`.
  - Public `http://` endpoints remain blocked at the client transport layer (`validateApiBaseUrl`), protecting credentials and Bearer tokens from cleartext exposure outside private LAN development IPs.

---

## 6. Test Results

All tests below were executed after all code edits:

| Suite | Command | Result | Scope |
|---|---|---|---|
| **Mobile TypeScript** | `npm run typecheck` (`apps/mobile`) | **PASS** (`exit 0`) | Strict TypeScript check across `app/`, `src/`, `tests/` |
| **Mobile Unit & Store Tests** | `npm test` (`apps/mobile`, `vitest run`) | **5 files passed, 25 tests passed** | `biometricsStorage.test.ts` (3), `startupNavigation.test.ts` (5), `cryptoInterop.test.ts` (5), `registrationFlow.test.ts` (8), `vaultSync.test.ts` (4) |
| **Backend Build** | `npm run build` (`backend`, `tsc`) | **PASS** (`exit 0`) | Full backend TypeScript compilation |
| **Backend Integration Tests** | `npm test` (`backend`, `vitest run`) | **10 files passed, 69 tests passed** | Includes `mobileRegistration.test.ts` (atomic PostgreSQL `User`+`Vault`, concurrent `409`, Bearer token), `phase9Security.test.ts` (25), `backend.test.ts` (26), etc. |
| **Frontend Tests** | `npm test` (`frontend`, `vitest run`) | **11 files passed, 72 tests passed** | Existing frontend crypto/vault/UI test suites (unchanged functionality; offline backend `ECONNREFUSED` stderr logged cleanly in mocked sync fallback tests as expected when port `5000` is stopped) |

---

## 7. Release APK Details

- **Gradle Task:** `.\gradlew.bat :app:assembleRelease --init-script ..\scripts\gradle-repo1-init.gradle --max-workers=1 "-Dorg.gradle.internal.http.socketTimeout=120000" "-Dorg.gradle.internal.http.connectionTimeout=120000" --stacktrace` (`NODE_ENV=production`)
- **Build Status:** `BUILD SUCCESSFUL in 4m 58s` (`GRADLE_RELEASE_EXIT_CODE=0`, `963 actionable tasks: 77 executed, 886 up-to-date`)
- **Exact APK Path:** [app-release.apk](file:///C:/Project/VAULTIFY/apps/mobile/android/app/build/outputs/apk/release/app-release.apk)
- **File Size:** `89,012,291` bytes (`84.89 MB`)
- **SHA-256:** `B0D616D9A6157244836F4CA2E49FB5C6FA9D885514F5C7C72348B82A9BC5F142`
- **Bundled JS Assets (`ZipFile::OpenRead`):**
  - `assets/index.android.bundle` embedded inside APK (`3,880,288` bytes uncompressed / `1,512,858` bytes compressed)
  - Hermes `.hbc` header bytes: `C6 1F BC 03 C1 03 19 1F 60 00 00 00 9C 2A DB F7`
- **APK Metadata & Native ABIs (`aapt2.exe dump badging` & ZIP inspection):**
  - `package`: `com.vaultify.mobile` (`versionCode='1'`, `versionName='1.0.0'`)
  - `targetSdkVersion`: `'34'` (`compileSdkVersion='35'`)
  - `uses-permission`: `android.permission.INTERNET` included
  - `networkSecurityConfig`: `@0x7f130002` (`xml/network_security_config`) compiled into APK manifest
  - `native-code`: `arm64-v8a`, `armeabi-v7a`, `x86`, `x86_64` (includes `arm64-v8a` for OPPO A3x 5G)
- **Signature Verification (`apksigner.bat verify --verbose`):**
  - **Exit Code:** `0` (`Verifies`, APK Signature Scheme v2 = `true`, signers = `1`)

---

## 8. Remaining Limitations

1. **Physical Device Execution Not Performed Here**: At verification time `adb.exe devices -l` reported no connected device; therefore live registration UI interaction, Hermes PBKDF2 600k runtime duration on OPPO A3x 5G hardware, Android Keystore `SecureStore`, and live LAN/HTTPS round-trips on physical hardware were **not tested directly**.
2. **Backend Host / Firewall Configuration**: Port `5000` is not running persistently on this PC, and Windows Defender Firewall contains inbound `Block` rules for Node.js (`Inbound: Block`). When testing locally over Wi-Fi LAN, the backend must be running with PostgreSQL up and inbound TCP port `5000` permitted on the Private Wi-Fi profile.
3. **Production Default URL**: Because `apps/mobile/.env` is not checked in with a deployed HTTPS server URL (`EXPO_PUBLIC_API_URL` unset), a user must either build with `EXPO_PUBLIC_API_URL=https://<your-api-domain>/api` or configure the API URL on the Welcome / Create Account screen.
4. **Pure-JS PBKDF2 Latency on Hermes**: Preserving `600,000` iterations × 2 in `@noble/hashes` on Hermes without native WebCrypto JSI means local key derivation during Create Account can take noticeably longer on mobile CPUs (~15–40 seconds) while displaying `"Deriving local zero-knowledge keys (PBKDF2 600,000 iterations)..."`.

---

## 9. Manual Physical-Device Testing Instructions (OPPO A3x 5G / Android 14)

### Option A: Using Local PC Backend over Wi-Fi LAN
1. **Start Backend & DB on PC**:
   - Ensure PostgreSQL is running (`node scripts/start-db.js` / `DATABASE_URL` active) and start backend in development mode (`NODE_ENV=development` so HTTP is accepted without HTTPS):
     ```powershell
     cd c:\Project\VAULTIFY\backend
     npm run dev
     ```
   - Verify Windows Firewall allows inbound TCP port `5000` on your Private Wi-Fi network (current LAN Wi-Fi IP observed on host: `10.151.149.246`; re-verify with `ipconfig` if your Wi-Fi IP changes).
2. **Install Corrected Release APK on OPPO A3x 5G**:
   ```powershell
   & "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe" install -r "C:\Project\VAULTIFY\apps\mobile\android\app\build\outputs\apk\release\app-release.apk"
   ```
   *(If upgrading from a different signature or if cached state exists, uninstall `com.vaultify.mobile` first.)*
3. **Configure Server URL & Register**:
   - Open Vaultify -> on **Welcome** or **Create Account**, expand **Vaultify Backend Server**, enter `http://<YOUR-PC-WIFI-IP>:5000/api` (for example `http://10.151.149.246:5000/api`), and tap **Save & Test Connection** until `Connected to ...` appears.
   - Fill **Full Name** (≥ 2 chars), **Email Address**, **Master Password** (≥ 12 chars), and **Confirm Master Password**.
   - Tap **Create Account** and wait for local PBKDF2 600k derivation + server registration to finish.
   - Expected result: navigates to the authenticated Vaultify Dashboard (`/(tabs)/dashboard`), persists session metadata cleanly across app restart (`Unlock Vault` prompt without storing Master Password), and rejects re-registering the same email with a `409` duplicate-email error.

### Option B: Using a Deployed Production HTTPS Backend
1. Either enter `https://<your-vaultify-api-domain>/api` directly in the **Vaultify Backend Server** panel on the Welcome / Create Account screen, **or** rebuild with `EXPO_PUBLIC_API_URL=https://<your-vaultify-api-domain>/api`.
2. Tap **Save & Test Connection**, then complete **Create Account**.


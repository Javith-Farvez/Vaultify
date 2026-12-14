# Vaultify Phase 2F – Process 7: Physical Android Device Testing Report

**Date:** 2026-12-14  
**Branch:** `migration/expo-sdk-54-16kb` (commit `399a512`)  
**Target Physical Device:** OPPO A3x 5G (`CPH2681`, ADB serial `IJAEYPPFHA59TKZ5`)  
**Reference 16 KB Emulator:** `Vaultify_16KB_Test` (`emulator-5554`, Android API 36, `x86_64`, `PAGESIZE=16384`)  
**Tested Artifact:** `apps/mobile/android/app/build/outputs/apk/release/app-release.apk`  
- Size: `78,703,440` bytes  
- SHA-256: `664B8DAA8FF79C949DCD9AF70BA12707715AC8EFB5201E573DE28CB99261D096`  
- Package: `com.vaultify.mobile` (`versionCode=1`, `versionName=1.0.0`, `minSdk=24`, `targetSdk=36`)  

---

## 1. Executive Summary

Physical device installation, cold launch, and native `arm64-v8a` runtime initialization on the **OPPO A3x 5G (`IJAEYPPFHA59TKZ5`)** passed cleanly with zero fatal exceptions. However, two constraints bounded automated end-to-end physical-device testing during Process 7:

1. **Physical Hardware Page Size (`4096` bytes):** The OPPO A3x 5G runs **Android 14 (SDK 34)** on `arm64-v8a` with `getconf PAGESIZE = 4096` (4 KB pages). Therefore, physical OPPO testing proves Android 14 / `arm64-v8a` compatibility, NOT physical 16 KB page-size runtime execution. 16 KB page-size runtime verification rests on `Vaultify_16KB_Test` (`PAGESIZE=16384`, API 36, `x86_64`) and static ELF/ZIP alignment checks.
2. **Real User Data & Public Backend Constraint:** To preserve existing user accounts/data on the device and because public HTTPS cloud deployment is **BLOCKED** (Process 4: no external hosting CLI/credentials or production API domain), interactive authenticated flows requiring UI input, biometrics, or live HTTPS sync were left **NOT TESTED** and documented in the manual verification checklist below.

---

## 2. Device & Installation Verification

| Check | Command / Evidence | Result | Status |
|---|---|---|---|
| Device connection | `adb devices -l` -> `IJAEYPPFHA59TKZ5` (`product:CPH2681IN model:CPH2681 device:OP5EA7L1 transport_id:3`) | Authorized | **PASS** |
| OS & ABI properties | `MODEL=CPH2681`, `ANDROID_RELEASE=14`, `SDK=34`, `ABI=arm64-v8a` | Android 14 / `arm64-v8a` | **PASS** |
| Physical page size | `adb -s IJAEYPPFHA59TKZ5 shell getconf PAGESIZE` -> `4096` | 4 KB device (not 16 KB) | **PASS** (recorded) |
| Non-destructive upgrade install | `adb -s IJAEYPPFHA59TKZ5 install -r app-release.apk` -> `Performing Streamed Install` -> `Success` (`EXIT_OPPO_INSTALL=0`) | Upgraded `targetSdk=34` -> `targetSdk=36` cleanly | **PASS** |
| Cold launch | `adb -s IJAEYPPFHA59TKZ5 shell am start -W -n com.vaultify.mobile/.MainActivity` | `Status: ok`, `LaunchState: COLD`, `TotalTime: 5356`, `WaitTime: 5434`, `OPPO_PID=26103` | **PASS** |

---

## 3. Native `arm64-v8a` & JS Runtime Logcat Inspection

Logcat inspection after cold launch confirmed **`OPPO_FATAL_COUNT=0`** (no `FATAL EXCEPTION`, no `UnsatisfiedLinkError`, no `dlopen` failures).

Observed `DirectApkSoSource` loads from `base.apk!/lib/arm64-v8a`:
- `libc++_shared.so` — loaded `ok`
- `libjsi.so` — loaded `ok`
- `libfbjni.so` — loaded `ok`
- `libreactnative.so` — loaded `ok`
- `libreact_codegen_rnscreens.so` — loaded `ok`
- `libreact_codegen_rnsvg.so` — loaded `ok`
- `libreact_codegen_safeareacontext.so` — loaded `ok`
- `libappmodules.so` — loaded `ok`
- `libhermes.so` — loaded `ok`
- `libhermestooling.so` — loaded `ok`
- `libexpo-modules-core.so` — loaded `ok`
- `librnscreens.so` — loaded `ok`
- `libworklets.so` — loaded `ok`
- `libreanimated.so` — loaded `ok`
- `libgesturehandler.so` — loaded `ok`

Observed Expo / React Native startup logs:
- `ExpoModulesCore: ✅ AppContext was initialized`
- `ExpoModulesCore: ✅ JSI interop was installed`
- `ExpoModulesCore: ✅ Constants were exported`
- `ReactNativeJS: Running "main"`
- `[GESTURE HANDLER] Initialize gesture handler for root view`

---

## 4. Functional & Hardware Matrix

| Flow / Feature | Status | Notes |
|---|---|---|
| APK install & upgrade (`targetSdk=36`) | **PASS** | Non-destructive `-r` upgrade succeeded cleanly on Android 14 (`CPH2681`). |
| App cold startup & Hermes/JSI init | **PASS** | Launched in `5356 ms` (`TotalTime`) with zero fatal exceptions. |
| Native `arm64-v8a` `.so` loading (15 verified libs) | **PASS** | Hermes, Reanimated, Worklets, Gesture Handler, Screens, Expo Core all loaded `ok`. |
| Registration & Login (physical device UI) | **NOT TESTED** | Release build rejects cleartext HTTP and no public HTTPS backend is deployed yet (Process 4 **BLOCKED**). |
| Master Password unlock & SecureStore | **NOT TESTED** | Interactive verification deferred to manual test with test account to protect real device state. |
| Biometric prompt (`BiometricPrompt`) | **NOT TESTED** | Requires physical fingerprint/face interaction on the unlocked device. |
| Vault CRUD, offline persistence & sync | **NOT TESTED** | Requires authenticated session; backend + mobile API E2E was verified in Processes 5 & 6 (`liveBackendE2E`). |
| Encrypted SAF `.vaultify.json` backup & restore | **NOT TESTED** | Requires Android system Storage Access Framework UI interaction on hardware. |
| 16 KB page-size runtime verification | **PASS** (Emulator only) | Verified on `Vaultify_16KB_Test` (`PAGESIZE=16384`, API 36, `x86_64`); OPPO A3x 5G is `PAGESIZE=4096`. |

---

## 5. Manual Physical-Device Testing Checklist (Post-HTTPS Deployment)

Once the backend is deployed over HTTPS and configured via `EXPO_PUBLIC_API_URL` in production builds:
1. Open Vaultify on the OPPO A3x 5G and register a dedicated **test** account (avoid personal credentials until final release).
2. Verify Master Password unlock succeeds and an intentionally wrong Master Password fails cleanly without data exposure.
3. Enable Biometric Unlock in Settings, lock the vault, and authenticate using Android fingerprint/face prompt.
4. Create, view, edit, and delete a dummy login entry; verify immediate UI update.
5. Force-stop Vaultify from Android App Info, reopen, unlock, and confirm the dummy entry persists.
6. Export an encrypted `.vaultify.json` backup via SAF, verify record count, then restore it with the passphrase (and verify wrong-passphrase rejection).
7. Toggle Airplane Mode, create an offline dummy entry, reconnect to Wi-Fi/5G, and confirm sync clears pending state cleanly.


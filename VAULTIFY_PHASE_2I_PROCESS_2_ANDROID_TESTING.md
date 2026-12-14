# Vaultify Phase 2I – Process 2: Final Android Physical Device & 16 KB Emulator Report

**Date:** 2026-12-14  
**Package:** `com.vaultify.mobile` (`versionCode 1`, `versionName "1.0.0"`, `targetSdk 36`)  
**ADB Verification (`adb devices -l`):**
- Physical Phone: `IJAEYPPFHA59TKZ5` (`product:CPH2681IN model:CPH2681 device:OP5EA7L1 transport_id:14`) — **Connected**
- 16 KB Emulator: `emulator-5554` (`product:sdk_gphone16k_x86_64 model:sdk_gphone16k_x86_64 device:emu64xa16k transport_id:1`) — **Connected**

*(Note: No new APK/AAB was rebuilt because production signing and live HTTPS `EXPO_PUBLIC_API_URL` remain blocked; previously verified pre-production `app-release.apk` evidence is preserved without redundant re-testing.)*

---

## 1. Physical Device Results (`CPH2681` OPPO A3x 5G — Android 14 / SDK 34 / `arm64-v8a`)

- **Physical Page Size:** `getconf PAGESIZE` = **`4096` bytes** *(confirmed NOT a 16 KB hardware device — never claimed as 16 KB physical verification)*.

| Verification Item | Status | Observed Evidence |
|---|---|---|
| Release APK upgrade install (`adb -s IJAEYPPFHA59TKZ5 install -r`) | **PASS** | `Performing Streamed Install` -> `Success` (`exit 0`, upgraded cleanly to `targetSdk=36`) |
| Cold app launch (`com.vaultify.mobile/.MainActivity`) | **PASS** | `Status: ok`, `LaunchState: COLD`, `TotalTime: 5356 ms`, `PID: 26103` |
| Native `arm64-v8a` `.so` loading & startup logs | **PASS** | `OPPO_FATAL_COUNT=0`; 15 `arm64-v8a` libraries (`libreactnative.so`, `libhermes.so`, `libexpo-modules-core.so`, `libworklets.so`, `libreanimated.so`, `libgesturehandler.so`, etc.) loaded `ok`; `ReactNativeJS: Running "main"` |
| Registration, Login, Biometrics, Vault CRUD, SAF Backup/Restore, Logout on hardware UI | **NOT TESTED** | Release APK blocks cleartext HTTP (`cleartextTrafficPermitted="false"`) and awaits live HTTPS backend + interactive hardware session with dedicated test account |

---

## 2. Android 16 KB Emulator Results (`Vaultify_16KB_Test` — `emulator-5554`, API 36, `x86_64`)

- **Verified Kernel Page Size:** `getconf PAGESIZE` = **`16384` bytes** (`ro.build.version.sdk=36`, `ro.product.cpu.abi=x86_64`) — **PASS**

| Verification Item | Status | Observed Evidence |
|---|---|---|
| Release APK install (`emulator-5554`) | **PASS** | `Performing Streamed Install` -> `Success` |
| Cold startup & repeat force-stop launch | **PASS** | `TotalTime: 1773 ms`, `870 ms`, `1337 ms`; zero crashes |
| 16 KB Direct APK `.so` loading (`x86_64`) | **PASS** | `libreactnative.so`, `libhermes.so`, `libhermestooling.so`, `libexpo-modules-core.so`, `libworklets.so`, `libreanimated.so` loaded cleanly from `base.apk!/lib/x86_64/` |
| Onboarding, navigation, Zod validation & PBKDF2-600k register submit | **PASS** | Executed PBKDF2-600k + HTTPS failure handling cleanly with 0 crashes |
| `expo-secure-store` persistence across `am force-stop` | **PASS** | Saved endpoint restored cleanly across force-stop cold restart |
| `FLAG_SECURE` screen-capture protection | **PASS** | `MainActivity` confirmed `SECURE` window flag & protected `screencap` |
| Post-auth Vault CRUD, Biometrics, Backup/Restore, Logout on 16 KB emulator | **NOT TESTED** | Blocked without reachable HTTPS backend & enrolled emulator fingerprint |


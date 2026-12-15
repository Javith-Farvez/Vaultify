# VAULTIFY – FINAL RELEASE ARTIFACT AUDIT

**Project:** `C:\Project\VAULTIFY`  
**Expected Application ID:** `com.vaultify.mobile`  
**Expected Production API:** `https://vaultify-qs6r.onrender.com/api`  
**Expected Signing Keystore:** `C:\Vaultify-Keys\vaultify-upload-key.p12` (alias: `vaultify-upload`)  
**Expected Release Certificate SHA-256:** `DC:60:DC:89:2E:0A:F0:DF:51:21:8E:23:70:C2:CC:BE:19:97:E9:1E:19:47:05:82:F6:39:26:46:5E:16:58:9D`

---

## Executive Artifact Status

- **Final Post-Fix Signed APK (`app-release.apk`) & AAB (`app-release.aab`):** **PASS — GENERATED, SIGNED, ALIGNED & PRODUCTION-VERIFIED** (`2026-12-15 11:53`).
- **Pre-Fix Release Backup (`2026-12-14` builds):** Safely preserved outside Git at `C:\Vaultify-Release-Backups\20261215-103500`.

---

## Production Environment & Signing Verification

- **Production Environment File (`apps/mobile/.env.production`):** **PASS**
  - `EXPO_PUBLIC_API_URL=https://vaultify-qs6r.onrender.com/api`
  - `EXPO_PUBLIC_WEB_URL=`
  - No LAN IP, localhost API URL, or secrets.
- **Upload Keystore (`C:\Vaultify-Keys\vaultify-upload-key.p12`):** **PASS** — Exists; Gradle release signing strictly enforces `VAULTIFY_UPLOAD_*` environment variables with no `debug.keystore` fallback (`apps/mobile/android/app/build.gradle#L152-L183`).

---

## Android Release APK (`apps/mobile/android/app/build/outputs/apk/release/app-release.apk`)

| Check | Command / Evidence | Result |
|---|---|---|
| Existence & Size | `Get-Item` | **PASS** — `78,726,400` bytes (`2026-12-15T11:53:16.1086111+05:30`) |
| File SHA-256 | `Get-FileHash -Algorithm SHA256` | `261D09225F7CFA1E6E0A9075CB9BD3D8C50CCAA093C949937177C2B6CBFA93E0` |
| Signature (`apksigner`) | `apksigner.bat verify --verbose --print-certs` | **PASS** — `Verifies` (`v2 scheme: true`), `CN=Vaultify Developer`, SHA-256 `dc60dc892e0af0df51218e2370c2ccbe1997e91e19470582f63926465e16589d` (matches expected!) |
| 16 KB ZIP Alignment (`zipalign`) | `zipalign.exe -c -P 16 -v 4` | **PASS** — `Verification successful` |
| Package & SDK (`aapt2 dump badging`) | `aapt2.exe dump badging` | **PASS** — `com.vaultify.mobile`, `versionName='1.0.0'`, `versionCode='1'`, `compileSdkVersion='36'`, `targetSdkVersion='36'`, `application-label:'Vaultify'` |
| Permissions (`aapt2 dump badging`) | Inspected `uses-permission` entries | **PASS** — `INTERNET`, `USE_BIOMETRIC`, `USE_FINGERPRINT`, `VIBRATE`, `RECEIVE_BOOT_COMPLETED`, `POST_NOTIFICATIONS`, `READ_MEDIA_IMAGES (maxSdkVersion 33)`, `DETECT_SCREEN_CAPTURE`, `ACCESS_NETWORK_STATE`, `WAKE_LOCK`; NO `READ_EXTERNAL_STORAGE`, `WRITE_EXTERNAL_STORAGE`, or `SYSTEM_ALERT_WINDOW` |
| Production Hermes Bundle | Inspected `4,414,456`-byte `assets/index.android.bundle` | **PASS** — Contains `https://vaultify-qs6r.onrender.com/api`, `Two-Factor Auth (2FA)`, `Session expired`, and `State / Region`; zero LAN IP (`10.151.149.246`) |
| Physical Device Install (`OPPO A3x 5G`) | `adb shell dumpsys package com.vaultify.mobile` | **PASS** — Installed at `2026-12-15 12:46:34` (`signatures:[5617595a]`, `targetSdk=36`) |

---

## Android Release App Bundle (`apps/mobile/android/app/build/outputs/bundle/release/app-release.aab`)

| Check | Command / Evidence | Result |
|---|---|---|
| Existence & Size | `Get-Item` | **PASS** — `43,772,460` bytes (`2026-12-15T11:53:17.3227044+05:30`) |
| File SHA-256 | `Get-FileHash -Algorithm SHA256` | `F25DAA6D404592DA26E2D2B0440B3B5E57F8EA4D2C09F24981535AF5825D052C` |
| Bundle Certificate | `keytool -printcert -jarfile app-release.aab` | **PASS** — `CN=Vaultify Developer`, `SHA384withRSA` (`3072-bit RSA`), SHA-256 `DC:60:DC:89:2E:0A:F0:DF:51:21:8E:23:70:C2:CC:BE:19:97:E9:1E:19:47:05:82:F6:39:26:46:5E:16:58:9D` (matches expected!) |
| Structure & Native Libs | Zip inspection | `base/manifest/AndroidManifest.xml` present; `80` `.so` libraries packaged |

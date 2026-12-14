# Vaultify Phase 2H – Process 3: Production Release Build Report

**Date:** 2026-12-14  
**Package / Version:** `com.vaultify.mobile` (`versionCode 1`, `versionName "1.0.0"`, `minSdk 24`, `targetSdk 36`, Expo SDK `54.0.38`, RN `0.81.5`, NDK `28.2.13676358`)  

---

## 1. Production Build Gate Status

**Production Release Build Status:** **BLOCKED**

Two mandatory external prerequisites are missing, so a genuine production-signed release APK/AAB was **NOT** built or falsely labelled as production-ready:
1. **Verified Production HTTPS API URL (`EXPO_PUBLIC_API_URL`):** **BLOCKED** (Phase 2G Render backend provisioning requires external account authorization and managed PostgreSQL).
2. **Production Upload Keystore (`signingConfigs.release`):** **BLOCKED** (Phase 2H Process 2 found only `debug.keystore`; release signing requires user-authorized keystore generation).

---

## 2. Pre-Build Configuration Verification (Non-Blocked Hardening Controls)

Verified in `apps/mobile/android/`:
- **Package ID & Version (`app/build.gradle`, `app.json`):** `com.vaultify.mobile`, `versionCode 1`, `versionName "1.0.0"`. — **PASS**
- **Permissions (`AndroidManifest.xml`):** Only `INTERNET`, `USE_BIOMETRIC`, `USE_FINGERPRINT`, `VIBRATE`; `READ_EXTERNAL_STORAGE` & `WRITE_EXTERNAL_STORAGE` stripped (`tools:node="remove"`). — **PASS**
- **Release Network Security (`res/xml/network_security_config.xml`):** `<base-config cleartextTrafficPermitted="false">` trusting system CAs only. — **PASS**
- **Backup Restrictions (`AndroidManifest.xml`, `res/xml/data_extraction_rules.xml`):** `allowBackup="false"`, `fullBackupContent="false"`, cloud/device extraction rules exclude `root`, `file`, `database`, `sharedpref`, `external`. — **PASS**
- **R8, Resource Shrinking & Packaging (`gradle.properties`):** `enableProguardInReleaseBuilds=true`, `enableShrinkResourcesInReleaseBuilds=true`, `enablePngCrunchInReleaseBuilds=true`, `expo.useLegacyPackaging=false`, `newArchEnabled=true`, `hermesEnabled=true`. — **PASS**

---

## 3. Historical Pre-Production Artifacts (Debug-Signed Only — Not for Play Upload)

Previously built and verified artifacts (`Phase 2E.2` / `Phase 2F Process 8`, signed strictly with `CN=Android Debug`, empty production `EXPO_PUBLIC_API_URL`):

| Artifact | Path | Size | SHA-256 | Historical Verification |
|---|---|---:|---|---|
| Release APK *(debug-signed)* | `apps/mobile/android/app/build/outputs/apk/release/app-release.apk` | `78,703,440` bytes | `664B8DAA8FF79C949DCD9AF70BA12707715AC8EFB5201E573DE28CB99261D096` | `zipalign -c -P 16 -v 4` **PASS**; `assets/index.android.bundle` (`4,391,492` bytes) **PASS**; 64-bit ELF: **`40/40` PASS** (`0` fail); 32-bit ELF: `10` pass / `30` fail; `apksigner` **PASS** (`CN=Android Debug`) |
| Release AAB *(debug-signed)* | `apps/mobile/android/app/build/outputs/bundle/release/app-release.aab` | `43,760,180` bytes | `15846E2EB54C6834F4891E9D35613E06F1830B86A4CEFEA3946A3762A1FF9083` | `base/lib/` 64-bit ELF: **`40/40` PASS** (`0` fail); 32-bit ELF: `10` pass / `30` fail; debug-signed only |
| Debug APK | `apps/mobile/android/app/build/outputs/apk/debug/app-debug.apk` | `181,508,305` bytes | `24BB09BD1E2DC71E6718A61A08A9119E28488BC722C7F24333643B3E57DB4A5E` | Local debug artifact |

Once `EXPO_PUBLIC_API_URL=https://<deployed-api>/api` and `signingConfigs.release` are supplied, execute `.\gradlew assembleRelease bundleRelease` in `apps/mobile/android` and verify signature, `zipalign -c -P 16 -v 4`, and 64-bit ELF alignment before Play Console submission.


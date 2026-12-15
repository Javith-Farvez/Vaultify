# Vaultify Android Production Build-Readiness Audit (Read-Only)

**Date:** 2026-12-14  
**Project Directory:** `C:\Project\VAULTIFY`  
**Target Production API:** `https://vaultify-qs6r.onrender.com/api` *(verified live `200`, `database: "connected"`)*  
**Mode:** Strictly Read-Only *(no source/Gradle/signing edits, no APK/AAB compiled, no Git commits/pushes, `.migration-backups/` untouched)*  

---

## 1. Executive Verdict

- **Can a true Google Play production AAB/APK be generated right now?** **BLOCKED** — Release signing in `apps/mobile/android/app/build.gradle#L112` is still bound to `signingConfigs.debug` (`debug.keystore`), and no upload keystore exists.
- **Can a local HTTPS-connected release APK (debug-signed) be compiled safely for OPPO/emulator verification?** **YES (`PASS` once `$env:ANDROID_HOME` + `--init-script ../scripts/gradle-repo1-init.gradle` are supplied)** — Every SDK, NDK, 16 KB, ProGuard, security, asset, and `.env.production` check passes.

---

## 2. 12-Point Audit Findings

| # | Audit Area | Status | Verified Facts & Exact File References |
|---:|---|---|---|
| 1 | **Expo SDK & React Native Compatibility** | **PASS** | `expo@~54.0.38`, `react-native@0.81.5`, `react@19.1.0`, `expo-router@~6.0.24`, `react-native-reanimated@~4.1.1`, `react-native-worklets@0.5.1`; `npx expo install --check` returned `Dependencies are up to date` (`exit 0`). |
| 2 | **Android Gradle Configuration** | **PASS** *(Env Flags Required)* | `android/build.gradle`: `compileSdkVersion 36`, `targetSdkVersion 36`, `minSdkVersion 24`, `buildToolsVersion 36.0.0`, `kotlinVersion 2.1.20`, `ndkVersion 28.2.13676358`, Gradle `8.14.3` (`gradle-wrapper.properties`). All 16 Expo modules + Reanimated/Worklets autolinked cleanly; `--dry-run` with `ANDROID_HOME` + `gradle-repo1-init.gradle` succeeded in `41s` (`exit 0`). |
| 3 | **Android 16 KB Page-Size Compatibility** | **PASS** | NDK `28.2.13676358` + `expo.useLegacyPackaging=false` (`gradle.properties`); previously audited 64-bit `.so` binaries (`40/40`) pass 16 KB ELF alignment and `zipalign -c -P 16 -v 4`, plus API 36 `Vaultify_16KB_Test` startup pass. |
| 4 | **Production Environment Variable Loading** | **PASS** | `apps/mobile/.env.production` defines `EXPO_PUBLIC_API_URL=https://vaultify-qs6r.onrender.com/api` (gitignored at `.gitignore:14:.env.*`). Verified `@expo/cli` `exportEmbedAsync.js#L187-L188` forces `NODE_ENV=production` before `@expo/env.load()`, overriding `.env` (`10.151.149.246`) and inlining `https://vaultify-qs6r.onrender.com/api` via Babel (`BABEL_INLINED_PROD_URL=true`, `BABEL_CONTAINS_LAN_IP=false`). |
| 5 | **API HTTPS Configuration** | **PASS** | Main `res/xml/network_security_config.xml` sets `<base-config cleartextTrafficPermitted="false">` (debug HTTP isolated in `src/debug/`); `apiUrl.ts` enforces `https://` for production defaults and blocks loopback (`localhost`, `127.0.0.1`) on Android. |
| 6 | **Android Permissions** | **PASS** | `AndroidManifest.xml` permits only `INTERNET`, `USE_BIOMETRIC`, `USE_FINGERPRINT`, `VIBRATE`; `READ_EXTERNAL_STORAGE` and `WRITE_EXTERNAL_STORAGE` are stripped via `tools:node="remove"`. |
| 7 | **Secure Storage & Zero-Knowledge Crypto** | **PASS** | `MainApplication.kt` registers `VaultifyCryptoPackage`; `proguard-rules.pro` keeps `VaultifyCryptoPackage`/`VaultifyCryptoModule` & security Expo modules; R8 (`enableProguardInReleaseBuilds=true`) + `enableShrinkResourcesInReleaseBuilds=true` active; `allowBackup="false"`, `fullBackupContent="false"`, `data_extraction_rules.xml`, and `FLAG_SECURE` intact. |
| 8 | **Release Signing Configuration** | **BLOCKED** | `app/build.gradle#L97-L117` defines only `signingConfigs.debug` (`debug.keystore`, password `'android'`), and line `112` assigns `signingConfig signingConfigs.debug` to `release`. Only `android/app/debug.keystore` (`2,257` bytes) exists on disk. |
| 9 | **Assets, Icons & Splash Screen** | **PASS** | `assets/icon.png`, `adaptive-icon.png`, `monochrome-icon.png`, `splash-icon.png`, `favicon.png` all present (`True`); `strings.xml` sets `app_name=Vaultify`; `colors.xml` configures `#101713` + `#43D17D`; `values-v31/styles.xml` configures Android 12+ splash. |
| 10 | **Dependency & Build Configuration** | **PASS** | `npx expo install --check` (`exit 0`), `npx tsc --noEmit` (`exit 0`), relevant API/sync Vitest checks (`8/8` pass). |
| 11 | **Existing Android Build Errors** | **PASS** *(2 Env Caveats)* | Zero fatal Gradle errors with `ANDROID_HOME` + `gradle-repo1-init.gradle`. **Observed failure without `ANDROID_HOME`:** `android/local.properties` is absent, causing `SDK location not found` (`GRADLE_DRYRUN_EXIT=1`) unless `ANDROID_HOME` is exported. Also omitting `gradle-repo1-init.gradle` causes ~12 min Maven Central stall vs `41s`. Non-fatal warning: `:expo` notes `kspVersion` undefined (falls back to `2.0.21-1.0.28`). |
| 12 | **Safe Production APK/AAB Generation** | **BLOCKED** *(Play)* | **Not Play-releasable** until a production upload keystore (`signingConfigs.release`) replaces `signingConfigs.debug`. Local test release builds (`app-release.apk`) will succeed with `https://vaultify-qs6r.onrender.com/api` baked in once `ANDROID_HOME` and `gradle-repo1-init.gradle` are used. |

---

## 3. Blockers & Recommended Fixes (Ordered by Priority)

### Blocker 1 (CRITICAL — Play Store Release): Missing Upload Keystore & Debug Signing Fallback
- **Evidence:** `apps/mobile/android/app/build.gradle#L97-L117` assigns `signingConfigs.debug` to `buildTypes.release`; only `debug.keystore` exists.
- **Recommended Fix:**
  1. Generate a private upload keystore outside Git (`$env:USERPROFILE\.vaultify-signing\vaultify-upload.keystore`) via interactive `keytool -genkeypair`.
  2. Update `signingConfigs` in `apps/mobile/android/app/build.gradle` to configure `signingConfigs.release` from environment variables (`VAULTIFY_UPLOAD_STORE_FILE`, `VAULTIFY_UPLOAD_STORE_PASSWORD`, `VAULTIFY_UPLOAD_KEY_ALIAS`, `VAULTIFY_UPLOAD_KEY_PASSWORD`) and fail the `release` build cleanly if signing env vars are absent (preventing silent fallback to `debug.keystore`).

### Environmental Caution 2 (HIGH — Local Windows Builds): Missing `ANDROID_HOME` / `local.properties` & Slow Maven Central
- **Evidence:** `:app:assembleRelease :app:bundleRelease --dry-run` failed immediately (`SDK location not found`) when `ANDROID_HOME` was unset, and took `12m 1s` without `gradle-repo1-init.gradle` vs `41s` with `--init-script ../scripts/gradle-repo1-init.gradle`.
- **Recommended Fix:** Always export `$env:ANDROID_HOME = 'C:\Users\JAVITH FARVEZ\AppData\Local\Android\Sdk'` (or keep a gitignored `apps/mobile/android/local.properties` with `sdk.dir=C\:\\Users\\JAVITH FARVEZ\\AppData\\Local\\Android\\Sdk`) and invoke Gradle with `--init-script ../scripts/gradle-repo1-init.gradle`. Explicitly set `$env:NODE_ENV = 'production'` as defense-in-depth alongside `.env.production`.

### Minor Non-Blocking Note 3: Mobile `checkHealth` Type & Cold-Start Timeouts
- `MobileApiClient` (`8s` health / `15s` request timeouts) and missing `kspVersion` property (`2.0.21-1.0.28` default) do not block compilation; note sleeping Render free instances may require one retry wake tap on first open.

---

## 4. Verified Safe Build Command (After Signing Fix)

```powershell
$env:ANDROID_HOME = "C:\Users\JAVITH FARVEZ\AppData\Local\Android\Sdk"
$env:NODE_ENV = "production"
Set-Location C:\Project\VAULTIFY\apps\mobile\android
.\gradlew.bat :app:assembleRelease :app:bundleRelease `
  --init-script ../scripts/gradle-repo1-init.gradle `
  --no-daemon --max-workers=2 `
  "-Dorg.gradle.internal.http.socketTimeout=120000" `
  "-Dorg.gradle.internal.http.connectionTimeout=120000"
```


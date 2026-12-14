# Vaultify Phase 2H – Process 2: Android Production Signing Audit

**Date:** 2026-12-14  
**Package ID:** `com.vaultify.mobile`  
**Config Files Inspected:** `apps/mobile/android/app/build.gradle`, `apps/mobile/android/gradle.properties`, `apps/mobile/app.json`  

---

## 1. Keystore & Signing Audit Results

| Check | Observed Configuration | Status |
|---|---|---|
| Existing Keystore Scan | Workspace contains ONLY `apps/mobile/android/app/debug.keystore` (`2,257` bytes, `CN=Android Debug`); zero production `.keystore` / `.jks` / `.p12` files exist. | **BLOCKED** |
| `apps/mobile/android/app/build.gradle` `signingConfigs` | Only `signingConfigs.debug` exists (`debug.keystore`, `androiddebugkey`); `buildTypes.release` currently assigns `signingConfig signingConfigs.debug` (line 112). | **BLOCKED** |
| Version & Identity (`build.gradle` / `app.json`) | `applicationId 'com.vaultify.mobile'`, `versionCode 1`, `versionName "1.0.0"`, `minSdkVersion 24`, `targetSdkVersion 36`, `namespace 'com.vaultify.mobile'`. | **PASS** |
| Silent Debug Fallback Guardrail | Not configured yet (`build.gradle` must throw/fail or require `signingConfigs.release` once upload keystore is authorized so release builds never fall back silently to `debug.keystore`). | **BLOCKED** |

- **Overall Production Signing Status:** **BLOCKED** — No production upload keystore exists, and key generation was intentionally NOT executed without explicit user authorization. Existing `debug.keystore` was NOT used to falsely claim production signing.

---

## 2. Secure Windows PowerShell Upload Keystore Setup Instructions (User Action Required)

Run these commands locally **outside** `C:\Project\VAULTIFY` (or verify `*.keystore`/`*.jks` stay ignored, never committing keystore files or passwords into Git or chat):

```powershell
# 1. Create a secure directory outside the Git repository
New-Item -ItemType Directory -Force -Path "$env:USERPROFILE\.vaultify-signing" | Out-Null

# 2. Generate a 2048-bit RSA PKCS12 upload keystore (keep validity >= 10000 days for Play App Signing)
keytool -genkeypair -v -storetype PKCS12 `
  -keystore "$env:USERPROFILE\.vaultify-signing\vaultify-upload.keystore" `
  -alias vaultify-upload `
  -keyalg RSA -keysize 2048 -validity 10000

# 3. Export upload certificate PEM if enrolling existing app key or verifying fingerprint
keytool -export -rfc `
  -keystore "$env:USERPROFILE\.vaultify-signing\vaultify-upload.keystore" `
  -alias vaultify-upload `
  -file "$env:USERPROFILE\.vaultify-signing\vaultify-upload-cert.pem"
```

Back up `vaultify-upload.keystore` and its passphrase in a secure password vault (or hardware backup), then supply signing secrets at build time via environment variables (`VAULTIFY_UPLOAD_STORE_FILE`, `VAULTIFY_UPLOAD_STORE_PASSWORD`, `VAULTIFY_UPLOAD_KEY_ALIAS`, `VAULTIFY_UPLOAD_KEY_PASSWORD`) so `signingConfigs.release` in `apps/mobile/android/app/build.gradle` fails closed if any release signing variable is missing — never falling back to `signingConfigs.debug`.


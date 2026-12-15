# Vaultify Release APK Production Audit (Strictly Read-Only)

**Date:** 2026-12-14  
**Inspected APK:** `apps/mobile/android/app/build/outputs/apk/release/app-release.apk`  
**Inspected Companion AAB:** `apps/mobile/android/app/build/outputs/bundle/release/app-release.aab`  
**Expected Production API URL:** `https://vaultify-qs6r.onrender.com/api`  
**Audit Mode:** Strictly Read-Only *(zero source/env/Gradle/APK/AAB/signing/Git changes, no rebuilds, no installs)*  

---

## 1. Executive Summary & Overall Verdict

**VERDICT: PASS** *(with 1 minor `NEEDS ATTENTION` best-practice recommendation on shell `NODE_ENV`)*

Inspection of the newly built, upload-keystore-signed `app-release.apk` (`2026-12-14 23:55:03`, `78,703,524` bytes) and `app-release.aab` (`2026-12-14 23:16:47`, `43,760,374` bytes) proves that:
1. **`https://vaultify-qs6r.onrender.com/api` IS compiled directly into the Hermes release bytecode** (`assets/index.android.bundle` in both the APK and AAB).
2. **`.env.production` WAS loaded** during the release build, completely excluding local PC LAN development IPs (`10.151.149.246`) and dev API URLs (`localhost:5000`, `10.0.2.2`).
3. **Production release signing (`CN=Vaultify Developer`), 16 KB `zipalign`, zero-knowledge markers, `allowBackup=false`, and `usesCleartextTraffic=false` are all intact.**

---

## 2. Detailed Verification Results (`PASS` / `FAIL` / `NEEDS ATTENTION`)

| # | Audit Check | Status | Exact Observed Evidence |
|---:|---|---|---|
| 1 | **Embedded API URL in APK JS Bundle** | **PASS** | `assets/index.android.bundle` (`4,391,580` bytes, Hermes bytecode magic `c6 1f bc 03 c1 03 19 1f`) contains `https://vaultify-qs6r.onrender.com/api` (`KEYWORD[https://vaultify-qs6r.onrender.com/api]=1`). Companion `app-release.aab` (`base/assets/index.android.bundle`, `4,391,580` bytes) also confirmed `HAS_RENDER=True`, `HAS_LAN=False`. |
| 2 | **Production Render API vs Local LAN / Localhost** | **PASS** | `KEYWORD[10.151.149.246]=0`, `KEYWORD[localhost:5000]=0`, `KEYWORD[10.0.2.2]=0`. Observed `127.0.0.1` (`1` hit) is solely the validation hint text in `apiUrl.ts#L92` (`"Android devices cannot reach your PC using localhost or 127.0.0.1..."`), `http://192.168.x.x:5000/api` is validation hint text in `apiUrl.ts#L68`, `https://api.example.com/api` is UI placeholder text, and `http://localhost:8081/_sitemap` is a standard Expo Router / RN library literal (not an API endpoint). |
| 3 | **Confirm `.env.production` Loaded During Release Build** | **PASS** | `apps/mobile/.env` contains `http://10.151.149.246:5000/api` (`0` hits in bundle), while `apps/mobile/.env.production` contains `https://vaultify-qs6r.onrender.com/api` (`1` hit in bundle), proving `.env.production` took precedence during Gradle's JS export step. |
| 4 | **Expo Configuration & Env-Loading Behavior** | **PASS** | `@expo/cli` `exportEmbedAsync.js#L187-L188` executes `setNodeEnv(options.dev ? 'development' : 'production')` **before** `require('@expo/env').load(projectRoot)`. Because Gradle release builds invoke `export:embed --dev false`, `@expo/env` loads `.env.production` over `.env`, and `apiUrl.ts#L113-L141` statically inlines `process.env.EXPO_PUBLIC_API_URL` via `babel-preset-expo`. |
| 5 | **Should `NODE_ENV=production` Be Set Explicitly?** | **NEEDS ATTENTION** *(Defense-in-Depth)* | `export:embed --dev false` already forces `NODE_ENV=production` automatically for Metro/Babel bundling (verified by the built APK). However, running `@expo/env.load` outside `export:embed` without `NODE_ENV` falls back to `.env` (`DEV_MODE_URL=http://10.151.149.246:5000/api`). Explicitly setting `$env:NODE_ENV = 'production'` in CI/PowerShell build commands remains recommended so any secondary Gradle/Expo config tasks (`createExpoConfig`) also evaluate in production mode. |
| 6 | **No Development API URL Embedded in Release Bundle** | **PASS** | Confirmed zero dev server URLs (`10.151.149.246`, `localhost:5000`, `10.0.2.2`) in `assets/index.android.bundle`; additionally `apiUrl.ts#L123` discards any non-`https://` default when `NODE_ENV === 'production'`. |
| 7 | **Zero-Knowledge, Signing & Storage Protections Intact** | **PASS** | **`aapt2 dump xmltree` on APK `AndroidManifest.xml`:** `targetSdkVersion=36`, `allowBackup=false`, `fullBackupContent=false`, `usesCleartextTraffic=false`, `networkSecurityConfig`, `dataExtractionRules`. **Bundle symbols:** `VaultifyCrypto` (`1`), `vaultify.mobile.session_token` (`1`), `AES-256-GCM` (`3`), `PBKDF2` (`6`), `pwnedpasswords` (`1`). **Release signature (`apksigner`):** `V2 Signer: certificate DN: CN=Vaultify Developer, OU=Development, O=Vaultify, L=Karur, ST=Tamil Nadu, C=IN`, `SHA-256: dc60dc892e0af0df51218e2370c2ccbe1997e91e19470582f63926465e16589d` (`exit 0`). **`zipalign -c -P 16 -v 4`:** `Verification successful` (`exit 0`). |

---

## 3. Audited Artifact Fingerprints

- **Release APK:** `apps/mobile/android/app/build/outputs/apk/release/app-release.apk`
  - **Timestamp:** `2026-12-14 23:55:03`
  - **Size:** `78,703,524` bytes
  - **SHA-256:** `847694F1A253179DC33E3D7452491773F146FCAD98E95C48E84958DE8BEBD421`
- **Release AAB:** `apps/mobile/android/app/build/outputs/bundle/release/app-release.aab`
  - **Timestamp:** `2026-12-14 23:16:47`
  - **Size:** `43,760,374` bytes
  - **SHA-256:** `9BB78AAC849EA21B03273FDF5AF571DFBDBE8FE4DF48590DF9C1EA45217AA2D3`


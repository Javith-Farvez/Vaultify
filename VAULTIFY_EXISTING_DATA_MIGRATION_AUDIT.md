# Vaultify Existing Data & App Migration Audit (Strictly Read-Only)

**Date:** 2026-12-15  
**Project Directory:** `C:\Project\VAULTIFY`  
**Target Production Backend:** `https://vaultify-qs6r.onrender.com`  
**New Release APK:** `apps/mobile/android/app/build/outputs/apk/release/app-release.apk`  
**Mode:** Strictly Read-Only *(existing app preserved, app storage/cache untouched, databases untouched, zero source/env edits, zero APK rebuild/reinstall)*  

---

## 1. Executive Summary

- **Application ID Match:** Both the existing installed app and the new `app-release.apk` use `com.vaultify.mobile`.
- **Signing Certificate Mismatch (`CRITICAL UPGRADE BLOCKER`):** The existing app was signed with **`CN=Android Debug`** (`debug.keystore`), whereas the new `app-release.apk` is signed with your production upload keystore **`CN=Vaultify Developer`** (`vaultify-upload-key.p12`).
- **Impact:** Android will reject an in-place upgrade (`INSTALL_FAILED_UPDATE_INCOMPATIBLE`), requiring you to **uninstall the old app first**.
- **Data Loss Risk (`HIGH` if uninstalled directly):** Uninstalling immediately wipes all `expo-secure-store` entries, Android Keystore biometric wrapping keys, and local `FileSystem.documentDirectory` encrypted vault snapshots (with `allowBackup=false`). Furthermore, if your phone's entries were originally saved offline or synced only to your local PC PostgreSQL (`vaultify_db`), they do **not** exist in the newly provisioned Render PostgreSQL database yet.
- **Safest Path:** Export a portable encrypted **`.vaultify.json`** backup to your phone's **Downloads** folder inside the existing app **BEFORE** uninstalling it.

---

## 2. Detailed 9-Point Audit Findings (`PASS` / `FAIL` / `NEEDS ATTENTION`)

| # | Investigation Area | Classification | Verified Evidence & Analysis |
|---:|---|---|---|
| 1 | **How Existing App Stores Entries, Keys, Tokens & Data** | **PASS** *(Zero-Knowledge Verified)* | In `apps/mobile/src/lib/storage/secureVaultStorage.ts`: **`expo-secure-store`** stores `vaultify.mobile.session_token`, `auth_salt`, `user_meta`, `settings`, `bio_wrap_secret` (`requireAuthentication: true`), and `wrapped_mek` (`AES-256-GCM` bound to `userId`). **`expo-file-system/legacy`** (`documentDirectory`) stores atomic primary + `.bak` AES-256-GCM vault snapshots (`vaultify-vault-<userId>.enc.json` & `.bak`, AAD `vaultify-local-vault-v1:<userId>`). Master Password & raw MEK are never persisted; `allowBackup=false` prevents Android cloud/device transfers. |
| 2 | **Local vs Synchronized Backend Storage** | **NEEDS ATTENTION** | Mobile uses a **hybrid dual-persistence** model (`useAppStore.ts#L297-L448`): it writes encrypted `.enc.json` snapshots locally AND pushes AES-256-GCM payloads via `PUT /api/vault` when connected. However, prior dev builds pointed to the **PC LAN backend** (`http://10.151.149.246:5000/api` -> local `vaultify_db`), NOT Render PostgreSQL (`https://vaultify-qs6r.onrender.com/api`). Unsynced local edits (`hasUnsyncedChanges=true`) or PC-only accounts will NOT exist on Render unless explicitly backed up or synced there. |
| 3 | **Does Render Backend Contain Existing User's Vault?** | **NEEDS ATTENTION** *(Unverifiable Without Auth / DB Creds)* | Live check `GET https://vaultify-qs6r.onrender.com/api/health` timed out at `20s` cold start, then responded **`200`** in `9,076 ms` (`{"success":true,"message":"Vaultify API is running","version":"1.0.0","database":"connected"}`). Render `DATABASE_URL` is external to this workspace and `/api/auth/challenge` prevents user enumeration, so remote row presence could not be queried unauthenticated (local `vaultify_db` previously held `2` accounts). Verify in the existing app's **Settings -> Account & Server** whether it was connected to Render or your PC LAN IP. |
| 4 | **Android Application ID Comparison** | **PASS** | Both the installed app (`Phase 2F Process 7`) and new `app-release.apk` (`aapt2 dump badging`) share package ID **`com.vaultify.mobile`** (`versionCode=1`, `versionName=1.0.0`). *(Note: OPPO device `IJAEYPPFHA59TKZ5` currently reports `unauthorized` in `adb devices -l`, preventing live on-device `dumpsys` during this check.)* |
| 5 | **Signing Certificate Comparison** | **NEEDS ATTENTION** *(Certificates Differ)* | **Existing installed app (`debug.keystore` / `:app:signingReport`):** `CN=Android Debug`, SHA-256 `FA:C6:17:45:DC:09:03:78:6F:B9:ED:E6:2A:96:2B:39:9F:73:48:F0:BB:6F:89:9B:83:32:66:75:91:03:3B:9C`.<br>**New release APK (`vaultify-upload-key.p12` / `apksigner`):** `CN=Vaultify Developer, OU=Development, O=Vaultify, L=Karur, ST=Tamil Nadu, C=IN`, SHA-256 `DC:60:DC:89:2E:0A:F0:DF:51:21:8E:23:70:C2:CC:BE:19:97:E9:1E:19:47:05:82:F6:39:26:46:5E:16:58:9D`. |
| 6 | **Does Installing Release APK Require Uninstalling Existing App?** | **FAIL** *(In-Place Upgrade Blocked)* | **YES — Uninstall is mandatory.** Android enforces identical signing certificates across updates for `com.vaultify.mobile`; `adb install -r` across differing keys fails with `INSTALL_FAILED_UPDATE_INCOMPATIBLE`. |
| 7 | **Risk of Losing Local Encryption Keys or Unsynced Entries** | **FAIL** *(High Data Loss Risk Before Backup)* | Uninstalling `com.vaultify.mobile` permanently deletes `expo-secure-store` keys (`SESSION_TOKEN`, `AUTH_SALT`, `BIO_WRAP_SECRET`, `WRAPPED_MEK`), Android Keystore aliases, and both local `.enc.json` / `.bak` snapshots. Any unsynced local entries—or accounts existing only in local PC `vaultify_db`—would be **permanently lost** if uninstalled first. |
| 8 | **Recoverability After Installing Release APK** | **NEEDS ATTENTION** *(Conditional)* | - **If already synced to Render (`vaultify-qs6r.onrender.com`):** Sign-in with Email + Master Password re-derives the MEK and pulls `GET /api/vault` cleanly.<br>- **If NOT on Render (local-only or PC `vaultify_db` only):** Recoverable **ONLY** if you export a `.vaultify.json` encrypted backup outside the app sandbox **before** uninstalling. *(Also note: the Master Password is the sole root recovery credential; biometric keys cannot survive uninstall.)* |
| 9 | **Safest Migration Procedure** | **PASS** *(Ready)* | Use SAF `.vaultify.json` backup export to device **Downloads** before uninstalling, then install the new APK and register/sign in + restore. See exact procedure below. |

---

## 3. Safest Step-by-Step Migration Procedure (Concluding Recommended Next Step)

**Recommended Immediate Next Step:** Do **NOT** uninstall Vaultify yet—first open the **existing Vaultify app on your OPPO A3x 5G** and export an encrypted `.vaultify.json` backup:

1. **Export Portable Encrypted Backup (Inside Existing App):**
   - Open existing Vaultify -> unlock with Master Password / biometrics.
   - Open **Settings -> Encrypted Backup & Restore**.
   - Enter a strong backup passphrase (store it safely), tap **Export Encrypted Backup**, and save the `.vaultify.json` file into **Downloads** (external SAF storage, which survives app uninstall).
   - Confirm the confirmation banner reports your expected **record count** (`> 0` if you have saved entries) and verify the file exists in your phone's **Files -> Downloads** app.
2. **Verify Backup File Before Uninstalling (Optional Extra Safety):**
   - Check in **Settings -> Account & Server** whether the existing app points to your PC LAN URL or `https://vaultify-qs6r.onrender.com/api`. Never skip Step 1 even if synced.
3. **Uninstall Existing Debug-Signed App:**
   - Uninstall the old `Vaultify` app via Android App Info / Launcher (leaves your exported `.vaultify.json` file safe in **Downloads**).
4. **Install New Production-Signed Release APK:**
   - Install `apps/mobile/android/app/build/outputs/apk/release/app-release.apk` (`CN=Vaultify Developer`, `https://vaultify-qs6r.onrender.com/api` baked in).
5. **Restore & Sync to Render PostgreSQL:**
   - Open the newly installed Vaultify app (note: if Render free tier slept, allow ~30s wake / tap retry if the first health/register tap times out).
   - **Sign in** if your account already exists on `https://vaultify-qs6r.onrender.com`, **or** tap **Create New Account** to register your account cleanly on Render PostgreSQL.
   - Open **Settings -> Encrypted Backup & Restore -> Select Backup File & Restore**, pick the `.vaultify.json` backup from **Downloads**, enter your backup passphrase, confirm all entries decrypt and show **Synced**, and re-enable **Biometric Unlock** in Settings.


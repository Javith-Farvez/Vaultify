# Vaultify – Google Play Final Submission Readiness (Phase J)

**Date:** 2026-12-14  
**Application Name:** `Vaultify` (`apps/mobile/app.json`)  
**Application ID:** `com.vaultify.mobile`  
**Version:** `1.0.0` (`versionCode 1`, `targetSdkVersion 36`, `minSdkVersion 24`)  
**Overall Google Play Submission Status:** **BLOCKED** *(Play metadata & store descriptions prepared; production signed AAB, Privacy Policy URL, and store graphics pending)*  

---

## 1. Google Play Store Asset & Requirement Matrix

| Requirement | Current State | Status |
|---|---|---|
| **Application Name & Bundle ID** | `Vaultify` / `com.vaultify.mobile` (`versionCode 1`, `versionName "1.0.0"`) | **PASS** |
| **Short Description (<=80 chars)** | `Zero-knowledge AES-256-GCM password manager with biometric & TOTP security.` (`75` chars) | **PASS** *(Prepared)* |
| **Full Description** | Drafted in Section 2 accurately reflecting implemented Vaultify features only | **PASS** *(Prepared)* |
| **App Icon (`1024x1024` source + Adaptive)** | `apps/mobile/assets/icon.png` + adaptive foreground + monochrome + splash | **PASS** *(Need 512x512 Play Console upload PNG export from `icon.png`)* |
| **Target API `36` & 16 KB Page Compatibility** | `targetSdkVersion 36`, `40/40` 64-bit ELF aligned, `zipalign -c -P 16 -v 4` pass, API 36 emulator verified | **PASS** |
| **App Category & Support Contact** | Suggested category: **Productivity** (or Tools); developer support email/website URL not present in repo | **NEEDS ATTENTION** |
| **Phone Screenshots & Feature Graphic (`1024x500`)** | No Play Store phone screenshots or feature graphic found in repository | **BLOCKED** |
| **Hosted Privacy Policy URL** | No privacy policy file or live `https://` privacy policy URL found in repository | **BLOCKED** |
| **Data Safety Declarations** | Prepared accurately in Section 3 based on real codebase behavior (does NOT falsely claim zero data collected) | **NEEDS ATTENTION** *(Ready for Console Entry)* |
| **Production-Signed AAB (`bundleRelease`)** | Existing `app-release.aab` is debug-signed (`CN=Android Debug`) without live `EXPO_PUBLIC_API_URL` | **BLOCKED** |
| **Release Notes (`v1.0.0`)** | Prepared in Section 2 | **PASS** *(Prepared)* |

---

## 2. Play Console Store Copy (Fact-Checked Against Codebase)

- **Short Description (75 chars):**
  `Zero-knowledge AES-256-GCM password manager with biometric & TOTP security.`
- **Full Description:**
  > Vaultify is an open, zero-knowledge password manager designed so your Master Password and encryption keys remain strictly on your device.
  >
  > **Security Architecture**
  > - Client-side AES-256-GCM authenticated encryption paired with domain-separated PBKDF2-HMAC-SHA256 (600,000 iterations)
  > - Hardware-backed local secret storage (`expo-secure-store`) with optional device biometric key-wrapping unlock
  > - Screenshot protection (`FLAG_SECURE` on supported Android screens), configurable inactivity auto-lock, and best-effort clipboard clearing
  >
  > **Vault & Security Tools**
  > - Store passwords, secure notes, identity details, and payment cards with search, categories, favorites, and offline change queuing
  > - Password generator with strength indicator and local k-anonymity HIBP breach checks
  > - Built-in two-factor authentication support, active session management, and versioned `.vaultify.json` encrypted backup export & restore via Android Storage Access Framework
- **Release Notes (`1.0.0`):**
  > Initial Vaultify Android release with zero-knowledge AES-256-GCM vault storage, biometric unlock, offline sync & conflict detection, password generator & security health audit, TOTP 2FA support, and encrypted `.vaultify.json` backup/restore.

---

## 3. Accurate Data Safety Summary (Code-Verified — Do Not Falsely Claim "No Data Collected")

Inspecting `backend/prisma/schema.prisma` and `apps/mobile/src/` confirms Vaultify **does** transmit/store specific non-plaintext account & encrypted records:
- **Collected & Stored Server-Side:** User `name`, `email`, `authSalt`, `authVerifier` (encrypted envelope), encrypted vault ciphertext (`Vault.encryptedBlob`), session metadata (`userAgent`, `ipAddress`, hashed token), security audit timestamps/event types, and optional notification preferences (`notificationPrefs`) / encrypted 2FA secret when enabled.
- **Not Collected / Never Transmitted:** Plaintext Master Password, Master Encryption Key (MEK), or plaintext passwords/notes/cards.
- **Play Console Action:** Publish an accurate HTTPS Privacy Policy URL explaining this architecture plus an account/data deletion contact or endpoint, declare encrypted in-transit (`HTTPS`) and at-rest storage, and supply reviewer test instructions in **App Access** (since login is required).


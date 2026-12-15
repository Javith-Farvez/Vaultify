# Vaultify Mobile API Integration Audit (Read-Only)

**Date:** 2026-12-14  
**Mode:** Strictly Read-Only Audit *(zero source files modified, zero packages installed, zero APKs rebuilt, zero commits)*  
**Target Live Backend:** `https://vaultify-qs6r.onrender.com`  
**Mobile Codebase:** `apps/mobile/` (`Expo SDK 54.0.38`, `React Native 0.81.5`)  

---

## 1. Executive Summary

- **Live Backend Connectivity Probe:** `GET https://vaultify-qs6r.onrender.com/api/health` returned HTTP **`200`** with `{"success":true,"message":"Vaultify API is running","version":"1.0.0","database":"connected"}`.
- **Production HTTPS Enforcement:** Verified across both JS URL validation (`apps/mobile/src/lib/network/apiUrl.ts`) and Android release network config (`apps/mobile/android/app/src/main/res/xml/network_security_config.xml`: `cleartextTrafficPermitted="false"`).
- **Zero-Knowledge Architecture:** Verified preserved — Master Password, Master Encryption Key (MEK), and plaintext vault data never leave the client (`MobileApiClient` sends only `authSalt`, `authVerifier`/HMAC `clientResponse`, and AES-256-GCM `encryptedPayload`).
- **Primary Deployment Gap Found:** Neither `apps/mobile/.env.production` nor `.env` is configured with `https://vaultify-qs6r.onrender.com/api` yet (`apps/mobile/.env.production` has `EXPO_PUBLIC_API_URL=` empty; `apps/mobile/.env` has local LAN HTTP `http://10.151.149.246:5000/api`). Consequently, compiled production APKs start with an empty default API URL until rebuilt with `EXPO_PUBLIC_API_URL=https://vaultify-qs6r.onrender.com/api` (or entered manually in-app on the Welcome screen).

---

## 2. Environment, Base URL & Localhost / Outdated URL Scan

| File / Target | Observed Configuration | Assessment |
|---|---|---|
| `apps/mobile/.env` *(gitignored local dev)* | `EXPO_PUBLIC_API_URL=http://10.151.149.246:5000/api` \| `EXPO_PUBLIC_WEB_URL=http://10.151.149.246:5173` | **Dev Only (Outdated for cloud):** Points to PC Wi-Fi LAN HTTP (`5000`); safely stripped from production defaults when `NODE_ENV === 'production'` (`apiUrl.ts#L123`). |
| `apps/mobile/.env.production` *(gitignored)* | `EXPO_PUBLIC_API_URL=` *(empty)* \| `EXPO_PUBLIC_WEB_URL=` *(empty)* | **Missing Production URL:** Needs `https://vaultify-qs6r.onrender.com/api` before production build. |
| `apps/mobile/.env.example` & `.env.production.example` | `EXPO_PUBLIC_API_URL=` *(blank placeholders)* | Clean, zero secrets or hardcoded LAN IPs. |
| `apps/mobile/src/lib/network/apiUrl.ts` | `getDefaultMobileApiUrl()` uses direct `process.env.EXPO_PUBLIC_API_URL` member access for Expo Babel inlining; returns `""` if `NODE_ENV === 'production'` and URL is not `https://`; returns `'http://localhost:5000/api'` **only** when `typeof __DEV__ === 'undefined' && process.env.NODE_ENV === 'test'` (Jest/Vitest Node tests). | **Safe:** Android runtime (`validateApiBaseUrl`) explicitly rejects `localhost`, `127.0.0.1`, and public `http://` URLs; auto-appends `/api` if omitted. |
| Mobile UI Screens (`welcome.tsx`, `register.tsx`, `account.tsx`) | Placeholder text uses `https://api.example.com/api`; zero hardcoded `localhost` or LAN IPs anywhere in `apps/mobile/src/` or `apps/mobile/app/`. | **Clean.** |

---

## 3. Verified Functionality (Mobile <-> Backend Match)

All core zero-knowledge flows in `apps/mobile/src/services/api.ts` (`MobileApiClient`) and `apps/mobile/src/store/useAppStore.ts` match `backend/src/routes/*`, controllers, and Zod schemas:

| Flow | Mobile Call & Path | Backend Route & Validation Match | Verification Status |
|---|---|---|---|
| **Health Check** | `mobileApi.checkHealth` -> `GET /api/health` | `GET /api/health` (`health.controller.ts` -> `{ success, message, version, database }`) | **Verified** *(live Render `200`, `database: "connected"`)* |
| **Account Registration** | `api.register` -> `POST /api/auth/register` (`name`, `email`, `authSalt`, `authVerifier`) followed by `challenge` + `login` + initial `PUT /api/vault` | `registerSchema` (`auth.validator.ts#L4-L9`) + `AuthController.register` (`201`) | **Verified** *(no Master Password sent)* |
| **Challenge-Response Login** | `api.requestChallenge` -> `POST /api/auth/challenge`; `api.login` -> `POST /api/auth/login` with header `'X-Vaultify-Client': 'mobile-app'` | `challengeRequestSchema`, `loginSchema`, `AuthController.login` (returns Bearer `token` JSON for `mobile-app`) | **Verified** |
| **2FA Login Verification** | `api.verify2FA` -> `POST /api/2fa/verify` (`twoFactorToken`, `code`); `api.verifyRecoveryCode` -> `POST /api/2fa/recovery/verify` | `TotpController.verify` & `verifyRecovery` (returns `token` JSON for `mobile-app`) | **Verified** |
| **Vault Sync & OCC Concurrency** | `api.getVault` -> `GET /api/vault`; `api.updateVault` -> `PUT /api/vault` (`expectedVersion`, `encryptedPayload`) | `VaultController.getVault` / `updateVault` + `updateVaultSchema` (atomic `updateMany`, returns `409 Conflict` on stale version) | **Verified** |
| **Change Master Password** | `api.changeMasterPassword` -> `POST /api/auth/change-password` (`challenge`, `currentClientResponse`, `newAuthSalt`, `newAuthVerifier`, `expectedVaultVersion`, `newEncryptedVault`) | `changeMasterPasswordSchema` (`auth.validator.ts#L22-L30`) | **Verified** |
| **Sessions & Audit Logs** | `GET /api/security/sessions`, `DELETE /api/security/sessions/:id`, `DELETE /api/security/sessions`, `GET /api/security/events`, `POST /api/security/events/vault-locked` | `backend/src/routes/security.routes.ts` | **Verified** |
| **Logout** | `api.logout` -> `POST /api/auth/logout` + `storage.clearSession()` | `AuthController.logout` revokes DB session via `Authorization: Bearer <token>` | **Verified** |
| **Notification Preferences Update** | `api.updateNotificationPreferences` -> `PUT /api/user/notifications/preferences` (`newLogin`, `newSession`, `twoFactorChanges`, `sharingEvents`, `emergencyRequests`, `syncFailures`) | `UserController.updateNotificationPreferences` (`notificationPrefsSchema` accepts all 6 fields) | **Verified** |

---

## 4. Token Storage & Refresh-Token Handling

- **Token Storage (`apps/mobile/src/lib/storage/secureVaultStorage.ts`):**
  - Stores `SESSION_TOKEN` (`vaultify.mobile.session_token`), `AUTH_SALT`, `USER_META`, and `SETTINGS` in `expo-secure-store` (OS hardware Keystore/Keychain).
  - Never persists Master Password or plaintext MEK; biometric unlock wraps an in-memory MEK using `BIO_WRAP_SECRET` gated with `requireAuthentication: true`.
  - Authenticated requests inject `Authorization: Bearer <token>` and `X-Vaultify-Client: mobile-app` (`api.ts#L160-L161`).
- **Refresh-Token Handling (`useAppStore.ts` vs `AuthController.refresh`):**
  - Backend exposes `POST /api/auth/refresh`, which invokes `SessionService.rotateSession(session.id)` and replaces `tokenHash` in PostgreSQL immediately (`7-day` TTL).
  - **Mobile intentionally does NOT invoke `/api/auth/refresh`.** (`refresh` hits in mobile code relate strictly to UI `refreshBiometricStatus` or backup state.) On HTTP `401`, `useAppStore.ts` calls `handleSessionExpired()` (`#L236-L254`, `#L450-L453`), clearing `SecureStore` tokens and scrubbed memory keys and requiring sign-in.

---

## 5. Missing Integrations

1. **Production `EXPO_PUBLIC_API_URL` Not Yet Populated:** `apps/mobile/.env.production` has `EXPO_PUBLIC_API_URL=` empty; release builds rely on manual server entry in `welcome.tsx` / `account.tsx` until built with `EXPO_PUBLIC_API_URL=https://vaultify-qs6r.onrender.com/api`.
2. **Mobile 2FA Enrollment & Disablement UI Not Wired (`setup=0, enable=0, disable=0`):**
   - `MobileApiClient` implements `setup2FA`, `enable2FA`, and `disable2FA`, yet neither `useAppStore.ts` nor any mobile screen under `apps/mobile/app/` calls them (there is no mobile Settings screen to enroll/view QR/recovery codes or disable 2FA; only login-time `/(auth)/two-factor.tsx` works).
3. **Unused Profile & Preferences Fetch Methods (`store=0, ui=0`):**
   - `getProfile` (`GET /api/user/profile`) and `getNotificationPreferences` (`GET /api/user/notifications/preferences`) exist on `MobileApiClient`, but are never called by `useAppStore.ts` or screens (`user` state relies solely on login response + cached `USER_META`).
4. **Backend Feature Modules Missing on Mobile:**
   - `PUT /api/user/profile`, `/api/shares/*` (credential sharing), `/api/emergency/*` (emergency access), `/api/attachments/*` (encrypted attachments), and `/api/auth/refresh` have no mobile client methods or UI.

---

## 6. Potential Issues & Compatibility Risks

1. **Render Free-Tier Cold-Start Timeouts vs Mobile Timeouts (`api.ts#L10, #L254`):**
   - `DEFAULT_API_TIMEOUT_MS` is `15,000 ms` (`15s`), and `checkHealth` caps timeout at `8,000 ms` (`8s`). If `https://vaultify-qs6r.onrender.com` sleeps after idle periods on Render's free tier (typical wake latency `20–50s`), first-launch `/health` or login taps will trigger `REQUEST_TIMEOUT` until the Render container finishes waking up (mitigated by retrying or upgrading Render instance tier).
2. **`checkHealth` Type & UI Branch Drift (`api.ts#L251` vs `health.controller.ts`):**
   - Backend `/api/health` returns `{ success, message, version, database }`, whereas `MobileApiClient.checkHealth` declares `Promise<{ status?: string; message?: string }>`. Runtime behavior still works cleanly because `api.request()` throws `ApiError` on HTTP `503` (`res.ok === false`), while `account.tsx#L44` uses `any` to inspect `health?.database === 'unavailable'`.
3. **`enable2FA` Type Signature Note (`api.ts#L334`):**
   - Declares optional `recoveryCodes?: string[]`, whereas backend `POST /api/2fa/setup` returns `recoveryCodes` and `/api/auth/2fa/enable` returns `{ success, enabled, message }`. Future mobile 2FA enrollment UI must display `recoveryCodes` returned from `setup2FA()`, not `enable2FA()`.
4. **7-Day Token Expiry UX Without Single-Flight Refresh:**
   - Users must re-authenticate after 7 days (or session revocation). Implementing `/api/auth/refresh` later requires a single-flight mutex wrapping `syncQueueTail` so rotated tokens never race concurrent requests.
5. **Android `targetSdk 36` Release Store Check & `apps/mobile/android` Presence:**
   - Release builds enforce `cleartextTrafficPermitted="false"` (`res/xml/network_security_config.xml`) and require an external production upload keystore before Play Store distribution; `.env` (`http://10.151.149.246:5000/api`) must remain strictly for local debug builds.


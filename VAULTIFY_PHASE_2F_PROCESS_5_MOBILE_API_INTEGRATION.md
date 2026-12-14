# Vaultify Phase 2F – Process 5: Mobile & Backend API Integration Report

**Date:** 2026-12-14  
**Project Directory:** `C:\Project\VAULTIFY`  
**Git Branch:** `migration/expo-sdk-54-16kb`  
**Backup Created:** `.migration-backups/phase2f-process5-mobile-baseline/apps/mobile/src/services/api.ts`  

---

## 1. Environment & HTTPS URL Architecture

- **URL Resolution (`apps/mobile/src/lib/network/apiUrl.ts`):**
  - `getDefaultMobileApiUrl()` reads `process.env.EXPO_PUBLIC_API_URL` statically for Metro inlining.
  - When `NODE_ENV === 'production'`, any non-`https://` URL (including private LAN HTTP or `localhost`) is rejected from default resolution, returning `""`.
  - Development (`.env` / `.env.example`) and production (`.env.production.example`) remain strictly separated; zero `.env` secrets were printed or modified.
  - `validateApiBaseUrl()` blocks loopback (`localhost`, `127.0.0.1`) on Android devices and enforces `https://` for all non-LAN public servers.
- **Production HTTPS Endpoint Status:** Not yet configured (**BLOCKED** by Process 4 external hosting deployment). All live integration tests below ran locally over HTTP (`http://127.0.0.1:5001/api`, `NODE_ENV=test`) against compiled `backend/dist/server.js` + PostgreSQL `vaultify_test_db`.

---

## 2. Mobile <-> Backend Contract Compatibility Matrix

| Capability | Mobile Client (`apps/mobile/src/services/api.ts` & `useAppStore.ts`) | Backend Route | Status |
|---|---|---|---|
| 1. Registration | `POST /auth/register` (`name`, `email`, `authSalt`, `authVerifier`) | `AuthController.register` -> `201` | **PASS** |
| 2. Login (Challenge + Proof + 2FA) | `POST /auth/challenge`, `POST /auth/login` (`X-Vaultify-Client: mobile-app`) | `AuthController.challenge` & `login` | **PASS** |
| 3. Session Management | `GET /security/sessions`, `DELETE /security/sessions/:id`, `DELETE /security/sessions` | `SecurityController.*` (`Bearer <token>`) | **PASS** |
| 4. Logout | `POST /auth/logout` | `AuthController.logout` -> revokes DB session | **PASS** |
| 5. Vault Creation | Atomic initial vault created during `/auth/register`, synced on first `PUT /vault` | `AuthService.register` + `VaultController.updateVault` | **PASS** |
| 6. Vault Retrieval | `GET /vault` -> `RemoteVaultPayload` | `VaultController.getVault` | **PASS** |
| 7. Vault Updates & OCC | `PUT /vault` (`expectedVersion`, `encryptedPayload`) | `VaultController.updateVault` (atomic `updateMany` + `409`) | **PASS** |
| 8. Vault Deletion | Removes item client-side from `VaultData` and uploads new encrypted snapshot via `PUT /vault` | `VaultController.updateVault` | **PASS** |
| 9. Profile | `GET /user/profile` (client method verified; returns `id`, `name`, `email`, `twoFactorEnabled` without secrets) | `UserController.getProfile` | **PASS** |
| 10. 2FA | `POST /2fa/setup`, `POST /auth/2fa/enable`, `POST /2fa/verify`, `POST /2fa/recovery/verify`, `POST /2fa/disable` | `TotpController.*` + `TotpService.*` | **PASS** |

---

## 3. Refresh Token & API Contract Alignment

- **`/api/auth/refresh` Audit (`useAppStore.ts` & `SessionService`):**
  - Mobile uses 7-day Bearer tokens stored in hardware-protected `SecureStore` and clears session state cleanly on `401` (`handleSessionExpired`).
  - `POST /api/auth/refresh` on the backend calls `SessionService.rotateSession`, which **immediately replaces `tokenHash` in PostgreSQL**, invalidating the prior token in place.
  - Because mobile runs concurrent background sync / security-event / lock calls alongside an offline sync queue, adding uncoordinated auto-refresh risks invalidating an active token mid-flight. Mobile intentionally does **not** invoke `/api/auth/refresh` without a single-flight token-refresh lock; documented rather than introducing a breaking refresh flow.
- **Minimal TypeScript Contract Fixes Applied (`apps/mobile/src/services/api.ts`, backed up first):**
  - Marked `ChallengeResponse.expiresAt` optional (`expiresAt?: string`, matching `/api/auth/challenge`).
  - Updated `setup2FA`, `enable2FA`, and `disable2FA` return types to match Process 2 backend responses (`otpAuthUrl`/`otpauthUrl`, `qrCodeDataUrl`/`qrDataUrl`, `recoveryCodes?`, `success?`, `enabled`).
  - Updated `updateVault` return type to `{ id: string; version: number; updatedAt: string }`.

---

## 4. Verification Results

- `npx tsc --noEmit` (`apps/mobile`): **PASS** (`EXIT_MOB_TSC=0`)
- `npx vitest run` (`apps/mobile`, 9 test files including new `tests/apiContractCompatibility.test.ts`): **PASS** (`9` files, `40/40` tests passed, `EXIT_MOB_STD=0`)
- Live Express + PostgreSQL (`vaultify_test_db`) integration runner (`tests/liveBackendE2E.runner.ts`): **PASS** (`1/1` suite passed, `1140 ms`, `EXIT_LIVE_E2E=0`)
- Production HTTPS connectivity on public domain: **NOT TESTED** (pending Process 4 deployment).


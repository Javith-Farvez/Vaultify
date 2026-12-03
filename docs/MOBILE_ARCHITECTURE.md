# Vaultify Mobile Architecture

## Overview
`apps/mobile/` is an Expo SDK 52 (`react-native@0.76.9`) TypeScript workspace integrated with the existing Vaultify backend REST APIs under `/api`.

## Directory Structure
- `app/`: Expo Router file-based navigation covering 20 screens:
  - Onboarding & Auth: `index.tsx` (Splash), `welcome.tsx`, `(auth)/login.tsx`, `(auth)/register.tsx`, `(auth)/unlock.tsx`, `(auth)/two-factor.tsx`
  - Core Tabs (`app/(tabs)/_layout.tsx`): `dashboard.tsx`, `vault.tsx`, `generator.tsx`, `security.tsx`, `settings.tsx`
  - Specialized Vault & Details: `vault/[id].tsx`, `vault/edit.tsx`, `vault/notes.tsx`, `vault/identities.tsx`, `vault/cards.tsx`
  - Security & Account Settings: `security/sessions.tsx`, `settings/biometrics.tsx`, `settings/backup.tsx`, `settings/account.tsx`
- `src/constants/theme.ts`: Dark obsidian/forest (`#101713` / `#17221B` / `#43D17D` / `#A78BFA`) and Light themes.
- `src/lib/crypto/`: On-device cryptography (`core.ts`, `passwordGen.ts`, `backup.ts`).
- `src/lib/vault/vaultData.ts`: Zod validation (`passwordEntrySchema`, `noteEntrySchema`, `identityEntrySchema`, `cardEntrySchema`, `vaultDataSchema`) and remote envelope packing/unpacking (`packRemoteVaultPayload`, `unpackRemoteVaultEnvelope`).
- `src/lib/security/`: On-device password strength & vault health audit (`passwordHealth.ts`) and HIBP k-Anonymity prefix lookup (`hibp.ts`).
- `src/lib/storage/secureVaultStorage.ts`: `MobileSecureStorage` managing session metadata and OS hardware-gated biometric key wrapping.
- `src/services/api.ts`: `MobileApiClient` authenticating via `X-Vaultify-Client: mobile-app` + `Authorization: Bearer <token>`.
- `src/services/notifications.ts`: Consent-gated privacy-safe security alerts (`sendPrivacySafeSecurityAlert`).
- `src/store/useAppStore.ts`: Zustand store maintaining auth status, vault items, OCC sync conflict state (`syncState`), offline pending queue, and volatile `activeMek`.
- `src/hooks/useMobileSecurityLifecycle.ts`: AppState background lock, idle timeout check, `expo-screen-capture`, and 30s clipboard auto-clear timer.

## Sync & Conflict Handling
- Remote vault updates call `PUT /api/vault` with `expectedVersion` (Optimistic Concurrency Control).
- Server `409 Conflict` sets `syncState = 'conflict'`, letting the user choose `resolveConflictUseRemote()` or `resolveConflictForceLocal()`.
- Network failures during mutation preserve changes in unlocked memory with `syncState = 'offline_pending'` and `hasUnsyncedChanges = true` for `syncVault()` retry.
- `401 Unauthorized` triggers `handleSessionExpired()`, zeroes `activeMek`, wipes `SecureStore` session & biometric wrapper, and redirects to `logged_out`.

## Backend Additions (Zero-Knowledge Mobile Parity)
- `POST /api/auth/change-password` (`backend/src/routes/auth.routes.ts`, `AuthController.changePassword`, `AuthService.changeMasterPassword`): Verifies challenge-response proof of current password, enforces `expectedVaultVersion`, atomically updates `authSalt`, `authVerifier`, encrypted vault blob, and optional encrypted ECDH private key, revokes other active sessions, and logs `MASTER_PASSWORD_CHANGED`.
- Mobile Bearer token emission enabled via `X-Vaultify-Client: mobile-app` in `AuthController` and `TotpController`.


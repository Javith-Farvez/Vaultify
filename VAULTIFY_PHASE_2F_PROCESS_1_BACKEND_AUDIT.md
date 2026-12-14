# Vaultify Phase 2F – Process 1: Backend Production Readiness Audit

**Date:** 2026-12-14  
**Mode:** Read-Only Audit (zero source/schema/package modifications, zero deployments)  
**Project Directory:** `C:\Project\VAULTIFY`  
**Git Branch:** `migration/expo-sdk-54-16kb`  
**Repository:** `https://github.com/Javith-Farvez/Vaultify`  

---

## Executive Summary & Category Ratings

The Vaultify backend (`vaultify-backend@1.0.0`) has a strong zero-knowledge security architecture, strict input validation, strong Helmet/HTTPS/CORS guardrails, and clean TypeScript compilation (`tsc` exit `0`). However, it is **NOT immediately production-ready** until several specific concurrency, deployment-config, database-maintenance, and mobile-API parity items are addressed and the database-backed integration test suite is executed against a live PostgreSQL test instance.

| Audit Category | Rating | Summary |
|---|---|---|
| 1. Architecture & Code Quality | **PASS** | Clean Express + TypeScript (`src/app.ts`, `src/server.ts`, routes -> controllers -> services -> Prisma), centralized error handler, structured redacting logger. |
| 2. Authentication Security | **NEEDS ATTENTION** | Strong challenge-response + constant-time proof + opaque 256-bit SHA-256-hashed sessions + atomic replay prevention; needs periodic expired session/challenge cleanup, per-account throttling/lockout, and clarity on unused `SESSION_SECRET`. |
| 3. Zero-Knowledge Architecture | **PASS** | Server never receives Master Password, MEK, or plaintext vault items; stores only AES-256-GCM-wrapped `authVerifier` + encrypted vault JSON; logger redacts sensitive keys. |
| 4. Database Readiness | **NEEDS ATTENTION** | Good relational schema, UUID PKs, cascades, and indexes across 9 models; lacks explicit Prisma pool tuning / SSL validation doc for cloud Postgres, lacks automated expired-row cleanup, and `prisma/seed.ts` logs plaintext demo credentials. |
| 5. API & Mobile Compatibility | **NEEDS ATTENTION** | Core auth/vault/sessions/events/profile/notification APIs match mobile; **mismatch** in `/2fa/setup` & `/auth/2fa/enable` & `/2fa/disable` response shapes vs `MobileApiClient` types, mobile doesn't call `/api/auth/refresh`, and `VaultService.updateVault` has a read-then-write OCC race condition. |
| 6. Production Deployment Readiness | **NEEDS ATTENTION** | `Dockerfile`, `docker-compose.yml`, and `render.yaml` exist, plus `GET /api/health` and TLS enforcement; `render.yaml` sets `COOKIE_SAME_SITE=lax` (breaks cross-domain cookie auth if frontend/backend domains differ) and omits `EXTENSION_ORIGINS`, `server.ts` omits `prisma.$disconnect()` on shutdown, and rate limiting is in-memory only. |
| 7. Backend Automated Testing | **FAIL (DB Stopped)** | `npm run build` (`tsc`) **PASS** (`0`). `npm test` (`vitest run`) passed `health.controller.test.ts` (3 tests) + 6 non-DB checks (`9 passed`), while **10 DB-dependent test files failed/skipped** (`10 failed | 53 skipped`) because PostgreSQL was stopped on `localhost:5432`. |

---

## 1. Architecture Overview

- **Framework & Runtime:** Node.js + Express `4.21.2` + TypeScript `5.7.3` (`backend/package.json`), compiled to ESM (`dist/server.js`) via `tsc`.
- **Entry Point (`backend/src/server.ts` & `backend/src/app.ts`):**
  - `server.ts` boots `createApp()` on `env.PORT` (default `5000`) with `SIGTERM`/`SIGINT` graceful shutdown (`10s` forced timeout).
  - **Observation (`server.ts`):** `handleGracefulShutdown` closes the HTTP server (`server.close(...)`) but does **not** call `await prisma.$disconnect()` before exiting.
- **Middleware Pipeline (`backend/src/app.ts`):**
  1. `trust proxy = 1` + HTTPS redirect/rejection (`403 HTTPS_REQUIRED` except `/api/health`) when `NODE_ENV === 'production'`.
  2. `helmet` with strict CSP, `frameguard: deny`, `hsts` (`maxAge: 31536000`, `includeSubDomains`, `preload`), `noSniff`, `strict-origin-when-cross-origin`.
  3. `cors` validating against `FRONTEND_URL` + `EXTENSION_ORIGINS` (normalized origins; allows requests with no `Origin` header such as mobile native HTTP clients, and allows all in `development`/`test`).
  4. `express.json({ limit: '2mb' })`, `urlencoded({ limit: '2mb' })`, `cookieParser()`.
  5. Global `/api` rate limiter (`apiRateLimiter`).
  6. Mounted modular routes (`/api/health`, `/api/auth`, `/api/vault`, `/api/user`, `/api/security`, `/api/2fa`, `/api/shares`, `/api/emergency`, `/api/attachments`).
  7. Centralized error handler (`centralErrorMiddleware` in `backend/src/middleware/error.middleware.ts`): catches `AppError`, maps Prisma connection errors (`P1001`/`P1002`/`P1008`/`P1017`/`PrismaClientInitializationError`) to sanitized `503 DATABASE_UNAVAILABLE` without leaking DB host/port, handles `400 INVALID_JSON` and `413 PAYLOAD_TOO_LARGE`, and hides stack traces/raw messages in non-development modes.
- **Environment Validation (`backend/src/config/environment.ts`):** Zod schema validates `DATABASE_URL`, `SESSION_SECRET` (`>=32`), `AUTH_PROTOCOL_SECRET` (`>=32`), `TOTP_ENCRYPTION_KEY` (`>=32`), rate limits, CORS origins, and `COOKIE_SAME_SITE`. In `production`, explicitly rejects known placeholder markers (`change_me`, `generate_strong`, `test_*`, `0123456789abcdef...`).
- **Logging (`backend/src/utils/logger.ts`):** Structured JSON logger recursively redacting sensitive keys (`password`, `masterpassword`, `token`, `sessiontoken`, `ciphertext`, `encryptedblob`, `secret`, `totp`, `authverifier`, `authsalt`, `clientresponse`, `derivedkey`, `mek`, `challenge`, `cookie`, `authorization`) as `[REDACTED_SECRET]`.

---

## 2. Authentication Security Audit

- **Protocol (`backend/src/services/auth.service.ts`):**
  - **Registration (`POST /api/auth/register`):** Validates email/name/salt/verifier via Zod (`registerSchema`); checks duplicate email (`409 Conflict`); encrypts `authVerifier` at rest via AES-256-GCM using `SHA-256(AUTH_PROTOCOL_SECRET)`; atomically creates `User`, empty initialized `Vault`, and `SecurityEvent` inside `prisma.$transaction`.
  - **Challenge (`POST /api/auth/challenge`):** Issues single-use 256-bit random hex challenge (`2 min` expiry) and deletes prior unused challenges for that user. For non-existent emails, deterministically generates a synthetic salt via `HMAC-SHA256(AUTH_PROTOCOL_SECRET, "synthetic-salt:" + email)` and synthetic challenge to resist user-enumeration timing/oracle probes.
  - **Login (`POST /api/auth/login`):** Atomically claims challenge via `updateMany({ where: { id, userId, usedAt: null, expiresAt: { gt: now } }, data: { usedAt: now } })` (defends against concurrent TOCTOU replay), decrypts stored verifier, computes `HMAC-SHA256(rawVerifier, challenge)`, and compares with `crypto.timingSafeEqual`.
  - **2FA Enforcement (`TotpService`, `AuthService.completeTwoFactorLogin`):** Enforces 2FA step with +/-1 30s counter window, `timingSafeEqual`, TOTP replay protection via `user.lastTotpStep`, AES-256-GCM-encrypted `encryptedTotpSecret`, single-use `2fa:<token>` challenges (`5 min` TTL, atomically claimed), and SHA-256-hashed single-use recovery codes.
- **Session & Token Design (`backend/src/services/session.service.ts`, `auth.controller.ts`):**
  - Vaultify does **not** use stateless JWTs; it uses **opaque 256-bit cryptographically random tokens** (`crypto.randomBytes(32)`) stored only as `SHA-256(rawToken)` in PostgreSQL `sessions` (`7-day` TTL).
  - Sets `HttpOnly`, `SameSite`, `Secure` (in `production` or `sameSite=none`) cookie `vaultify_session`. For `X-Vaultify-Client: mobile-app` or `browser-extension`, also returns `{ token: rawToken }` in JSON for `Authorization: Bearer <token>` usage (`requireAuth` accepts cookie or Bearer).
  - `/api/auth/refresh` validates session and rotates both `tokenHash` and `expiresAt` (`rotateSession`).
  - `/api/auth/change-password` validates current password challenge-response, checks `expectedVaultVersion`, updates `authSalt`, `authVerifier`, `encryptedBlob`, optional `encryptedEcdhPrivateKey`, and revokes all other sessions inside one transaction.
- **Rate Limiting & Validation (`rateLimit.middleware.ts`, `validate.middleware.ts`):**
  - Global limiter: `100` req / `15 min`; auth endpoints (`/register`, `/challenge`, `/login`, `/refresh`, `/change-password`, `/2fa/*`): `10` req / `15 min` (`standardHeaders: true`, `429`).
  - Zod middleware validates bodies cleanly before controllers run.
- **Findings / Gaps in Authentication:**
  1. **Unused `SESSION_SECRET`:** `environment.ts` requires `SESSION_SECRET` (`>= 32` chars), and `render.yaml` / `docker-compose.yml` provision it, yet neither `SessionService` nor any other backend module references `env.SESSION_SECRET` (since sessions are random opaque tokens hashed with plain SHA-256).
  2. **Single-Pass SHA-256 Key Derivation for Server Secrets & No Key Rotation Version:** `AuthService.encryptVerifier` and `TotpService.encryptTotpSecret` derive AES-256-GCM keys via raw `SHA-256(secret)` rather than HKDF, and encrypted envelopes (`iv:tag:cipher`) have no key version identifier (`v1:`), making secret rotation risky without re-encrypting all user rows.
  3. **In-Memory Rate Limiter & IP-Only Throttling:** `express-rate-limit` defaults to `MemoryStore`, which resets on server restarts/deployments and does not share state across multiple backend replicas; also lacks per-account failed login backoff across distributed IPs.
  4. **Stale `AuthChallenge` & Expired `Session` Accumulation:** Expired `sessions` and unconsumed/expired `auth_challenges` are only purged lazily when reused; no scheduled/background cleanup purges old rows.
  5. **Minor Validation Oversight on Optional Routes:** `UserController.updateProfile` validates `name` manually rather than via `validateBody`; `SecurityController.recordVaultLocked` falls back `'manual'` for unrecognized `reason` values without strict Zod validation.

---

## 3. Zero-Knowledge Security Audit

- **Plaintext Vault Access:** **CONFIRMED NONE.** Server stores `Vault.encryptedBlob` as opaque JSON/ciphertext (`max 2 MB`) and `VaultAttachment.ciphertextBlob` + `encryptedMetadata` (`max 512 KB` / `900,000` chars). `VaultService.getVault` / `updateVault` never decrypts or inspects plaintext records.
- **Client-Side Encryption:** Enforced on web, mobile, and extension clients (`AES-256-GCM`, client PBKDF2-HMAC-SHA256 600,000 iterations). `encryptedVaultPayloadSchema` enforces `encryption.algorithm === 'AES-256-GCM'`, valid Base64 `iv` and `ciphertext`, and `kdf.iterations >= 1000` if `kdf` is provided.
- **Master Password Transmission/Storage:** Neither Master Password nor Master Encryption Key (MEK) appears in any backend schema (`registerSchema`, `loginSchema`, `changeMasterPasswordSchema`), Prisma model (`User`), controller, or service.
- **Log Redaction:** `StructuredLogger.sanitizeLogData` redacts keys containing sensitive names; `auth.service.ts` development logs log only `accountFound`, lengths, and `userId`.
  - **Exception Found:** `backend/prisma/seed.ts` (development-only seed script) prints `Master Password: ${DEMO_MASTER_PASSWORD}` in plain log text (`line 98`). Must **never** be executed in production.
- **API Response Exposure:** `UserController.getProfile`, `AuthService.register/login`, and `SessionService.validateSession` explicitly use Prisma `select` projections excluding `authVerifier`, `authSalt`, `encryptedTotpSecret`, and `encryptedEcdhPrivateKey`. `SecurityEvent` metadata stores non-secret audit info (`email`, `reason`, `newVersion`, `byteSize`, `revokedSessionId`). Note: `registerSchema` initializes `Vault.encryptedBlob` on registration with a small unencrypted placeholder metadata JSON `{ version: 1, algorithm: 'AES-256-GCM', initialized: true, empty: true, updatedAt }` until the client uploads its first encrypted vault payload.

---

## 4. Database Readiness Audit

- **Engine & Schema (`backend/prisma/schema.prisma`, PostgreSQL):**
  - 9 well-structured models using `@db.Uuid`: `User`, `Vault`, `Session`, `SecurityEvent`, `RecoveryCode`, `AuthChallenge`, `CredentialShare`, `EmergencyGrant`, `VaultAttachment`.
  - Strong referential integrity (`onDelete: Cascade` on user-owned secrets/sessions/vaults/shares/attachments; `onDelete: SetNull` on `SecurityEvent` audit logs).
  - Indexes present on `users(email)`, `vaults(user_id)`, `sessions(user_id, token_hash)`, `security_events(user_id, event_type, timestamp)`, `recovery_codes(user_id)`, `auth_challenges(user_id, challenge)`, `credential_shares(sender_id, recipient_id, expires_at)`, `emergency_grants(owner_id, contact_id, status)`, `vault_attachments(user_id, vault_item_id)`.
- **Migrations:** 2 committed SQL migrations under `backend/prisma/migrations/` (`20261130192500_phase7_advanced_security`, `20261202212500_phase12_advanced_features`). Both `backend/Dockerfile` (`CMD`) and `render.yaml` (`startCommand`) invoke `npx prisma migrate deploy`.
- **Database Gaps / Risks Found:**
  1. **Critical OCC Concurrency Bug (`VaultService.updateVault`, `backend/src/services/vault.service.ts#L41-L74`):** Reads `existingVault` with `findUnique`, checks `existingVault.version !== input.expectedVersion`, then calls `prisma.vault.update({ where: { userId }, data: { version: { increment: 1 } } })` **outside a transaction and without `version: input.expectedVersion` in the update `WHERE` clause**. Concurrent `PUT /api/vault` writes with the same `expectedVersion` race (TOCTOU) and can silently overwrite data!
  2. **Missing Cloud SSL / Connection Pool Parameters Guidance & Shutdown Disconnect:** `DATABASE_URL` accepts generic PostgreSQL strings; production deployments on Neon/Render/Supabase require `?sslmode=require` (and `?pgbouncer=true&connection_limit=...` for pooled serverless/container setups). `server.ts` does not invoke `prisma.$disconnect()` on shutdown.
  3. **No Automated TTL Cleanup / Retention:** Expired `Session` and `AuthChallenge` rows are never batch-pruned; `SecurityEvent` grows unbounded.
  4. **Concurrent Migration Race on Multi-Instance Start:** Running `npx prisma migrate deploy` inside container `CMD` / `startCommand` works for 1 instance, but multiple replicas booting concurrently should run migrations as a pre-deploy / release-phase job.
  5. **Automated Backups:** Must rely on managed PostgreSQL PITR/daily snapshots (e.g., Neon/Supabase/Render automated backups); zero app-level DB dump/restore automation exists (vault backup `.vaultify.json` on mobile is user-controlled client-side export).

---

## 5. API & Mobile Client Compatibility (`backend` vs `apps/mobile/src/services/api.ts`)

| Capability | Mobile Call (`api.ts`) | Backend Route | Compatibility & Discrepancies |
|---|---|---|---|
| Health Check | `GET /health` | `GET /api/health` | **MATCH** (`{ success, message, version, database }`). |
| Register | `POST /auth/register` | `POST /api/auth/register` | **MATCH** (`name, email, authSalt, authVerifier` -> `201`, `409` on duplicate). |
| Challenge | `POST /auth/challenge` | `POST /api/auth/challenge` | **MINOR TYPE DRIFT**: Backend returns `{ challenge, authSalt, twoFactorRequired }` (omits `salt` and `expiresAt` declared in `ChallengeResponse`, though mobile falls back safely when `expiresAt` is absent). |
| Login | `POST /auth/login` | `POST /api/auth/login` | **MATCH** (`X-Vaultify-Client: mobile-app` receives `{ user, session, token }`, or `401` with `error.details.twoFactorToken` when 2FA enabled). |
| 2FA Verify / Recovery Login | `POST /2fa/verify`, `/2fa/recovery/verify` | `POST /api/2fa/verify`, `/api/2fa/recovery/verify` | **MATCH**. |
| **2FA Enrollment (`setup2FA`, `enable2FA`, `disable2FA`)** | `POST /2fa/setup`, `POST /auth/2fa/enable`, `POST /2fa/disable` | `TotpController.setup/verify/disable` | **SCHEMA MISMATCH**: <br>• `setup2FA`: Backend returns `{ secret, otpAuthUrl, qrCodeDataUrl, recoveryCodes }` (`TotpService.setup2FA`), whereas mobile types `{ secret, otpauthUrl, qrDataUrl }` (`otpauthUrl` casing + `qrDataUrl` mismatch, and misses `recoveryCodes`).<br>• `enable2FA`: Backend returns `{ success, message }` (no `recoveryCodes`, no `enabled` field), mobile expects `{ enabled, recoveryCodes }`.<br>• `disable2FA`: Backend returns `{ success, message }`, mobile expects `{ enabled }`. |
| Session Refresh | *(not called by mobile)* | `POST /api/auth/refresh` | **MISSING ON MOBILE**: Mobile relies on 7-day session token without proactive rotation via `/api/auth/refresh`. |
| Logout | `POST /auth/logout` | `POST /api/auth/logout` | **MATCH**. |
| Change Master Password | `POST /auth/change-password` | `POST /api/auth/change-password` | **MATCH** (same challenge/proof/OCC payload fields). |
| Vault Read (`getVault`) | `GET /vault` | `GET /api/vault` | **MATCH** (`id, userId, version, encryptedPayload, createdAt, updatedAt`). |
| Vault Update (`updateVault`) | `PUT /vault` | `PUT /api/vault` | **MINOR TYPE DRIFT**: Backend returns `{ id, version, updatedAt }`, mobile types `Promise<RemoteVaultPayload>` (`useAppStore.ts` only reads `version` & `updatedAt`, so runtime works). |
| Profile | `GET /user/profile` | `GET /api/user/profile` | **MATCH**. |
| Sessions & Events | `GET/DELETE /security/sessions`, `GET /security/events`, `POST /security/events/vault-locked` | `/api/security/*` | **MATCH**. |
| Notification Preferences | `GET/PUT /user/notifications/preferences` | `GET/PUT /api/user/notifications/preferences` | **MATCH** (note mobile leaves backend `weakPasswords` default untouched). |
| Sharing / Emergency / Attachments | *(not called by mobile)* | `/api/shares/*`, `/api/emergency/*`, `/api/attachments/*` | Backend endpoints exist for web app; mobile currently omits them (`VaultItem` only). |

---

## 6. Production Deployment Readiness & Hosting Assessment

### Configuration & Security Review
- **HTTPS (`app.ts`):** Enforced in `NODE_ENV=production` (`trust proxy = 1`, checks `req.secure || x-forwarded-proto === 'https'`, excludes `/api/health` for internal orchestrator health probes). Requires deploying behind a TLS-terminating reverse proxy/PaaS.
- **CORS (`app.ts`):** Uses `FRONTEND_URL` + `EXTENSION_ORIGINS` in production. Requires exact `https://...` origin configuration (no trailing slash). Mobile React Native HTTP client (`OkHttp` / `NSURLSession`) omits `Origin` and is permitted.
- **Cross-Site Cookie Pitfall (`render.yaml`):** `render.yaml` hardcodes `COOKIE_SAME_SITE: lax`. If the web frontend is hosted on Vercel (e.g. `vaultify.vercel.app`) and backend on Render (`vaultify-api.onrender.com`), those are cross-site origins (`public suffix list`), so `SameSite=Lax` cookies will **not** be sent/stored by modern browsers unless set to `COOKIE_SAME_SITE=none` (with `HTTPS`), or served behind the same root domain/proxy. `render.yaml` also lacks `EXTENSION_ORIGINS`.
- **Health Check (`GET /api/health`):** Queries `SELECT 1` with a `1.5s` timeout race. **Note:** returns HTTP `200` even when `database === 'unavailable'`! Load balancers/orchestrators checking HTTP 2xx only will keep routing traffic to an API instance whose database is down (could serve `/api/health` as `503` when DB unavailable, or provide `/api/health/live` vs `/api/health/ready`).
- **Build & Container (`backend/Dockerfile`):** Multi-stage Alpine `node:20-alpine` image, non-root `USER node`, `npm install --omit=dev`, `openssl` + `wget` healthcheck. Minor improvement: uses `npm install` rather than `npm ci` (non-deterministic if lockfile diverges).

### Low-Cost Deployment Evaluation
1. **Recommended Low-Cost Stack (MVP / Early Production):**
   - **Backend API:** **Render Web Service** (Starter \$7/mo for always-on, zero cold-start; Free tier spins down after 15 min idle, which causes mobile `15s` request timeouts on cold wakeups!) **or Railway** (Hobby ~\$5/mo usage-based, always-on, supports Docker + internal private networking).
   - **Managed PostgreSQL:** **Neon** (Free/Launch serverless Postgres with automated branching/PITR and TLS) **or Supabase** (Free/Pro Postgres with Supavisor connection pooling) **or Render/Railway Postgres** (colocated in same region to minimize RTT for Prisma queries).
   - **Web Frontend:** **Vercel** (Free Hobby / Pro for static React Vite SPA; configure `VITE_API_BASE_URL` and reverse proxy or `COOKIE_SAME_SITE=none`).
   - **Cost Trap Warning:** Avoid Render Free tier for the backend in production — a 30–60s cold spin-up triggers `REQUEST_TIMEOUT` (`15s` timeout in `MobileApiClient`), breaking mobile login/sync!

---

## 7. Backend Build & Test Execution Results

Executed read-only inside `backend/` on `2026-12-14`:

1. **TypeScript Production Build (`npm run build` -> `tsc`):**
   - **Result:** **PASS** (`EXIT_BACKEND_BUILD=0`, clean compile).
2. **Backend Test Suite (`npm test` -> `vitest run`):**
   - **Result:** **FAIL (Environment blocker: PostgreSQL stopped on `localhost:5432`)** — `EXIT_BACKEND_TEST=1`
   - **Actual Counts:** `Test Files: 1 passed | 10 failed (11 total)` · `Tests: 9 passed | 10 failed | 53 skipped (72 total)` · Duration: `141.69s`.
   - **Passed File:** `src/controllers/health.controller.test.ts` (`3/3` tests passed — mocked DB health tests) plus 6 non-DB checks inside `phase9Security.test.ts`.
   - **Failed / Skipped DB Suites (`vaultify_test_db` unreachable on `localhost:5432`):**
     - `src/tests/backend.test.ts` (26 skipped after `beforeAll` failure)
     - `src/tests/phase9Security.test.ts` (8 failed, 12 skipped)
     - `src/tests/phase7.test.ts` (8 skipped)
     - `src/tests/phase12Sharing.test.ts` (3 skipped)
     - `src/tests/phase12Attachments.test.ts` (1 skipped)
     - `src/tests/phase12Emergency.test.ts` (1 skipped)
     - `src/tests/phase13ExtensionAuth.test.ts` (1 skipped)
     - `src/tests/phase14ChangePassword.test.ts` (1 skipped)
     - `src/tests/authDatabaseGuard.test.ts` (1 failed)
     - `src/tests/mobileRegistration.test.ts` (1 failed)

*(Test suites safely guarded against modifying non-test databases; `error.middleware` logged sanitized `DATABASE_UNAVAILABLE` with zero secret leakage.)*

---

## 8. Prioritized Vulnerabilities, Missing Features & Required Fixes

### Critical / High Priority Fixes Before Production Deployment
1. **[HIGH] Fix OCC Race Condition in `VaultService.updateVault` (`backend/src/services/vault.service.ts#L41-L74`):**
   Replace read-then-write `update` with an atomic `updateMany({ where: { userId, version: input.expectedVersion }, data: { encryptedBlob: serializedPayload, version: { increment: 1 } } })` inside `prisma.$transaction`, returning `409 Conflict` if `count === 0`.
2. **[HIGH] Fix Mobile 2FA Setup/Enable/Disable API Field Mismatches (`apps/mobile/src/services/api.ts#L315-L345` or backend compatibility):**
   Align `otpAuthUrl` / `qrCodeDataUrl` / `recoveryCodes` / `{ success }` contracts between `TotpService`/`TotpController` and `MobileApiClient` before enabling 2FA enrollment/management in mobile UI.
3. **[HIGH] Fix Cross-Domain Cookie & Origin Config in `render.yaml`:**
   Set `COOKIE_SAME_SITE=none` when frontend and backend are hosted on separate domains, add `EXTENSION_ORIGINS` if browser extension will connect to production, and document TLS + exact `FRONTEND_URL` (no trailing slash).
4. **[HIGH] Run Full Backend Integration Suite Against Live `vaultify_test_db`:**
   Start PostgreSQL and re-verify all 11 backend Vitest suites (`72` tests) pass cleanly before deploying.

### Medium Priority Hardening & Operational Readiness
5. **[MEDIUM] Return `503` (or dedicated readiness endpoint) when DB is down:** Update health strategy so orchestrators don't route production API traffic to DB-disconnected instances.
6. **[MEDIUM] Add DB Shutdown & Expired Token/Challenge Cleanup:** Call `await prisma.$disconnect()` in `server.ts` graceful shutdown, and schedule/execute periodic cleanup of expired `Session` and `AuthChallenge` rows.
7. **[MEDIUM] Key Derivation / Rotation & `SESSION_SECRET` Cleanup:** Either remove unused `SESSION_SECRET` (or use it for HMAC-signing if needed) and add key-version prefixes (`v1:`) + HKDF domain separation to `AuthService.encryptVerifier` and `TotpService.encryptTotpSecret`.
8. **[MEDIUM] Rate Limiting Backing Store & Account Lockout:** Move `express-rate-limit` to Redis before running `>1` backend instance and consider per-account throttling on challenge/login failures.
9. **[LOW] Deterministic Docker Builds & Seed Safety:** Switch `npm install` -> `npm ci` in `backend/Dockerfile`, and remove plaintext demo password logging from `prisma/seed.ts` (never run seed in production).

---

## 9. Recommended Production Deployment Architecture (Low-Cost)

```text
[Web SPA (Vercel)]  ──HTTPS──┐
[Mobile App (APK/AAB)] ─HTTPS┼─► [Backend API (Render Starter / Railway Hobby)] ──TLS (?sslmode=require)──► [Managed PostgreSQL (Neon / Supabase)]
[Chrome Extension] ────HTTPS─┘         (NODE_ENV=production, trust proxy=1)                                    (Automated daily snapshots / PITR)
```

- **Environment Secrets (set via host Secret Manager, never committed):**
  - `NODE_ENV=production`
  - `DATABASE_URL=postgresql://...?sslmode=require`
  - `FRONTEND_URL=https://<your-frontend-domain>`
  - `EXTENSION_ORIGINS=chrome-extension://<extension-id>` *(if used)*
  - `COOKIE_SAME_SITE=none` *(if frontend & backend are on different domains; `lax` if same-site/proxied)*
  - `AUTH_PROTOCOL_SECRET` (64+ hex chars via `openssl rand -hex 32`)
  - `TOTP_ENCRYPTION_KEY` (64+ hex chars via `openssl rand -hex 32`)
  - `SESSION_SECRET` (64+ hex chars until removed/refactored)
- **Mobile Production Env:** Configure `EXPO_PUBLIC_API_URL=https://<your-api-domain>/api` when building production Android/iOS releases so `app.json` / `apiUrl.ts` bakes the verified HTTPS URL.

---

**Audit Status:** Complete (read-only). Awaiting approval before starting Process 2 or applying any backend fixes.


# Vaultify Phase 2G – Process 1: Backend Deployment Preparation Report

**Date:** 2026-12-14  
**Project Directory:** `C:\Project\VAULTIFY`  
**Git Branch:** `migration/expo-sdk-54-16kb`  
**Scope:** Render + Managed PostgreSQL deployment audit, migration readiness fix, `render.yaml` / `Dockerfile` hardening, and verification (no live cloud services created, no signing keys generated, no mobile config modified, zero `.env` secrets printed).

---

## 1. Deployment Readiness Assessment

| Area | Verification Method | Status | Findings |
|---|---|---|---|
| **Backend Architecture & Scripts (`backend/package.json`)** | File inspection & execution | **PASS** | `tsc` builds to `dist/server.js`, `@prisma/client@^5.22.0` + `prisma@^5.22.0`, `NODE=v24.14.1`, `NPM=11.11.0`. |
| **Deterministic Lockfile (`npm ci`)** | Monorepo root `npm ci --include=dev` & `backend/` `--dry-run` | **PASS** | Lockfile lives at repo root `package-lock.json` (`apps/mobile/package-lock.json` separate; no `backend/package-lock.json`). Root `npm ci --include=dev` installed `467` packages (`exit 0`); `backend/` `npm ci --dry-run --include=dev` exited `0`. |
| **Production Build (`npm run build`)** | Executed `tsc` after clean `npm ci` | **PASS** | Compiled cleanly with `exit 0`. |
| **Prisma Fresh-DB Migration Deployability** | Tested on isolated scratch DB `vaultify_migration_verify_db` | **FIXED -> PASS** | **Critical Bug Caught:** `20261130192500_phase7_advanced_security` assumes base Phase 1–5 tables (`users`, `sessions`, etc.) exist (`P3018 / 42P01: relation "users" does not exist` on an empty DB). Added idempotent `backend/prisma/ensure-base-schema.mjs` so fresh DBs initialize pre-Phase-7 base tables + `_prisma_migrations`, then `npx --no-install prisma migrate deploy` applies both committed migrations cleanly (`migrate diff --exit-code`: `No difference detected`). Existing `vaultify_db` stays untouched (`2` users). |
| **Docker Build (`backend/Dockerfile`)** | Static inspection + Stage 2 fix | **NOT TESTED (CLI Missing) / HARDENED** | `DOCKER_CLI=False` on this Windows host, so `docker build` could not run. Fixed Stage 2 (`runner`) so `prisma@5.22.0` is explicitly installed before `./node_modules/.bin/prisma generate` and startup (`ensure-base-schema.mjs && ./node_modules/.bin/prisma migrate deploy && node dist/server.js`), preventing `npx` from pulling Prisma v7/v8+ in production. Added `backend/.dockerignore`. |
| **Health Endpoint (`GET /api/health`)** | Verified code & Vitest unit + runtime suites | **PASS** | Queries PostgreSQL (`SELECT 1` with `1500ms` timeout); returns HTTP `200` (`database: "connected"`) or `503` (`database: "unavailable"`). Exempt from HTTPS redirect so Render's internal HTTP health probe works cleanly. |
| **HTTPS Enforcement (`backend/src/app.ts`)** | Verified middleware & test suite | **PASS** | In `NODE_ENV=production`, sets `app.set('trust proxy', 1)` and returns `403 HTTPS_REQUIRED` when `!req.secure && req.headers['x-forwarded-proto'] !== 'https'` (all routes except `/api/health`). |
| **CORS (`backend/src/app.ts`)** | Code audit | **PASS** | Explicit comma-separated allowlist built from `FRONTEND_URL` + `EXTENSION_ORIGINS` (trailing slashes normalized), `credentials: true`, no `*` wildcard, rejects unlisted browser origins (`Blocked by CORS policy`), permits requests without an `Origin` header (native mobile client & health probes). |
| **Cookies & Sessions (`auth.controller.ts`, `session.service.ts`)** | Code audit | **PASS** | Opaque `crypto.randomBytes(32)` session tokens stored only as SHA-256 hashes (`7-day` expiry + throttled expired cleanup). Cookies set `httpOnly: true`, `secure: true` in `production` or `sameSite=none`, `path: '/'`, supporting both cookies and `Bearer` headers for mobile/extension clients. |
| **Secret Hygiene (`environment.ts`)** | Code audit & env schema check | **PASS** | Zero hardcoded production secrets; `NODE_ENV=production` rejects placeholder strings (`change_me`, `generate_strong`, `test_*`, etc.) for `AUTH_PROTOCOL_SECRET`, `TOTP_ENCRYPTION_KEY`, and optional `SESSION_SECRET`. |

---

## 2. Required Environment Variables (Names Only)

Do not store actual secrets in Git. Configure these in the Render Dashboard / managed secret store:

| Variable Name | Required | Purpose / Guidance |
|---|---|---|
| `NODE_ENV` | Yes | Set to `production` |
| `PORT` | Yes | Server bind port (Render injects `PORT`; `render.yaml` defaults `"5000"`). |
| `DATABASE_URL` | Yes *(External Secret)* | Managed PostgreSQL TLS connection string (`?sslmode=require` + pooling params). |
| `FRONTEND_URL` | Yes *(External Secret)* | Explicit `https://` frontend origin(s), comma-separated, no trailing slash. |
| `EXTENSION_ORIGINS` | Optional *(External Secret)* | Explicit allowed browser extension origin(s) (e.g. `chrome-extension://<id>`), comma-separated; leave blank if unused. |
| `COOKIE_SAME_SITE` | Yes | `none` for separate frontend/API domains (requires `HTTPS` + `Secure`, enforced automatically); `lax` only if frontend & API share a root site. |
| `AUTH_PROTOCOL_SECRET` | Yes *(Auto-generated on Render)* | High-entropy key (`>=32` chars, 64+ hex recommended) protecting stored `authVerifier` envelopes. **Rotate only with data migration plan.** |
| `TOTP_ENCRYPTION_KEY` | Yes *(Auto-generated on Render)* | High-entropy key (`>=32` chars, 64+ hex recommended) protecting stored `encryptedTotpSecret` envelopes. **Rotate only with data migration plan.** |
| `SESSION_SECRET` | Optional *(Auto-generated on Render)* | Optional/reserved (`>=32` chars when set). |
| `RATE_LIMIT_WINDOW_MS` | Recommended | Global rate limit window in ms (`"900000"` = 15 min). |
| `RATE_LIMIT_MAX` | Recommended | Max requests per IP per window (`"100"`). |
| `AUTH_RATE_LIMIT_MAX` | Recommended | Max auth endpoint requests per IP per window (`"10"`). |

---

## 3. Render Configuration (`render.yaml`)

Updated `render.yaml` blueprint settings (no domains or credentials hardcoded):
- **Service Type / Runtime:** `web` / `node` (`rootDir: backend`)
- **Build Command:** `npm ci --include=dev && npx --no-install prisma generate && npm run build`
  - *Why `--include=dev`:* Render exposes `NODE_ENV=production` during `buildCommand`; passing `--include=dev` guarantees `typescript`, `prisma`, and `@types/*` are installed cleanly from the root `package-lock.json` rather than skipped.
- **Start Command:** `node prisma/ensure-base-schema.mjs && npx --no-install prisma migrate deploy && npm start`
  - *Why `ensure-base-schema.mjs`:* Initializes the base 6 Phase 1–5 tables + `_prisma_migrations` **only** when both `public.users` and `public._prisma_migrations` are `NULL` (a brand-new empty PostgreSQL DB), then lets `prisma migrate deploy` apply both committed migrations in order. On existing databases it exits as a zero-change no-op.
- **Health Check Path:** `/api/health`
- **Database Provisioning:** Left external (`DATABASE_URL` marked `sync: false`) so no paid Render PostgreSQL resource is provisioned without explicit user approval and any TLS PostgreSQL provider (Render Managed Postgres, Neon, or Supabase) can be attached cleanly.

---

## 4. Database Requirements

1. **PostgreSQL Version Compatibility:**
   - Supported cleanly across PostgreSQL **14–19** (Docker Compose uses `postgres:16-alpine`; Prisma `5.22.0` supports PG 12+; local `.pgdata` verified on PostgreSQL 19.0).
2. **Migration Deployment Command:**
   - Fresh or existing DBs: `node prisma/ensure-base-schema.mjs && npx --no-install prisma migrate deploy`
   - Must **never** run `prisma db push` or `prisma migrate reset` in production.
3. **Connection Pooling Requirements (`DATABASE_URL`):**
   - `backend/src/config/database.ts` instantiates a single `PrismaClient` per Node instance (`datasource.db.url = env.DATABASE_URL`).
   - Always include `?sslmode=require` (or stricter CA verification where supplied by provider) in production `DATABASE_URL`.
   - Set `?connection_limit=10&pool_timeout=15` for direct managed Postgres instances so a Node service stays well below free/starter connection caps (typically `20–100` connections).
   - If using **PgBouncer / Supabase Transaction Pooler / Neon Pooler**, append `&pgbouncer=true&connection_limit=10` to `DATABASE_URL` for runtime queries, and ensure migrations run against a direct (session-mode) connection if required by PgBouncer.
4. **Backup & Recovery Recommendations:**
   - Enable automated daily snapshots + Point-in-Time Recovery (PITR) on managed PostgreSQL before onboarding real users.
   - Verify logical backup integrity regularly via `pg_dump --format=custom --no-owner` to encrypted offline storage.
   - **Critical Key Durability Note:** Back up `AUTH_PROTOCOL_SECRET` and `TOTP_ENCRYPTION_KEY` securely in Render/external vault; losing them invalidates verifier decryption and TOTP secret decryption for existing accounts even when the PostgreSQL backup is intact.

---

## 5. Step-by-Step Deployment Instructions (When Authorized)

1. Push the final verified commit to GitHub (`Javith-Farvez/Vaultify`, branch ready for Render deployment).
2. Provision a managed PostgreSQL database (Render PostgreSQL / Neon / Supabase) with TLS enabled and copy its `DATABASE_URL` (`?sslmode=require&connection_limit=10`).
3. Create a Render Web Service (Blueprint from `render.yaml` or manual Node web service using the exact `rootDir`, `buildCommand`, `startCommand`, and `healthCheckPath` in `render.yaml`). *(Note: Starter paid plan avoids free-tier 15-minute cold-start sleep timeouts that can trigger mobile request timeouts.)*
4. Set `DATABASE_URL`, `FRONTEND_URL`, and optional `EXTENSION_ORIGINS` in Render Environment Variables; confirm `AUTH_PROTOCOL_SECRET`, `TOTP_ENCRYPTION_KEY`, and `SESSION_SECRET` were auto-generated (each `>= 32` chars without placeholder text).
5. Trigger deploy and inspect Render logs for:
   - `Fresh PostgreSQL database detected; initializing pre-migration base tables...` (first boot only) -> `All migrations have been successfully applied.` -> API startup JSON log (zero secrets).
6. Verify live health & HTTPS guardrails:
   - `curl -i https://<your-api-domain>/api/health` -> expect HTTP `200` with `{"success":true,"message":"Vaultify API is running","version":"1.0.0","database":"connected"}`.
   - Confirm mobile `apps/mobile` remains untouched until you supply this verified `https://<your-api-domain>/api` URL in the next phase.

---

## 6. Validation Results

| Check | Outcome | Observed Result |
|---|---|---|
| Clean Lockfile Install (`C:\Project\VAULTIFY`: `npm ci --include=dev`) | **PASS** | `added 467 packages, and audited 470 packages in 54s` (`exit 0`) *(run after releasing running `postgres.exe` file lock on Windows)* |
| Fresh Empty PostgreSQL Migration Verification (`vaultify_migration_verify_db` scratch DB) | **PASS** | Before fix: `P3018 / 42P01: relation "users" does not exist`. After `ensure-base-schema.mjs` (`+ _prisma_migrations`): `20261130192500_phase7_advanced_security` + `20261202212500_phase12_advanced_features` applied cleanly -> `migrate status`: `Database schema is up to date!` -> `migrate diff --exit-code`: `No difference detected.` (scratch DB dropped cleanly). |
| Idempotent Existing DB Check (`vaultify_db`) | **PASS** | `node prisma/ensure-base-schema.mjs` skipped bootstrap cleanly; `npx --no-install prisma migrate status` -> `Database schema is up to date!`; `VAULTIFY_DB_USERS=2` preserved. |
| `npx --no-install prisma generate` | **PASS** | Generated Prisma Client `v5.22.0` (`exit 0`). |
| Backend Production Build (`backend`: `npm run build` -> `tsc`) | **PASS** | `exit 0`. |
| Backend Automated Test Suite (`backend`: `npm test` -> `vitest run` against `vaultify_test_db`) | **PASS** | **`Test Files 13 passed (13)`, `Tests 80 passed (80)`**, `0` failed, `0` skipped (`13.25s`, `exit 0`). |
| Local PostgreSQL Shutdown (`pg_ctl stop -m fast`) | **PASS** | `server stopped` (`exit 0`). |
| Docker Image Build (`docker build`) | **BLOCKED / NOT TESTED** | `DOCKER_CLI=False` on this Windows host (no Docker CLI/Desktop installed). |

---

## 7. Files Modified / Added

- **Modified:**
  - `render.yaml` — Updated `buildCommand` (`npm ci --include=dev && npx --no-install prisma generate && npm run build`) and `startCommand` (`node prisma/ensure-base-schema.mjs && npx --no-install prisma migrate deploy && npm start`).
  - `backend/Dockerfile` — Installed exact `prisma@5.22.0` in Stage 2 (`runner`) before `./node_modules/.bin/prisma generate` and switched startup command to `node prisma/ensure-base-schema.mjs && ./node_modules/.bin/prisma migrate deploy && node dist/server.js`.
- **Added:**
  - `backend/prisma/ensure-base-schema.mjs` — Safe, idempotent fresh-DB base schema bootstrap script (no-op on existing DBs).
  - `backend/.dockerignore` — Prevents host `node_modules`, `dist`, `.env*`, logs, and tests from entering Docker build context.

---

## 8. Remaining Blockers

1. **Docker Build Verification (`NOT TESTED` locally):** Docker CLI/Desktop is unavailable on this Windows machine; test `docker build -t vaultify-api ./backend` (or Render native Node deploy via `render.yaml`) in an environment with Docker installed if containerized deployment is chosen.
2. **External Cloud Authorization & Managed PostgreSQL Provisioning (`BLOCKED`):** No paid Render service or managed PostgreSQL instance was created without your explicit approval and account setup.
3. **Single-Instance Rate Limiting (`NEEDS ATTENTION` only when scaling `>1` replica):** `express-rate-limit` uses in-memory `MemoryStore`, which is acceptable for a single Render instance MVP; add a Redis store before horizontal scaling.


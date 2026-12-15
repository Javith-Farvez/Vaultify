# VAULTIFY
### Zero-Knowledge Password Manager — Web App, Chrome MV3 Extension & React Native Mobile Client

![React](https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178C6?logo=typescript&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js-20+-339933?logo=nodedotjs&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16+-4169E1?logo=postgresql&logoColor=white)
![React Native](https://img.shields.io/badge/React%20Native-Expo%2054-000020?logo=expo&logoColor=white)
![Manifest V3](https://img.shields.io/badge/Chrome%20Extension-MV3-4285F4?logo=googlechrome&logoColor=white)
![Encryption](https://img.shields.io/badge/Encryption-AES--256--GCM-10B981)
![License](https://img.shields.io/badge/License-MIT-blue)

Vaultify is an end-to-end **Zero-Knowledge Password Manager** built around client-side authenticated encryption (**AES-256-GCM**) and domain-separated **PBKDF2-HMAC-SHA256** (`600,000` iterations). Master Passwords and vault decryption keys remain strictly on the user's device and are never transmitted to or stored by the server.

---

## Table of Contents
1. [Project Overview](#1-project-overview)
2. [Main Features](#2-main-features)
3. [Screenshots](#3-screenshots)
4. [System Architecture](#4-system-architecture)
5. [Zero-Knowledge Encryption Model](#5-zero-knowledge-encryption-model)
6. [Technology Stack](#6-technology-stack)
7. [Project Structure](#7-project-structure)
8. [Installation](#8-installation)
9. [Environment Configuration](#9-environment-configuration)
10. [Database Setup](#10-database-setup)
11. [Running Backend & Frontend](#11-running-backend--frontend)
12. [Browser Extension Installation](#12-browser-extension-installation)
13. [Android Application Setup](#13-android-application-setup)
14. [Testing Instructions](#14-testing-instructions)
15. [API Documentation](#15-api-documentation)
16. [Security Architecture](#16-security-architecture)
17. [Threat Model](#17-threat-model)
18. [Known Limitations](#18-known-limitations)
19. [Deployment Information](#19-deployment-information)
20. [Troubleshooting](#20-troubleshooting)
21. [License](#21-license)

---

## 1. Project Overview

Traditional cloud password platforms that decrypt or re-encrypt secrets on application servers expose sensitive credentials to server memory, insider threats, and host breaches. Vaultify enforces a strict cryptographic trust boundary across three client surfaces sharing one zero-knowledge backend:

- **Web Application (`frontend/`):** React + Web Crypto API SPA for complete vault management, sharing, emergency access, file attachments, security analytics, and raw ciphertext inspection.
- **Chromium MV3 Browser Extension (`apps/browser-extension/`):** Zero-knowledge extension reusing Vaultify's Web Crypto primitives for strict origin-matched, top-frame, user-approved credential autofill.
- **Mobile Application (`apps/mobile/`):** Expo SDK 54 + React Native `0.81.5` client (`@noble/hashes` + `@noble/ciphers`) producing bit-for-bit interoperable PBKDF2 keys and AES-256-GCM envelopes with hardware-gated biometric key wrapping and 16 KB page-size native library compatibility.
- **API & Blind Relay Backend (`backend/`):** Node.js + Express + Prisma + PostgreSQL service enforcing challenge-response login, 2FA, session revocation, optimistic concurrency control (`version`), and audit logging without ever seeing plaintext vault secrets.

---

## 2. Main Features

- **Zero-Knowledge Vault Management:** Encrypted storage for **Logins/Passwords**, **Secure Notes**, **Identities**, and **Payment Cards** with search, category filtering, tags, favorites, and Zod validation.
- **Zero-Knowledge Password Sharing & Emergency Access:** Recipient-specific ephemeral `ECDH P-256 + HKDF-SHA-256 + AES-256-GCM` credential sharing with expiration/revocation, plus trusted Emergency Access grants with waiting periods and owner rejection controls.
- **Encrypted File Attachments:** Per-file AES-256-GCM encryption (`256`-bit key + metadata AAD binding) up to `512 KB` per attachment.
- **Cryptographic Password & Passphrase Generator:** Unbiased CSPRNG generator (`crypto.getRandomValues` / `expo-crypto`) supporting configurable passwords, 512-word web/extension passphrases, 256-word mobile passphrases, strength/crack-time estimation, and best-effort 30s clipboard auto-clear.
- **Encrypted Backup & Import:** Versioned AES-256-GCM `.vaultify.json` encrypted backup export/restore with SHA-256 envelope integrity checks plus RFC 4180 CSV import in web.
- **Security Center & Raw Data Viewer:** Local 0–100 password health audit, privacy-preserving k-Anonymity HIBP 5-character SHA-1 prefix checks, active session management, security audit events, and raw backend ciphertext inspection.
- **Two-Factor Authentication & Auto-Lock:** RFC 6238 TOTP (`otplib`) with QR enrollment across Web and Mobile (`/settings/two-factor`), 10 SHA-256 hashed single-use recovery codes, configurable inactivity auto-lock (`1–30` min), Android TalkBack accessibility & `44–48px` touch targets, and zero-knowledge Master Password rotation (`POST /api/auth/change-password`).

---

## 3. Screenshots

*Captured from live Vaultify verification runs using dedicated non-sensitive test accounts; passwords remain masked and no secrets or recovery codes are exposed.*

| Landing Page | Registration |
| :---: | :---: |
| ![Landing Page](docs/screenshots/01-landing-page.png) | ![Registration Page](docs/screenshots/02-register-page.png) |

| Login | Vault Dashboard |
| :---: | :---: |
| ![Login Page](docs/screenshots/03-login-page.png) | ![Vault Dashboard](docs/screenshots/04-vault-dashboard.png) |

| Password Manager | Password Generator |
| :---: | :---: |
| ![Password Manager](docs/screenshots/05-password-manager.png) | ![Password Generator](docs/screenshots/06-password-generator.png) |

| Secure Notes | Security Center |
| :---: | :---: |
| ![Secure Notes](docs/screenshots/07-secure-notes.png) | ![Security Center](docs/screenshots/08-security-center.png) |

| Two-Factor Authentication | Raw Encrypted Data Viewer |
| :---: | :---: |
| ![Two-Factor Authentication](docs/screenshots/09-two-factor-auth.png) | ![Raw Encrypted Data Viewer](docs/screenshots/10-raw-encrypted-data.png) |

---

## 4. System Architecture

```mermaid
flowchart LR
    Web["Web Client\n(React + Web Crypto API)"]
    Ext["Chrome Extension (MV3)\n(Service Worker RAM + Web Crypto)"]
    Mob["Mobile Client (Expo/RN)\n(@noble/hashes + @noble/ciphers)"]
    API["Express REST API\n(Challenge-Response Auth + OCC Sync)"]
    DB[("PostgreSQL (Prisma)\nCiphertext Envelopes + Hashes")]

    Web -- "HTTPS: Encrypted Envelope + HMAC Proof" --> API
    Ext -- "HTTPS: Bearer Token + Encrypted Envelope" --> API
    Mob -- "HTTPS: Bearer Token + Encrypted Envelope" --> API
    API -- "Parameterized Prisma Queries" --> DB
```

For sequence diagrams, storage layouts, and threat diagrams across Web, Extension, and Mobile, see [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), [docs/BROWSER_EXTENSION_ARCHITECTURE.md](docs/BROWSER_EXTENSION_ARCHITECTURE.md), and [docs/MOBILE_ARCHITECTURE.md](docs/MOBILE_ARCHITECTURE.md).

---

## 5. Zero-Knowledge Encryption Model

1. **Domain-Separated Key Derivation:** From the user's Master Password and a 32-byte CSPRNG `authSalt`:
   - `MEK` (`AES-256-GCM` key) is derived using `PBKDF2-HMAC-SHA256` (`600,000` iterations) with `SHA-256(authSalt || DOMAIN_ENCRYPTION)`. On web & extension, `MEK` is marked `extractable: false`.
   - `authProofHashHex` is independently derived with `SHA-256(authSalt || DOMAIN_AUTHENTICATION)` so knowing the server-stored verifier cannot derive `MEK`.
2. **Client-Side Authenticated Encryption:** Every vault update generates a fresh 96-bit CSPRNG IV and encrypts JSON payloads with `AES-256-GCM` (`128`-bit tag) prior to upload.
3. **Challenge-Response Login:** Clients sign single-use 256-bit challenges via `HMAC-SHA256(authProofHashHex, challenge)` (`crypto.timingSafeEqual` on backend), never sending the Master Password over HTTP.
4. **Volatile Key Lifecycle:** Locking, backgrounding (mobile), auto-lock expiration, browser restart (extension), or `401` session expiration clears/zeroes volatile keys immediately.

Full cryptographic specification: [docs/CRYPTOGRAPHY.md](docs/CRYPTOGRAPHY.md).

---

## 6. Technology Stack

- **Web Frontend:** React 18, TypeScript, Vite 6, Tailwind CSS 3, Zustand, React Router DOM 7, Framer Motion, Recharts, Zod, Lucide React
- **Backend API:** Node.js 20+, Express 4, TypeScript, Prisma ORM, Helmet, CORS, `express-rate-limit`, `otplib` v13, `qrcode`, Zod
- **Database:** PostgreSQL 16+ (Prisma schema & migrations in `backend/prisma/`)
- **Browser Extension:** Chrome Manifest V3, React, TypeScript, Vite 6, Web Crypto API
- **Mobile Application:** React Native `0.81.5`, React `19.1.0`, Expo SDK `54.0.38`, Expo Router `6`, TypeScript, Reanimated `4`, React Native Worklets, React Hook Form + Zod, Zustand, `expo-secure-store`, `expo-local-authentication`, `expo-screen-capture`, `@noble/hashes`, `@noble/ciphers`
- **Testing:** Vitest, Supertest, React Testing Library, Playwright

---

## 7. Project Structure

```text
VAULTIFY/
├── backend/                     # Express API, services, Prisma schema & migrations, backend tests
│   └── prisma/                  # schema.prisma & PostgreSQL migrations
├── frontend/                    # React + Web Crypto web application, Nginx & Vercel configs
├── apps/
│   ├── browser-extension/       # Chromium Manifest V3 popup, options, background SW, content script & tests
│   └── mobile/                  # Expo + React Native mobile app (20 screens), crypto/biometrics & tests
├── docs/                        # Architecture, Crypto, Threat Model, Security Audits, Phase Reports & Screenshots
├── scripts/                     # Local embedded PostgreSQL helper scripts
├── tests/                       # Cross-stack crypto audit & Playwright E2E suites
├── .env.example                 # Local development environment template
├── .env.production.example      # Production deployment environment template
├── docker-compose.yml           # Local containerized PostgreSQL + API + Web stack
├── playwright.config.ts         # E2E browser configuration
├── render.yaml                  # Render blueprint
└── LICENSE                      # MIT License
```

---

## 8. Installation

**Prerequisites:** Node.js >= 20, npm >= 10, PostgreSQL 16+

```bash
git clone https://github.com/Javith-Farvez/Vaultify.git
cd Vaultify
npm install
```

Optional workspaces (not in root npm workspaces to keep tooling isolated):
```bash
npm install --prefix apps/browser-extension --legacy-peer-deps
npm install --prefix apps/mobile --legacy-peer-deps
```

---

## 9. Environment Configuration

Copy templates without committing real `.env` files:

```bash
cp .env.example backend/.env
cp apps/mobile/.env.example apps/mobile/.env
```

For production hosting, follow [.env.production.example](.env.production.example) and generate unique high-entropy secrets (`openssl rand -hex 32`) directly inside your cloud provider dashboard. Never commit real credentials or `.env` files.

---

## 10. Database Setup

Vaultify's Prisma schema and migrations live in `backend/prisma/`. Ensure PostgreSQL is running (or start the local embedded instance for testing via `node scripts/start-db.js`), then apply migrations:

```bash
cd backend
npx prisma validate
npx prisma generate
node prisma/ensure-base-schema.mjs
npx prisma migrate deploy
```

---

## 11. Running Backend & Frontend

```bash
# Terminal 1 — Start Backend API (http://localhost:5000/api/health)
npm run dev:backend

# Terminal 2 — Start Web Frontend (http://localhost:5173)
npm run dev:frontend
```

Production builds:
```bash
npm run build:backend
npm run build:frontend
```

---

## 12. Browser Extension Installation

Build the unpacked MV3 bundle:
```bash
npm run build --prefix apps/browser-extension
```

Load locally in Chrome or Edge:
1. Open `chrome://extensions/` (or `edge://extensions/`).
2. Enable **Developer mode**.
3. Click **Load unpacked** and select `apps/browser-extension/dist`.
4. Open extension **Options** to configure your API URL (`http://localhost:5000/api` for local dev, or your HTTPS API origin with optional host permission approval).

---

## 13. Android Application Setup

Prerequisites for Android builds: JDK 17/21 and Android SDK (API `36`, NDK `28.2.13676358`, Build-Tools `36`/`37`).

```bash
cd apps/mobile
npm run typecheck
npm test

# Generate native Android project and build debug APK
npx expo prebuild --platform android --no-install
cd android
./gradlew assembleDebug --init-script ../scripts/gradle-repo1-init.gradle --no-daemon --max-workers=2 "-Dorg.gradle.internal.http.socketTimeout=120000" "-Dorg.gradle.internal.http.connectionTimeout=120000"
```

```powershell
# Build signed production release APK & AAB (requires VAULTIFY_UPLOAD_* env vars; never uses debug.keystore)
$env:NODE_ENV = "production"
./gradlew :app:assembleRelease :app:bundleRelease --init-script ../scripts/gradle-repo1-init.gradle --no-daemon
```

### Encrypted Backup & Restore (Android Migration Safe Workflow)
1. **Export:** Unlock Vaultify → **Settings → Encrypted Backup & Restore** → enter a strong Backup Passphrase (minimum 8 characters) → tap **Save Directly to Device Folder** (`Downloads`). Verify the green confirmation reports a non-zero record count.
2. **Restore:** Register/sign in and **unlock** the vault on the destination install → **Settings → Encrypted Backup & Restore** → enter the exact Backup Passphrase → tap **Select Backup File & Restore** → confirm Merge or Overwrite if records already exist.

*Note:* Compiled `.apk` / `.aab` artifacts and `*.vaultify.json` backups are excluded from Git tracking and must not be committed to source control. On Windows hosts without macOS/Xcode, native iOS compilation (`xcodebuild`) is unsupported.

---

## 14. Testing Instructions

```bash
# Backend build + unit & integration tests (PostgreSQL required)
npm run build --prefix backend
npm test --prefix backend

# Frontend build + unit, crypto & component tests
npm run build --prefix frontend
npm test --prefix frontend

# Root cryptographic audit tests
npx vitest run tests/crypto/cryptoAudit.test.ts

# Browser extension build + security/isolation tests
npm run build --prefix apps/browser-extension
npm test --prefix apps/browser-extension

# Mobile TypeScript check + unit/integration tests
npm run typecheck --prefix apps/mobile
npm test --prefix apps/mobile

# Playwright End-to-End suite
npx playwright test
```

---

## 15. API Documentation

Complete endpoint contracts, headers, schemas, and error formats are documented in [docs/API_DOCUMENTATION.md](docs/API_DOCUMENTATION.md). Core route groups under `/api`:

- `/api/health` — Database-aware readiness (`200` connected, `503` unavailable; exempt from rate limiting & HTTPS redirect).
- `/api/auth/*` — Challenge-response login (`register`, `challenge`, `login`, `logout`, `refresh`, `change-password`).
- `/api/vault` — Ciphertext blob retrieval and atomic OCC updates (`PUT` with `expectedVersion`, returning `409` on version mismatch).
- `/api/2fa/*` — TOTP enrollment QR, enable/disable, challenge verification, and recovery codes.
- `/api/user/*` & `/api/security/*` — Profile metadata, active session inspection/revocation, and security audit logs.
- `/api/shares/*`, `/api/emergency/*`, `/api/attachments/*` — Zero-knowledge credential sharing, emergency access grants, and encrypted binary attachments.

---

## 16. Security Architecture

- **Web & Extension:** `extractable: false` AES-256-GCM keys held exclusively in memory, CSP `script-src 'self'`, strict `HttpOnly` cookies (Web) or ephemeral `chrome.storage.session` metadata (Extension), top-frame-only (`frameId: 0`) script injection, and strict exact-origin matching.
- **Mobile:** PBKDF2 (`600k`) + AES-256-GCM via audited `@noble` libraries; OS hardware-gated biometric key wrapping (`BIO_WRAP_SECRET` with `requireAuthentication: true`) bound via `userId` AAD; `expo-screen-capture` (`FLAG_SECURE`); background/idle lock with byte array scrubbing (`scrubBytes`).
- **Backend:** Helmet CSP/HSTS headers, strict CORS allowlists, route-specific rate limiting, single-use challenge claiming, optimistic concurrency control (`version`), and encrypted server storage for `authVerifier` and `encryptedTotpSecret`.

Audit history & security details: [docs/SECURITY_AUDIT.md](docs/SECURITY_AUDIT.md), [docs/BROWSER_EXTENSION_THREAT_MODEL.md](docs/BROWSER_EXTENSION_THREAT_MODEL.md), [docs/MOBILE_SECURITY.md](docs/MOBILE_SECURITY.md).

---

## 17. Threat Model

STRIDE trust boundaries, database compromise resistance, phishing/iframe autofill defenses, and out-of-scope host/endpoint malware assumptions are documented in [docs/THREAT_MODEL.md](docs/THREAT_MODEL.md).

---

## 18. Known Limitations

- **Zero-Knowledge Recovery:** Forgotten Master Passwords **cannot** be recovered by administrators; 2FA recovery codes only replace a lost authenticator app.
- **Authentication Protocol:** Uses custom domain-separated challenge-response rather than OPAQUE/SRP-6a (`aPAKE`).
- **JavaScript & Clipboard Boundaries:** Web/Extension JS runtimes cannot guarantee physical memory zeroization until garbage collection, and OS clipboard histories may retain copied secrets after best-effort 30s clearing.
- **Unverified Hardware / Store / Extension Checks:**
  - Android signed release APK/AAB (`targetSdk 36`, 16 KB ELF + ZIP alignment pass, upload-keystore signed) and OPPO A3x 5G (`CPH2681`, Android 14) installation succeeded; final backup restore (`vaultify-backup-20261215-070022.vaultify.json`), cloud sync, 2FA enrollment, biometrics, and TalkBack manual hardware verification remain pending completion on device.
  - iOS native Xcode build/simulator runtime requires macOS/Xcode ([docs/PHASE_14_REPORT.md](docs/PHASE_14_REPORT.md)).
  - Chrome Web Store pre-publish privacy/host manifest finalization remains pending ([docs/PHASE_13_REPORT.md](docs/PHASE_13_REPORT.md)).

---

## 19. Deployment Information

Vaultify includes blueprints and configuration templates for **Vercel** (Web Frontend), **Render** (Backend API + PostgreSQL), **Neon/Supabase** (PostgreSQL), and Docker Compose. Complete deployment instructions are in [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md), [frontend/vercel.json](frontend/vercel.json), and [render.yaml](render.yaml). Production backend API (`https://vaultify-qs6r.onrender.com/api`) runs on Render with managed PostgreSQL (free-tier instances can exhibit `20–35s` cold-start wake latency; mobile client timeouts default to `35000ms` to accommodate cold starts).

---

## 20. Troubleshooting

- **`relation "users" does not exist` or `P3005` during fresh PostgreSQL deploy:** Run `node backend/prisma/ensure-base-schema.mjs` before `npx prisma migrate deploy` (configured automatically in `render.yaml` and `backend/Dockerfile`). Existing populated databases skip bootstrap safely.
- **`EPERM: operation not permitted, unlink ... icudt78.dll` during `npm ci` on Windows:** Stop the local embedded PostgreSQL daemon cleanly (`pg_ctl -D .pgdata stop -m fast`) before running `npm ci`.
- **Android Gradle Maven Central download timeouts:** Pass the provided repository override `--init-script ../scripts/gradle-repo1-init.gradle` inside `apps/mobile/android`.
- **Android release APK rejects local `http://` LAN backend:** Release builds enforce `cleartextTrafficPermitted="false"` and reject non-`https://` defaults (`apiUrl.ts`). Use `app-debug.apk` for local Wi-Fi HTTP testing or deploy an `https://` backend for release builds.

---

## 21. License

Released under the [MIT License](LICENSE).

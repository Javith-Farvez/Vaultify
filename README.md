# VAULTIFY
### Your Secrets. Your Keys. Your Control.

![React](https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178C6?logo=typescript&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js-20+-339933?logo=nodedotjs&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16+-4169E1?logo=postgresql&logoColor=white)
![WebCrypto](https://img.shields.io/badge/Encryption-AES--256--GCM-10B981)
![License](https://img.shields.io/badge/License-MIT-blue)

Vaultify is a Zero-Knowledge Password Manager designed to protect digital credentials using browser-side encryption. It uses **AES-256-GCM** encryption and independent **PBKDF2-HMAC-SHA256** key derivation so that the server stores encrypted vault data without access to the user's Master Password or vault encryption key.

---

## 1. Project Overview

Vaultify separates client-side cryptography from blind server storage. Every login credential, secure note, identity profile, and payment card is validated, serialized, and encrypted inside the user's browser before being transmitted over HTTPS to the REST API and persisted in PostgreSQL.

## 2. Problem Statement

Conventional web password managers that perform encryption on the server expose plaintext credentials to backend memory, server administrators, cloud infrastructure providers, and database leaks. Users need a modern password management platform where confidentiality and data integrity remain cryptographically bound to the client browser.

## 3. Project Objectives

- Derive orthogonal authentication and encryption keys strictly inside the browser from the user's Master Password.
- Encrypt and authenticate all sensitive vault contents client-side with **AES-256-GCM** and fresh 96-bit IVs.
- Keep the Master Encryption Key (`CryptoKey`, `extractable: false`) and decrypted vault items exclusively in volatile memory — never in `localStorage`, `sessionStorage`, or server logs.
- Enforce defense-in-depth account security: challenge-response login, RFC 6238 TOTP 2FA, single-use recovery codes, inactivity auto-lock, and active session revocation.
- Provide full transparency via a **Raw Encrypted Data Viewer** displaying exact backend ciphertext alongside local password health and privacy-preserving HIBP k-Anonymity breach checks.

## 4. Key Features

- **Zero-Knowledge Vault CRUD:** Encrypted Passwords, Secure Notes, Identities, and Credit Cards with search, category filters, tags, favorites, and Zod validation.
- **Zero-Knowledge Password Sharing & Emergency Access:** End-to-end recipient-wrapped credential sharing (Ephemeral `ECDH P-256 + HKDF-SHA-256 + AES-256-GCM`) with configurable expiration and revocation, plus trusted Emergency Access grants with waiting periods and explicit item authorization.
- **Encrypted File Attachments:** Browser-side per-file AES-256-GCM encryption (`K_file` + AAD metadata binding) with upload progress, download, and deletion (`512 KB` max raw size per file).
- **Cryptographic Password & Passphrase Generator:** Web Crypto CSPRNG (`crypto.getRandomValues`) generator supporting 8–128 char passwords, 3–10 word passphrases (512-word list), ambiguous character exclusion, transparent entropy scoring, and 30s best-effort clipboard clearing.
- **Encrypted Backup & Portability:** Versioned AES-256-GCM encrypted `.vaultify.json` backup export/import with SHA-256 envelope integrity checks, RFC 4180 local CSV import with plaintext warnings, and non-destructive duplicate skipping.
- **Automatic Vault Lock:** Configurable inactivity countdown (`1 / 5 / 10 / 15 / 30` min), immediate manual lock, and volatile key/state clearing.
- **Two-Factor Authentication (2FA):** `otplib` RFC 6238 TOTP enrollment with QR code generation, step replay protection, and 10 SHA-256 hashed single-use emergency recovery codes.
- **Security Center & Notification Preferences:** Transparent 0–100 security score, weak/reused/old/missing-URL/duplicate-credential insights, HIBP k-Anonymity checks, active sessions, user-controlled security notification preferences, and the Raw Encrypted Data Inspector.
- **Browser Extension Architecture (Designed):** Security architecture and MV3 threat model documented in [BROWSER_EXTENSION_ARCHITECTURE.md](docs/BROWSER_EXTENSION_ARCHITECTURE.md) (extension package not yet built).

## 5. Zero-Knowledge Architecture

1. **Master Password Isolation:** The Master Password is never sent over HTTP, never stored in PostgreSQL, and never logged.
2. **Non-Extractable Encryption Keys:** The 256-bit `AES-GCM` Master Encryption Key (MEK) is created with `extractable: false` via Web Crypto API.
3. **Volatile State Lifecycle:** Refreshing the page, locking the vault, expiring the inactivity timer, or logging out removes all decrypted records and key references from memory.

## 6. Cryptographic Architecture

| Layer | Primitive / Parameter | Implementation |
| --- | --- | --- |
| Key Derivation (Encryption) | `PBKDF2-HMAC-SHA256`, `600,000` iterations, `32`-byte salt, `DOMAIN_ENCRYPTION` | [`deriveEncryptionKey`](frontend/src/lib/crypto/deriveKey.ts) |
| Key Derivation (Auth Proof) | `PBKDF2-HMAC-SHA256`, `600,000` iterations, `32`-byte salt, `DOMAIN_AUTHENTICATION` | [`deriveAuthenticationCredential`](frontend/src/lib/crypto/deriveKey.ts) |
| Symmetric Encryption | `AES-256-GCM` AEAD, fresh `96`-bit CSPRNG IV, `128`-bit authentication tag | [`encryptVault`](frontend/src/lib/crypto/encrypt.ts) / [`decryptVault`](frontend/src/lib/crypto/decrypt.ts) |
| Recipient Key Exchange & Sharing | Ephemeral `ECDH P-256` + `HKDF-SHA-256` + `AES-256-GCM` (MEK-protected PKCS#8 private key) | [`sharing.ts`](frontend/src/lib/crypto/sharing.ts) |
| File Attachment Encryption | Per-file CSPRNG `256`-bit key + `96`-bit IV + AAD metadata binding + MEK-wrapped file metadata | [`attachments.ts`](frontend/src/lib/crypto/attachments.ts) |
| Server Secret Protection | `AES-256-GCM` encryption at rest for `authVerifier` & `encryptedTotpSecret` | [`AuthService`](backend/src/services/auth.service.ts) / [`TotpService`](backend/src/services/totp.service.ts) |
| Token & Recovery Hashing | `SHA-256` digests for session tokens and single-use recovery codes | [`SessionService`](backend/src/services/session.service.ts) / [`TotpService`](backend/src/services/totp.service.ts) |

See [docs/CRYPTOGRAPHY.md](docs/CRYPTOGRAPHY.md) for the complete specification.

## 7. Authentication Architecture

Vaultify uses a **domain-separated challenge-response authentication protocol** over HTTPS:
1. Client requests a single-use 256-bit challenge (`POST /api/auth/challenge`) and receives the user's `authSalt` (unknown emails receive a deterministic HMAC-derived synthetic salt to prevent enumeration).
2. Client derives `authProofHashHex` locally and signs the challenge: `clientResponse = HMAC-SHA256(authProofHashHex, challenge)`.
3. Server atomically claims the single-use challenge (`2`-minute TTL), decrypts the stored `authVerifier`, verifies the HMAC in constant time (`crypto.timingSafeEqual`), enforces 2FA if enabled, and issues an `HttpOnly`, `SameSite=Lax` (configurable) session cookie.

*(Architectural note: This is a custom domain-separated challenge-response protocol, not an aPAKE such as OPAQUE/SRP.)*

## 8. Technology Stack

- **Frontend:** React 18, TypeScript, Vite 6, Tailwind CSS 3, Zustand, React Router DOM 7, Framer Motion, Recharts, Zod, Lucide React
- **Backend:** Node.js 20, Express 4, TypeScript, Prisma ORM, Helmet, CORS, `express-rate-limit`, `otplib` v13, `qrcode`, Zod
- **Database:** PostgreSQL 16+
- **Testing & Tooling:** Vitest, Supertest, React Testing Library, Playwright

## 9. System Architecture Diagram

```mermaid
flowchart LR
    Browser["Browser (React + Web Crypto API)\nMaster Password & Non-Extractable MEK"]
    API["Express REST API\nChallenge-Response Auth + OCC Vault Relay"]
    DB[("PostgreSQL\nAES-256-GCM Ciphertext Blobs")]

    Browser -- "HTTPS: Ciphertext Envelope + Auth Proof Only" --> API
    API -- "TLS: Parameterized Prisma Queries" --> DB
```

Detailed Mermaid diagrams covering encryption, authentication, cloud sync, 2FA, and deployment are in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## 10. Screenshots

*Captured from live Vaultify runs using dedicated non-sensitive test accounts; passwords remain masked and no secrets or recovery codes are shown.*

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

## 11. Project Structure

```text
VAULTIFY/
├── backend/
│   ├── prisma/              # Prisma schema & PostgreSQL migrations
│   └── src/                 # Express app, controllers, services, validators, tests
├── frontend/
│   ├── src/
│   │   ├── components/      # UI, vault modals, and security analytics components
│   │   ├── hooks/           # Inactivity auto-lock hook
│   │   ├── lib/crypto/      # Web Crypto PBKDF2, AES-256-GCM, CSPRNG, key manager
│   │   ├── lib/security/    # Password health, HIBP k-Anonymity, security score
│   │   ├── pages/           # Auth, Vault CRUD, Settings, and Security Center pages
│   │   ├── services/        # Typed API client & encrypted vault sync service
│   │   └── store/           # Zustand volatile auth, vault, toast & notification stores
│   ├── nginx.conf           # Production Nginx security headers & SPA routing
│   └── vercel.json          # Vercel SPA rewrite & CSP headers
├── docs/                    # Architecture, Cryptography, Threat Model, API, Security Audit, Screenshots
├── tests/                   # Cryptographic audit & Playwright E2E suites
├── .env.example             # Local development environment template
├── .env.production.example  # Production environment template (Vercel / Render / Neon)
├── docker-compose.yml       # Local multi-container stack
└── render.yaml              # Render deployment blueprint
```

## 12. Installation

**Prerequisites:** Node.js >= 20, npm >= 10, PostgreSQL 16+

```bash
git clone <your-github-repo-url>
cd VAULTIFY
npm install
```

## 13. Environment Setup

Copy `.env.example` to `backend/.env` for local development (never commit `.env` files):

```bash
cp .env.example backend/.env
```

For production variables, see [.env.production.example](.env.production.example) and generate secrets via `openssl rand -hex 32`.

## 14. Database Configuration

```bash
cd backend
npx prisma validate
npx prisma generate
npx prisma migrate deploy
```

## 15. Running Frontend

```bash
npm run dev:frontend
# Opens Vite dev server on http://localhost:5173
```

## 16. Running Backend

```bash
npm run dev:backend
# Starts Express API on http://localhost:5000/api/health
```

## 17. Testing

```bash
# Backend unit & integration security suite (requires vaultify_test_db)
npm test --workspace=backend

# Frontend unit, crypto & component suite
npm test --workspace=frontend

# Cryptographic audit suite
npx vitest run tests/crypto/cryptoAudit.test.ts --environment happy-dom

# End-to-end Playwright suite (live Chrome + Vite + Express + PostgreSQL)
npx playwright test
```

## 18. Deployment

Vaultify supports deploying **Frontend on Vercel**, **Backend on Render or Railway**, and **PostgreSQL on Neon or Supabase**. Complete step-by-step instructions are documented in [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md), [frontend/vercel.json](frontend/vercel.json), and [render.yaml](render.yaml).

## 19. Security Model

- All vault secrets are encrypted client-side with `AES-256-GCM` before leaving the browser.
- Optimistic Concurrency Control (`version` checks) prevents silent overwrites across concurrent clients.
- Production API enforces HTTPS (`trust proxy = 1`), Helmet CSP/HSTS/Frameguard headers, strict CORS origins, rate limiting, and secret-redacted structured logging.
- Full verification details are documented in [docs/SECURITY_AUDIT.md](docs/SECURITY_AUDIT.md).

## 20. Threat Model

STRIDE threat boundaries, database compromise analysis, XSS/CSRF/IDOR defenses, and out-of-scope host risks are documented in [docs/THREAT_MODEL.md](docs/THREAT_MODEL.md).

## 21. Forgotten Master Password Explanation

Because Vaultify is genuinely Zero-Knowledge, **neither server administrators nor customer support can recover or reset a forgotten Master Password.** Emergency recovery codes generated during 2FA enrollment only serve as a fallback second factor if you lose your authenticator app — they do **not** decrypt your vault without your Master Password. Always store your Master Password safely offline.

## 22. Known Limitations

- Uses custom domain-separated challenge-response authentication rather than an aPAKE (OPAQUE / SRP-6a).
- Browser JavaScript cannot guarantee physical RAM zeroization after garbage collection, and OS clipboard managers may retain copied values beyond the 30-second auto-clear attempt.
- Interactive Master Password rotation / re-encryption UI is not yet exposed in Settings (supported at the crypto library level).
- `npm audit` reports SemVer-major upgrade advisories on `zod < 4.6.6` (mitigated via 2MB request body limit and bounded schemas) and dev-only `vitest@3`/`tinypool`.

## 23. Future Enhancements

- Interactive Master Password change & full vault re-encryption wizard in Settings.
- Migration from challenge-response to OPAQUE (RFC 9807) authentication.
- Optional Argon2id WebAssembly key derivation alongside PBKDF2-HMAC-SHA256.
- WebAuthn / passkey unlock integration and encrypted vault import/export UI.

## 24. Contribution Guidelines

1. Fork the repository and create a feature branch (`git checkout -b feat/your-feature`).
2. Never commit `.env` files, private keys, or test credentials.
3. Ensure `tsc --noEmit`, `npm run build`, backend/frontend Vitest suites, and Playwright E2E checks pass before opening a pull request.

## 25. License

Licensed under the [MIT License](https://opensource.org/licenses/MIT).

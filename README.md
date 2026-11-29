# Vaultify

> **Your Secrets. Your Keys. Your Control.**

Vaultify is an enterprise-grade, zero-knowledge password manager designed from first principles with end-to-end cryptography, client-side key derivation, and defense-in-depth security.

---

## 🔐 Core Philosophy: Zero-Knowledge

The central security tenet of Vaultify is that **the server never sees, receives, or stores your master password, your master encryption key, or any decrypted secret payload.**

1. **Client-Side Derivation**: Your Master Password derives two cryptographically independent keys: an **Auth Key** (used for zero-knowledge authentication) and a **Master Encryption Key** (used exclusively on client devices for symmetric encryption).
2. **End-to-End Encryption**: Every credential, note, card, and secret is encrypted in the client browser using **AES-256-GCM** before sending anything over the network.
3. **Cryptographic Blinding & Verification**: The server only stores the hashed auth key and encrypted ciphertext blobs with distinct nonces/IVs and authenticated tags.

---

## 📁 Monorepo Structure

```
vaultify/
├── frontend/               # React 18+ Vite, TypeScript, Tailwind CSS, Framer Motion
│   ├── src/
│   │   ├── assets/         # SVG, images, and static graphics
│   │   ├── components/     # Atomic UI and composite components
│   │   ├── layouts/        # AppLayout, AuthLayout, DashboardLayout
│   │   ├── pages/          # Route views (Vault, Auth, Settings)
│   │   ├── routes/         # Router configuration & protected routes
│   │   ├── hooks/          # Custom React hooks
│   │   ├── context/        # React context providers
│   │   ├── store/          # Zustand client state management
│   │   ├── services/       # API and HTTP client services
│   │   ├── lib/
│   │   │   └── crypto/     # Web Crypto API & Argon2 client cryptographic primitives
│   │   ├── types/          # TypeScript interface definitions
│   │   ├── utils/          # Formatting, validation, and helpers
│   │   └── styles/         # Global styles and Tailwind entry points
│   └── public/
├── backend/                # Node.js, Express, TypeScript, Prisma ORM
│   ├── src/
│   │   ├── config/         # Environment, CORS, and security settings
│   │   ├── controllers/    # Request handlers
│   │   ├── routes/         # Express API routers (health, auth, vault)
│   │   ├── middleware/     # Rate limiter, auth check, validation, central error
│   │   ├── services/       # Domain business logic
│   │   ├── validators/     # Zod validation schemas
│   │   └── utils/          # Logger, crypto helpers, response wrappers
│   └── prisma/
│       └── schema.prisma   # PostgreSQL schema with zero-knowledge primitives
├── docs/                   # Architectural & cryptographic specifications
│   ├── ARCHITECTURE.md     # System design & component interaction
│   ├── THREAT_MODEL.md     # Threat model (STRIDE, boundaries, attack vectors)
│   ├── CRYPTOGRAPHY.md     # Detailed cryptographic specifications
│   ├── API_DOCUMENTATION.md# REST API contracts
│   └── DEPLOYMENT.md       # Production build & deployment blueprint
├── tests/                  # Integration, unit, and end-to-end tests
├── .env.example            # Environment variables template
├── docker-compose.yml      # Local development PostgreSQL container
└── README.md
```

---

## 🛡️ Architecture & Implementation Phases

| Phase | Focus | Status | Key Features |
|---|---|---|---|
| **Phase 1** | Project Initialization & Monorepo | ✅ Complete | Monorepo workspaces, Express backend, React/Vite/Tailwind frontend, Prisma schema, Health check API |
| **Phase 2** | Cryptographic Foundation | ✅ Complete | Web Crypto API, PBKDF2 (600,000 iter), AES-256-GCM, Non-extractable MEK keys, CSPRNG, Domain separation |
| **Phase 3** | Backend & Database Integration | ✅ Complete | PostgreSQL, Prisma ORM, Zero-Knowledge Challenge-Response auth, Blind ciphertext storage with OCC, Session management, Security audit logs |
| **Phase 4** | Frontend Dashboard & Key Lifecycle | ✅ Complete | Zustand stores, In-memory MEK lifecycle, Auto-lock timer with memory purging, Full item CRUD (Logins, Cards, Notes, Identities), Password generator, 30s clipboard scrub |
| **Phase 5** | Advanced Cybersecurity Hardening | ✅ Complete | Client-side Security Auditor with Shannon entropy, HaveIBeenPwned k-Anonymity breach lookup, RFC 6238 TOTP 2FA with emergency recovery codes, Encrypted backup export/import (AES-GCM), Multi-stage Docker containerization |

---

## 🚀 Quick Start

### Prerequisites
- Node.js >= 20.0.0
- npm >= 10.0.0
- PostgreSQL or Docker

### Option 1: Native Monorepo Development

```bash
# 1. Install dependencies
npm install

# 2. Push database schema
npm run prisma:generate

# 3. Start development servers (frontend on :5173, backend on :5000)
npm run dev
```

### Option 2: Docker Compose Production Stack

```bash
# Launch PostgreSQL, Backend API, and Nginx Frontend
docker compose up --build -d

# Frontend: http://localhost:3000
# Backend API: http://localhost:5000/api/health
```

---

## 🧪 Automated Test Suite

All 50 unit, integration, and security test scenarios run via Vitest:

```bash
npm run test
```

- **Frontend Tests (22 Passed)**:
  - Cryptographic key derivation, AES-256-GCM encryption, decryption, authentication tag verification, AAD binding, tampering detection, ephemeral memory wiping.
  - Vault store CRUD integration with encrypted payloads.
  - UI component rendering.
- **Backend Tests (28 Passed)**:
  - Operational health endpoint without database leakage.
  - ZK challenge-response authentication, single-use anti-replay enforcement, timing-safe comparison.
  - Session creation, rotation, HttpOnly cookie dispatch, and revocation.
  - Blind vault storage, optimistic concurrency control (OCC), 2MB quota.
  - Security audit event verification.
  - RFC 6238 TOTP 2FA setup, code activation, challenge enforcement, emergency recovery code consumption & single-use guarantee, and deactivation.


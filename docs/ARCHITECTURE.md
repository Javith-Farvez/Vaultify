# Vaultify – System Architecture

## 1. High-Level Architecture Overview

Vaultify is designed as a **Zero-Knowledge Security Architecture** where trust is minimized on the server side and cryptographic control is strictly placed in the user's browser client.

```mermaid
flowchart TD
    subgraph Client ["Client Tier (Browser / React SPA)"]
        UI[User Interface & Vault Dashboard]
        CryptoLib["Client Crypto Engine (WebCrypto / Argon2id)"]
        State["In-Memory Ephemeral State (Zustand)"]
        UI <--> State
        State <--> CryptoLib
    end

    subgraph Network ["Transport Security"]
        TLS["HTTPS / TLS 1.3 Strict Transport Security"]
    end

    subgraph Server ["Server Tier (Node.js / Express / TypeScript)"]
        Gateway[Security Gateway / Helmet / CORS / Rate Limiter]
        AuthCtrl[Authentication & Session Controller]
        VaultCtrl[Encrypted Vault Blob Controller]
        ORM[Prisma ORM Layer]
        Gateway --> AuthCtrl
        Gateway --> VaultCtrl
        AuthCtrl --> ORM
        VaultCtrl --> ORM
    end

    subgraph Storage ["Database Tier (PostgreSQL)"]
        DB[(PostgreSQL 16 Engine)]
        ORM --> DB
    end

    CryptoLib -- "Encrypted Blobs Only + Auth Hashes" --> TLS
    TLS --> Gateway
```

---

## 2. Component Boundaries & Responsibilities

### 2.1 Client Application (`frontend/`)
- **Web Crypto Engine**: Derives keys using Argon2id / PBKDF2-HMAC-SHA256 and encrypts/decrypts using AES-256-GCM.
- **Ephemeral In-Memory Vault State**: Vault decryption keys never touch `localStorage`, `sessionStorage`, or cookies. Keys exist exclusively in volatile JS memory and are purged on tab close, lock timer expiration, or manual lock.
- **Strict Input Validation**: Client-side Zod validation mirrors server validation to enforce structural constraints before cryptographic packaging.

### 2.2 API Server (`backend/`)
- **Blind Relay & Encrypted Storage Engine**: The backend is treated as an untrusted store for encrypted blobs. It cannot inspect secret titles, URLs, usernames, notes, passwords, or tags.
- **Zero-Knowledge Authenticator**: Authenticates users using a derived `auth_key_hash`. The server verifies proof of password ownership without ever receiving the Master Password.
- **Defense-in-Depth Middleware**: Enforces Helmet security headers (CSP, HSTS, X-Content-Type-Options), strict CORS isolation, tiered rate limiting (brute-force defense), and cookie security.

### 2.3 Persistence Engine (`prisma/` + PostgreSQL)
- Stores normalized relational metadata:
  - Users (UUID, Email, Master Key Salt, Auth Key Hash, Key Derivation Parameters, Account Status).
  - Devices / Active Sessions.
  - Encrypted Vault Records (UUID, Encrypted Payload, Nonce/IV, Auth Tag, Version, Sync Timestamp).
  - Security Audit Logs (IP Hash, Action, Timestamp, User Agent, Result).

---

## 3. Data Flow: Zero-Knowledge Lifecycle

### 3.1 Registration & Key Derivation
1. User provides `email` and high-entropy `Master Password`.
2. Client generates a cryptographically secure random `Master Salt` (32 bytes).
3. Client runs Key Derivation Function (Argon2id):
   - Derives a 512-bit master key material.
   - Splits into:
     - `Master Encryption Key (MEK)` (256 bits) - stays on client.
     - `Auth Key` (256 bits) - used for authentication.
4. Client computes `Auth Key Hash` (SHA-256 of `Auth Key`).
5. Client sends `{ email, master_salt, auth_key_hash, kdf_params }` to backend.
6. Backend persists these parameters.

### 3.2 Vault Encryption & Storage
1. When user saves an item (e.g. login credentials):
   - Client serializes plaintext JSON payload: `{ title, username, password, url, notes, tags }`.
   - Client generates a cryptographically random 96-bit (12-byte) initialization vector (IV).
   - Client encrypts payload using `AES-256-GCM` with the `MEK`.
   - AES-GCM yields `ciphertext` and `128-bit authentication tag`.
2. Client sends `{ id, iv, ciphertext, auth_tag, version }` to backend.
3. Backend stores encrypted record without any visibility into contents.

### 3.3 Retrieval & Client-Side Decryption
1. Client fetches user's encrypted items.
2. For each item, Client calls `AES-256-GCM Decrypt(MEK, IV, ciphertext, auth_tag)`.
3. If the authentication tag validates, the plaintext is unpacked into volatile memory.
4. Any tampering or bit-flipping immediately triggers an authentication tag mismatch and fails safe.


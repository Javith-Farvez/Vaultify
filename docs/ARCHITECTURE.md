# Vaultify – System Architecture & Trust Boundaries

> **Architecture Version:** 3.0 (Phases 1–12 Implemented; Extension Architecture Designed)  
> **Trust Model:** Zero-Knowledge Client-Side Cryptography with Blind Cloud Storage

> **Browser Extension Readiness:** See [BROWSER_EXTENSION_ARCHITECTURE.md](file:///c:/Project/VAULTIFY/docs/BROWSER_EXTENSION_ARCHITECTURE.md) for the Chromium Manifest V3 design, isolated content-script boundaries, and permission threat model (designed & documented; extension package not yet implemented).

---

## A. Overall System Architecture

```mermaid
flowchart TD
    subgraph Client ["Client Trust Boundary (User Browser / React SPA)"]
        UI[React 18 UI & Security Dashboard]
        VaultState["Volatile Memory Store (Zustand — No Persistence)"]
        KeyMgr["EphemeralKeyManager (Non-extractable CryptoKey)"]
        Crypto["Web Crypto Engine (PBKDF2-SHA256 + AES-256-GCM)"]
        UI <--> VaultState
        VaultState <--> Crypto
        Crypto <--> KeyMgr
    end

    subgraph Network ["Transport Boundary"]
        TLS["HTTPS / TLS 1.3"]
    end

    subgraph Server ["Untrusted Backend Boundary (Express / Node.js)"]
        Security["Helmet CSP/HSTS + Strict CORS + Rate Limiter"]
        AuthAPI["Auth & Session Service (Challenge-Response + 2FA)"]
        VaultAPI["Blind Vault Controller (OCC Version Check)"]
        Prisma["Prisma ORM"]
        Security --> AuthAPI
        Security --> VaultAPI
        AuthAPI --> Prisma
        VaultAPI --> Prisma
    end

    subgraph Database ["Persistence Boundary (PostgreSQL)"]
        DB[("PostgreSQL (users, vaults, sessions, recovery_codes, auth_challenges, security_events, credential_shares, emergency_grants, vault_attachments)")]
        Prisma --> DB
    end

    VaultState -- "Ciphertext Envelope + Auth Proof Hash Only" --> TLS
    TLS --> Security
```

### Trust Boundary Distinction
- **Browser Trust Boundary:** Holds the Master Password momentarily during login/unlock, non-extractable `AES-GCM` 256-bit `CryptoKey`, and decrypted vault entries in volatile JavaScript memory only. Cleared on vault lock, tab reload, logout, or inactivity timeout.
- **Server & Database Boundary (Blind Storage):** Receives and persists only public KDF metadata (`algorithm`, `hash`, `iterations`, `salt`), `AES-256-GCM` ciphertext (`iv`, `ciphertext`, `tag`), AES-encrypted `authVerifier` / `encryptedTotpSecret`, SHA-256 hashed session tokens and recovery codes, and operational security events.

---

## B. Client-Side Encryption Workflow

```mermaid
flowchart LR
    MP[Master Password] --> Import["crypto.subtle.importKey (raw, non-extractable)"]
    Salt["32-byte CSPRNG Salt"] --> EncSalt["SHA-256(Salt || DOMAIN_ENCRYPTION)"]
    Salt --> AuthSalt["SHA-256(Salt || DOMAIN_AUTHENTICATION)"]

    Import --> PBKDF2_Enc["PBKDF2-HMAC-SHA256 (600,000 iters)"]
    EncSalt --> PBKDF2_Enc
    PBKDF2_Enc --> MEK["Master Encryption Key (AES-256-GCM, extractable=false)"]

    Import --> PBKDF2_Auth["PBKDF2-HMAC-SHA256 (600,000 iters)"]
    AuthSalt --> PBKDF2_Auth
    PBKDF2_Auth --> MAK["Master Auth Key (256-bit)"]
    MAK --> ProofHash["SHA-256('vaultify-auth-proof-v1:' || MAK)"]

    VaultJSON["Serialized VaultData JSON"] --> AesGcm["AES-256-GCM Encrypt (Fresh 96-bit IV)"]
    MEK --> AesGcm
    AesGcm --> Envelope["{ version, kdf, encryption: { iv, ciphertext, tag } }"]
```

---

## C. Authentication Workflow (Domain-Separated Challenge-Response)

```mermaid
sequenceDiagram
    autonumber
    participant U as User Browser
    participant API as Express Backend
    participant DB as PostgreSQL

    U->>API: POST /api/auth/challenge { email }
    API->>DB: Lookup user (or compute deterministic synthetic salt via HMAC)
    API->>DB: Store single-use 32-byte challenge (2 min TTL)
    API-->>U: { challenge, authSalt, twoFactorRequired }

    Note over U: Derive authProofHashHex via PBKDF2(pw, domainAuthSalt)<br/>Compute clientResponse = HMAC-SHA256(authProofHashHex, challenge)

    U->>API: POST /api/auth/login { email, challenge, clientResponse, totpCode? }
    API->>DB: Atomically claim challenge (updateMany where usedAt IS NULL)
    API->>DB: Decrypt authVerifier (AUTH_PROTOCOL_SECRET) & verify HMAC timingSafeEqual
    alt 2FA Enabled & Missing Code
        API-->>U: 401 + restricted twoFactorToken (cannot access /api/vault)
    else Verified
        API->>DB: Create Session (SHA-256(rawToken)) & log AUTH_LOGIN_SUCCESS
        API-->>U: 200 OK + Set-Cookie: vaultify_session (HttpOnly, Secure in prod)
    end
```

---

## D. Encrypted Cloud Synchronization (Optimistic Concurrency Control)

```mermaid
sequenceDiagram
    autonumber
    participant Store as Zustand VaultStore (Browser)
    participant API as VaultController (/api/vault)
    participant DB as PostgreSQL (vaults)

    Store->>Store: Mutate item in volatile memory & validate with Zod
    Store->>Store: Encrypt complete VaultData with fresh 96-bit IV (AES-256-GCM)
    Store->>API: PUT /api/vault { expectedVersion, encryptedPayload }
    API->>DB: Compare existingVault.version === expectedVersion
    alt Version Match
        API->>DB: Save encryptedBlob & increment version
        API-->>Store: 200 OK { id, version: N+1, updatedAt }
    else Version Conflict (Stale Client)
        API-->>Store: 409 CONFLICT
        Store->>Store: Preserve local changes in pendingVaultData (Conflict UI)
    end
```

---

## E. Two-Factor Authentication (TOTP & Recovery Codes)

```mermaid
sequenceDiagram
    autonumber
    participant B as Browser
    participant API as TOTP Controller (/api/2fa)
    participant DB as PostgreSQL

    B->>API: POST /api/2fa/setup (Authenticated, 2FA currently disabled)
    API->>API: Generate 20-byte Base32 secret (otplib) + QR DataURL + 10 recovery codes
    API->>DB: Store AES-256-GCM encrypted TOTP secret & SHA-256 hashed recovery codes
    API-->>B: { secret, otpAuthUrl, qrCodeDataUrl, recoveryCodes }

    B->>API: POST /api/2fa/verify { code }
    API->>DB: Verify code & record lastTotpStep (anti-replay)
    API->>DB: Set twoFactorEnabled = true
    API-->>B: 200 OK (2FA Activated)
```

---

## F. Production Deployment Architecture

```mermaid
flowchart LR
    User["User Browser (Web Crypto API)"] -->|HTTPS / TLS| Vercel["Vercel Frontend (React SPA + CSP Headers)"]
    Vercel -->|HTTPS API + Credentials| Render["Render / Railway Backend (Docker / Node.js 20)"]
    Render -->|TLS PostgreSQL (sslmode=require)| Postgres[("Neon / Supabase PostgreSQL")]
```

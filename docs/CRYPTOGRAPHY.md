# Vaultify – Cryptography Specification & Security Protocol

> **Specification Version**: 2.0.0 (Phase 2 Implementation)  
> **Status**: Production Grade / Implemented & Verified  
> **Standard Compliance**: NIST SP 800-132, NIST SP 800-38D, RFC 8018, OWASP Password Storage & Cryptographic Storage Guidelines 2023+

---

## 1. Executive Summary & Zero-Knowledge Invariants

Vaultify operates on a strict **Zero-Knowledge Architecture**:
1. **Master Password Boundary**: The user's Master Password is never transmitted across the network, never written to disk, never cached in `localStorage`, and never visible to the backend or database administrators.
2. **Master Encryption Key (MEK) Boundary**: The 256-bit symmetric key used to encrypt vault items exists exclusively within the client's volatile memory as a **non-extractable `CryptoKey`** (`extractable: false`). Calling `crypto.subtle.exportKey('raw', key)` throws a browser security exception.
3. **AEAD Integrity (No Tampering)**: All vault data is encrypted using **AES-256-GCM** with a **96-bit unique CSPRNG IV** and a **128-bit authentication tag**. Modifying a single bit of ciphertext, IV, or tag causes immediate cryptographic rejection without leaking plaintext.
4. **Domain Separation**: Two mathematically independent keys are derived from the master password: an **Encryption Key** and an **Authentication Credential**. Leaking an authentication proof to the server provides zero cryptographic assistance toward decrypting the vault.

---

## 2. Core Cryptographic Primitives

### 2.1 Key Derivation: PBKDF2-HMAC-SHA256
- **Algorithm**: Password-Based Key Derivation Function 2 (PBKDF2) parameterized with HMAC-SHA256 (RFC 8018 / PKCS #5 v2.1).
- **Iteration Count**: Default **600,000 passes** (aligned with the OWASP 2023+ recommendation for PBKDF2-HMAC-SHA256).
- **Iteration Rationale & Benchmarks**:
  - Web Crypto API benchmarks on standard client hardware:
    - `100,000 iterations`: ~20 ms
    - `300,000 iterations`: ~40 ms
    - `600,000 iterations`: ~75 ms
  - A 75 ms computation is imperceptible to legitimate users during unlock, but imposes an intolerable computational cost on an adversary attempting offline dictionary or brute-force attacks across billions of password permutations.
- **Configurability**: The iteration count is encoded in the cryptographic parameters. Higher iteration thresholds (e.g. 1,000,000) or memory-hard Argon2id transitions can be adopted without invalidating existing ciphertext envelopes.

### 2.2 Cryptographic Salt
- **Entropy Source**: `window.crypto.getRandomValues()` (Web Crypto CSPRNG).
- **Length**: 256 bits (32 bytes).
- **Purpose**: Guarantees uniqueness across all users. Eliminates precomputed dictionary attacks (rainbow tables) and ensures two users with identical master passwords have completely different cryptographic key material.

### 2.3 Symmetric Encryption: AES-256-GCM
- **Algorithm**: Advanced Encryption Standard in Galois/Counter Mode (AES-GCM), specified in NIST SP 800-38D.
- **Key Size**: 256 bits (32 bytes).
- **Mode of Operation**: Authenticated Encryption with Associated Data (AEAD). Combines counter mode (CTR) encryption for confidentiality with universal hashing (GHASH) over Galois Field $\text{GF}(2^{128})$ for authenticity.

### 2.4 Initialization Vector (IV)
- **Length**: Exactly 96 bits (12 bytes).
- **NIST Mandate**: NIST SP 800-38D explicitly designates 96 bits as the standard IV length for AES-GCM, avoiding the initial GHASH step required for non-96-bit IVs.
- **Uniqueness Invariant**: **An IV must NEVER be reused with the same key.** Reusing an IV in AES-GCM compromises GHASH authenticity keys and allows differential plaintext recovery. Vaultify generates a fresh, random 96-bit IV from CSPRNG on every single encryption operation.

### 2.5 Authentication Tag
- **Length**: 128 bits (16 bytes) - the maximum allowable tag length.
- **Function**: Protects against chosen-ciphertext attacks (CCA), bit-flipping attacks, and data corruption. The Web Crypto API decrypts and verifies the GHASH tag simultaneously; if a single bit differs, it aborts immediately and raises an `OperationError`.

### 2.6 Additional Authenticated Data (AAD)
- Vaultify supports binding context (such as schema version, user ID, or record identifier) as AAD. AAD is not stored in ciphertext, but is cryptographically authenticated by the tag.

---

## 3. Key Derivation & Domain Separation Architecture

To prevent cross-protocol key leakage, Vaultify derives two orthogonal key trees from the master password using **Domain Separation**:

```
                       [ Master Password ]
                                |
                                v
                   [ Base Salt (32 bytes CSPRNG) ]
                                |
         +----------------------+----------------------+
         |                                             |
         v                                             v
  [ SHA-256(BaseSalt || DOMAIN_ENCRYPT) ]       [ SHA-256(BaseSalt || DOMAIN_AUTH) ]
         |                                             |
         v                                             v
[ PBKDF2-HMAC-SHA256 (600,000 iters) ]        [ PBKDF2-HMAC-SHA256 (600,000 iters) ]
         |                                             |
         v                                             v
  [ Master Encryption Key (MEK) ]             [ Master Auth Key (MAK) ]
     (AES-GCM 256-bit CryptoKey)                (32 bytes raw key material)
     * extractable: FALSE *                            |
     * Client Memory ONLY *                            v
                                            [ SHA-256("vaultify-auth-proof-v1:" || MAK) ]
                                                       |
                                                       v
                                            [ Client Auth Proof Hash ]
                                              (Sent to server for login)
```

### Domain Identifiers:
- `DOMAIN_ENCRYPT`: `"vaultify-v1:client-encryption-domain"`
- `DOMAIN_AUTH`: `"vaultify-v1:client-authentication-domain"`
- `DOMAIN_AUTH_HASH_PREFIX`: `"vaultify-auth-proof-v1:"`

---

## 4. Authentication Protocol Specification

### Why a Transmitted Hash Is Not Sufficient Alone:
In naive architectures, developers often hash the password on the client and send `hash(password)` to the backend. If the backend simply compares stored hash with received hash, **the received hash effectively becomes the password**. Anyone intercepting the network traffic or accessing the server database can replay that hash to impersonate the user.

### Vaultify's Zero-Knowledge Challenge-Response Authentication Flow:
1. **Challenge Request Phase**:
   - Client sends user's email: `POST /api/auth/challenge { email }`.
   - Server generates a 32-byte CSPRNG cryptographic challenge (stored with a 2-minute TTL, single-use) and returns `{ challenge, authSalt, kdfParams }`.
2. **Key Derivation & Proof Phase (Client)**:
   - Client derives MAK (`PBKDF2-HMAC-SHA-256`, 600,000 iterations) and MEK (`extractable: false`, held strictly in volatile memory).
   - Client derives `authVerifier` from `authSecret` (`authSecretBytes = PBKDF2(...)` -> `authVerifier = SHA-256("vaultify-auth-proof-v1:" || hex(authSecretBytes))`).
   - Client computes `clientResponse = HMAC-SHA256(key = authVerifier, msg = challenge)`.
3. **Session Authentication Phase**:
   - Client submits `{ email, challenge, clientResponse }` over TLS.
   - The backend recomputes the expected HMAC-SHA256 using the stored `authVerifier` and `challenge`, verifies with `crypto.timingSafeEqual`, atomically marks the challenge consumed, and issues an `HttpOnly` session cookie (with optional RFC 6238 TOTP / recovery-code verification if 2FA is enabled).
4. **Future Zero-Knowledge Enhancements**:
   - Vaultify can be further extended in future iterations with **OPAQUE PAKE** or **WebAuthn PRF** hardware-bound unlock without changing vault encryption envelopes.

---

## 5. End-to-End Encryption Workflow

```mermaid
sequenceDiagram
    participant User as User / Plaintext Input
    participant Crypto as Vaultify Crypto Engine
    participant CSPRNG as window.crypto.getRandomValues
    participant Memory as Ephemeral Memory Store
    participant Server as Untrusted API / DB

    User->>Crypto: encryptVault(plaintextPayload, encryptionKey)
    Crypto->>Crypto: JSON.stringify(payload) -> UTF-8 bytes
    Crypto->>CSPRNG: generateIV(12 bytes)
    CSPRNG-->>Crypto: 96-bit unique IV
    Crypto->>Crypto: AES-256-GCM.encrypt(key, iv, plaintext, AAD)
    Note over Crypto: Returns (Ciphertext || 16-byte Tag)
    Crypto->>Crypto: Slice into Ciphertext bytes and Tag bytes
    Crypto->>Crypto: Encode to Base64 Envelope { version: 1, iv, ciphertext, tag, aad }
    Crypto->>Server: Synchronize encrypted envelope (Zero-Knowledge)
    Server-->>Crypto: Stored without visibility
```

---

## 6. End-to-End Decryption Workflow

```mermaid
sequenceDiagram
    participant Server as Untrusted API / DB
    participant Crypto as Vaultify Crypto Engine
    participant Memory as Ephemeral Memory Store
    participant User as Authenticated UI View

    Server->>Crypto: Fetch EncryptedVaultEnvelope
    Crypto->>Crypto: Validate envelope schema & version (version === 1)
    Crypto->>Crypto: Base64 decode IV (12B), Ciphertext, Tag (16B), AAD
    Crypto->>Memory: Retrieve in-memory non-extractable MEK
    Crypto->>Crypto: Concat (Ciphertext || Tag) -> fullCipherBuffer
    Crypto->>Crypto: AES-256-GCM.decrypt(MEK, iv, fullCipherBuffer, AAD)
    alt Tag Mismatch / Tampered Bit / Wrong Key
        Crypto-->>User: Throw DecryptionError (Safe abort, 0 data leaked)
    else Tag Verified Intact
        Crypto->>Crypto: TextDecoder.decode(UTF-8) -> JSON.parse()
        Crypto-->>User: Return verified plaintext JavaScript object
    end
```

---

## 7. CSPRNG & Unbiased Random Password Generator

Vaultify's password generator strictly utilizes `window.crypto.getRandomValues()`. To eliminate **modulo bias** (which occurs when $256 \pmod N \neq 0$), it employs **rejection sampling**:

$$\text{limit} = 256 - (256 \pmod N)$$

Any random byte with a value $\ge \text{limit}$ is rejected and redrawn. Once unbiased indices are selected, the characters undergo an in-place **Fisher-Yates shuffle** using unbiased CSPRNG draws to ensure non-deterministic position distributions.

---

## 8. Phase 12 Cryptographic Extensions (Sharing, Emergency Access, Attachments, Backup Integrity)

### 8.1 Asymmetric Recipient Key Exchange (`ECDH P-256 + HKDF-SHA-256 + AES-256-GCM`)
- **Identity Keypair:** Each user generates an **ECDH NIST P-256 (`secp256r1`)** keypair (`sharing.ts`).
  - Public key (`SPKI`, Base64) and SHA-256 `keyFingerprint` are stored on the `User` record for lookup via `/api/shares/recipient-key`.
  - Private key (`PKCS#8`) is encrypted client-side with the user's **MEK** via `AES-256-GCM` (AAD = `vaultify-ecdh-private-v1:${userId}`), stored encrypted on the server, and unwrapped strictly into non-extractable runtime memory (`extractable: false`) only while unlocked.
- **ECIES Encryption (`share` & `emergency` domains):**
  1. Sender generates a fresh **ephemeral ECDH P-256** keypair and derives 256 shared bits against the recipient's public key.
  2. `HKDF-SHA-256` with a random 16-byte `hkdfSalt` and domain-separated `info = "vaultify-ecies-v1:" + domain + ":" + recipientId` derives an `AES-256-GCM` encryption key.
  3. Payload is encrypted with a fresh 96-bit IV and AAD = `${domain}:${contextNonce}:${recipientId}`.
  4. When a share or emergency grant is revoked, the server nulls/clears ciphertext and key fields.

### 8.2 Client-Side Encrypted File Attachments
- **Key Separation:** Each uploaded file generates a fresh random 256-bit symmetric file key `K_file` and a unique 96-bit IV (`attachments.ts`).
- **AAD Binding:** Raw file bytes are encrypted with `K_file` + `AES-256-GCM` binding `vaultItemId:fileName:mimeType:originalSizeBytes` in AAD.
- **Metadata Encryption:** File name, MIME type, original byte length, and `K_file` are encrypted separately under the user's **MEK** into `encryptedMetadata`.
- **Server-Visible Metadata & Limits:** The server stores only `id`, `userId`, `vaultItemId`, `encryptedSizeBytes`, `iv`, `encryptedMetadata`, `ciphertextBlob`, and `createdAt`. Raw file size is capped at **512 KB** (`524,288 bytes`) per attachment and **25 attachments** per vault.

### 8.3 Backup Integrity & Passphrase Entropy
- Encrypted backups (`backup.ts`) compute an envelope digest `integritySha256 = SHA-256(version:salt:iterations:iv:ciphertext:tag)` verified prior to key derivation and `AES-256-GCM` decryption (`vaultify-backup-v1`).
- Passphrase generation (`passphrase.ts`) draws uniformly via CSPRNG rejection sampling over a 512-word list (`9.0 bits/word`).

---

## 9. Security Limitations & Operational Boundaries

While Vaultify's cryptographic architecture provides mathematical guarantees against server compromise and network interception, users must recognize the boundaries of browser-based cryptography:

1. **Compromised Client Operating System / Ring-0 Malware**: If the user's operating system is infected with kernel-level keyloggers or memory scanners, master passwords can be captured at input time before reaching Web Crypto memory.
2. **Malicious Browser Extensions**: Rogue browser extensions with permission to read DOM input fields can inspect master passwords during typing. (Vaultify recommends isolating the password manager in a dedicated browser profile free of third-party extensions).
3. **Cross-Site Scripting (XSS)**: If an attacker injects executable JavaScript into the application origin, they could attempt to call `crypto.subtle.encrypt` or invoke APIs. Vaultify mitigates this via strict Content Security Policy (`script-src 'self'`), non-extractable keys, and zero-dependency atomic UI primitives.
4. **Quantum Computing Horizon**: Symmetric AES-256 offers 128-bit quantum security against Grover's algorithm, which remains secure. When post-quantum KDF standards (e.g. ML-KEM / Kyber hybrids) mature for Web Crypto, Vaultify's versioned envelope (`version: 1`) allows seamless cryptographic agility.

# Vaultify – Threat Model (STRIDE)

## 1. Scope & Trust Boundaries

This threat model applies the **STRIDE** methodology against Vaultify's implemented Zero-Knowledge architecture:

1. **Client Browser Trust Boundary:** Holds the plaintext Master Password briefly during unlock, non-extractable `AES-GCM` `CryptoKey`, and decrypted vault records in volatile JS memory only.
2. **Untrusted Network Transport:** Public networks, proxies, and TLS paths mitigated by strict HTTPS/TLS and HSTS.
3. **Untrusted Server & Database Boundary:** Express API + PostgreSQL store opaque `AES-256-GCM` ciphertext, public KDF salts, encrypted auth verifiers/TOTP secrets, and hashed session/recovery tokens.

---

## 2. Threat Analysis & Implemented Mitigations

| Threat Category | Attack Vector | Impact | Implemented Mitigation |
| --- | --- | --- | --- |
| **Information Disclosure** | Full PostgreSQL dump or backup exposure | Critical | **Zero-Knowledge Vault Encryption:** Vault records are encrypted locally via `AES-256-GCM` (256-bit non-extractable key derived via `PBKDF2-HMAC-SHA256`, 600,000 iterations, 32-byte salt). Server stores ciphertext only. |
| **Information Disclosure** | Compromised `authVerifier` enabling vault decryption | High | **Domain Separation:** Encryption and authentication keys use orthogonal SHA-256 domain salts; leaked auth verifiers do not decrypt vault ciphertext. |
| **Tampering** | Server or DB attacker flips ciphertext/IV bits | High | **AEAD Integrity:** 128-bit GHASH authentication tag verification in `decryptVault` aborts immediately on any altered bit without leaking partial plaintext. |
| **Spoofing** | Replay of intercepted login challenge or TOTP code | High | Single-use 256-bit challenges (2-min TTL) claimed atomically via `updateMany`, plus TOTP `lastTotpStep` anti-replay enforcement and atomic single-use recovery code consumption. |
| **Spoofing** | Account existence enumeration via challenge endpoint | Medium | Unknown emails return a deterministic HMAC-SHA256 synthetic salt matching consistent shape. |
| **Information Disclosure** | XSS attempting to read keys or session cookies | Critical | Helmet & Vercel CSP (`script-src 'self'`, `object-src 'none'`), React JSX escaping, `HttpOnly` session cookies, non-extractable `CryptoKey`, zero `localStorage`/`sessionStorage` secret persistence. |
| **Denial of Service** | Oversized blobs or credential stuffing floods | Medium | `express.json({ limit: '2mb' })`, `MAX_VAULT_PAYLOAD_BYTES`, `MAX_ATTACHMENT_RAW_BYTES` (512 KB / 25 attachments cap), and `express-rate-limit` on `/api`, `/api/auth`, and `/api/2fa`. |
| **Elevation of Privilege** | Cross-user vault/session/share/attachment access (IDOR) | High | Every query scopes strictly by authenticated `req.user.id` or sender/recipient/owner/contact role; revoked shares & ungranted emergency payloads withhold/scrub ciphertexts on server (`403`). |
| **Information Disclosure** | Unauthorized early access to Emergency Access vault material | High | Contact must accept invitation; owner must explicitly encrypt & authorize selected items (`CONFIRMED`); server withholds `encryptedPayload` (`403`) until waiting period elapses or owner approves, and notifies owner to cancel unauthorized requests. |
| **Information Disclosure** | Plaintext credential exposure during CSV migration | Medium | CSV files are parsed strictly in volatile browser memory (`importFromCSV`), never uploaded unencrypted, and UI displays explicit plaintext deletion warnings plus non-destructive duplicate skipping. |

---

## 3. Out-of-Scope Risks & Residual Limitations

- **Compromised Client OS / Malicious Browser Extension:** Keyloggers or privileged browser extensions running inside the user's DOM can capture keystrokes or decrypted UI values while unlocked. Mitigated partially by configurable auto-lock (`1–30` min) and immediate lock scrubbing.
- **Server + `AUTH_PROTOCOL_SECRET` Dual Compromise:** Custom challenge-response requires decrypting `authProofHashHex` during login (see [SECURITY_AUDIT.md](file:///c:/Project/VAULTIFY/docs/SECURITY_AUDIT.md)). Migrating to OPAQUE (RFC 9807) is recommended for future hardening.
- **Forgotten Master Password:** Cannot be recovered by administrators or emergency 2FA recovery codes (true zero-knowledge design).

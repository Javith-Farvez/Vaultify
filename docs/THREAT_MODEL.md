# Vaultify – Threat Model

## 1. Scope & Methodology

This threat model applies the **STRIDE** methodology (Spoofing, Tampering, Repudiation, Information Disclosure, Denial of Service, Elevation of Privilege) against the Vaultify Zero-Knowledge architecture.

### Trust Boundaries
1. **Untrusted Client Environment**: Hostile extensions, untrusted memory scanners, compromised browser tabs.
2. **Untrusted Network Transport**: Public Wi-Fi, malicious proxies, rogue DNS, TLS-intercepting appliances.
3. **Untrusted / Hostile Server & Database Tier**: Rogue backend engineers, malicious cloud hosting employees, leaked database backups, SQL injection attacks.

---

## 2. Threat Analysis & Mitigations

| Threat Category | Potential Attack Vector | Impact | Vaultify Mitigation & Architectural Defense |
|---|---|---|---|
| **Information Disclosure** | Database exfiltration (e.g. SQL dump or storage snapshot leak) | Critical | **Zero-Knowledge Architecture**: The database contains only AES-256-GCM ciphertexts, random salts, and auth hashes. Even with full DB dumps, secrets cannot be decrypted without the client's Master Password. |
| **Information Disclosure** | Server memory inspection by cloud provider or root attacker | High | The Master Encryption Key never traverses the network. The backend never handles plaintext secrets. |
| **Tampering** | Database adversary alters encrypted vault ciphertext | High | **AEAD (AES-256-GCM)**: Modifying a single bit of ciphertext or IV causes GCM tag verification to fail during client decryption. The client rejects altered data and alerts the user. |
| **Spoofing** | Credential stuffing or brute-force attack on user login | High | **Memory-hard KDF (Argon2id)** client-side, combined with strict backend IP & Account rate limiters (`express-rate-limit`) and audit logging. |
| **Information Disclosure** | Cross-Site Scripting (XSS) attempting to steal master key | Critical | Strict **Content Security Policy (CSP)**, `HttpOnly` + `SameSite=Strict` cookies, no `eval()`, zero inline scripts, and in-memory key storage (keys are never stored in `localStorage` or `sessionStorage`). |
| **Denial of Service** | Volumetric API spam or resource starvation | Medium | Layer 7 rate limiting, payload size limits (e.g., maximum 500KB JSON body), and connection pooling in Prisma. |
| **Elevation of Privilege** | Session hijacking via stolen auth token | High | Ephemeral short-lived access tokens (15 minutes), rotating refresh tokens stored in secure `HttpOnly` cookies, device fingerprint binding, and remote session revocation. |

---

## 3. Assumptions & Out-of-Scope Risks

- **Compromised Host / Operating System Keylogger**: If an adversary has kernel-level or ring-3 keylogger access to the client operating system, input strings can be captured before reaching browser memory. Mitigations include virtual keyboards and biometric WebAuthn unlock (planned in future phases).
- **Physical Device Theft while Unlocked**: Mitigated by configurable idle auto-lock timers that destroy in-memory key instances upon inactivity.


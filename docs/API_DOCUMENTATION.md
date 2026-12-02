# Vaultify – REST API Documentation

> **Version**: 3.0.0 (Phase 3 Backend Specification)  
> **Base URL**: `http://localhost:5000/api`  
> **Protocol**: HTTPS in production, HTTP for local development  
> **Security Architecture**: Zero-Knowledge, Challenge-Response Authentication, End-to-End AEAD Vault Storage

---

## 1. Overview & General Conventions

### Envelope Format

All responses from Vaultify follow a consistent, defensive JSON envelope:

#### Success Envelope
```json
{
  "success": true,
  "message": "Optional human-readable confirmation",
  "data": { ... },
  "meta": {
    "timestamp": "2026-11-28T12:00:00.000Z",
    "version": "1.0.0"
  }
}
```

#### Error Envelope
```json
{
  "success": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Detailed error message without leaking sensitive internal traces",
    "details": [
      { "field": "email", "message": "Invalid email address format" }
    ]
  },
  "meta": {
    "timestamp": "2026-11-28T12:00:00.000Z",
    "version": "1.0.0"
  }
}
```

### Common HTTP Error Codes
| Code | Identifier | Description |
|---|---|---|
| `400` | `VALIDATION_ERROR` / `INVALID_JSON` | Malformed parameters, body, or JSON syntax |
| `401` | `UNAUTHORIZED` | Expired, invalid session or challenge failure |
| `403` | `FORBIDDEN` | Access prohibited (e.g. revoking another user's session) |
| `404` | `NOT_FOUND` | Requested entity does not exist |
| `409` | `CONFLICT` | Optimistic concurrency conflict or duplicate email |
| `413` | `PAYLOAD_TOO_LARGE` | Vault upload exceeds maximum 2MB size limit |
| `429` | `RATE_LIMIT_EXCEEDED` | Request threshold exceeded |
| `500` | `INTERNAL_SERVER_ERROR` | System error; stack trace suppressed in production |

---

## 2. System Health Check

### `GET /api/health`
Returns operational availability and version. Does **not** leak database credentials or internal infrastructure configurations.

- **Authentication**: None required
- **Rate Limit**: Standard API Limit
- **Response**: `200 OK`
```json
{
  "success": true,
  "message": "Vaultify API is running",
  "version": "1.0.0"
}
```

---

## 3. Zero-Knowledge Authentication APIs

Vaultify employs an ephemeral **Challenge-Response** protocol. The server **never** receives the user's Master Password or raw key material.

```
Client                                                  Server
  |                                                       |
  |--- POST /api/auth/challenge { email } --------------->| (Issues 32-byte CSPRNG challenge, 2-min TTL)
  |<-- { challenge, authSalt } ---------------------------|
  |                                                       |
  | [ Derives authSecret via PBKDF2(MasterPassword, Salt)]|
  | [ Computes clientResponse = HMAC-SHA256(Secret, C) ]  |
  |                                                       |
  |--- POST /api/auth/login { email, challenge, resp } -->| (Verifies HMAC, burns challenge, sets cookie)
  |<-- 200 OK + Set-Cookie: vaultify_session ------------|
```

### `POST /api/auth/register`
Creates a new account with client-derived zero-knowledge parameters.

- **Request Body**:
```json
{
  "name": "Alice Developer",
  "email": "alice@example.com",
  "authSalt": "vAult1fyS4lt32BytesBase64==",
  "authVerifier": "64_character_hex_auth_proof_hash"
}
```
- **Response**: `201 Created`
```json
{
  "success": true,
  "data": {
    "id": "e4b3e8c1-5a6b-4e12-9c3a-1a2b3c4d5e6f",
    "name": "Alice Developer",
    "email": "alice@example.com",
    "twoFactorEnabled": false,
    "createdAt": "2026-11-28T12:00:00.000Z"
  },
  "message": "User account created successfully"
}
```

### `POST /api/auth/challenge`
Requests a single-use 256-bit cryptographic challenge for login.

- **Request Body**:
```json
{
  "email": "alice@example.com"
}
```
- **Response**: `200 OK`
```json
{
  "success": true,
  "data": {
    "challenge": "a1b2c3d4e5f60718293a4b5c6d7e8f901a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d",
    "authSalt": "vAult1fyS4lt32BytesBase64=="
  },
  "message": "Authentication challenge issued"
}
```

### `POST /api/auth/login`
Verifies client challenge response, invalidates challenge, and issues an authenticated session.

- **Request Body**:
```json
{
  "email": "alice@example.com",
  "challenge": "a1b2c3d4e5f60718293a4b5c6d7e8f901a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d",
  "clientResponse": "b5c6d7e8f901a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f901a2b3c4d5e6f7a8"
}
```
- **Response**: `200 OK`
- **Cookies**: `vaultify_session` (`HttpOnly`, `SameSite=Lax`, `Secure` in prod)
```json
{
  "success": true,
  "data": {
    "user": {
      "id": "e4b3e8c1-5a6b-4e12-9c3a-1a2b3c4d5e6f",
      "name": "Alice Developer",
      "email": "alice@example.com",
      "twoFactorEnabled": false
    },
    "session": {
      "id": "7f8e9d0a-1b2c-3d4e-5f60-718293a4b5c6",
      "expiresAt": "2026-12-05T12:00:00.000Z"
    }
  },
  "message": "Authentication successful"
}
```

### `POST /api/auth/refresh`
Rotates the session identifier and issues a new session cookie.

- **Authentication**: Session Cookie required
- **Response**: `200 OK`

### `POST /api/auth/logout`
Revokes current session from database and clears the session cookie.

- **Authentication**: Session Cookie required
- **Response**: `200 OK`

### `GET /api/auth/me`
Retrieves currently authenticated session user.

- **Authentication**: Session Cookie required
- **Response**: `200 OK`

### `POST /api/auth/2fa/setup` (alias: `POST /api/2fa/setup`)
Initiates RFC 6238 TOTP setup, generates a 20-byte Base32 secret, an `otpauth://` URI (plus QR code data URL), and 10 single-use emergency recovery codes.

- **Authentication**: Session Cookie required
- **Response**: `200 OK`
```json
{
  "success": true,
  "data": {
    "secret": "JBSWY3DPEHPK3PXP...",
    "otpAuthUrl": "otpauth://totp/Vaultify:alice@example.com?secret=JBSWY3DPEHPK3PXP...&issuer=Vaultify",
    "qrCodeDataUrl": "data:image/png;base64,...",
    "recoveryCodes": [
      "A1B2-C3D4",
      "E5F6-7890",
      "..."
    ]
  },
  "message": "2FA setup initiated"
}
```

### `POST /api/auth/2fa/enable`
Verifies the initial 6-digit TOTP code and activates Two-Factor Authentication.

- **Authentication**: Session Cookie required
- **Request Body**:
```json
{
  "code": "123456"
}
```
- **Response**: `200 OK`

### `POST /api/2fa/verify`
Verifies a TOTP code either during login challenge completion (using `twoFactorToken`) or for an authenticated session.

- **Authentication**: `twoFactorToken` in body or Session Cookie
- **Request Body**:
```json
{
  "code": "123456",
  "twoFactorToken": "optional-pending-2fa-jwt"
}
```
- **Response**: `200 OK`

### `POST /api/2fa/recovery/verify`
Consumes a single-use recovery code to complete login or authenticate when the authenticator app is unavailable.

- **Authentication**: `twoFactorToken` in body or Session Cookie
- **Request Body**:
```json
{
  "code": "A1B2-C3D4",
  "twoFactorToken": "optional-pending-2fa-jwt"
}
```
- **Response**: `200 OK`

### `POST /api/auth/2fa/recovery/regenerate` (alias: `POST /api/2fa/recovery/regenerate`)
Verifies a current 6-digit TOTP code and regenerates 10 fresh single-use emergency recovery codes (replacing unused prior codes).

- **Authentication**: Session Cookie required
- **Request Body**: `{ "code": "123456" }`
- **Response**: `200 OK`

### `POST /api/auth/2fa/disable` (alias: `POST /api/2fa/disable`)
Disables Two-Factor Authentication after verifying a valid 6-digit TOTP code or unused recovery code.

- **Authentication**: Session Cookie required
- **Request Body**:
```json
{
  "code": "123456"
}
```
- **Response**: `200 OK`

---

## 4. Encrypted Vault Storage APIs

The server operates strictly as an **untrusted blind store** for AES-256-GCM ciphertexts. The server never decrypts or inspects secret records.

### `GET /api/vault`
Retrieves the authenticated user's encrypted vault.

- **Authentication**: Required
- **Response**: `200 OK`
```json
{
  "success": true,
  "data": {
    "id": "c3a1b2d4-e5f6-7a8b-9c0d-1e2f3a4b5c6d",
    "userId": "e4b3e8c1-5a6b-4e12-9c3a-1a2b3c4d5e6f",
    "version": 1,
    "encryptedPayload": {
      "version": 1,
      "kdf": {
        "algorithm": "PBKDF2",
        "hash": "SHA-256",
        "iterations": 600000,
        "salt": "vAult1fyS4lt32BytesBase64=="
      },
      "encryption": {
        "algorithm": "AES-256-GCM",
        "iv": "96BitIVBase64==",
        "ciphertext": "CiphertextBase64==",
        "tag": "128BitTagBase64=="
      }
    },
    "createdAt": "2026-11-28T12:00:00.000Z",
    "updatedAt": "2026-11-28T12:00:00.000Z"
  }
}
```

### `PUT /api/vault`
Updates the encrypted vault with Optimistic Concurrency Control (OCC).

- **Authentication**: Required
- **Validation**:
  - `expectedVersion` must match current database version (rejects with `409 CONFLICT` if client is stale).
  - Total payload must not exceed 2MB.
- **Request Body**:
```json
{
  "expectedVersion": 1,
  "encryptedPayload": {
    "version": 1,
    "encryption": {
      "algorithm": "AES-256-GCM",
      "iv": "Fresh96BitIV==",
      "ciphertext": "UpdatedCiphertext==",
      "tag": "UpdatedTag=="
    }
  }
}
```
- **Response**: `200 OK`
```json
{
  "success": true,
  "data": {
    "id": "c3a1b2d4-e5f6-7a8b-9c0d-1e2f3a4b5c6d",
    "version": 2,
    "updatedAt": "2026-11-28T12:05:00.000Z"
  },
  "message": "Encrypted vault updated successfully"
}
```

### `POST /api/vault`
Initializes a new empty vault if not already initialized during registration.

- **Authentication**: Required
- **Response**: `201 Created`

---

## 5. User Profile APIs

### `GET /api/user/profile`
Returns current user's non-sensitive profile.

### `PUT /api/user/profile`
Updates user's name (`name: string`).

### `GET /api/user/security`
Returns security metrics (2FA status, active sessions count, last audit event timestamp) without exposing verifiers or salts.

---

## 6. Security & Session Auditing APIs

### `GET /api/security/sessions`
Returns list of active sessions for the authenticated user, indicating `isCurrent: boolean`.

### `DELETE /api/security/sessions/:id`
Revokes an active session. Enforces strict user isolation: attempting to delete another user's session returns `403 FORBIDDEN`.

### `DELETE /api/security/sessions`
Revokes all active sessions for the authenticated user except the current session.

### `GET /api/security/events`
Returns user's security audit log entries (`USER_REGISTERED`, `AUTH_LOGIN_SUCCESS`, `VAULT_UPDATED`, `VAULT_LOCKED`, `SESSION_REVOKED`, `TWO_FACTOR_ENABLED`, `RECOVERY_CODES_REGENERATED`, etc.).

### `POST /api/security/events/vault-locked`
Records a `VAULT_LOCKED` security audit event when the client locks the vault manually or via inactivity timeout (`reason`: `'manual' | 'inactivity' | 'tab-hidden'`).

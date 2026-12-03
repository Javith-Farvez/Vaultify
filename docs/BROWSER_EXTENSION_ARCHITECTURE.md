# Vaultify – Chromium Browser Extension Architecture (Manifest V3)

> **Status:** Implemented & Built Unpacked (`apps/browser-extension/dist`)  
> **Target Runtime:** Chromium Manifest V3 (Chrome / Edge / Brave)  
> **Zero-Knowledge Guarantee:** Master Passwords, `extractable: false` MEK, and decrypted credentials remain inside trusted extension worker/popup boundaries and are never written to `localStorage`, `chrome.storage.sync`, or webpage DOM attributes.

---

## 1. Workspace Layout (`apps/browser-extension/`)

| Path | Role |
| --- | --- |
| `public/manifest.json` | MV3 manifest (`activeTab`, `scripting`, `alarms`, `idle`, `storage`, `clipboardWrite`, strict CSP) |
| `src/background/index.ts` | Trusted Service Worker holding `activeMek` & decrypted logins in volatile memory only |
| `src/content/index.ts` | Standalone IIFE content script injected **on-demand** into `frameId: 0` only upon user autofill trigger |
| `src/lib/crypto.ts` | Zero-duplication alias re-exporting `frontend/src/lib/crypto/` modules (`deriveKey`, `decrypt`, `random`, `passphrase`) |
| `src/lib/originMatcher.ts` | Strict URL origin validator (`exact_origin` + optional HTTPS-only `same_site_subdomain`) |
| `src/lib/apiClient.ts` | Challenge-response login, 2FA verify/recovery, Bearer session token requests |
| `src/lib/storage.ts` | Strictly separates non-secret settings (`chrome.storage.local`) from ephemeral token/salt (`chrome.storage.session`) |
| `src/popup/PopupApp.tsx` | Compact `380×560` React UI (Auth/Unlock/2FA, Search, Matching Credentials, Autofill, Generator, Lock, Dashboard link) |
| `src/options/OptionsApp.tsx` | Configures Backend API URL, Dashboard URL, Auto-Lock timeout (`1–30` min), Subdomain toggle, and Log Out |

---

## 2. Trust Boundaries & Communication Flow

```mermaid
sequenceDiagram
    autonumber
    participant User as User (Popup UI)
    participant SW as Background Service Worker
    participant API as Vaultify Express API
    participant CS as Top-Frame Content Script (frameId=0)

    User->>SW: LOGIN / UNLOCK { email, masterPassword }
    SW->>API: POST /api/auth/challenge { email }
    API-->>SW: { challenge, authSalt }
    Note over SW: Derive authProof & HMAC clientResponse<br/>Derive MEK (extractable=false) in RAM only
    SW->>API: POST /api/auth/login (X-Vaultify-Client: browser-extension)
    API-->>SW: { user, session, token }
    SW->>API: GET /api/vault (Authorization: Bearer token)
    API-->>SW: { encryptedPayload }
    Note over SW: AES-256-GCM decrypt in worker RAM<br/>Store ONLY token + public salt in chrome.storage.session

    User->>SW: Click Autofill -> FILL_CREDENTIAL { tabId, tabUrl, credentialId }
    Note over SW: Verify sender.id, !sender.tab, activeTab URL match,<br/>and matchCredentialToTabUrl()
    SW->>CS: scripting.executeScript(allFrames=false) -> content.js
    SW->>CS: tabs.sendMessage(VAULTIFY_CS_FILL_FORM { username, password }, frameId=0)
    Note over CS: Fill visible inputs via native setter & dispatch input/change<br/>NEVER auto-submit or write data-* attributes
```

### Key Architectural Protections
1. **Extension Bearer Authentication:** Login sends `X-Vaultify-Client: browser-extension` to obtain a dedicated SHA-256-hashed session token kept in `chrome.storage.session` (browser restart wipes it automatically; standard web SPA continues using `HttpOnly` cookies exclusively).
2. **Service Worker Suspension Behavior:** If Chromium suspends the MV3 worker while idle, volatile `activeMek` clears naturally from memory. Upon reopening the popup while `chrome.storage.session` still holds `sessionToken`, Vaultify displays the **Vault Locked** screen requiring the Master Password to re-derive `MEK`.
3. **No Static `<all_urls>` Injection:** Removing permanent content scripts eliminates idle DOM surface across every website and limits page interaction exclusively to explicit user clicks via `activeTab`.

# Vaultify – Chromium Browser Extension Readiness & Security Architecture

> **Status:** Architecture Designed & Security-Reviewed (Not Yet Built or Packaged)  
> **Target Runtime:** Chromium Manifest V3 (Chrome / Edge / Brave)  
> **Zero-Knowledge Guarantee:** Master Passwords and non-extractable encryption keys remain strictly inside isolated extension contexts and are never exposed to webpage DOM scripts.

---

## 1. Compatibility Review of Existing Vaultify Architecture

1. **Web Crypto Primitives:** Vaultify's core crypto engine (`frontend/src/lib/crypto/`) relies solely on standard `globalThis.crypto.subtle` (`PBKDF2-HMAC-SHA-256`, `AES-256-GCM`, `ECDH P-256`, `HKDF-SHA-256`) and `crypto.getRandomValues`. All of these execute natively inside Chromium Manifest V3 **Service Workers** and **Offscreen Documents**.
2. **Authentication & Cookie Handling:** Current web sessions use `HttpOnly; SameSite=Lax; Secure` cookies tied to the web origin (`vaultify_session`). For a standalone MV3 extension (`chrome-extension://<id>`), cross-origin requests from a background service worker can either:
   - Use an explicit, scoped device-bound bearer token issued upon explicit challenge-response login inside the extension popup (hashed with SHA-256 in the `Session` table, separate from browser tab cookies), OR
   - Bind to `externally_connectable` only from the verified production Vaultify HTTPS origin over authenticated extension messaging.
   - Using an extension-scoped challenge-response authentication flow inside the extension UI avoids sharing web-tab session state with arbitrary browser origins.

---

## 2. Manifest V3 Component Architecture

```mermaid
flowchart LR
    WebPage["Untrusted Website DOM"] <-- "DOM input value only (on explicit user gesture)" --> CS["Content Script (Isolated World)"]
    CS -- "Typed FillRequest { origin, frameUrl }" --> SW["Extension Background Service Worker (Key & Vault Boundary)"]
    Popup["Extension Popup UI (React + WebCrypto)"] <--> SW
    SW -- "HTTPS TLS 1.3 (Challenge-Response + Encrypted Vault Blob)" --> API["Vaultify Backend API"]
```

### Trust Boundaries
1. **Extension Background Service Worker (`background.ts`):**
   - Holds `ephemeralKeyManager` (non-extractable `CryptoKey` + decrypted vault index) in volatile worker memory only (`chrome.storage.session` is NOT used for plaintext items or raw Master Passwords).
   - Enforces auto-lock via `chrome.alarms` and `chrome.idle.onStateChanged`.
   - Performs **origin + eTLD+1 matching** before releasing any single credential to a content script.
2. **Popup / Side Panel UI (`chrome-extension://<id>/popup.html`):**
   - Only place where the user ever types their Master Password or views full decrypted items.
3. **Content Script (`content.ts`):**
   - Runs in an **Isolated World** (`world: "ISOLATED"`), never injected into `"MAIN"` world.
   - **Zero Key Access:** Never holds the Master Password, MEK, full decrypted vault, or unrelated credentials. Only receives the **single matched credential** after user gesture (popup click, context menu, or explicit inline badge click) verified for the exact active `sender.tab.id` and `sender.origin`.

---

## 3. Protection Against Malicious Websites & Injection

1. **No Webpage Script Access (`window.postMessage` Prohibition):**
   - Never expose APIs via `window.postMessage`, DOM custom events, or `window.vaultify` globals on arbitrary web pages. Compromised scripts on a webpage cannot spoof extension RPCs because all sensitive calls run over `chrome.runtime.sendMessage` checked against `sender.id === chrome.runtime.id` and `sender.tab?.url`.
2. **Strict Exact-Origin & Subdomain Guard:**
   - Autofill rejects HTTP (`http://`) origins (except `localhost` during explicit dev), IP literals mismatches, punycode/IDN homographs (normalized ASCII host comparison), and cross-origin `<iframe>` embeds unless top-frame and iframe origins match!
3. **XSS / DOM Injection Defense in Content Scripts:**
   - Use **Closed Shadow DOM** (`element.attachShadow({ mode: 'closed' })`) for any inline autofill overlay, preventing host webpage scripts from reading or clicking extension UI elements (`synthetic MouseEvent` checks via `event.isTrusted === true`).
   - Escape all strings and avoid `innerHTML` completely inside content scripts.
4. **Prevent Silent Background Autofill:**
   - Never auto-populate hidden password inputs (`display: none`, `opacity: 0`, `visibility: hidden`, zero-width rects) or off-screen inputs used by phishing scripts to harvest extra credentials on unrelated forms. Require explicit user selection (`isTrusted` gesture) before filling.

---

## 4. Minimal MV3 Permissions & Justification

| Permission | Reason / Justification |
| --- | --- |
| `activeTab` | Inspect URL and fill form inside the currently focused tab strictly after explicit user action, avoiding permanent broad `<all_urls>` read access where possible. |
| `alarms` | Reliable inactivity auto-lock enforcement across Chrome MV3 service worker suspension cycles. |
| `idle` | Detect OS/browser idle lock state to automatically scrub decrypted vault state. |
| `clipboardWrite` | Copy username/password/TOTP with scheduled best-effort clipboard clearing. |
| `storage` | Store non-secret settings (API origin, auto-lock duration, dark theme) — **never** Master Passwords or plaintext items. |
| `host_permissions` | Scoped tightly to the configured Vaultify backend HTTPS origin (`https://api.vaultify.example/*`) for authenticated sync API calls. Optional `<all_urls>` only if user enables inline password-manager icon detection. |

---

## 5. Planned Next Implementation Steps (Not Yet Implemented)

1. Build MV3 package workspace (`extension/`) reusing `frontend/src/lib/crypto/` (compiled via Vite).
2. Add extension device-token support or origin allowlist endpoint (`CHROME_EXTENSION_ORIGIN`) to `backend/src/app.ts` CORS rules.
3. Implement Closed Shadow DOM form detector, eTLD+1 matcher, and Playwright Puppeteer/Chromium extension E2E test suite.


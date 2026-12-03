# Vaultify Browser Extension (Chromium Manifest V3)

> Zero-Knowledge Password Manager extension for Chrome, Edge, and Brave (`apps/browser-extension`).

---

## Security & Architecture Overview

- **Reuses Audited Crypto Core:** Imports `@crypto/*` directly from `frontend/src/lib/crypto/` (`PBKDF2-HMAC-SHA-256`, `AES-256-GCM`, CSPRNG password & 512-word passphrase generators). Zero duplicated encryption code.
- **Volatile Memory Boundary:** Master Passwords and non-extractable `AES-GCM` `CryptoKey`s exist strictly in the Background Service Worker's volatile RAM (`activeMek`) and are purged automatically on Lock, Logout, Auto-Lock (`chrome.alarms`), `chrome.idle`, or Service Worker idle suspension.
- **Session Persistence:** Only an opaque session Bearer token (`X-Vaultify-Client: browser-extension`), non-secret user info, and public `authSalt` are stored in ephemeral `chrome.storage.session` (wiped automatically when the browser closes).
- **Least-Privilege Permissions:** Uses `activeTab` + on-demand `chrome.scripting.executeScript({ allFrames: false })` instead of permanent `<all_urls>` background host injection.

---

## Development & Build Commands

From the repository root (`c:\Project\VAULTIFY`):

```bash
# Build unpacked MV3 bundle into apps/browser-extension/dist/
npm run build --prefix apps/browser-extension

# Run extension unit & security tests
npm test --prefix apps/browser-extension
```

---

## Unpacked Installation Instructions (Chrome / Edge / Brave)

1. Build the extension bundle:
   ```bash
   npm run build --prefix apps/browser-extension
   ```
   Verify `apps/browser-extension/dist/manifest.json` exists.
2. Start the Vaultify backend (`http://localhost:5000`) and optionally the web dashboard (`http://localhost:5173`).
3. Open Chromium (`chrome://extensions/` or `edge://extensions/`).
4. Enable **Developer mode** (top-right toggle).
5. Click **Load unpacked** and select:
   ```
   <repo-root>/apps/browser-extension/dist
   ```
6. Pin the **Vaultify** emerald shield icon in the browser toolbar.
7. Click the icon to sign in with your Vaultify account email + Master Password (and 2FA code if enabled), or open **Settings** (`Options`) to configure a production HTTPS backend URL (`https://.../api`) and Auto-Lock timeout (`1–30` min).

> **Production Cross-Origin Note:** If connecting to a production backend (`NODE_ENV=production`), add `chrome-extension://<your-extension-id>` to `EXTENSION_ORIGINS` (or `FRONTEND_URL`) in the backend environment configuration.


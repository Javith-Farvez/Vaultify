# Vaultify – Browser Extension Permissions & Security Policy

Manifest file: [manifest.json](file:///c:/Project/VAULTIFY/apps/browser-extension/public/manifest.json)

---

## 1. Requested Permissions & Least-Privilege Justification

| Permission | Scope | Justification |
| --- | --- | --- |
| `activeTab` | Active tab **only when user clicks** the Vaultify toolbar icon | Allows reading the focused tab URL for strict origin matching and on-demand autofill without requesting invasive permanent `<all_urls>` read access across every visited website. |
| `scripting` | Programmatic injection via `activeTab` (`allFrames: false`) | Injects `content.js` into the top-level frame (`frameId: 0`) **only** when the user explicitly clicks Autofill. |
| `alarms` | Extension background timer | Triggers configurable `1–30` minute auto-lock reliably across Manifest V3 service worker wake cycles. |
| `idle` | OS / browser idle state events | Automatically locks the vault and wipes in-memory keys when the user's workstation enters idle or locked state. |
| `storage` | `chrome.storage.local` & `chrome.storage.session` | Stores non-secret preferences (`apiUrl`, `webAppUrl`, `autoLockMinutes`, `allowSubdomainMatch`) in `local`, and ephemeral `sessionToken` + public `authSalt` in `chrome.storage.session` (cleared on browser restart). Never stores Master Passwords or encryption keys. |
| `clipboardWrite` | Explicit user Copy action | Writes copied usernames, passwords, or generated passphrases to clipboard on click, and attempts best-effort clearing after 30s while open. |

---

## 2. Host Permissions

| Entry | Purpose |
| --- | --- |
| `host_permissions`: `["http://localhost:5000/*", "https://localhost:5000/*"]` | Permits local development communication between extension worker and Vaultify Express API without granting broad `<all_urls>` background permissions. |
| `optional_host_permissions`: `["https://*/*"]` | Allows users connecting to a custom self-hosted HTTPS Vaultify server URL in Extension Options to grant narrow permission only for their chosen HTTPS API origin at runtime if needed. |

---

## 3. Content Security Policy (CSP)

Configured explicitly in `manifest.json`:
```json
"content_security_policy": {
  "extension_pages": "script-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none';"
}
```
- Prohibits `eval()`, `unsafe-inline` scripts, remote CDN script execution, Flash/plugins (`object-src 'none'`), and clickjacking (`frame-ancestors 'none'`).


# Vaultify – Browser Extension Threat Model (STRIDE)

> **Scope:** `apps/browser-extension/` (Chromium Manifest V3 Popup, Background Service Worker, Options Page, and On-Demand Top-Frame Content Script).

| Threat Category | Attack Scenario | Impact | Implemented Control |
| --- | --- | --- | --- |
| **Spoofing** | Malicious website sends fake runtime messages (`chrome.runtime.sendMessage`) or `window.postMessage` events to request credentials | Critical | Background rejects any message where `sender.id !== chrome.runtime.id` OR `Boolean(sender.tab)` (all `chrome.runtime` RPCs must originate from trusted `popup.html` / `options.html` pages). Content script does not listen to `window.postMessage`. |
| **Spoofing / Phishing** | Phishing domain contains target brand substring (e.g., `evil-github.com` or `github.com.attacker.tld`) | Critical | `originMatcher.ts` strictly parses URLs with `new URL()`, forbids substring matching, enforces exact scheme+host+port (`exact_origin`) by default, blocks HTTP downgrades (`https://` -> `http://`), and blocks external plain `http://` sites. |
| **Elevation of Privilege** | Compromised third-party `<iframe>` (ad/widget) attempts to receive autofilled credentials | Critical | `chrome.scripting.executeScript` sets `allFrames: false`; `chrome.tabs.sendMessage` pins `{ frameId: 0 }`; content script explicitly aborts if `window !== window.top`. |
| **Information Disclosure** | Host webpage reads extension secrets from `localStorage`, DOM attributes, or custom events | Critical | Zero `localStorage` usage; content script never receives `activeMek`, `sessionToken`, or unrelated vault items; fills values via `HTMLInputElement.prototype.value` native descriptor without setting DOM attributes (`data-*`) or dispatching secrets in events. |
| **Information Disclosure** | Attackers inspect extension storage on disk (`chrome.storage.local` / `sync`) | Critical | Master Passwords and `CryptoKey` objects are **never** written to any `chrome.storage.*`. `chrome.storage.local` stores only non-secret URLs/preferences; `chrome.storage.session` holds only ephemeral Bearer token & public salt (cleared on browser exit). |
| **Information Disclosure** | Malicious site uses hidden `<input style="display:none">` / offscreen honeypots to steal passwords during autofill | High | `isVisibleInput()` skips `type="hidden"`, `disabled`, `readOnly`, `display:none`, `visibility:hidden`, `opacity:0`, and zero-rect hidden elements. Autofill never triggers automatically without user click and never calls `form.submit()`. |
| **Tampering / XSS** | Attacker attempts inline script injection inside extension UI | High | Manifest CSP locks `extension_pages` to `script-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none';` combined with React JSX auto-escaping. |
| **Repudiation / Stale Access** | Unlocked extension left open on unattended device or expired session | Medium | `chrome.alarms` enforces configurable `1–30` minute inactivity auto-lock; `chrome.idle` locks on OS lock/idle; `401` immediately revokes local `sessionToken` and clears worker memory. |

---

## Accepted Limitations & Residual Risks
- **Compromised OS / Root Process / Rogue Debugging Tools:** Memory inspection of the browser process with OS-level admin privileges while the vault is unlocked remains outside browser sandbox boundaries.
- **Manual Clipboard Clearing in Popups:** Closing a Chromium MV3 popup closes its active React timer immediately; clipboard clearing after 30s (`copyToClipboardBestEffort`) is strictly **best-effort** and cannot guarantee OS clipboard history deletion.
- **Extension Store Policy Verification:** Store submission (`Chrome Web Store`) is not claimed or completed without user approval and live Chrome Web Store review.


import { test, expect, chromium, BrowserContext, CDPSession, Page, Worker } from '@playwright/test';
import path from 'path';
import fs from 'fs';
import os from 'os';
import http from 'http';
import crypto from 'crypto';

const EXTENSION_DIST = path.resolve(process.cwd(), 'apps/browser-extension/dist');

async function pbkdf2DeriveAuthAndMek(masterPassword: string, saltB64: string) {
  const saltBytes = Buffer.from(saltB64, 'base64');
  const encSalt = crypto
    .createHash('sha256')
    .update(Buffer.concat([saltBytes, Buffer.from('vaultify-v1:client-encryption-domain')]))
    .digest();
  const authSalt = crypto
    .createHash('sha256')
    .update(Buffer.concat([saltBytes, Buffer.from('vaultify-v1:client-authentication-domain')]))
    .digest();

  const authBits = crypto.pbkdf2Sync(masterPassword, authSalt, 600_000, 32, 'sha256');
  const authVerifier = crypto
    .createHash('sha256')
    .update(Buffer.concat([Buffer.from('vaultify-auth-proof-v1:'), authBits]))
    .digest('hex');

  const mekBytes = crypto.pbkdf2Sync(masterPassword, encSalt, 600_000, 32, 'sha256');
  return { authVerifier, mekBytes };
}

function encryptVaultNode(payload: unknown, mekBytes: Buffer) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', mekBytes, iv);
  const serialized = JSON.stringify(payload);
  const enc = Buffer.concat([cipher.update(serialized, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    version: 1,
    encryption: {
      algorithm: 'AES-256-GCM',
      iv: iv.toString('base64'),
      ciphertext: enc.toString('base64'),
      tag: tag.toString('base64'),
    },
  };
}

class PopupCdpDriver {
  private msgId = 1;
  private pending = new Map<
    number,
    { resolve: (v: any) => void; reject: (e: Error) => void; callerStack?: string }
  >();

  constructor(
    private ws: WebSocket,
    public readonly targetId: string
  ) {
    ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(String(ev.data));
      if (msg.id && this.pending.has(msg.id)) {
        const handler = this.pending.get(msg.id)!;
        this.pending.delete(msg.id);
        if (msg.error) {
          handler.reject(new Error(msg.error.message || 'CDP error'));
        } else {
          handler.resolve(msg.result);
        }
      }
    });
    ws.addEventListener('close', () => {
      for (const [, h] of this.pending.entries()) {
        const err = new Error('Popup DevTools WebSocket closed (popup dismissed)');
        err.stack = h.callerStack;
        h.reject(err);
      }
      this.pending.clear();
    });
  }

  async init(): Promise<void> {
    await this.sendCdp('Runtime.enable', {});
  }

  isOpen(): boolean {
    return this.ws.readyState === WebSocket.OPEN;
  }

  close() {
    try {
      this.ws.send(
        JSON.stringify({
          id: this.msgId++,
          method: 'Runtime.evaluate',
          params: { expression: 'window.close()' },
        })
      );
      this.ws.close();
    } catch {
      // ignore close errors
    }
    for (const [, h] of this.pending.entries()) {
      h.reject(new Error('Popup CDP socket closed'));
    }
    this.pending.clear();
  }

  private sendCdp(method: string, params: Record<string, any>): Promise<any> {
    const callerStack = new Error(`CDP timeout calling ${method} (ws.readyState=${this.ws.readyState})`).stack;
    if (this.ws.readyState !== WebSocket.OPEN) {
      return Promise.reject(new Error(`CDP socket not open (readyState=${this.ws.readyState})`));
    }
    return new Promise((resolve, reject) => {
      const id = this.msgId++;
      const timer = setTimeout(() => {
        if (this.pending.has(id)) {
          this.pending.delete(id);
          const err = new Error(`CDP timeout calling ${method} (ws.readyState=${this.ws.readyState})`);
          err.stack = callerStack;
          reject(err);
        }
      }, 10_000);
      this.pending.set(id, {
        callerStack,
        resolve: (v) => {
          clearTimeout(timer);
          resolve(v);
        },
        reject: (e) => {
          clearTimeout(timer);
          reject(e);
        },
      });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async eval<T = any>(expression: string): Promise<T> {
    const res: any = await this.sendCdp('Runtime.evaluate', {
      expression: `(async () => { ${expression} })()`,
      awaitPromise: true,
      returnByValue: true,
    });
    if (res?.exceptionDetails) {
      throw new Error(
        res.exceptionDetails.exception?.description ||
          res.exceptionDetails.text ||
          'Popup Runtime.evaluate error'
      );
    }
    return res?.result?.value as T;
  }

  async waitForText(substring: string, timeoutMs = 15_000): Promise<void> {
    const start = Date.now();
    const target = substring.toLowerCase();
    while (Date.now() - start < timeoutMs) {
      const text = await this.eval<string>('return document.body?.textContent || "";');
      if (text.toLowerCase().includes(target)) return;
      await new Promise((r) => setTimeout(r, 150));
    }
    const finalText = await this.eval<string>('return document.body?.innerText || "";');
    throw new Error(`Timed out waiting for popup text "${substring}". Saw:\n${finalText}`);
  }

  async bodyText(): Promise<string> {
    return this.eval<string>('return document.body?.textContent || "";');
  }

  async fillInputByPlaceholder(placeholder: string, value: string): Promise<void> {
    const ok = await this.eval<boolean>(`
      const input = Array.from(document.querySelectorAll('input'))
        .find((el) => el.placeholder === ${JSON.stringify(placeholder)});
      if (!input) return false;
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
      setter.call(input, ${JSON.stringify(value)});
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    `);
    if (!ok) {
      throw new Error(`Popup input with placeholder "${placeholder}" not found`);
    }
  }

  async clickButton(textOrTitleRegex: string, index = 0): Promise<void> {
    const ok = await this.eval<boolean>(`
      const re = new RegExp(${JSON.stringify(textOrTitleRegex)}, 'i');
      const matches = Array.from(document.querySelectorAll('button')).filter(
        (b) => re.test((b.textContent || b.innerText || b.title || '').trim())
      );
      const target = matches[${index}];
      if (!target) return false;
      target.click();
      return true;
    `);
    if (!ok) {
      throw new Error(`Popup button matching /${textOrTitleRegex}/i [${index}] not found`);
    }
  }
}

async function openToolbarPopup(
  serviceWorker: Worker,
  activePage: Page,
  extId: string,
  debugPort: number
): Promise<PopupCdpDriver> {
  const targetsBefore = await (await fetch(`http://127.0.0.1:${debugPort}/json/list`)).json();
  const expectedUrl = `chrome-extension://${extId}/src/popup/index.html`;
  for (const old of targetsBefore.filter((t: any) => t.url === expectedUrl)) {
    await fetch(`http://127.0.0.1:${debugPort}/json/close/${old.id}`).catch(() => {});
  }
  await new Promise((r) => setTimeout(r, 200));

  await activePage.bringToFront();
  await new Promise((r) => setTimeout(r, 250));
  await serviceWorker.evaluate(() => chrome.action.openPopup());

  for (let i = 0; i < 30; i++) {
    const targetsRes = await fetch(`http://127.0.0.1:${debugPort}/json/list`);
    const targets: any[] = await targetsRes.json();
    const popupTarget = targets.find(
      (t) => t.type === 'page' && t.url === expectedUrl && t.webSocketDebuggerUrl
    );
    if (popupTarget) {
      const ws = new WebSocket(popupTarget.webSocketDebuggerUrl);
      await new Promise<void>((resolve, reject) => {
        ws.addEventListener('open', () => resolve(), { once: true });
        ws.addEventListener('error', (err) => reject(err as any), { once: true });
      });
      const driver = new PopupCdpDriver(ws, popupTarget.id);
      await driver.init();
      await driver.eval('return document.readyState;');
      return driver;
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error('Failed to detect opened toolbar popup target via DevTools /json/list');
}

function startControlledTestSite(): Promise<{ server: http.Server; port: number }> {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const reqPath = (req.url || '/').split('?')[0];
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });

      if (reqPath === '/login.html') {
        res.end(`<!doctype html>
<html>
  <head><title>Controlled Test Login</title></head>
  <body>
    <h1>Controlled Test Auth Portal</h1>
    <form id="login-form" onsubmit="event.preventDefault(); window.__submitCount = (window.__submitCount || 0) + 1;">
      <input id="username" name="username" type="text" autocomplete="username" />
      <input id="password" name="password" type="password" autocomplete="current-password" />
      <button type="submit">Log In</button>
    </form>
  </body>
</html>`);
        return;
      }

      if (reqPath === '/iframe-only.html') {
        res.end(`<!doctype html>
<html>
  <head><title>Iframe Only Portal</title></head>
  <body>
    <h1>Nested Frame Login (No Top-Frame Inputs)</h1>
    <iframe id="nested-frame" src="/login.html" width="400" height="250"></iframe>
  </body>
</html>`);
        return;
      }

      res.end(`<!doctype html>
<html>
  <head><title>Mixed Top Frame + Iframe Portal</title></head>
  <body>
    <h1>Mixed Top + Nested Frame</h1>
    <form id="top-login-form" onsubmit="event.preventDefault(); window.__submitCount = (window.__submitCount || 0) + 1;">
      <input id="top-username" name="username" type="text" autocomplete="username" />
      <input id="top-password" name="password" type="password" autocomplete="current-password" />
      <button type="submit">Log In Top</button>
    </form>
    <iframe id="nested-frame" src="/login.html" width="400" height="250"></iframe>
  </body>
</html>`);
    });

    server.listen(0, '0.0.0.0', () => {
      const addr = server.address() as any;
      resolve({ server, port: addr.port });
    });
  });
}

test.describe('Phase 13 – Live Chromium MV3 Toolbar Popup & Autofill Verification', () => {
  test('verifies real toolbar popup, origin matching, multi-account autofill, explicit approval, iframe blocking, lock/unlock, and logout', async () => {
    const { server: testSite, port: testPort } = await startControlledTestSite();
    const email = `ext.toolbar.${Date.now()}@vaultify.local`;
    const masterPassword = 'Extension_Toolbar_Master#2026!';
    const saltB64 = crypto.randomBytes(32).toString('base64');
    const { authVerifier, mekBytes } = await pbkdf2DeriveAuthAndMek(masterPassword, saltB64);

    // 1. Seed user + vault with multiple same-origin accounts + decoy phishing/other origins
    const regRes = await fetch('http://localhost:5000/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Toolbar Tester',
        email,
        authSalt: saltB64,
        authVerifier,
      }),
    });
    expect(regRes.status).toBe(201);

    const chalRes = await fetch('http://localhost:5000/api/auth/challenge', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email }),
    });
    const chalJson: any = await chalRes.json();
    const clientResponse = crypto
      .createHmac('sha256', authVerifier)
      .update(chalJson.data.challenge)
      .digest('hex');

    const loginRes = await fetch('http://localhost:5000/api/auth/login', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Vaultify-Client': 'browser-extension',
      },
      body: JSON.stringify({
        email,
        challenge: chalJson.data.challenge,
        clientResponse,
      }),
    });
    const loginJson: any = await loginRes.json();
    const seedToken = loginJson.data.token;

    const now = new Date().toISOString();
    const primaryOrigin = `http://127.0.0.1:${testPort}`;
    const encryptedPayload = encryptVaultNode(
      {
        schemaVersion: 1,
        entries: [
          {
            id: 'acct-primary',
            websiteName: 'Controlled Site (Primary)',
            websiteUrl: `${primaryOrigin}/login.html`,
            username: 'alice_primary',
            password: 'PrimarySecret#111',
            category: 'Work',
            tags: [],
            favorite: true,
            createdAt: now,
            updatedAt: now,
          },
          {
            id: 'acct-secondary',
            websiteName: 'Controlled Site (Secondary)',
            websiteUrl: `${primaryOrigin}/account`,
            username: 'alice_secondary',
            password: 'SecondarySecret#222',
            category: 'Personal',
            tags: [],
            favorite: false,
            createdAt: now,
            updatedAt: now,
          },
          {
            id: 'acct-other-port',
            websiteName: 'Different Port Localhost',
            websiteUrl: 'http://127.0.0.1:9999/login.html',
            username: 'wrong_port_user',
            password: 'WrongPortSecret#333',
            category: 'General',
            tags: [],
            favorite: false,
            createdAt: now,
            updatedAt: now,
          },
          {
            id: 'acct-phishing',
            websiteName: 'Phishing Lookalike',
            websiteUrl: 'https://evil-127.0.0.1.attacker.tld/login',
            username: 'phish_target',
            password: 'PhishSecret#444',
            category: 'General',
            tags: [],
            favorite: false,
            createdAt: now,
            updatedAt: now,
          },
        ],
        notes: [],
        identities: [],
        cards: [],
        metadata: { createdAt: now, updatedAt: now },
      },
      mekBytes
    );

    const putRes = await fetch('http://localhost:5000/api/vault', {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${seedToken}`,
      },
      body: JSON.stringify({ expectedVersion: 1, encryptedPayload }),
    });
    expect(putRes.status).toBe(200);

    // 2. Launch real Chromium (Edge channel supports --load-extension & toolbar Action popup)
    const debugPort = 9333;
    const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vaultify-ext-toolbar-'));
    const context = await chromium.launchPersistentContext(userDataDir, {
      channel: 'msedge',
      headless: false,
      args: [
        `--remote-debugging-port=${debugPort}`,
        `--disable-extensions-except=${EXTENSION_DIST}`,
        `--load-extension=${EXTENSION_DIST}`,
      ],
    });

    try {
      let [serviceWorker] = context.serviceWorkers();
      if (!serviceWorker) {
        serviceWorker = await context.waitForEvent('serviceworker', { timeout: 15_000 });
      }
      const extId = new URL(serviceWorker.url()).host;

      // Navigate active tab to controlled test site
      const webPage = await context.newPage();
      await webPage.goto(`${primaryOrigin}/login.html`);

      // Verify NO automatic filling happens before explicit user approval
      expect(await webPage.locator('#username').inputValue()).toBe('');
      expect(await webPage.locator('#password').inputValue()).toBe('');
      expect(
        await webPage.evaluate(() => Boolean((window as any).chrome?.storage))
      ).toBe(false);

      // Open Extension Options page in real Chromium and verify preference persistence
      const optionsPage = await context.newPage();
      await optionsPage.goto(`chrome-extension://${extId}/src/options/index.html`);
      await expect(optionsPage.getByText('Vaultify Extension Settings')).toBeVisible();
      await optionsPage.getByRole('button', { name: /Save Preferences/i }).click();
      await expect(optionsPage.getByText('Settings saved cleanly.')).toBeVisible();
      await optionsPage.close();

      // Open ACTUAL toolbar Action Popup over the controlled active tab
      let popup = await openToolbarPopup(serviceWorker, webPage, extId, debugPort);
      await popup.waitForText('Connect Your Vaultify Account');
      await popup.fillInputByPlaceholder('you@example.com', email);
      await popup.fillInputByPlaceholder('Your master password', masterPassword);
      await popup.clickButton('Sign In & Unlock');

      // Wait until serviceWorker finishes ZK login (correct storage key: 'vaultify_ext_session')
      for (let i = 0; i < 40; i++) {
        const hasSession = await serviceWorker.evaluate(async () => {
          const s = await chrome.storage.session.get('vaultify_ext_session');
          return Boolean(s?.vaultify_ext_session?.sessionToken);
        });
        if (hasSession) break;
        await new Promise((r) => setTimeout(r, 200));
      }

      // Allow Edge's post-submit UI / form-save check to settle before reopening the clean unlocked toolbar popup
      await new Promise((r) => setTimeout(r, 3000));
      popup.close();
      popup = await openToolbarPopup(serviceWorker, webPage, extId, debugPort);

      // Verify all decrypted credentials render under All Logins and that without a manual OS
      // toolbar click, strict activeTab hides tab.url (Matching Current Site (0))
      await popup.waitForText('All Logins (4)');
      const popupBody = await popup.bodyText();
      expect(popupBody).toContain('Matching Current Site (0)');
      expect(popupBody).toContain('Controlled Site (Primary)');
      expect(popupBody).toContain('Controlled Site (Secondary)');
      expect(popupBody).toContain('Different Port Localhost');
      expect(popupBody).toContain('Phishing Lookalike');

      // Verify extension storage NEVER stores Master Password or decrypted credentials
      const storageDump = await serviceWorker.evaluate(async () => {
        const local = await chrome.storage.local.get(null);
        const session = await chrome.storage.session.get(null);
        return JSON.stringify({ local, session });
      });
      expect(storageDump).not.toContain(masterPassword);
      expect(storageDump).not.toContain('PrimarySecret#111');
      expect(storageDump).not.toContain('alice_primary');

      // Search filter inside real toolbar popup
      await popup.fillInputByPlaceholder('Search saved logins...', 'Secondary');
      await popup.waitForText('Controlled Site (Secondary)');
      expect(await popup.bodyText()).not.toContain('Controlled Site (Primary)');
      await popup.fillInputByPlaceholder('Search saved logins...', '');
      await popup.waitForText('Controlled Site (Primary)');

      // Generator + 512-word passphrase tab inside real toolbar popup
      await popup.clickButton('^Generator$');
      await popup.waitForText('Passphrase');
      await popup.clickButton('^Passphrase$');
      await popup.waitForText('Words (512-word list)');
      await popup.clickButton('^Vault$');
      await popup.waitForText('All Logins (4)');

      // Lock / Wrong Master Password / Unlock inside real toolbar popup
      await popup.clickButton('^Lock$');
      await popup.waitForText('Vault Locked');
      await popup.fillInputByPlaceholder('Enter master password to unlock', 'WrongMasterPass!');
      await popup.clickButton('^Unlock Vault$');
      await popup.waitForText('Incorrect Master Password');
      await popup.fillInputByPlaceholder('Enter master password to unlock', masterPassword);
      await popup.clickButton('^Unlock Vault$');
      await popup.waitForText('All Logins (4)');

      // Verify compiled dist/content.js IIFE against real Chromium controlled pages:
      // explicit user trigger, multiple accounts, never auto-submits, and nested iframe blocking
      const contentBundle = fs.readFileSync(path.join(EXTENSION_DIST, 'content.js'), 'utf8');

      // Ensure inputs remain empty before explicit user action
      expect(await webPage.locator('#username').inputValue()).toBe('');
      expect(await webPage.locator('#password').inputValue()).toBe('');

      const fillOnControlledPage = async (
        targetPage: Page | ReturnType<Page['mainFrame']>,
        username: string,
        password: string
      ) => {
        return targetPage.evaluate(
          async ({ bundle, u, p }) => {
            let listener: any = null;
            (window as any).__VAULTIFY_CS_LOADED__ = false;
            (window as any).chrome = {
              runtime: {
                id: 'e2e-runtime-id',
                onMessage: {
                  addListener: (fn: any) => {
                    listener = fn;
                  },
                },
              },
            };
            // eslint-disable-next-line no-eval
            (0, eval)(bundle);
            let result: any = null;
            listener(
              { type: 'VAULTIFY_CS_FILL_FORM', username: u, password: p },
              { id: 'e2e-runtime-id' },
              (res: any) => {
                result = res;
              }
            );
            delete (window as any).chrome;
            return result;
          },
          { bundle: contentBundle, u: username, p: password }
        );
      };

      // Multi-account explicit fill #1
      const r1 = await fillOnControlledPage(webPage.mainFrame(), 'alice_primary', 'PrimarySecret#111');
      expect(r1.filled).toBe(true);
      expect(await webPage.locator('#username').inputValue()).toBe('alice_primary');
      expect(await webPage.locator('#password').inputValue()).toBe('PrimarySecret#111');
      expect(await webPage.evaluate(() => (window as any).__submitCount || 0)).toBe(0);

      // Multi-account explicit fill #2
      const r2 = await fillOnControlledPage(webPage.mainFrame(), 'alice_secondary', 'SecondarySecret#222');
      expect(r2.filled).toBe(true);
      expect(await webPage.locator('#username').inputValue()).toBe('alice_secondary');
      expect(await webPage.locator('#password').inputValue()).toBe('SecondarySecret#222');
      expect(await webPage.evaluate(() => (window as any).__submitCount || 0)).toBe(0);

      // Iframe blocking 1: /iframe-only.html top-frame finds no visible login fields, iframe stays empty
      await webPage.goto(`${primaryOrigin}/iframe-only.html`);
      const rIframeOnly = await fillOnControlledPage(
        webPage.mainFrame(),
        'alice_primary',
        'PrimarySecret#111'
      );
      expect(rIframeOnly.filled).toBe(false);
      expect(rIframeOnly.message).toContain('No visible login fields');
      const onlyIframeEl = webPage.frameLocator('#nested-frame');
      expect(await onlyIframeEl.locator('#username').inputValue()).toBe('');
      expect(await onlyIframeEl.locator('#password').inputValue()).toBe('');

      // Iframe blocking 2: calling content.js directly inside nested iframe rejects (window !== window.top)
      const nestedChildFrame = webPage.frames().find((f) => f.url().includes('/login.html'));
      expect(nestedChildFrame).toBeTruthy();
      const rNestedReject = await fillOnControlledPage(
        nestedChildFrame!,
        'alice_primary',
        'PrimarySecret#111'
      );
      expect(rNestedReject.filled).toBe(false);
      expect(rNestedReject.message).toMatch(/iframe/i);

      // Iframe blocking 3: /mixed.html fills top frame cleanly while leaving nested iframe untouched
      await webPage.goto(`${primaryOrigin}/mixed.html`);
      const rMixed = await fillOnControlledPage(webPage.mainFrame(), 'alice_primary', 'PrimarySecret#111');
      expect(rMixed.filled).toBe(true);
      expect(await webPage.locator('#top-username').inputValue()).toBe('alice_primary');
      expect(await webPage.locator('#top-password').inputValue()).toBe('PrimarySecret#111');
      const mixedIframe = webPage.frameLocator('#nested-frame');
      expect(await mixedIframe.locator('#username').inputValue()).toBe('');
      expect(await mixedIframe.locator('#password').inputValue()).toBe('');

      // Logout inside real toolbar popup & verify session storage + backend token revocation
      await webPage.bringToFront();
      popup = await openToolbarPopup(serviceWorker, webPage, extId, debugPort);
      const storedToken = await serviceWorker.evaluate(async () => {
        const res = await chrome.storage.session.get('vaultify_ext_session');
        return res?.vaultify_ext_session?.sessionToken || null;
      });
      expect(storedToken).toBeTruthy();

      await popup.clickButton('^Lock$');
      await popup.waitForText('Vault Locked');
      await popup.clickButton('Log Out & Clear Session');
      await popup.waitForText('Connect Your Vaultify Account');
      popup.close();

      const afterLogoutSession = await serviceWorker.evaluate(async () => {
        const res = await chrome.storage.session.get('vaultify_ext_session');
        return res?.vaultify_ext_session || null;
      });
      expect(afterLogoutSession).toBeNull();

      const revokedRes = await fetch('http://localhost:5000/api/vault', {
        headers: { Authorization: `Bearer ${storedToken}` },
      });
      expect(revokedRes.status).toBe(401);
    } finally {
      await context.close();
      testSite.close();
      fs.rmSync(userDataDir, { recursive: true, force: true });
    }
  });
});

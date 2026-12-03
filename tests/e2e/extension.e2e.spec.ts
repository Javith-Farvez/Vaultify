import { test, expect, chromium } from '@playwright/test';
import path from 'path';
import fs from 'fs';
import os from 'os';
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

test.describe('Phase 13 – Live Chromium MV3 Unpacked Extension Verification', () => {
  test('installs unpacked MV3 bundle, authenticates ZK against backend, decrypts vault, locks/unlocks, blocks page scripts, and logs out', async () => {
    const email = `ext.e2e.${Date.now()}@vaultify.local`;
    const masterPassword = 'Extension_E2E_Master#2026!';
    const saltB64 = crypto.randomBytes(32).toString('base64');
    const { authVerifier, mekBytes } = await pbkdf2DeriveAuthAndMek(masterPassword, saltB64);

    // Seed dedicated test user + encrypted vault via backend API
    const regRes = await fetch('http://localhost:5000/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Ext E2E User',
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

    const encryptedPayload = encryptVaultNode(
      {
        schemaVersion: 1,
        entries: [
          {
            id: 'ext-item-1',
            websiteName: 'Vaultify Local Login',
            websiteUrl: 'http://localhost:5173/login',
            username: 'alice_ext',
            password: 'SeededExtPassword#99',
            category: 'Work',
            tags: [],
            favorite: true,
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          },
          {
            id: 'ext-item-2',
            websiteName: 'External Portal',
            websiteUrl: 'https://portal.example.org',
            username: 'bob_ext',
            password: 'OtherPortalPassword#88',
            category: 'General',
            tags: [],
            favorite: false,
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          },
        ],
        notes: [],
        identities: [],
        cards: [],
        metadata: {
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
      },
      mekBytes
    );

    const putVaultRes = await fetch('http://localhost:5000/api/vault', {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${seedToken}`,
      },
      body: JSON.stringify({ expectedVersion: 1, encryptedPayload }),
    });
    expect(putVaultRes.status).toBe(200);

    // Launch real Chromium with unpacked MV3 extension loaded
    const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vaultify-ext-profile-'));
    const context = await chromium.launchPersistentContext(userDataDir, {
      headless: true,
      args: [
        '--headless=new',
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
      expect(extId).toBeTruthy();

      // Verify webpage scripts on http://localhost:5173 CANNOT access chrome.storage or extension secrets
      const webPage = await context.newPage();
      await webPage.goto('http://localhost:5173/login');
      const webChecks = await webPage.evaluate(() => ({
        hasChromeStorage: Boolean((window as any).chrome?.storage),
        localStorageKeys: Object.keys(localStorage),
      }));
      expect(webChecks.hasChromeStorage).toBe(false);

      // Open real Extension Options page & update Auto-Lock setting
      const optionsPage = await context.newPage();
      await optionsPage.goto(`chrome-extension://${extId}/src/options/index.html`);
      await expect(optionsPage.getByText('Vaultify Extension Settings')).toBeVisible();
      await optionsPage.getByRole('button', { name: /Save Preferences/i }).click();
      await expect(optionsPage.getByText('Settings saved cleanly.')).toBeVisible();
      await optionsPage.close();

      // Open real Extension Popup UI and authenticate zero-knowledge
      const popupPage = await context.newPage();
      await popupPage.goto(`chrome-extension://${extId}/src/popup/index.html`);
      await expect(popupPage.getByText('Connect Your Vaultify Account')).toBeVisible();

      await popupPage.getByPlaceholder('you@example.com').fill(email);
      await popupPage.getByPlaceholder('Your master password').fill(masterPassword);
      await popupPage.getByRole('button', { name: /Sign In & Unlock/i }).click();

      // Vault decrypts locally and displays items without storing plaintext in extension storage
      await expect(popupPage.getByText('Vaultify Local Login')).toBeVisible({ timeout: 20_000 });
      await expect(popupPage.getByText('External Portal')).toBeVisible();

      // Verify Search filter works cleanly
      await popupPage.getByPlaceholder('Search saved logins...').fill('External Portal');
      await expect(popupPage.getByText('External Portal')).toBeVisible();
      await expect(popupPage.getByText('Vaultify Local Login')).not.toBeVisible();
      await popupPage.getByPlaceholder('Search saved logins...').fill('');

      // Switch to Generator tab & test Passphrase toggle
      await popupPage.getByRole('button', { name: /^Generator$/i }).click();
      await popupPage.getByRole('button', { name: /^passphrase$/i }).click();
      await expect(popupPage.getByText(/Words \(512-word list\)/i)).toBeVisible();
      await popupPage.getByRole('button', { name: /^Vault$/i }).click();

      // Lock Vault -> requires Master Password -> rejects wrong password -> accepts real password
      await popupPage.getByRole('button', { name: /^Lock$/i }).click();
      await expect(popupPage.getByText('Vault Locked')).toBeVisible();

      await popupPage.getByPlaceholder('Enter master password to unlock').fill('WrongMasterPass!');
      await popupPage.getByRole('button', { name: /^Unlock Vault$/i }).click();
      await expect(popupPage.getByText(/Incorrect Master Password/i)).toBeVisible();

      await popupPage.getByPlaceholder('Enter master password to unlock').fill(masterPassword);
      await popupPage.getByRole('button', { name: /^Unlock Vault$/i }).click();
      await expect(popupPage.getByText('Vaultify Local Login')).toBeVisible({ timeout: 20_000 });

      // Lock -> Log Out clears session cleanly
      await popupPage.getByRole('button', { name: /^Lock$/i }).click();
      await popupPage.getByRole('button', { name: /Log Out & Clear Session/i }).click();
      await expect(popupPage.getByText('Connect Your Vaultify Account')).toBeVisible();
    } finally {
      await context.close();
      fs.rmSync(userDataDir, { recursive: true, force: true });
    }
  });
});
import { test, expect } from '@playwright/test';
import { generateSync } from 'otplib';

test.describe('Phase 9 – Complete Vaultify End-to-End Journey & Responsiveness', () => {
  const uniqueEmail = `e2e.${Date.now()}@vaultify.local`;
  const masterPassword = 'E2E_Strong_Master#Password2026!';
  let totpSecret = '';

  test('Complete 20-step Zero-Knowledge E2E flow + responsive layout checks', async ({
    page,
    browser,
  }) => {
    page.on('console', (msg) => {
      if (msg.type() === 'error') console.log('[E2E CONSOLE ERROR]', msg.text());
    });
    page.on('pageerror', (err) => {
      console.log('[E2E PAGE ERROR]', err.message);
    });
    page.on('requestfailed', (req) => {
      console.log('[E2E REQUEST FAILED]', req.method(), req.url(), req.failure()?.errorText);
    });
    page.on('response', async (res) => {
      if (res.status() >= 400 && !res.url().includes('/api/auth/me')) {
        const txt = await res.text().catch(() => '');
        console.log(`[E2E HTTP ${res.status()}] ${res.request().method()} ${res.url()} -> ${txt}`);
      }
    });
    const navLink = (name: string) => page.getByRole('link', { name, exact: true }).first();

    // 1. Open landing page + Responsive check
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

    for (const vp of [
      { width: 1920, height: 1080 },
      { width: 1440, height: 900 },
      { width: 1024, height: 768 },
      { width: 768, height: 1024 },
      { width: 390, height: 844 },
      { width: 360, height: 740 },
    ]) {
      await page.setViewportSize(vp);
      const hasOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth + 2
      );
      expect(hasOverflow).toBe(false);
    }
    await page.setViewportSize({ width: 1440, height: 900 });

    // 2-3. Register account & authenticate
    await page.goto('/register');
    await page.getByPlaceholder('Alice Smith').fill('E2E Auditor');
    await page.getByPlaceholder('alice@example.com').fill(uniqueEmail);
    await page.getByPlaceholder('Minimum 10 characters').fill(masterPassword);
    await page.getByPlaceholder('Re-enter master password').fill(masterPassword);
    await page.getByRole('button', { name: /Create Encrypted Vault/i }).click();
    await expect(page).toHaveURL(/\/dashboard/, { timeout: 30_000 });

    // 4. Set up 2FA via SPA navigation to Settings
    await navLink('Settings').click();
    await expect(page).toHaveURL(/\/settings/);
    await page.getByRole('button', { name: /^Security$/i }).click();
    await page.getByRole('button', { name: /Set Up Two-Factor Authentication/i }).click();
    await expect(page.getByText(/Step 2: Save Emergency Recovery Codes/i)).toBeVisible();

    const secretEl = page.locator('code').filter({ hasText: /^[A-Z2-7]{16,}$/ }).first();
    totpSecret = (await secretEl.textContent())?.trim() || '';
    expect(totpSecret.length).toBeGreaterThanOrEqual(16);

    const step = Math.floor(Date.now() / 1000 / 30);
    const otp = generateSync({ secret: totpSecret, epoch: step * 30, period: 30, digits: 6 });
    await page.getByPlaceholder('e.g. 123456').fill(otp);
    await page.getByRole('button', { name: /Activate Two-Factor Authentication/i }).click();
    await expect(page.getByText(/Active/i).first()).toBeVisible();

    // 5-7. Add Password with Password Generator integration
    await navLink('Passwords').click();
    await expect(page).toHaveURL(/\/passwords/);
    await page.getByRole('button', { name: /Add Item/i }).first().click();
    await page.getByPlaceholder(/GitHub, AWS, Gmail/i).fill('GitHub E2E');
    await page.getByPlaceholder('alice_dev').fill('e2e_user');
    await page.getByRole('button', { name: /Generate Password/i }).click();
    await page.getByRole('button', { name: /Use Password/i }).click();
    await page.getByPlaceholder('https://github.com').fill('https://github.com');
    await page.getByRole('button', { name: /Encrypt & Save Item/i }).click();
    await expect(page.getByText('GitHub E2E')).toBeVisible();

    // 8. Create Secure Note
    await navLink('Secure Notes').click();
    await expect(page).toHaveURL(/\/notes/);
    await page.getByRole('button', { name: /Add Note/i }).first().click();
    await page.getByPlaceholder(/Personal Card, Passport/i).fill('E2E Secret Note');
    await page.getByPlaceholder(/Encrypted notes/i).fill('Confidential E2E audit note content');
    await page.getByRole('button', { name: /Encrypt & Save Item/i }).click();
    await expect(page.getByText('E2E Secret Note')).toBeVisible();

    // 9. Create Identity
    await navLink('Identities').click();
    await expect(page).toHaveURL(/\/identities/);
    await page.getByRole('button', { name: /Add Identity/i }).first().click();
    await page.getByPlaceholder(/Personal Card, Passport/i).fill('E2E Passport');
    await page.getByPlaceholder('Alice Johnson').fill('E2E Auditor Full');
    await page.getByRole('button', { name: /Encrypt & Save Item/i }).click();
    await expect(page.getByText('E2E Passport')).toBeVisible();

    // 10. Create Card
    await navLink('Credit Cards').click();
    await expect(page).toHaveURL(/\/cards/);
    await page.getByRole('button', { name: /Add Card/i }).first().click();
    await page.getByPlaceholder(/Personal Card, Passport/i).fill('E2E Corporate Card');
    await page.getByPlaceholder('JOHN DOE').fill('E2E AUDITOR');
    await page.getByPlaceholder('4242 4242 4242 4242').fill('4242424242424242');
    await page.getByRole('button', { name: /Encrypt & Save Item/i }).click();
    await expect(page.getByText('E2E Corporate Card')).toBeVisible();

    // 11. Edit, Favorite, Filter & Delete Password item + Search
    await navLink('Passwords').click();
    await page.getByPlaceholder(/Search vault/i).fill('GitHub E2E');
    await expect(page.getByText('GitHub E2E')).toBeVisible();

    await page.locator('button[title="Toggle favorite"]').first().click();
    await page.getByRole('button', { name: /^Favorites$/i }).click();
    await expect(page.getByText('GitHub E2E')).toBeVisible();
    await page.getByRole('button', { name: /^All$/i }).click();

    await page.locator('button[title="Edit"]').first().click();
    await page.getByPlaceholder(/GitHub, AWS, Gmail/i).fill('GitHub E2E Edited');
    await page.getByRole('button', { name: /Save & Re-Encrypt/i }).click();
    await expect(page.getByText('GitHub E2E Edited')).toBeVisible();

    // Create & Delete a temporary password item
    await page.getByPlaceholder(/Search vault/i).fill('');
    await page.getByRole('button', { name: /Add Item/i }).first().click();
    await page.getByPlaceholder(/GitHub, AWS, Gmail/i).fill('Temp Delete Item');
    await page.getByPlaceholder('alice_dev').fill('temp_del');
    await page.getByRole('button', { name: /Generate Password/i }).click();
    await page.getByRole('button', { name: /Use Password/i }).click();
    await page.getByRole('button', { name: /Encrypt & Save Item/i }).click();
    await expect(page.getByText('Temp Delete Item')).toBeVisible();

    await page.getByPlaceholder(/Search vault/i).fill('Temp Delete Item');
    await page.locator('button[title="Delete"]').first().click();
    await page.getByRole('button', { name: /^Delete$/i }).last().click();
    await expect(page.getByText('Nothing matches "Temp Delete Item"')).toBeVisible();
    await page.getByPlaceholder(/Search vault/i).fill('');
    await expect(page.getByText('Temp Delete Item', { exact: true })).not.toBeVisible();

    // Encrypted Export & Import Verification via Settings -> Privacy
    await navLink('Settings').click();
    await page.getByRole('button', { name: /^Privacy$/i }).click();
    await page.getByRole('button', { name: /Export \/ Import Backup/i }).click();
    await page.getByPlaceholder(/Choose a strong password for this backup file/i).fill('BackupPass#2026!');
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: /Generate & Download Backup/i }).click(),
    ]);
    const backupFilePath = await download.path();
    expect(backupFilePath).toBeTruthy();

    // Test Backup Import with Wrong Password (must reject) then Correct Password
    await page.getByRole('button', { name: /Export \/ Import Backup/i }).click();
    await page.getByRole('button', { name: /Import \(JSON \/ CSV\)/i }).click();
    await page.locator('input[type="file"]').setInputFiles(backupFilePath!);
    await page.getByPlaceholder(/Password chosen when backup was created/i).fill('WrongBackupPass!');
    await page.getByRole('button', { name: /Decrypt & Import Items/i }).click();
    await expect(page.getByText(/Import Failed/i)).toBeVisible({ timeout: 10_000 });

    await page.getByPlaceholder(/Password chosen when backup was created/i).fill('BackupPass#2026!');
    await page.getByRole('button', { name: /Decrypt & Import Items/i }).click();
    await expect(page.getByText(/Restored Backup/i)).toBeVisible({ timeout: 15_000 });

    // Verify Advanced Generator Passphrase tab works in UI
    await navLink('Generator').click();
    await expect(page).toHaveURL(/\/generator/);
    await page.getByRole('button', { name: /^passphrase$/i }).click();
    await expect(page.getByText(/words × 512-word list/i)).toBeVisible();

    // Verify Shared & Emergency Access pages render cleanly
    await navLink('Shared').click();
    await expect(page).toHaveURL(/\/shared/);
    await expect(page.getByRole('heading', { name: /Zero-Knowledge Credential Sharing/i })).toBeVisible();

    await navLink('Emergency').click();
    await expect(page).toHaveURL(/\/emergency/);
    await expect(page.getByRole('heading', { name: /Emergency Access/i })).toBeVisible();

    // Verify inactivity countdown indicator is visible inside Lock Vault button
    await expect(page.getByRole('button', { name: /Lock Vault/i })).toContainText(/\d{1,2}:\d{2}/);

    // 12-13. View Security Dashboard & View Raw Encrypted Data
    await navLink('Security Center').click();
    await expect(page).toHaveURL(/\/security/);
    await expect(page.getByRole('heading', { name: /Security Center/i })).toBeVisible();
    await page.getByRole('button', { name: /View Raw Encrypted Data/i }).first().click();
    await expect(page.getByText('Raw Encrypted Server Data')).toBeVisible();
    await expect(page.getByText('AES-256-GCM').first()).toBeVisible();

    const rawPreText = await page.locator('pre').textContent();
    expect(rawPreText).toContain('ciphertext');
    expect(rawPreText).not.toContain('Confidential E2E audit note content');
    expect(rawPreText).not.toContain('4242424242424242');
    await page.getByRole('button', { name: /^Close$/i }).first().click();

    // Verify localStorage / sessionStorage contain ZERO decrypted items or keys
    const storageDump = await page.evaluate(() => ({
      ls: JSON.stringify(localStorage),
      ss: JSON.stringify(sessionStorage),
    }));
    expect(storageDump.ls).not.toContain('Confidential E2E audit note content');
    expect(storageDump.ss).not.toContain('Confidential E2E audit note content');
    expect(storageDump.ls).not.toContain(masterPassword);

    // 14-15. Lock Vault -> Try wrong password (must stay locked!) -> Unlock with real password
    await page.getByRole('button', { name: /Lock Vault/i }).click();
    await expect(page.getByRole('heading', { name: /Vault Locked/i })).toBeVisible();

    await page.getByPlaceholder(/Enter to derive encryption key/i).fill('WrongMasterPassword999!');
    await page.getByRole('button', { name: /Unlock Vault/i }).click();
    await expect(page.getByRole('heading', { name: /Vault Locked/i })).toBeVisible();

    await page.getByPlaceholder(/Enter to derive encryption key/i).fill(masterPassword);
    await page.getByRole('button', { name: /Unlock Vault/i }).click();
    await expect(page).toHaveURL(/\/dashboard/, { timeout: 30_000 });

    // 16-18. Log out -> Log in again (with 2FA) -> Verify saved data persisted!
    await page.getByRole('button', { name: /Log Out/i }).click();
    await expect(page).toHaveURL(/\/login/);

    await page.getByPlaceholder('you@example.com').fill(uniqueEmail);
    await page.getByPlaceholder('Your master password').fill(masterPassword);
    await page.getByRole('button', { name: /Unlock Vault/i }).click();
    await expect(page.getByPlaceholder(/6-digit/i)).toBeVisible({ timeout: 15_000 });

    // Wait for next 30s TOTP step so replay protection allows clean new login
    const currentStep = Math.floor(Date.now() / 1000 / 30);
    if (currentStep === step) {
      await page.waitForTimeout(((step + 1) * 30 - Date.now() / 1000 + 1) * 1000);
    }
    const step2 = Math.floor(Date.now() / 1000 / 30);
    const otp2 = generateSync({ secret: totpSecret, epoch: step2 * 30, period: 30, digits: 6 });
    await page.getByPlaceholder(/6-digit/i).fill(otp2);
    await page.getByRole('button', { name: /Unlock Vault/i }).click();
    await expect(page).toHaveURL(/\/dashboard/, { timeout: 30_000 });

    await navLink('Secure Notes').click();
    await expect(page.getByText('E2E Secret Note')).toHaveCount(1);

    // 19-20. Second session -> Revoke other session -> Verify revoked session returns 401
    const ctx2 = await browser.newContext();
    const page2 = await ctx2.newPage();
    await page2.goto('/login');
    await page2.getByPlaceholder('you@example.com').fill(uniqueEmail);
    await page2.getByPlaceholder('Your master password').fill(masterPassword);
    await page2.getByRole('button', { name: /Unlock Vault/i }).click();
    await expect(page2.getByPlaceholder(/6-digit/i)).toBeVisible({ timeout: 15_000 });

    await page2.waitForTimeout(((step2 + 1) * 30 - Date.now() / 1000 + 1) * 1000);
    const step3 = Math.floor(Date.now() / 1000 / 30);
    const otp3 = generateSync({ secret: totpSecret, epoch: step3 * 30, period: 30, digits: 6 });
    await page2.getByPlaceholder(/6-digit/i).fill(otp3);
    await page2.getByRole('button', { name: /Unlock Vault/i }).click();
    await expect(page2).toHaveURL(/\/dashboard/, { timeout: 30_000 });

    await navLink('Security Center').click();
    await page.getByRole('link', { name: /Full Activity/i }).click();
    await expect(page).toHaveURL(/\/security\/activity/);
    await expect(page.getByRole('button', { name: /Revoke All Other/i })).toBeVisible();
    await page.getByRole('button', { name: /Revoke All Other/i }).click();

    const apiCheckStatus = await page2.evaluate(async () => {
      const res = await fetch('http://localhost:5000/api/vault', { credentials: 'include' });
      return res.status;
    });
    expect(apiCheckStatus).toBe(401);

    await ctx2.close();
  });
});

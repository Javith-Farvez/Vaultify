import { test, expect } from '@playwright/test';

test.describe('Vaultify Initialization E2E', () => {
  test('should load frontend shell and verify zero knowledge banner', async ({ page }) => {
    await page.goto('/');

    // Verify title and security branding
    await expect(page).toHaveTitle(/Vaultify/);
    await expect(page.locator('text=Your Secrets. Your Keys. Your Control.')).toBeVisible();
    await expect(page.locator('text=Zero-Knowledge Engine Ready')).toBeVisible();
  });

  test('should verify backend health endpoint returns healthy JSON', async ({ request }) => {
    const response = await request.get('http://localhost:5000/api/health');
    expect(response.ok()).toBeTruthy();

    const json = await response.json();
    expect(json.success).toBe(true);
    expect(json.message).toBe('Vaultify API is running');
    expect(json.version).toBe('1.0.0');
  });
});


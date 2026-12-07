import { test, expect } from '@playwright/test';
import { loginAsTestDairy, TEST_DAIRY_MOBILE } from '../helpers/auth';

test.describe('Authentication & Session Flows', () => {
  test('shows inline validation error without browser alert for short mobile number', async ({ page }) => {
    let dialogTriggered = false;
    page.on('dialog', async (d) => {
      dialogTriggered = true;
      await d.dismiss();
    });

    await page.goto('/');
    await page.waitForLoadState('networkidle');
    await page.getByRole('button', { name: /sign in|login|get started/i }).first().click();

    const modal = page.getByRole('dialog');
    await expect(modal).toBeVisible();

    await modal.locator('input[type="tel"]').fill('12345');
    await modal.locator('input[type="password"]').fill('TestPassword123!');
    await modal.getByRole('button', { name: /^log in$/i }).click();

    await expect(modal.getByRole('alert')).toContainText(/valid 10-digit mobile/i);
    expect(dialogTriggered).toBe(false);

    // Escape closes dialog
    await page.keyboard.press('Escape');
    await expect(modal).toBeHidden();
  });

  test('shows server error on invalid credentials, logs in cleanly, persists session on reload, and logs out', async ({ page }) => {
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    await page.getByRole('button', { name: /sign in|login|get started/i }).first().click();

    const modal = page.getByRole('dialog');
    await modal.locator('input[type="tel"]').fill(TEST_DAIRY_MOBILE);
    await modal.locator('input[type="password"]').fill('WrongPassword999!');
    await modal.getByRole('button', { name: /^log in$/i }).click();

    await expect(modal.getByRole('alert')).toBeVisible({ timeout: 10000 });

    // Valid login
    await loginAsTestDairy(page);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

    // Session persists across page reload via HttpOnly cookie
    await page.reload();
    await expect(page.locator('aside nav button').first()).toBeVisible({ timeout: 15000 });

    // Logout redirects back to landing
    await page.getByRole('button', { name: /log out/i }).first().click();
    await expect(page.getByRole('button', { name: /sign in|login|get started/i }).first()).toBeVisible({ timeout: 10000 });
  });
});


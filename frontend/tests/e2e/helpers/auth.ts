import { expect, type Page } from '@playwright/test';

export const TEST_DAIRY_MOBILE = '8767537562';
export const TEST_DAIRY_PASSWORD = 'TestPassword123!';

export async function loginAsTestDairy(page: Page): Promise<void> {
  await page.goto('/');
  // Wait for initial session check to finish
  await page.waitForLoadState('networkidle');

  // If already on dashboard, return
  const logoutBtn = page.getByRole('button', { name: /log out/i }).first();
  if (await logoutBtn.isVisible().catch(() => false)) {
    return;
  }

  // Open login modal from LandingPage
  const mobileInput = page.locator('input[placeholder*="9876543210"], input[type="tel"]').first();
  const loginTrigger = page.getByRole('button', { name: /sign in|login|get started/i }).first();
  await expect(loginTrigger).toBeVisible({ timeout: 10000 });
  await loginTrigger.click();
  if (!(await mobileInput.isVisible().catch(() => false))) {
    await page.waitForTimeout(300);
    await loginTrigger.click();
  }
  await expect(mobileInput).toBeVisible({ timeout: 10000 });
  await mobileInput.fill(TEST_DAIRY_MOBILE);

  const passwordInput = page.locator('input[type="password"]').first();
  await passwordInput.fill(TEST_DAIRY_PASSWORD);

  const submitBtn = page.getByRole('button', { name: /^log in$/i }).first();
  await submitBtn.click();

  // Wait for Dashboard sidebar to mount
  await expect(page.locator('aside nav button').first()).toBeVisible({ timeout: 15000 });
}


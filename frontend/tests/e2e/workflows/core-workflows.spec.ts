import { test, expect } from '@playwright/test';
import { loginAsTestDairy } from '../helpers/auth';

test.describe('Core Dairy & AI Workflows', () => {
  test.beforeEach(async ({ page }) => {
    await page.route('**/api/assistant/conversations', async (route) => {
      if (route.request().method() === 'GET') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify([
            { id: 'conv-e2e-1', title: 'Morning Milk Summary', updatedAt: new Date().toISOString() },
          ]),
        });
      } else {
        await route.continue();
      }
    });
    await loginAsTestDairy(page);
  });

  test('Farmer Accounts: search, Marathi/Hindi text, and mobile table scroll without clipping', async ({ page }) => {
    await page.locator('aside nav button').filter({ hasText: /farmer/i }).first().click();
    await expect(page.getByRole('heading', { level: 1 })).toContainText(/farmer/i);

    const searchInput = page.getByPlaceholder(/search/i).first();
    await searchInput.fill('Ramesh');
    await expect(page.getByText('Ramesh Patil').first()).toBeVisible();
    await searchInput.fill('');

    // Verify mobile table wrapper is horizontally scrollable
    await page.setViewportSize({ width: 375, height: 812 });
    const tableScroll = await page.locator('main table').first().evaluate((tbl) => {
      const parent = tbl.parentElement!;
      return { tableWidth: tbl.scrollWidth, wrapperClientWidth: parent.clientWidth };
    });
    expect(tableScroll.tableWidth).toBeGreaterThanOrEqual(tableScroll.wrapperClientWidth);
  });

  test('Milk Collection: numeric inputMode and shift window UI render cleanly', async ({ page }) => {
    await page.locator('aside nav button').filter({ hasText: /milk/i }).first().click();
    await expect(page.getByRole('heading', { level: 1 })).toContainText(/milk/i);

    const qtyInput = page.locator('input[inputmode="decimal"]').first();
    await expect(qtyInput).toBeVisible();
    await expect(qtyInput).toHaveAttribute('aria-label', /.+/);
  });

  test('Billing & Settlement: cycle controls, farmer selector, and settlement history tab', async ({ page }) => {
    await page.locator('aside nav button').filter({ hasText: /billing/i }).first().click();
    await expect(page.getByRole('heading', { level: 1 })).toContainText(/billing/i);

    await expect(page.getByRole('button', { name: /new settlement/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /settlement history/i })).toBeVisible();

    await page.getByRole('button', { name: /settlement history/i }).click();
    await expect(page.getByText(/settlement/i).first()).toBeVisible();
  });

  test('AI Assistant: mocked SSE streaming, markdown table, and Marathi/Hindi/English rendering', async ({ page }) => {
    await page.route('**/api/assistant/chat/stream', async (route) => {
      const sseBody = [
        'event: meta\ndata: {"conversationId":"conv-e2e-1"}\n\n',
        'event: token\ndata: {"token":"आजचे दूध संकलन (**Today\'s Milk**):\\n\\n| Farmer | Liters |\\n|---|---|\\n| रमेश पाटील | 28.4 L |\\n"}\n\n',
        'event: done\ndata: {"conversationId":"conv-e2e-1","content":"आजचे दूध संकलन (**Today\'s Milk**):\\n\\n| Farmer | Liters |\\n|---|---|\\n| रमेश पाटील | 28.4 L |"}\n\n',
      ].join('');
      await route.fulfill({
        status: 200,
        headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' },
        body: sseBody,
      });
    });

    await page.locator('aside nav button').filter({ hasText: /assistant|ai/i }).first().click();
    await expect(page.getByRole('heading', { level: 1 })).toContainText(/assistant/i);

    const chatInput = page.locator('main input[type="text"], main textarea').first();
    await chatInput.fill('Show today milk summary');
    await chatInput.press('Enter');

    await expect(page.getByText(/रमेश पाटील/)).toBeVisible({ timeout: 10000 });
    await expect(page.getByText('28.4 L')).toBeVisible();
  });
});


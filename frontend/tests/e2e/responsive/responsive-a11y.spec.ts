import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import fs from 'node:fs';
import path from 'node:path';
import { loginAsTestDairy } from '../helpers/auth';

const AFTER_DIR = path.resolve(import.meta.dirname, '../../../../docs/frontend-audit/screenshots/after');
const AFTER_METRICS = path.resolve(import.meta.dirname, '../../../../docs/frontend-audit/after-metrics.json');

const VIEWPORTS = [
  { name: 'small-mobile', width: 320, height: 568 },
  { name: 'android-mobile', width: 360, height: 800 },
  { name: 'standard-mobile', width: 375, height: 812 },
  { name: 'modern-mobile', width: 390, height: 844 },
  { name: 'large-mobile', width: 414, height: 896 },
  { name: 'small-tablet', width: 768, height: 1024 },
  { name: 'tablet-landscape', width: 1024, height: 768 },
  { name: 'small-laptop', width: 1280, height: 720 },
  { name: 'standard-laptop', width: 1366, height: 768 },
  { name: 'desktop', width: 1440, height: 900 },
  { name: 'full-hd', width: 1920, height: 1080 },
];

const TABS = [
  { id: 'overview', labelPattern: /overview/i },
  { id: 'milk', labelPattern: /milk/i },
  { id: 'rates', labelPattern: /rate/i },
  { id: 'farmers', labelPattern: /farmer/i },
  { id: 'feed', labelPattern: /feed/i },
  { id: 'advances', labelPattern: /advance/i },
  { id: 'billing', labelPattern: /billing/i },
  { id: 'assistant', labelPattern: /assistant|ai/i },
  { id: 'settings', labelPattern: /setting/i },
];

test.describe('Post-Fix Responsive, Accessibility & After-Screenshot Verification', () => {
  test('captures after screenshots and verifies landmarks, headings, and zero page horizontal overflow', async ({ page }) => {
    test.setTimeout(180000);
    fs.mkdirSync(AFTER_DIR, { recursive: true });

    await page.route('**/api/assistant/conversations', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([{ id: 'conv-audit-1', title: 'Today Milk & Feed Summary', updatedAt: new Date().toISOString() }]),
      });
    });

    await page.setViewportSize({ width: 1440, height: 900 });
    await loginAsTestDairy(page);

    const results: Record<string, any> = {};

    for (const tab of TABS) {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.locator('aside nav button').filter({ hasText: tab.labelPattern }).first().click();
      await page.waitForTimeout(500);

      await page.screenshot({ path: path.join(AFTER_DIR, `${tab.id}-desktop.png`), fullPage: false });

      const axeRes = await new AxeBuilder({ page }).analyze();
      const violationIds = axeRes.violations.map((v) => v.id);

      // Verify landmark-one-main and page-has-heading-one are resolved
      expect(violationIds).not.toContain('landmark-one-main');
      expect(violationIds).not.toContain('page-has-heading-one');

      const overflowViewports: string[] = [];
      for (const vp of VIEWPORTS) {
        await page.setViewportSize({ width: vp.width, height: vp.height });
        await page.waitForTimeout(80);
        const overflow = await page.evaluate(() => ({
          scrollWidth: document.documentElement.scrollWidth,
          innerWidth: window.innerWidth,
        }));
        if (overflow.scrollWidth > overflow.innerWidth + 1) {
          overflowViewports.push(`${vp.name}(${overflow.scrollWidth}>${overflow.innerWidth})`);
        }
      }
      expect(overflowViewports).toEqual([]);

      await page.setViewportSize({ width: 768, height: 1024 });
      await page.waitForTimeout(150);
      await page.screenshot({ path: path.join(AFTER_DIR, `${tab.id}-tablet.png`), fullPage: false });

      await page.setViewportSize({ width: 375, height: 812 });
      await page.waitForTimeout(150);
      await page.screenshot({ path: path.join(AFTER_DIR, `${tab.id}-mobile.png`), fullPage: false });

      results[tab.id] = {
        axeViolations: axeRes.violations.map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.length })),
        overflowViewports,
      };
    }

    fs.writeFileSync(AFTER_METRICS, JSON.stringify({ capturedAt: new Date().toISOString(), results }, null, 2));
  });
});


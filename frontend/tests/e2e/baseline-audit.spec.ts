import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import fs from 'node:fs';
import path from 'node:path';
import { loginAsTestDairy } from './helpers/auth';

const SCREENSHOT_DIR = path.resolve('..', 'docs', 'frontend-audit', 'screenshots', 'before');
const METRICS_FILE = path.resolve('..', 'docs', 'frontend-audit', 'baseline-metrics.json');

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

test.describe('Baseline Frontend UI/UX, Responsive, Accessibility & Performance Audit', () => {
  test('capture baseline screenshots, a11y, responsive overflow, and perf metrics', async ({ page }) => {
    test.setTimeout(180000);
    fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });

    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    const failedRequests: Array<{ url: string; status: number }> = [];

    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('response', (res) => {
      if (res.status() >= 400 && !res.url().includes('/auth/session')) {
        failedRequests.push({ url: res.url(), status: res.status() });
      }
    });

    // Mock AI assistant endpoints so audit doesn't call billable external LLMs
    await page.route('**/api/assistant/conversations', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([
          {
            id: 'conv-audit-1',
            title: 'Today Milk & Feed Summary',
            updatedAt: new Date().toISOString(),
          },
        ]),
      });
    });

    // 1. Landing Page at Desktop, Tablet, Mobile
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    const perfTiming = await page.evaluate(() => {
      const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
      const fcp = performance.getEntriesByName('first-contentful-paint')[0];
      return {
        domContentLoadedMs: nav ? Math.round(nav.domContentLoadedEventEnd) : null,
        loadMs: nav ? Math.round(nav.loadEventEnd) : null,
        fcpMs: fcp ? Math.round(fcp.startTime) : null,
      };
    });
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'landing-desktop.png'), fullPage: false });

    const landingAxe = await new AxeBuilder({ page }).analyze();

    await page.setViewportSize({ width: 768, height: 1024 });
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'landing-tablet.png'), fullPage: false });

    await page.setViewportSize({ width: 375, height: 812 });
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'landing-mobile.png'), fullPage: false });

    // 2. Login as Test Dairy
    await page.setViewportSize({ width: 1440, height: 900 });
    await loginAsTestDairy(page);
    await page.waitForTimeout(800);

    const tabMetrics: Record<string, any> = {};

    for (const tab of TABS) {
      await page.setViewportSize({ width: 1440, height: 900 });
      const navBtn = page.locator('aside nav button').filter({ hasText: tab.labelPattern }).first();
      await navBtn.click();
      await page.waitForTimeout(600);

      await page.screenshot({ path: path.join(SCREENSHOT_DIR, `${tab.id}-desktop.png`), fullPage: false });
      const axeRes = await new AxeBuilder({ page }).analyze();

      // Check all 11 viewports for horizontal overflow on key tabs or mobile/tablet/desktop
      const overflowByViewport: Array<{ name: string; width: number; scrollWidth: number; innerWidth: number }> = [];
      for (const vp of VIEWPORTS) {
        await page.setViewportSize({ width: vp.width, height: vp.height });
        await page.waitForTimeout(100);
        const overflow = await page.evaluate(() => ({
          scrollWidth: document.documentElement.scrollWidth,
          innerWidth: window.innerWidth,
        }));
        if (overflow.scrollWidth > overflow.innerWidth + 1) {
          overflowByViewport.push({ name: vp.name, width: vp.width, ...overflow });
        }
      }

      // Capture Tablet (768x1024) and Mobile (375x812) screenshots
      await page.setViewportSize({ width: 768, height: 1024 });
      await page.waitForTimeout(200);
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, `${tab.id}-tablet.png`), fullPage: false });

      await page.setViewportSize({ width: 375, height: 812 });
      await page.waitForTimeout(200);
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, `${tab.id}-mobile.png`), fullPage: false });

      // Check mobile small touch targets (< 44px height)
      const smallTargets = await page.evaluate(() => {
        const els = Array.from(document.querySelectorAll('button, input, select'));
        return els
          .filter((el) => {
            const rect = el.getBoundingClientRect();
            return rect.width > 0 && rect.height > 0 && rect.height < 40;
          })
          .map((el) => ({
            tag: el.tagName,
            text: (el.textContent || (el as HTMLInputElement).placeholder || '').trim().slice(0, 40),
            height: Math.round(el.getBoundingClientRect().height),
          }))
          .slice(0, 15);
      });

      tabMetrics[tab.id] = {
        axeViolations: axeRes.violations.map((v) => ({
          id: v.id,
          impact: v.impact,
          description: v.description,
          nodes: v.nodes.length,
        })),
        overflowViewports: overflowByViewport,
        smallTouchTargetsSample: smallTargets,
      };
    }

    const report = {
      capturedAt: new Date().toISOString(),
      perfTiming,
      landingAxeViolations: landingAxe.violations.map((v) => ({
        id: v.id,
        impact: v.impact,
        description: v.description,
        nodes: v.nodes.length,
      })),
      consoleErrors,
      pageErrors,
      failedRequests,
      tabMetrics,
    };

    fs.writeFileSync(METRICS_FILE, JSON.stringify(report, null, 2));
    expect(pageErrors).toEqual([]);
  });
});


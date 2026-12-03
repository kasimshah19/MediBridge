import { test, expect } from '@playwright/test';
import { ADMIN_EMAIL, ADMIN_PASSWORD, loginInBrowser } from '../helpers/e2eHelper.js';

test.describe('E2E: Responsive 360px Mobile Viewport Checks', () => {
  test.use({ viewport: { width: 360, height: 780 } });

  test('public landing and verify pages have no horizontal overflow at 360px', async ({ page }) => {
    for (const route of ['/', '/about', '/for-ngos', '/verify', '/login', '/register']) {
      await page.goto(route);
      await expect(page.locator('h1').first()).toBeVisible();
      const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
      expect(scrollWidth, `Horizontal overflow detected on ${route}`).toBeLessThanOrEqual(362);
    }
  });

  test('admin analytics, users, reports, and audit pages fit cleanly at 360px', async ({ page }) => {
    await loginInBrowser(page, ADMIN_EMAIL, ADMIN_PASSWORD);
    await page.waitForURL(/.*admin/);

    for (const route of ['/admin/analytics', '/admin/reports', '/admin/users', '/admin/audit', '/notifications']) {
      await page.goto(route);
      await page.waitForSelector('h1');
      await page.waitForTimeout(400);
      const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
      expect(scrollWidth, `Horizontal overflow detected on ${route}`).toBeLessThanOrEqual(365);
    }
  });
});

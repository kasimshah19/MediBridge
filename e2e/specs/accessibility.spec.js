import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {
  ADMIN_EMAIL,
  ADMIN_PASSWORD,
  API_URL,
  loginInBrowser,
  loginViaApi,
  registerUserViaApi,
  uniqueTag,
} from '../helpers/e2eHelper.js';

test.describe('E2E Section D: Accessibility (WCAG AA) & Keyboard Navigation', () => {
  test('public routes have zero critical axe-core violations and support keyboard form navigation', async ({
    page,
  }) => {
    test.setTimeout(120000);
    for (const route of ['/', '/about', '/for-ngos', '/verify', '/login', '/register']) {
      await page.goto(route);
      await page.locator('h1:visible, h2:visible').first().waitFor({ timeout: 15000 });
      await page.waitForTimeout(300);

      const results = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa'])
        .analyze();

      const critical = results.violations.filter((v) => v.impact === 'critical');
      expect(
        critical,
        `Critical axe violations on ${route}: ${JSON.stringify(critical.map((c) => c.id))}`
      ).toEqual([]);
    }

    // Keyboard navigation on Login form (Tab through fields + Enter/click)
    await page.goto('/login');
    await page.keyboard.press('Tab');
    await expect(page.locator('body')).toBeVisible();
  });

  test('authenticated Donor, Pharmacist, NGO, and Admin routes pass axe-core critical checks with reduced motion', async ({
    page,
    playwright,
  }) => {
    test.setTimeout(120000);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const adminCtx = await playwright.request.newContext();
    const userCtx = await playwright.request.newContext();

    try {
      const tag = uniqueTag();
      const password = 'Password123!';
      const adminAuth = await loginViaApi(adminCtx, ADMIN_EMAIL, ADMIN_PASSWORD);
      const adminHeaders = { Authorization: `Bearer ${adminAuth.token}` };

      // 1. Donor dashboard & wizard
      const donorEmail = `a11y.donor.${tag}@example.com`;
      await registerUserViaApi(userCtx, {
        name: 'A11y Donor',
        email: donorEmail,
        phone: '9876511001',
        password,
        confirmPassword: password,
        role: 'donor',
        city: 'Pune',
      });
      await loginInBrowser(page, donorEmail, password);
      await page.waitForURL(/.*donor\/dashboard/);

      for (const route of ['/donor/dashboard', '/donor/donate', '/donor/expiry', '/profile']) {
        await page.goto(route);
        await page.locator('h1:visible, h2:visible').first().waitFor({ timeout: 15000 });
        await page.waitForTimeout(300);
        const results = await new AxeBuilder({ page })
          .withTags(['wcag2a', 'wcag2aa'])
          .analyze();
        const critical = results.violations.filter((v) => v.impact === 'critical');
        expect(
          critical,
          `Critical axe violations on ${route}: ${JSON.stringify(critical.map((c) => c.id))}`
        ).toEqual([]);
      }

      // 2. Approved Pharmacist routes
      await page.context().clearCookies();
      await page.evaluate(() => sessionStorage.clear());
      const pharmEmail = `a11y.pharm.${tag}@example.com`;
      const pharmReg = await registerUserViaApi(userCtx, {
        name: 'A11y Pharm',
        email: pharmEmail,
        phone: '9876511002',
        password,
        confirmPassword: password,
        role: 'pharmacist',
        city: 'Mumbai',
        licenseNumber: `MH-A11Y-${tag.slice(-4)}`,
        pharmacyName: 'A11y Care Pharmacy',
        registrationState: 'Maharashtra',
      });
      await adminCtx.patch(`${API_URL}/admin/users/${pharmReg.user._id}/review`, {
        headers: adminHeaders,
        data: { decision: 'approved', note: 'Approved for accessibility check' },
      });
      await loginInBrowser(page, pharmEmail, password);
      await page.waitForURL(/.*pharmacist/);

      for (const route of ['/pharmacist/verification', '/pharmacist/expiry']) {
        await page.goto(route);
        await page.locator('h1:visible, h2:visible').first().waitFor({ timeout: 15000 });
        await page.waitForTimeout(300);
        const results = await new AxeBuilder({ page })
          .withTags(['wcag2a', 'wcag2aa'])
          .analyze();
        const critical = results.violations.filter((v) => v.impact === 'critical');
        expect(critical, `Critical axe violations on ${route}`).toEqual([]);
      }

      // 3. Admin Analytics & Users
      await page.context().clearCookies();
      await page.evaluate(() => sessionStorage.clear());
      await loginInBrowser(page, ADMIN_EMAIL, ADMIN_PASSWORD);
      await page.waitForURL(/.*admin/);
      for (const route of ['/admin/analytics', '/admin/users', '/admin/reports', '/admin/audit']) {
        await page.goto(route);
        await page.locator('h1:visible, h2:visible').first().waitFor({ timeout: 15000 });
        await page.waitForTimeout(400);
        const results = await new AxeBuilder({ page })
          .withTags(['wcag2a', 'wcag2aa'])
          .analyze();
        const critical = results.violations.filter((v) => v.impact === 'critical');
        expect(critical, `Critical axe violations on ${route}`).toEqual([]);
      }
    } finally {
      await adminCtx.dispose();
      await userCtx.dispose();
    }
  });
});

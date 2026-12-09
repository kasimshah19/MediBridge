import { test, expect } from '@playwright/test';
import { registerUserViaApi, uniqueTag } from '../helpers/e2eHelper.js';

test.describe('Remember Me 30-Day Persistence & Session Cookie E2E', () => {
  test('rememberMe=true persists mb_token (~30 days) across full browser restart and logout removes cookie (desktop & 360px)', async ({
    browser,
    playwright,
  }) => {
    test.setTimeout(120000);
    const reqCtx = await playwright.request.newContext();
    try {
      const tag = uniqueTag();
      const email = `e2e.rem30.${tag}@example.com`;
      const password = 'Password123!';
      await registerUserViaApi(reqCtx, {
        name: 'Persistent Donor',
        email,
        phone: '9876500701',
        password,
        confirmPassword: password,
        role: 'donor',
        city: 'Mumbai',
        state: 'Maharashtra',
      });

      // 1. Login with Remember me checked at 360px mobile to verify layout + persistence
      const ctx1 = await browser.newContext({ viewport: { width: 360, height: 800 } });
      const page1 = await ctx1.newPage();

      let loginRequestBody = null;
      page1.on('request', (req) => {
        if (req.url().includes('/api/auth/login') && req.method() === 'POST') {
          loginRequestBody = req.postDataJSON();
        }
      });

      await page1.goto('/login');
      const overflow = await page1.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth
      );
      expect(overflow).toBeLessThanOrEqual(1);

      await expect(
        page1.getByText(/Keep me signed in on this device for 30 days\. Don't use on shared computers\./i)
      ).toBeVisible({ timeout: 15000 });

      await page1.locator('input[type="email"]').fill(email);
      await page1.locator('input[type="password"]').fill(password);
      const rememberCb = page1.getByRole('checkbox', { name: /Remember me for 30 days/i });
      await rememberCb.check();
      await page1.getByRole('button', { name: /Sign in/i }).click();
      await page1.waitForURL(/\/donor\/dashboard/, { timeout: 15000 });

      expect(loginRequestBody?.rememberMe).toBe(true);

      const cookies = await ctx1.cookies();
      const mbCookie = cookies.find((c) => c.name === 'mb_token');
      expect(mbCookie).toBeDefined();
      expect(mbCookie.httpOnly).toBe(true);
      const daysAhead = (mbCookie.expires * 1000 - Date.now()) / (24 * 60 * 60 * 1000);
      expect(daysAhead).toBeGreaterThanOrEqual(29);
      expect(daysAhead).toBeLessThanOrEqual(31);

      // Save persistent storageState (cookies + localStorage; sessionStorage is NOT carried across browser restart)
      const storageState = await ctx1.storageState();
      await ctx1.close();

      // 2. Reopen a brand new BrowserContext with saved cookies (simulating browser restart)
      const ctx2 = await browser.newContext({
        viewport: { width: 1280, height: 800 },
        storageState,
      });
      const page2 = await ctx2.newPage();
      await page2.goto('/donor/dashboard');
      await page2.waitForURL(/\/donor\/dashboard/, { timeout: 15000 });
      await expect(page2.getByText(/Persistent Donor/i).first()).toBeVisible({ timeout: 15000 });

      // 3. Logout removes the mb_token cookie
      const logoutBtn = page2.getByRole('button', { name: /Sign Out|Logout/i }).first();
      await logoutBtn.click();
      await page2.waitForURL(/\/login/, { timeout: 15000 });

      const afterLogoutCookies = await ctx2.cookies();
      const clearedCookie = afterLogoutCookies.find((c) => c.name === 'mb_token');
      expect(clearedCookie).toBeUndefined();
      await ctx2.close();
    } finally {
      await reqCtx.dispose();
    }
  });

  test('rememberMe=false issues a browser session cookie (expires === -1)', async ({ browser, playwright }) => {
    test.setTimeout(90000);
    const reqCtx = await playwright.request.newContext();
    try {
      const tag = uniqueTag();
      const email = `e2e.remsess.${tag}@example.com`;
      const password = 'Password123!';
      await registerUserViaApi(reqCtx, {
        name: 'Session Donor',
        email,
        phone: '9876500702',
        password,
        confirmPassword: password,
        role: 'donor',
        city: 'Mumbai',
        state: 'Maharashtra',
      });

      const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
      const page = await ctx.newPage();

      let loginRequestBody = null;
      page.on('request', (req) => {
        if (req.url().includes('/api/auth/login') && req.method() === 'POST') {
          loginRequestBody = req.postDataJSON();
        }
      });

      await page.goto('/login');
      await expect(page.getByRole('checkbox', { name: /Remember me/i })).not.toBeChecked();
      await page.locator('input[type="email"]').fill(email);
      await page.locator('input[type="password"]').fill(password);
      await page.getByRole('button', { name: /Sign in/i }).click();
      await page.waitForURL(/\/donor\/dashboard/, { timeout: 15000 });

      expect(loginRequestBody?.rememberMe).toBe(false);

      const cookies = await ctx.cookies();
      const mbCookie = cookies.find((c) => c.name === 'mb_token');
      expect(mbCookie).toBeDefined();
      expect(mbCookie.expires).toBe(-1);
      await ctx.close();
    } finally {
      await reqCtx.dispose();
    }
  });
});

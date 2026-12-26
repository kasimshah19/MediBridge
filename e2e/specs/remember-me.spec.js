import { test, expect } from '@playwright/test';
import { API_URL, registerUserViaApi, uniqueTag } from '../helpers/e2eHelper.js';

test.describe('Remember Me 30-Day Persistence, Session Cookie & Logout E2E', () => {
  test('rememberMe=true persists across browser restart, sidebar Sign out clears cookie/blocks /api/auth/me/reload/Back (desktop & 360px), and navbar Sign out works too', async ({
    browser,
    playwright,
  }) => {
    test.setTimeout(150000);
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

      // 1. Login at 360px with Remember me checked -> verify mb_token ~30d expiry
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
      await page1.getByRole('checkbox', { name: /Remember me for 30 days/i }).check();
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

      const storageState = await ctx1.storageState();
      await ctx1.close();

      // 2. Reopen brand new context (simulating browser restart) -> still signed in at 360px -> Sign out via Sidebar drawer
      const ctx2 = await browser.newContext({
        viewport: { width: 360, height: 800 },
        storageState,
      });
      const page2 = await ctx2.newPage();
      await page2.goto('/donor/dashboard');
      await page2.waitForURL(/\/donor\/dashboard/, { timeout: 15000 });
      await expect(page2.getByText(/Persistent Donor/i).first()).toBeVisible({ timeout: 15000 });

      // Navigate into donations first so history has an entry to test Back button after logout
      await page2.goto('/donor/donations');
      await page2.waitForURL(/\/donor\/donations/, { timeout: 15000 });

      // Open 360px mobile sidebar drawer and click Sign out
      await page2.getByRole('button', { name: /Open menu/i }).click();
      await page2.locator('aside').getByRole('button', { name: /Sign out/i }).click();
      await expect(page2).toHaveURL(/\/login/, { timeout: 15000 });

      const afterSidebarLogoutCookies = await ctx2.cookies();
      expect(afterSidebarLogoutCookies.find((c) => c.name === 'mb_token')).toBeUndefined();

      // Replay old cookie directly against /api/auth/me -> must return 401 (JTI revoked!)
      const replayRes = await reqCtx.get(`${API_URL}/auth/me`, {
        headers: { Cookie: `mb_token=${mbCookie.value}` },
      });
      expect(replayRes.status()).toBe(401);

      // Reload stays on /login; browser Back does not reveal dashboard data
      await expect(page2.getByRole('heading', { name: /Sign in/i })).toBeVisible({ timeout: 10000 });
      await page2.reload({ waitUntil: 'domcontentloaded' });
      await expect(page2).toHaveURL(/\/login/);
      await page2.goBack().catch(() => {});
      await page2.waitForTimeout(300);
      await expect(page2).toHaveURL(/\/login/);
      await ctx2.close();

      // 3. Desktop: login with Remember me -> open Navbar Account menu -> click Sign out
      const ctx3 = await browser.newContext({ viewport: { width: 1280, height: 800 } });
      const page3 = await ctx3.newPage();
      await page3.goto('/login');
      await page3.locator('input[type="email"]').fill(email);
      await page3.locator('input[type="password"]').fill(password);
      await page3.getByRole('checkbox', { name: /Remember me for 30 days/i }).check();
      await page3.getByRole('button', { name: /Sign in/i }).click();
      await page3.waitForURL(/\/donor\/dashboard/, { timeout: 15000 });

      await page3.getByRole('button', { name: /Account menu/i }).click();
      await page3.getByRole('button', { name: /Sign out/i }).first().click();
      await expect(page3).toHaveURL(/\/login/, { timeout: 15000 });
      expect((await ctx3.cookies()).find((c) => c.name === 'mb_token')).toBeUndefined();
      await ctx3.close();
    } finally {
      await reqCtx.dispose();
    }
  });

  test('two open tabs: logging out in tab 1 automatically logs out tab 2 and redirects to /login', async ({
    browser,
    playwright,
  }) => {
    test.setTimeout(120000);
    const reqCtx = await playwright.request.newContext();
    try {
      const tag = uniqueTag();
      const email = `e2e.tabs.${tag}@example.com`;
      const password = 'Password123!';
      await registerUserViaApi(reqCtx, {
        name: 'TwoTab Donor',
        email,
        phone: '9876500703',
        password,
        confirmPassword: password,
        role: 'donor',
        city: 'Mumbai',
        state: 'Maharashtra',
      });

      const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
      const tab1 = await ctx.newPage();
      const tab2 = await ctx.newPage();

      await tab1.goto('/login');
      await tab1.locator('input[type="email"]').fill(email);
      await tab1.locator('input[type="password"]').fill(password);
      await tab1.getByRole('checkbox', { name: /Remember me for 30 days/i }).check();
      await tab1.getByRole('button', { name: /Sign in/i }).click();
      await tab1.waitForURL(/\/donor\/dashboard/, { timeout: 15000 });

      await tab2.goto('/donor/dashboard');
      await tab2.waitForURL(/\/donor\/dashboard/, { timeout: 15000 });

      // Logout in tab1 -> tab2 also redirects to /login within a few seconds
      await tab1.locator('aside').getByRole('button', { name: /Sign out/i }).click();
      await expect(tab1).toHaveURL(/\/login/, { timeout: 15000 });
      await expect(tab2).toHaveURL(/\/login/, { timeout: 10000 });
      expect((await ctx.cookies()).find((c) => c.name === 'mb_token')).toBeUndefined();
      await ctx.close();
    } finally {
      await reqCtx.dispose();
    }
  });

  test('rememberMe=false issues a browser session cookie (expires === -1) and Sign out clears it', async ({
    browser,
    playwright,
  }) => {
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

      await page.locator('aside').getByRole('button', { name: /Sign out/i }).click();
      await expect(page).toHaveURL(/\/login/, { timeout: 15000 });
      expect((await ctx.cookies()).find((c) => c.name === 'mb_token')).toBeUndefined();
      await ctx.close();
    } finally {
      await reqCtx.dispose();
    }
  });
});

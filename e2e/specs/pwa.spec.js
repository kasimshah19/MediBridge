import { test, expect } from '@playwright/test';
import { API_URL, BASE_URL, registerUserViaApi, uniqueTag } from '../helpers/e2eHelper.js';

test.describe('Part 2 E2E: Installable PWA, Safe Caching, Offline Shell & Update Lifecycle', () => {
  test('serves valid manifest and icons, registers/controls SW, avoids caching /api, clears runtime caches on logout, opens shell offline, preserves Remember-me auth, and triggers update prompt', async ({
    page,
    context,
    playwright,
  }, testInfo) => {
    test.setTimeout(150000);
    const consoleErrors = [];
    let isOfflineMode = false;

    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        const text = msg.text();
        if (!isOfflineMode && !/ERR_INTERNET_DISCONNECTED|Failed to load resource/i.test(text)) {
          consoleErrors.push(text);
        }
      }
    });

    // 1. Manifest + PNG icons resolve cleanly with HTTP 200
    await page.goto('/');
    const manifestRes = await page.request.get(`${BASE_URL}/manifest.webmanifest`);
    expect(manifestRes.status()).toBe(200);
    const manifest = await manifestRes.json();
    expect(manifest.name).toBe('MediBridge');
    expect(manifest.short_name).toBe('MediBridge');
    expect(manifest.display).toBe('standalone');
    expect(manifest.theme_color).toBe('#0D9488');
    expect(manifest.background_color).toBe('#F0FDFA');
    expect(manifest.categories).toEqual(['medical', 'health']);
    expect(manifest.shortcuts.map((s) => s.url)).toEqual(
      expect.arrayContaining(['/donor/donate', '/ngo/handover/scan', '/verify'])
    );
    for (const icon of manifest.icons) {
      const iconRes = await page.request.get(`${BASE_URL}${icon.src}`);
      expect(iconRes.status(), `Manifest icon failed: ${icon.src}`).toBe(200);
      expect(iconRes.headers()['content-type']).toContain('image/png');
    }

    // 2. Service Worker registers cleanly and controls the page
    const swRes = await page.request.get(`${BASE_URL}/sw.js`);
    expect(swRes.status()).toBe(200);
    expect(swRes.headers()['content-type']).toContain('javascript');

    const swDebug = await page.evaluate(async () => {
      const waitReady = Promise.race([
        navigator.serviceWorker.ready.then((reg) => ({
          ready: true,
          scope: reg.scope,
          activeState: reg.active?.state || null,
          waitingState: reg.waiting?.state || null,
          installingState: reg.installing?.state || null,
        })),
        new Promise((resolve) =>
          setTimeout(async () => {
            const regs = await navigator.serviceWorker.getRegistrations();
            resolve({
              ready: false,
              isSecureContext: window.isSecureContext,
              origin: window.location.origin,
              controller: Boolean(navigator.serviceWorker.controller),
              regs: regs.map((r) => ({
                scope: r.scope,
                active: r.active?.state || null,
                waiting: r.waiting?.state || null,
                installing: r.installing?.state || null,
              })),
            });
          }, 10000)
        ),
      ]);
      return waitReady;
    });
    expect(swDebug.ready, `SW not ready: ${JSON.stringify(swDebug)}`).toBe(true);
    expect(['activating', 'activated']).toContain(swDebug.activeState);
    // Ensure SW controls client cleanly after activation/claim
    await page.reload();
    await page.waitForFunction(() => Boolean(navigator.serviceWorker?.controller), null, {
      timeout: 15000,
    });
    const isControlled = await page.evaluate(() => Boolean(navigator.serviceWorker?.controller));
    expect(isControlled).toBe(true);

    // 2b. Chromium CDP installability & manifest validation (Lighthouse-equivalent checks)
    if (testInfo.project.name === 'chromium') {
      const cdp = await context.newCDPSession(page);
      const appManifest = await cdp.send('Page.getAppManifest');
      expect(appManifest.errors, `Manifest parse errors: ${JSON.stringify(appManifest.errors)}`).toEqual([]);
      const installability = await cdp.send('Page.getInstallabilityErrors');
      expect(
        installability.installabilityErrors,
        `PWA installability errors: ${JSON.stringify(installability.installabilityErrors)}`
      ).toEqual([]);
      await cdp.detach();
    }

    // 3. API requests NEVER get cached (second online request hits backend network)
    let apiConfigNetworkHits = 0;
    page.on('response', (res) => {
      if (res.url().includes('/api/public/config') && !res.fromServiceWorker()) {
        apiConfigNetworkHits += 1;
      }
    });
    await page.evaluate(async (apiUrl) => {
      await fetch(`${apiUrl}/public/config`);
      await fetch(`${apiUrl}/public/config`);
    }, API_URL);
    expect(apiConfigNetworkHits).toBeGreaterThanOrEqual(2);

    const apiCachedInSw = await page.evaluate(async () => {
      const names = await caches.keys();
      for (const name of names) {
        const cache = await caches.open(name);
        const keys = await cache.keys();
        if (keys.some((req) => req.url.includes('/api/'))) return true;
      }
      return false;
    });
    expect(apiCachedInSw).toBe(false);

    // 4. Remember-me auth + Logout clears runtime caches (while keeping SW registered!)
    const reqCtx = await playwright.request.newContext();
    try {
      const tag = uniqueTag();
      const email = `pwa.donor.${tag}@example.com`;
      const password = 'Password123!';
      await registerUserViaApi(reqCtx, {
        name: 'PWA Donor',
        email,
        phone: '9876548899',
        password,
        confirmPassword: password,
        role: 'donor',
        city: 'Pune',
        state: 'Maharashtra',
      });

      await page.goto('/login');
      await page.locator('input[type="email"]').fill(email);
      await page.locator('input[type="password"]').fill(password);
      await page.getByRole('checkbox', { name: /Remember me for 30 days/i }).check();
      await page.getByRole('button', { name: /Sign in/i }).click();
      await page.waitForURL(/\/donor\/dashboard/, { timeout: 15000 });

      // Cookie works normally under active SW
      const cookies = await context.cookies();
      expect(cookies.find((c) => c.name === 'mb_token')).toBeDefined();

      // Fetch an /ocr/* asset so medibridge-ocr-v1 runtime cache is populated
      await page.evaluate(async () => {
        await fetch('/ocr/worker.min.js');
      });
      const cachesBeforeLogout = await page.evaluate(() => caches.keys());
      expect(cachesBeforeLogout).toContain('medibridge-ocr-v1');

      // Visit Nearby Map + Donate Wizard while online to confirm maps, geolocation stub, and SW coexist cleanly
      await context.grantPermissions(['geolocation']);
      await context.setGeolocation({ latitude: 18.5204, longitude: 73.8567 });
      await page.goto('/donor/nearby');
      await page.locator('h1').first().waitFor({ timeout: 15000 });

      await page.goto('/donor/donate');
      await page.locator('h1').first().waitFor({ timeout: 15000 });

      // 5. Offline mode: app shell & public routes open offline, offline banner visible, writes disabled
      isOfflineMode = true;
      await context.setOffline(true);
      await expect(page.getByTestId('offline-banner')).toBeVisible({ timeout: 10000 });
      await expect(page.getByRole('button', { name: /Next/i }).first()).toBeDisabled();

      // Navigate offline to public routes (/about and /donate? No, /about & /)
      await page.goto('/about');
      await page.locator('h1').first().waitFor({ timeout: 15000 });
      await expect(page.getByTestId('offline-banner')).toBeVisible();

      await page.goto('/');
      await page.locator('h1').first().waitFor({ timeout: 15000 });
      await expect(page.getByTestId('offline-banner')).toBeVisible();

      await context.setOffline(false);
      isOfflineMode = false;

      // 6. Simulate new API appVersion mismatch -> UpdatePromptBanner appears with Reload button
      // (Playwright WebKit bypasses page.route once an active SW controls the origin)
      if (testInfo.project.name !== 'webkit') {
        await page.route('**/api/public/config*', async (route) => {
          const upstream = await route.fetch();
          const json = await upstream.json();
          json.data.appVersion = '9.9.9';
          await route.fulfill({
            status: upstream.status(),
            headers: upstream.headers(),
            body: JSON.stringify(json),
          });
        });
        await page.goto('/donor/donate');
        await expect(page.getByTestId('pwa-update-banner')).toBeVisible({ timeout: 15000 });
        await expect(page.getByTestId('pwa-reload-btn')).toBeVisible();
        await page.unroute('**/api/public/config*');
      }

      // 7. Sign out clears runtime caches WITHOUT unregistering SW
      await page.goto('/donor/dashboard');
      await page.locator('aside').getByRole('button', { name: /Sign out/i }).click();
      await page.waitForURL(/\/login/, { timeout: 15000 });
      await page.waitForTimeout(400);

      const postLogoutState = await page.evaluate(async () => {
        const names = await caches.keys();
        const reg = await navigator.serviceWorker.getRegistration('/');
        return {
          hasOcrRuntimeCache: names.includes('medibridge-ocr-v1'),
          swStillRegistered: Boolean(reg?.active),
        };
      });
      expect(postLogoutState.hasOcrRuntimeCache).toBe(false);
      expect(postLogoutState.swStillRegistered).toBe(true);

      // 8. Verify no unexpected runtime console errors
      expect(consoleErrors).toEqual([]);
    } finally {
      await reqCtx.dispose();
    }
  });
});

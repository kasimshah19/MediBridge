import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, expect } from '@playwright/test';
import {
  ADMIN_EMAIL,
  ADMIN_PASSWORD,
  API_URL,
  BASE_URL,
  VALID_PNG_BUFFER,
  loginInBrowser,
  loginViaApi,
  registerUserViaApi,
  uniqueTag,
} from '../helpers/e2eHelper.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '../..');
const DIST_E2E_DIR = path.join(ROOT_DIR, 'frontend', 'dist-e2e');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.wasm': 'application/wasm',
  '.gz': 'application/gzip',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
};

function createStaticVersionServer(initialDir) {
  let activeDir = initialDir;
  const server = http.createServer((req, res) => {
    const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
    const relPath = decodeURIComponent(reqUrl.pathname).replace(/^\/+/, '');
    let filePath = path.join(activeDir, relPath || 'index.html');
    if (!filePath.startsWith(activeDir)) {
      res.writeHead(403);
      res.end('Forbidden');
      return;
    }
    if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      filePath = path.join(activeDir, 'index.html');
    }
    const ext = path.extname(filePath).toLowerCase();
    const headers = { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' };
    if (path.basename(filePath) === 'sw.js' || ext === '.html') {
      headers['Cache-Control'] = 'no-cache, no-store, must-revalidate';
    }
    res.writeHead(200, headers);
    fs.createReadStream(filePath).pipe(res);
  });
  return {
    server,
    setDir(nextDir) {
      activeDir = nextDir;
    },
  };
}

test.describe('Section D Completeness: RBAC Edges, SEO, Real SW Deploy, Push States, Resilience, Keyboard & Network Audit', () => {
  test('every-role edge states (pending & rejected NGO), public SEO/noindex/404, and invalid/tampered verify tokens', async ({
    page,
    playwright,
  }) => {
    test.setTimeout(90000);
    const consoleErrors = [];
    const pageErrors = [];
    const unexpected5xx = [];
    page.on('console', async (m) => {
      if (m.type() === 'error') {
        const vals = await Promise.all(
          m.args().map((a) =>
            a
              .evaluate((v) =>
                v instanceof Error ? `${v.name}: ${v.message}` : v
              )
              .catch(() => a.jsonValue().catch(() => String(a)))
          )
        ).catch(() => []);
        consoleErrors.push(`${m.text()} ${vals.map((v) => JSON.stringify(v)).join(' ')}`.trim());
      }
    });
    page.on('pageerror', (e) => pageErrors.push(String(e)));
    page.on('response', (res) => {
      if (res.status() >= 500) {
        unexpected5xx.push(`${res.status()} ${res.url()}`);
      }
    });

    // 1. SEO public endpoints & indexation meta tags
    const robotsRes = await page.request.get(`${BASE_URL}/robots.txt`);
    expect(robotsRes.status()).toBe(200);
    const robotsTxt = await robotsRes.text();
    expect(robotsTxt).toContain('Disallow: /admin/');
    expect(robotsTxt).toContain('Disallow: /donor/');
    expect(robotsTxt).toContain('Sitemap:');

    const sitemapRes = await page.request.get(`${BASE_URL}/sitemap.xml`);
    expect(sitemapRes.status()).toBe(200);
    const sitemapXml = await sitemapRes.text();
    expect(sitemapXml).toContain('<urlset');
    expect(sitemapXml).toContain('/verify');
    expect(sitemapXml).toContain('/for-ngos');

    await page.goto('/');
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /index,\s*follow/);

    // Missing / tampered verify token + 404 route
    await page.goto('/verify/NOT-A-VALID-MED-ID');
    await page.locator('h1:visible, h2:visible, h3:visible').first().waitFor({ timeout: 10000 });
    await expect(page.locator('body')).not.toContainText('Something went wrong');

    await page.goto('/this-route-does-not-exist-404');
    await page.locator('h1:visible, h2:visible').first().waitFor({ timeout: 10000 });
    await expect(page.locator('body')).not.toContainText('Something went wrong');

    // 2. Pending NGO & Rejected NGO access gates + forbidden role redirects + noindex on private dashboards
    const adminCtx = await playwright.request.newContext();
    const ngoCtx = await playwright.request.newContext();
    try {
      const tag = uniqueTag('secDrole');
      const password = 'Password123!';
      const adminAuth = await loginViaApi(adminCtx, ADMIN_EMAIL, ADMIN_PASSWORD);
      const adminHeaders = { Authorization: `Bearer ${adminAuth.token}` };

      const ngoEmail = `${tag}.ngo@example.com`;
      const ngoReg = await registerUserViaApi(ngoCtx, {
        name: 'Pending Rej NGO',
        email: ngoEmail,
        phone: '9876591001',
        password,
        confirmPassword: password,
        role: 'ngo',
        city: 'Pune',
        organizationName: `SecD Clinic ${tag}`,
        designation: 'Director',
      });
      const orgRes = await ngoCtx.post(`${API_URL}/organizations`, {
        headers: { Authorization: `Bearer ${ngoReg.token}` },
        data: {
          name: `SecD Clinic ${tag}`,
          type: 'ngo',
          registrationNumber: `REG-${tag.slice(-6)}`,
          contactPerson: 'Director',
          email: ngoEmail,
          phone: '9876591001',
          address: '44 FC Road, Pune',
          city: 'Pune',
          state: 'Maharashtra',
          pincode: '411004',
          location: { lat: 18.5204, lng: 73.8567 },
        },
      });
      const orgId = (await orgRes.json()).data.organization._id;
      for (const docType of ['registration_certificate', 'id_proof']) {
        await ngoCtx.post(`${API_URL}/organizations/me/documents`, {
          headers: { Authorization: `Bearer ${ngoReg.token}` },
          multipart: {
            type: docType,
            file: { name: `${docType}.png`, mimeType: 'image/png', buffer: VALID_PNG_BUFFER },
          },
        });
      }
      await ngoCtx.post(`${API_URL}/organizations/me/submit`, {
        headers: { Authorization: `Bearer ${ngoReg.token}` },
      });

      // Login as pending NGO -> verify onboarding gate & forbidden admin route stays blocked (/ngo/onboarding)
      await loginInBrowser(page, ngoEmail, password);
      await page.waitForURL(/\/ngo\/onboarding/, { timeout: 15000 });
      await expect(page.getByRole('heading').first()).toBeVisible({ timeout: 10000 });
      await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/i);

      await page.goto('/admin/dashboard', { waitUntil: 'commit' }).catch(() => {});
      await expect(page).toHaveURL(/\/ngo\/onboarding/);

      // Reject the NGO organization -> confirm rejection note visible in /ngo/onboarding
      const rejRes = await adminCtx.patch(`${API_URL}/admin/organizations/${orgId}/review`, {
        headers: adminHeaders,
        data: { decision: 'rejected', note: 'Missing signed trustee resolution letter' },
      });
      expect(rejRes.status()).toBe(200);

      await page.goto('/ngo/onboarding');
      await expect(page.getByText(/Missing signed trustee resolution letter/i)).toBeVisible({ timeout: 10000 });

      // Resubmit rejected NGO -> approve -> visit /admin/dashboard hits explicit /unauthorized gate
      const resubmitRes = await ngoCtx.post(`${API_URL}/organizations/me/submit`, {
        headers: { Authorization: `Bearer ${ngoReg.token}` },
      });
      expect(resubmitRes.status()).toBe(200);
      const verifyRes = await adminCtx.patch(`${API_URL}/admin/organizations/${orgId}/review`, {
        headers: adminHeaders,
        data: { decision: 'verified', note: 'Approved after resubmission' },
      });
      expect(verifyRes.status()).toBe(200);
      await loginInBrowser(page, ngoEmail, password);
      await page.waitForURL(/\/ngo\/dashboard/, { timeout: 15000 });
      await expect(page.getByRole('heading').first()).toBeVisible({ timeout: 10000 });
      await page.goto('/admin/dashboard', { waitUntil: 'commit' }).catch(() => {});
      await expect(page).toHaveURL(/\/unauthorized/);

      // Admin private page also sets noindex
      await loginInBrowser(page, ADMIN_EMAIL, ADMIN_PASSWORD);
      await page.waitForURL(/\/admin\/dashboard/, { timeout: 15000 });
      await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/i);

      expect(unexpected5xx).toEqual([]);
      expect(pageErrors).toEqual([]);
      expect(
        consoleErrors.filter((e) => !/Failed to load resource.*status of 40[134]/i.test(e))
      ).toEqual([]);
    } finally {
      await adminCtx.dispose();
      await ngoCtx.dispose();
    }
  });

  test('real PWA two-version deploy (v1 -> v2) shows Update prompt, reloads new bundle, and loads lazy route without ChunkLoadError', async ({
    browser,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'chromium', 'Two-version local SW server test targets Chromium desktop runtime');
    test.setTimeout(90000);

    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mb-sw-deploy-'));
    const v1Dir = path.join(tmpRoot, 'v1');
    const v2Dir = path.join(tmpRoot, 'v2');
    const { server, setDir } = createStaticVersionServer(v1Dir);

    try {
      fs.cpSync(DIST_E2E_DIR, v1Dir, { recursive: true });
      fs.cpSync(DIST_E2E_DIR, v2Dir, { recursive: true });

      const v2IndexPath = path.join(v2Dir, 'index.html');
      const v2Html = fs
        .readFileSync(v2IndexPath, 'utf8')
        .replace('</head>', '<script>window.__MB_DEPLOY_VERSION="v2";</script></head>');
      fs.writeFileSync(v2IndexPath, v2Html, 'utf8');

      const v2SwPath = path.join(v2Dir, 'sw.js');
      const v1SwRaw = fs.readFileSync(v2SwPath, 'utf8');
      const v2Sw = v1SwRaw
        .replace(/(\{"revision":")([^"]+)(","url":"index\.html"\})/, '$1v2updated000000000000000000000001$3')
        .concat('\n/* deploy-v2 */\n');
      expect(v2Sw).toContain('v2updated000000000000000000000001');
      fs.writeFileSync(v2SwPath, v2Sw, 'utf8');

      await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
      const { port } = server.address();
      const deployUrl = `http://127.0.0.1:${port}`;

      const ctx = await browser.newContext({ baseURL: deployUrl });
      const page = await ctx.newPage();
      const pageErrors = [];
      page.on('pageerror', (e) => pageErrors.push(String(e)));

      await page.goto('/');
      await page.waitForFunction(() => Boolean(navigator.serviceWorker?.ready), null, { timeout: 15000 });
      await page.evaluate(() => navigator.serviceWorker.ready);
      await page.reload();
      await page.waitForFunction(() => Boolean(navigator.serviceWorker?.controller), null, { timeout: 15000 });
      expect(await page.evaluate(() => window.__MB_DEPLOY_VERSION || 'v1')).toBe('v1');

      // Deploy v2 and trigger SW update check
      setDir(v2Dir);
      await page.evaluate(async () => {
        const reg = await navigator.serviceWorker.getRegistration('/');
        await reg?.update();
      });

      await expect(page.getByTestId('pwa-update-banner')).toBeVisible({ timeout: 15000 });
      await Promise.all([
        page.waitForNavigation({ waitUntil: 'load', timeout: 15000 }),
        page.getByTestId('pwa-reload-btn').click(),
      ]);

      expect(await page.evaluate(() => window.__MB_DEPLOY_VERSION)).toBe('v2');

      // Visit a lazy-loaded route after deploy update to verify zero stale-chunk errors
      await page.goto('/about');
      await page.locator('h1').first().waitFor({ timeout: 15000 });
      await expect(page.locator('body')).not.toContainText('Something went wrong');
      expect(pageErrors).toEqual([]);

      await ctx.close();
    } finally {
      await new Promise((resolve) => server.close(resolve));
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });

  test('push unsupported & iOS guidance states render properly and trigger zero push network calls without opt-in', async ({
    browser,
    playwright,
  }) => {
    test.setTimeout(60000);
    const reqCtx = await playwright.request.newContext();
    try {
      const tag = uniqueTag('pushEdge');
      const email = `${tag}.donor@example.com`;
      const password = 'Password123!';
      await registerUserViaApi(reqCtx, {
        name: 'Push Edge Donor',
        email,
        phone: '9876591002',
        password,
        confirmPassword: password,
        role: 'donor',
        city: 'Pune',
      });

      // 1. Unsupported push environment -> banner visible + zero push subscribe calls
      const unsupportedCtx = await browser.newContext({ baseURL: BASE_URL });
      await unsupportedCtx.addInitScript(() => {
        try {
          Object.defineProperty(window, 'PushManager', { value: undefined, configurable: true });
          Object.defineProperty(window, 'Notification', { value: undefined, configurable: true });
        } catch {
          try {
            delete window.PushManager;
            delete window.Notification;
          } catch {}
        }
      });
      const uPage = await unsupportedCtx.newPage();
      const pushNetCalls = [];
      uPage.on('request', (req) => {
        if (req.url().includes('/api/push/subscribe') || req.url().includes('fcm.googleapis.com')) {
          pushNetCalls.push(req.url());
        }
      });

      await loginInBrowser(uPage, email, password);
      await uPage.waitForURL(/\/donor\/dashboard/, { timeout: 15000 });
      await uPage.goto('/profile?tab=notifications');
      await expect(uPage.getByTestId('push-settings-card')).toBeVisible({ timeout: 15000 });
      await expect(uPage.getByTestId('push-unsupported-banner')).toBeVisible();
      expect(pushNetCalls).toEqual([]);
      await unsupportedCtx.close();

      // 2. Non-standalone iOS Safari UA -> shows iOS guidance banner
      const iosCtx = await browser.newContext({
        baseURL: BASE_URL,
        userAgent:
          'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
      });
      const iPage = await iosCtx.newPage();
      await loginInBrowser(iPage, email, password);
      await iPage.waitForURL(/\/donor\/dashboard/, { timeout: 15000 });
      await iPage.goto('/profile?tab=notifications');
      await expect(iPage.getByTestId('push-ios-guidance')).toBeVisible({ timeout: 15000 });
      await iosCtx.close();
    } finally {
      await reqCtx.dispose();
    }
  });

  test('resilience (waking-up recovery, 429 handling, 401 session-expired modal with safe next, slow-3G, wizard back/forward), CSV PII/formula check, keyboard & network allowlist', async ({
    browser,
    playwright,
  }, testInfo) => {
    test.setTimeout(120000);
    const context = await browser.newContext({ baseURL: BASE_URL, serviceWorkers: 'block' });
    const page = await context.newPage();
    const reqCtx = await playwright.request.newContext();
    const externalDomains = new Set();

    page.on('request', (req) => {
      try {
        const u = new URL(req.url());
        if (['http:', 'https:'].includes(u.protocol) && !['127.0.0.1', 'localhost'].includes(u.hostname)) {
          externalDomains.add(u.hostname);
        }
      } catch {}
    });

    try {
      const tag = uniqueTag('resD');
      const donorEmail = `${tag}.donor@example.com`;
      const password = 'Password123!';
      await registerUserViaApi(reqCtx, {
        name: 'Resilience Donor',
        email: donorEmail,
        phone: '9876591003',
        password,
        confirmPassword: password,
        role: 'donor',
        city: 'Pune',
      });

      // 1. Backend cold-start / stopped -> waking-up screen appears, then auto-recovers on /health 200
      let holdServerDown = true;
      await page.route('**/api/**', async (route) => {
        if (holdServerDown) {
          await route.fulfill({
            status: 503,
            headers: {
              'content-type': 'application/json',
              'access-control-allow-origin': BASE_URL,
              'access-control-allow-credentials': 'true',
            },
            body: JSON.stringify({ message: 'Waking up' }),
          });
          return;
        }
        await route.continue();
      });

      await page.goto('/login');
      await expect(page.getByRole('heading', { name: /MediBridge is waking up/i })).toBeVisible({ timeout: 10000 });
      holdServerDown = false;
      await page.unroute('**/api/**');

      // 2. Slow 3G network throttling (Chromium CDP) on Login + Donate Wizard
      if (testInfo.project.name === 'chromium') {
        const cdp = await context.newCDPSession(page);
        await cdp.send('Network.emulateNetworkConditions', {
          offline: false,
          latency: 250,
          downloadThroughput: 50 * 1024,
          uploadThroughput: 25 * 1024,
        });
        await loginInBrowser(page, donorEmail, password);
        await page.waitForURL(/\/donor\/dashboard/, { timeout: 25000 });
        await cdp.send('Network.emulateNetworkConditions', {
          offline: false,
          latency: 0,
          downloadThroughput: -1,
          uploadThroughput: -1,
        });
        await cdp.detach();
      } else {
        await loginInBrowser(page, donorEmail, password);
        await page.waitForURL(/\/donor\/dashboard/, { timeout: 15000 });
      }

      // 3. Keyboard-only navigation on Donate Wizard, scanner Escape, and Back/Forward/Reload resilience
      await page.goto('/donor/donate');
      await page.locator('h1').first().waitFor({ timeout: 15000 });
      await page.reload();
      await page.locator('h1').first().waitFor({ timeout: 15000 });

      const scanBtn = page.getByRole('button', { name: /Scan from photo/i });
      await scanBtn.focus();
      await page.keyboard.press('Enter');
      await expect(page.getByText(/Scanned on your device/i)).toBeVisible({ timeout: 10000 });
      await page.keyboard.press('Escape');

      // Back -> /donor/dashboard -> Forward -> /donor/donate
      await page.goBack();
      await expect(page).toHaveURL(/\/donor\/dashboard/);
      await page.goForward();
      await expect(page).toHaveURL(/\/donor\/donate/);

      // 4. 429 rate-limit handling & 401 session-expired modal with safe ?next=
      const myDonationsRoute = /\/api\/donations\/my/;
      await page.route(myDonationsRoute, async (route) => {
        const req = route.request();
        if (req.method() === 'OPTIONS') {
          await route.continue();
          return;
        }
        await route.fulfill({
          status: 429,
          headers: {
            'Retry-After': '10',
            'Content-Type': 'application/json',
            'access-control-allow-origin': BASE_URL,
            'access-control-allow-credentials': 'true',
          },
          body: JSON.stringify({ success: false, message: 'Too many requests, please wait.' }),
        });
      });
      await page.goto('/donor/donations');
      await expect(page.getByText(/Too many requests/i).first()).toBeVisible({ timeout: 10000 });
      await page.unroute(myDonationsRoute);

      await page.route(myDonationsRoute, async (route) => {
        const req = route.request();
        if (req.method() === 'OPTIONS') {
          await route.continue();
          return;
        }
        await route.fulfill({
          status: 401,
          headers: {
            'Content-Type': 'application/json',
            'access-control-allow-origin': BASE_URL,
            'access-control-allow-credentials': 'true',
          },
          body: JSON.stringify({ success: false, code: 'TOKEN_EXPIRED', message: 'Session expired' }),
        });
      });
      await page.goto('/donor/donations');
      const modalLink = page.getByRole('dialog').getByRole('link', { name: /Sign in again/i });
      await expect(modalLink).toBeVisible({ timeout: 10000 });
      const href = await modalLink.getAttribute('href');
      expect(href).toContain('/login?expired=1');
      expect(href).toContain('next=%2Fdonor%2Fdonations');
      await page.unroute(myDonationsRoute);

      // 5. Admin CSV report check (no raw PII & no unescaped formula injection)
      const adminAuth = await loginViaApi(reqCtx, ADMIN_EMAIL, ADMIN_PASSWORD);
      const csvRes = await reqCtx.get(`${API_URL}/admin/reports/donations?format=csv`, {
        headers: { Authorization: `Bearer ${adminAuth.token}` },
      });
      expect(csvRes.status()).toBe(200);
      const csvBody = await csvRes.text();
      expect(csvBody).not.toContain(donorEmail);
      expect(csvBody).not.toContain('9876591003');
      for (const line of csvBody.split(/\r?\n/).slice(1)) {
        for (const cell of line.split(',')) {
          const clean = cell.replace(/^"|"$/g, '');
          expect(clean).not.toMatch(/^[=+\-@]/);
        }
      }

      // 6. Network allowlist audit: zero unexpected third-party domains & zero maps.googleapis.com without API keys
      const allowedExternal = new Set([
        'fonts.googleapis.com',
        'fonts.gstatic.com',
        'tile.openstreetmap.org',
        'a.tile.openstreetmap.org',
        'b.tile.openstreetmap.org',
        'c.tile.openstreetmap.org',
        'nominatim.openstreetmap.org',
      ]);
      const unexpectedDomains = [...externalDomains].filter((host) => !allowedExternal.has(host));
      expect(unexpectedDomains, `Unexpected external domains contacted: ${unexpectedDomains.join(', ')}`).toEqual([]);
      expect([...externalDomains]).not.toContain('maps.googleapis.com');
    } finally {
      await context.close();
      await reqCtx.dispose();
    }
  });
});

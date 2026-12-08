import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { test, expect } from '@playwright/test';
import {
  ADMIN_EMAIL,
  ADMIN_PASSWORD,
  API_URL,
  VALID_PNG_BUFFER,
  loginInBrowser,
  loginViaApi,
  registerUserViaApi,
  uniqueTag,
} from '../helpers/e2eHelper.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SCREENSHOT_DIR = path.resolve(__dirname, '../../docs/test/screenshots');

async function verifyCleanLightUi(page, routeLabel) {
  const state = await page.evaluate(() => {
    const bodyText = document.body.innerText || '';
    const candidates = [document.body, document.querySelector('#root > div'), document.querySelector('main')].filter(Boolean);
    let luminance = 1;
    for (const el of candidates) {
      const bg = getComputedStyle(el).backgroundColor;
      const parts = bg.match(/[\d.]+/g)?.map(Number) || [];
      if (parts.length >= 3 && (parts.length < 4 || parts[3] > 0.1)) {
        luminance = (0.299 * parts[0] + 0.587 * parts[1] + 0.114 * parts[2]) / 255;
        break;
      }
    }
    return {
      hasErrorBoundary: bodyText.includes('Something went wrong'),
      hasRoadmapBadge: /\bRoadmap\b/i.test(bodyText) || /\bComing soon\b/i.test(bodyText),
      luminance,
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    };
  });

  expect(state.hasErrorBoundary, `ErrorBoundary triggered on ${routeLabel}`).toBe(false);
  expect(state.hasRoadmapBadge, `Leftover placeholder badge on ${routeLabel}`).toBe(false);
  expect(state.luminance, `Dark background detected on ${routeLabel}`).toBeGreaterThan(0.6);
  expect(
    state.scrollWidth,
    `Horizontal overflow on ${routeLabel}: ${state.scrollWidth} > ${state.innerWidth}`
  ).toBeLessThanOrEqual(state.innerWidth + 4);
}

test.describe('E2E Section D: All Role Pages, Light UI Parity, Screenshots & Resilience', () => {
  test.beforeAll(() => {
    fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
  });

  test('walks public, donor, pharmacist, ngo, and admin routes cleanly with zero runtime/ErrorBoundary/roadmap issues & captures visual screenshots', async ({
    page,
    playwright,
  }, testInfo) => {
    test.setTimeout(120000);
    const isDesktopChromium = testInfo.project.name === 'chromium';
    const pageErrors = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    const publicHttp401s = [];
    const trackPublic401 = (res) => {
      if (res.status() === 401) {
        publicHttp401s.push(`${res.status()} ${res.url()}`);
      }
    };
    page.on('response', trackPublic401);

    const adminCtx = await playwright.request.newContext();
    const donorCtx = await playwright.request.newContext();
    const pharmCtx = await playwright.request.newContext();
    const ngoCtx = await playwright.request.newContext();

    try {
      const tag = uniqueTag();
      const password = 'Password123!';
      const adminAuth = await loginViaApi(adminCtx, ADMIN_EMAIL, ADMIN_PASSWORD);
      const adminHeaders = { Authorization: `Bearer ${adminAuth.token}` };

      // 1. Public pages
      for (const route of ['/', '/about', '/for-ngos', '/verify', '/terms', '/privacy', '/login', '/register']) {
        await page.goto(route);
        await page.locator('h1:visible, h2:visible').first().waitFor({ timeout: 15000 });
        await verifyCleanLightUi(page, route);
        if (isDesktopChromium && route === '/') {
          await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'landing.png'), fullPage: true });
        }
        if (isDesktopChromium && route === '/verify') {
          expect(await page.locator('footer').count()).toBe(1);
          await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'verify-public.png'), fullPage: true });
        }
      }
      page.off('response', trackPublic401);
      expect(publicHttp401s, 'Public pages must not trigger 401 responses').toEqual([]);

      // 2. Donor routes & nearby match
      const donorEmail = `full.donor.${tag}@example.com`;
      const donorAuth = await registerUserViaApi(donorCtx, {
        name: 'Visual Donor',
        email: donorEmail,
        phone: '9876522001',
        password,
        confirmPassword: password,
        role: 'donor',
        city: 'Mumbai',
      });
      const futureExpiry = new Date(Date.now() + 220 * 86400000).toISOString().slice(0, 7);
      const draftRes = await donorCtx.post(`${API_URL}/donations`, {
        headers: { Authorization: `Bearer ${donorAuth.token}` },
        data: {
          items: [
            {
              name: `Amoxicillin ${tag}`,
              batchNumber: `AMX-${tag.slice(-4)}`,
              expiryDate: futureExpiry,
              quantity: 15,
              unit: 'strip',
              medicineType: 'tablet',
              packagingCondition: 'sealed',
              storageCondition: 'room_temperature',
            },
          ],
          pickupAddress: { line1: '201 Marine Drive', city: 'Mumbai', state: 'Maharashtra', pincode: '400001' },
          location: { lat: 19.076, lng: 72.8777 },
          contactPhone: '9876522001',
        },
      });
      expect(draftRes.status()).toBe(201);
      const draftJson = await draftRes.json();
      const donationId = draftJson.data._id;
      const medId = draftJson.data.items[0]._id;
      const photoRes = await donorCtx.post(`${API_URL}/donations/${donationId}/items/${medId}/photos`, {
        headers: { Authorization: `Bearer ${donorAuth.token}` },
        multipart: {
          photo: { name: 'strip.png', mimeType: 'image/png', buffer: VALID_PNG_BUFFER },
        },
      });
      expect(photoRes.status()).toBe(201);
      const subRes = await donorCtx.post(`${API_URL}/donations/${donationId}/submit`, {
        headers: { Authorization: `Bearer ${donorAuth.token}` },
        data: { declarations: { sealedAndUnused: true, storedProperly: true, notControlled: true, genuineInfo: true } },
      });
      expect(subRes.status()).toBe(200);

      await loginInBrowser(page, donorEmail, password);
      await page.waitForURL(/.*donor\/dashboard/);

      for (const route of [
        '/donor/dashboard',
        '/donor/donate',
        '/donor/donations',
        `/donor/donations/${donationId}`,
        '/donor/nearby',
        '/donor/matches',
        '/donor/handovers',
        '/donor/expiry',
        '/profile',
        '/notifications',
      ]) {
        await page.goto(route);
        await page.locator('h1:visible, h2:visible').first().waitFor({ timeout: 15000 });
        await page.waitForTimeout(250);
        await verifyCleanLightUi(page, `donor:${route}`);
        if (isDesktopChromium && route === '/donor/dashboard') {
          await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'donor-dashboard.png'), fullPage: true });
        }
        if (isDesktopChromium && route === '/donor/donate') {
          await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'donate-wizard.png'), fullPage: true });
        }
      }

      // 3. Approved Pharmacist routes
      const pharmEmail = `full.pharm.${tag}@example.com`;
      const pharmReg = await registerUserViaApi(pharmCtx, {
        name: 'Visual Pharmacist',
        email: pharmEmail,
        phone: '9876522002',
        password,
        confirmPassword: password,
        role: 'pharmacist',
        city: 'Mumbai',
        licenseNumber: `MH-VIS-${tag.slice(-4)}`,
        pharmacyName: 'Visual Pharmacy',
        registrationState: 'Maharashtra',
      });
      await adminCtx.patch(`${API_URL}/admin/users/${pharmReg.user._id}/review`, {
        headers: adminHeaders,
        data: { decision: 'approved', note: 'Approved for full role sweep' },
      });
      const pharmAuth = await loginViaApi(pharmCtx, pharmEmail, password);
      const claimVRes = await pharmCtx.post(`${API_URL}/verification/donations/${donationId}/claim`, {
        headers: { Authorization: `Bearer ${pharmAuth.token}` },
      });
      expect(claimVRes.status()).toBe(200);
      const decVRes = await pharmCtx.post(`${API_URL}/verification/items/${medId}/decision`, {
        headers: { Authorization: `Bearer ${pharmAuth.token}` },
        data: {
          decision: 'approved',
          checklist: {
            packagingIntact: true,
            batchReadable: true,
            expiryValid: true,
            storageReliable: true,
            authenticityEstablished: true,
            policyEligible: true,
          },
        },
      });
      expect(decVRes.status()).toBe(200);

      await page.context().clearCookies();
      await page.evaluate(() => sessionStorage.clear());
      await loginInBrowser(page, pharmEmail, password);
      await page.waitForURL(/.*pharmacist/);

      for (const route of [
        '/pharmacist/dashboard',
        '/pharmacist/verification',
        '/pharmacist/history',
        '/pharmacist/expiry',
      ]) {
        await page.goto(route);
        await page.locator('h1:visible, h2:visible').first().waitFor({ timeout: 15000 });
        await page.waitForTimeout(250);
        await verifyCleanLightUi(page, `pharm:${route}`);
        if (isDesktopChromium && route === '/pharmacist/verification') {
          await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'pharmacist-verification.png'), fullPage: true });
        }
      }

      // 4. Verified NGO routes (including BUG-09 /ngo/find regression check!)
      const ngoEmail = `full.ngo.${tag}@example.com`;
      const ngoReg = await registerUserViaApi(ngoCtx, {
        name: 'Visual NGO',
        email: ngoEmail,
        phone: '9876522003',
        password,
        confirmPassword: password,
        role: 'ngo',
        city: 'Mumbai',
        organizationName: `Visual NGO ${tag}`,
        designation: 'Coordinator',
      });
      const orgRes = await ngoCtx.post(`${API_URL}/organizations`, {
        headers: { Authorization: `Bearer ${ngoReg.token}` },
        data: {
          name: `Visual NGO ${tag}`,
          type: 'ngo',
          registrationNumber: `NGO-V-${tag.slice(-5)}`,
          contactPerson: 'Visual NGO',
          email: ngoEmail,
          phone: '9876522003',
          address: '215 Marine Drive, Mumbai',
          city: 'Mumbai',
          state: 'Maharashtra',
          pincode: '400001',
          location: { lat: 19.08, lng: 72.88 },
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
      await adminCtx.patch(`${API_URL}/admin/organizations/${orgId}/review`, {
        headers: adminHeaders,
        data: { decision: 'verified', note: 'Verified for visual sweep' },
      });

      await page.context().clearCookies();
      await page.evaluate(() => sessionStorage.clear());
      await loginInBrowser(page, ngoEmail, password);
      await page.waitForURL(/.*ngo/);

      for (const route of [
        '/ngo/dashboard',
        '/ngo/find',
        '/ngo/requirements',
        '/ngo/matches',
        '/ngo/handovers',
        '/ngo/handover/scan',
      ]) {
        await page.goto(route);
        await page.locator('h1:visible, h2:visible').first().waitFor({ timeout: 15000 });
        await page.waitForTimeout(300);
        await verifyCleanLightUi(page, `ngo:${route}`);
        if (route === '/ngo/find') {
          await expect(page.getByText(new RegExp(`Amoxicillin ${tag}`, 'i'))).toBeVisible();
        }
        if (isDesktopChromium && route === '/ngo/find') {
          await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'ngo-find-medicines.png'), fullPage: true });
        }
        if (isDesktopChromium && route === '/ngo/dashboard') {
          await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'ngo-dashboard.png'), fullPage: true });
        }
      }

      // 5. Admin routes & check zero Roadmap/Phase 8 labels in sidebar
      await page.context().clearCookies();
      await page.evaluate(() => sessionStorage.clear());
      await loginInBrowser(page, ADMIN_EMAIL, ADMIN_PASSWORD);
      await page.waitForURL(/.*admin/);

      for (const route of [
        '/admin/dashboard',
        '/admin/analytics',
        '/admin/reports',
        '/admin/users',
        '/admin/audit',
        '/admin/pharmacists',
        '/admin/organizations',
        '/admin/verification',
        '/admin/matching',
        '/admin/handovers',
        '/admin/expiry',
      ]) {
        await page.goto(route);
        await page.locator('h1:visible, h2:visible').first().waitFor({ timeout: 15000 });
        await page.waitForTimeout(300);
        await verifyCleanLightUi(page, `admin:${route}`);
        if (isDesktopChromium && route === '/admin/analytics') {
          await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'admin-analytics.png'), fullPage: true });
        }
        if (isDesktopChromium && route === '/admin/users') {
          await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'admin-users.png'), fullPage: true });
        }
      }

      if (testInfo.project.name === 'mobile-360') {
        await page.goto('/');
        await page.locator('h1:visible, h2:visible').first().waitFor({ timeout: 15000 });
        await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'mobile-landing.png'), fullPage: true });
        await page.goto('/admin/analytics');
        await page.locator('h1:visible, h2:visible').first().waitFor({ timeout: 15000 });
        await page.waitForTimeout(300);
        await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'mobile-admin-analytics.png'), fullPage: true });
      }

      expect(pageErrors, `Uncaught pageerrors: ${pageErrors.join(' | ')}`).toEqual([]);
    } finally {
      await adminCtx.dispose();
      await donorCtx.dispose();
      await pharmCtx.dispose();
      await ngoCtx.dispose();
    }
  });
});

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {
  API_URL,
  ADMIN_EMAIL,
  ADMIN_PASSWORD,
  VALID_PNG_BUFFER,
  loginViaApi,
  registerUserViaApi,
  loginInBrowser,
  uniqueTag,
} from '../helpers/e2eHelper.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SCRATCH_DIR = path.resolve(__dirname, '../../docs/test/screenshots');
fs.mkdirSync(SCRATCH_DIR, { recursive: true });

async function assertNoHorizontalOverflow(page, label) {
  const dims = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  expect(
    dims.scrollWidth,
    `Horizontal overflow on ${label}: scrollWidth=${dims.scrollWidth} > clientWidth=${dims.clientWidth}`
  ).toBeLessThanOrEqual(dims.clientWidth + 1);
}

async function assertDevanagariTypography(page, expectedLang) {
  await expect(page.locator('html')).toHaveAttribute('lang', expectedLang);
  const metrics = await page.evaluate(() => {
    const headings = Array.from(document.querySelectorAll('h1, h2, h3'));
    const h = headings.find((el) => {
      const style = window.getComputedStyle(el);
      return (
        style.display !== 'none' &&
        style.visibility !== 'hidden' &&
        el.getBoundingClientRect().width > 0 &&
        /[\u0900-\u097F]/.test(el.textContent || '')
      );
    });
    if (!h) return null;
    const style = window.getComputedStyle(h);
    const fontSize = parseFloat(style.fontSize);
    const lineHeight =
      style.lineHeight === 'normal' ? fontSize * 1.2 : parseFloat(style.lineHeight);
    return {
      text: h.textContent || '',
      fontSize,
      lineHeight,
      ratio: lineHeight / fontSize,
      fontFamily: style.fontFamily,
    };
  });
  expect(metrics, 'Expected visible Devanagari heading for typography check').not.toBeNull();
  expect(metrics.text).toMatch(/[\u0900-\u097F]/);
  expect(metrics.fontFamily).toContain('Noto Sans Devanagari');
  expect(
    metrics.ratio,
    `Expected Devanagari heading lineHeight/fontSize >= 1.4, got ${metrics.ratio}`
  ).toBeGreaterThanOrEqual(1.4);
}

async function assertNoSevereAxeViolations(page, label) {
  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  const severe = results.violations.filter(
    (v) => v.impact === 'critical' || (v.impact === 'serious' && v.id !== 'color-contrast')
  );
  expect(
    severe,
    `Axe critical/serious violations on ${label}: ${JSON.stringify(
      severe.map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.length }))
    )}`
  ).toEqual([]);
}

async function checkRouteMultiLang({
  page,
  route,
  slug,
  loggedIn = false,
  checkAxeLanguages = ['en', 'hi', 'mr'],
}) {
  if (loggedIn) {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.evaluate(() => localStorage.removeItem('mb_lang'));
    await page.goto(route, { waitUntil: 'domcontentloaded' });
    await page.locator('h1:visible, h2:visible').first().waitFor({ timeout: 15000 });
  }

  for (const lng of checkAxeLanguages) {
    await page.setViewportSize({ width: 1280, height: 800 });
    if (loggedIn) {
      const switcher = page.getByTestId('language-switcher').first();
      await switcher.waitFor({ timeout: 10000 });
      await switcher.selectOption(lng);
    } else {
      await page.evaluate((code) => localStorage.setItem('mb_lang', code), lng);
      await page.goto(route);
      await page.locator('h1:visible, h2:visible').first().waitFor({ timeout: 15000 });
    }
    await expect(page.locator('html')).toHaveAttribute('lang', lng);
    await page.waitForTimeout(250);
    if (lng === 'hi' || lng === 'mr') {
      await assertDevanagariTypography(page, lng);
    }
    await assertNoHorizontalOverflow(page, `${route} [${lng} @ 1280px]`);
    await assertNoSevereAxeViolations(page, `${route} [${lng} @ 1280px]`);

    if (lng === 'hi') {
      await page.screenshot({ path: path.join(SCRATCH_DIR, `i18n-${slug}-hi-1280.png`) });
    }

    await page.setViewportSize({ width: 360, height: 800 });
    await page.waitForTimeout(200);
    await assertNoHorizontalOverflow(page, `${route} [${lng} @ 360px]`);
    if (lng === 'mr') {
      await page.screenshot({ path: path.join(SCRATCH_DIR, `i18n-${slug}-mr-360.png`) });
    }
  }

  // Pseudo-locale expansion & overflow test at 360px
  await page.setViewportSize({ width: 360, height: 800 });
  await page.evaluate(() => localStorage.setItem('mb_lang', 'en-XA'));
  await page.goto(route);
  await page.locator('h1:visible, h2:visible').first().waitFor({ timeout: 15000 });
  await page.waitForTimeout(250);
  await assertNoHorizontalOverflow(page, `${route} [en-XA @ 360px]`);
  await page.evaluate(() => localStorage.removeItem('mb_lang'));
}

test.describe('Part 1 E2E: Multi-Language (en, hi, mr, en-XA)', () => {
  test('public routes switch cleanly en/hi/mr without reload, pass axe-core across en/hi/mr, and have no overflow at 1280px & 360px (including en-XA)', async ({
    page,
  }) => {
    test.setTimeout(150000);
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/');
    await page.locator('h1').first().waitFor({ timeout: 15000 });

    // Switch to Hindi and Marathi via header language switcher without reload
    const switcher = page.getByTestId('language-switcher').first();
    await expect(switcher).toBeVisible();
    await switcher.selectOption('hi');
    await assertDevanagariTypography(page, 'hi');
    expect(await page.evaluate(() => localStorage.getItem('mb_lang'))).toBe('hi');

    await switcher.selectOption('mr');
    await assertDevanagariTypography(page, 'mr');
    expect(await page.evaluate(() => localStorage.getItem('mb_lang'))).toBe('mr');

    // Legal prevailing-English banner visibility checks on /terms and /privacy
    await page.goto('/terms');
    await page.locator('h1').first().waitFor({ timeout: 15000 });
    await expect(page.getByTestId('legal-english-prevails')).toBeVisible();

    await page.goto('/privacy');
    await page.locator('h1').first().waitFor({ timeout: 15000 });
    await page.getByTestId('language-switcher').first().selectOption('en');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(page.getByTestId('legal-english-prevails')).toHaveCount(0);

    // Key public routes across en, hi, mr, en-XA at 1280px & 360px
    await checkRouteMultiLang({ page, route: '/', slug: 'landing' });
    await checkRouteMultiLang({ page, route: '/login', slug: 'login' });
    await checkRouteMultiLang({ page, route: '/register', slug: 'register' });
    await checkRouteMultiLang({ page, route: '/terms', slug: 'terms', checkAxeLanguages: ['hi'] });
  });

  test('logged-in key pages across Donor, Pharmacist, NGO, and Admin pass Devanagari, axe (en/hi/mr), persistence, and 360px/1280px overflow checks', async ({
    page,
    playwright,
  }) => {
    test.setTimeout(240000);
    const adminCtx = await playwright.request.newContext();
    const donorCtx = await playwright.request.newContext();
    const pharmCtx = await playwright.request.newContext();
    const ngoCtx = await playwright.request.newContext();

    try {
      const tag = uniqueTag();
      const password = 'Password123!';
      const adminAuth = await loginViaApi(adminCtx, ADMIN_EMAIL, ADMIN_PASSWORD);
      const adminHeaders = { Authorization: `Bearer ${adminAuth.token}` };

      // 1. Seed Donor + Submitted Donation for Pharmacist Verification Detail
      const donorEmail = `i18n.donor.${tag}@example.com`;
      const donorAuth = await registerUserViaApi(donorCtx, {
        name: 'I18n Donor',
        email: donorEmail,
        phone: '9876544123',
        password,
        confirmPassword: password,
        role: 'donor',
        city: 'Pune',
        state: 'Maharashtra',
      });
      const donorHeaders = { Authorization: `Bearer ${donorAuth.token}` };

      const futureExpiry = new Date(Date.now() + 240 * 24 * 60 * 60 * 1000)
        .toISOString()
        .slice(0, 7);
      const draftRes = await donorCtx.post(`${API_URL}/donations`, {
        headers: donorHeaders,
        data: {
          items: [
            {
              name: `Dolo 650 ${tag}`,
              genericName: 'Paracetamol',
              manufacturer: 'Micro Labs',
              batchNumber: `B-${tag.slice(-5)}`,
              expiryDate: futureExpiry,
              quantity: 10,
              unit: 'strip',
              medicineType: 'tablet',
              packagingCondition: 'sealed',
              storageCondition: 'room_temperature',
              isPrescriptionOnly: false,
            },
          ],
          pickupAddress: {
            line1: '12 FC Road',
            city: 'Pune',
            state: 'Maharashtra',
            pincode: '411004',
          },
          location: { lat: 18.5204, lng: 73.8567 },
          contactPhone: '9876544123',
        },
      });
      expect(draftRes.status()).toBe(201);
      const draftBody = await draftRes.json();
      const donationId = draftBody.data._id;
      const medItemId = draftBody.data.items[0]._id;

      await donorCtx.post(`${API_URL}/donations/${donationId}/items/${medItemId}/photos`, {
        headers: donorHeaders,
        multipart: {
          photo: { name: 'strip.png', mimeType: 'image/png', buffer: VALID_PNG_BUFFER },
        },
      });
      const submitRes = await donorCtx.post(`${API_URL}/donations/${donationId}/submit`, {
        headers: donorHeaders,
        data: {
          declarations: {
            sealedAndUnused: true,
            storedProperly: true,
            notControlled: true,
            genuineInfo: true,
          },
        },
      });
      expect(submitRes.status()).toBe(200);

      // 2. Approved Pharmacist
      const pharmEmail = `i18n.pharm.${tag}@example.com`;
      const pharmReg = await registerUserViaApi(pharmCtx, {
        name: 'I18n Pharm',
        email: pharmEmail,
        phone: '9876544124',
        password,
        confirmPassword: password,
        role: 'pharmacist',
        city: 'Pune',
        licenseNumber: `MH-I18N-${tag.slice(-4)}`,
        pharmacyName: 'Pune Care Pharmacy',
        registrationState: 'Maharashtra',
      });
      await adminCtx.patch(`${API_URL}/admin/users/${pharmReg.user._id}/review`, {
        headers: adminHeaders,
        data: { decision: 'approved', note: 'Approved for i18n check' },
      });
      const pharmAuth = await loginViaApi(pharmCtx, pharmEmail, password);
      await pharmCtx.post(`${API_URL}/verification/donations/${donationId}/claim`, {
        headers: { Authorization: `Bearer ${pharmAuth.token}` },
      });

      // 3. Verified NGO
      const ngoEmail = `i18n.ngo.${tag}@example.com`;
      const ngoAuth = await registerUserViaApi(ngoCtx, {
        name: 'I18n NGO Coordinator',
        email: ngoEmail,
        phone: '9876544125',
        password,
        confirmPassword: password,
        role: 'ngo',
        city: 'Pune',
        organizationName: `Sahara Trust ${tag}`,
        designation: 'Coordinator',
      });
      const ngoHeaders = { Authorization: `Bearer ${ngoAuth.token}` };
      const orgRes = await ngoCtx.post(`${API_URL}/organizations`, {
        headers: ngoHeaders,
        data: {
          name: `Sahara Trust ${tag}`,
          type: 'ngo',
          registrationNumber: `NGO-${tag.slice(-5)}`,
          contactPerson: 'I18n NGO Coordinator',
          email: ngoEmail,
          phone: '9876544125',
          address: '44 Camp Road',
          city: 'Pune',
          state: 'Maharashtra',
          pincode: '411001',
          location: { lat: 18.5196, lng: 73.8553 },
        },
      });
      const orgId = (await orgRes.json()).data.organization._id;
      for (const docType of ['registration_certificate', 'id_proof']) {
        await ngoCtx.post(`${API_URL}/organizations/me/documents`, {
          headers: ngoHeaders,
          multipart: {
            type: docType,
            file: { name: `${docType}.png`, mimeType: 'image/png', buffer: VALID_PNG_BUFFER },
          },
        });
      }
      await ngoCtx.post(`${API_URL}/organizations/me/submit`, { headers: ngoHeaders });
      await adminCtx.patch(`${API_URL}/admin/organizations/${orgId}/review`, {
        headers: adminHeaders,
        data: { decision: 'verified', note: 'Verified for i18n check' },
      });

      // A) Donor: switcher persistence (topbar PATCH + Profile full buttons across reload) & Donate Wizard
      await page.setViewportSize({ width: 1280, height: 800 });
      await loginInBrowser(page, donorEmail, password);
      await page.waitForURL(/\/donor\/dashboard/, { timeout: 15000 });
      await page.locator('h1, h2').first().waitFor({ timeout: 15000 });

      const patchHiPromise = page.waitForResponse(
        (res) => res.url().includes('/api/users/me') && res.request().method() === 'PATCH'
      );
      await page.getByTestId('language-switcher').first().selectOption('hi');
      expect((await patchHiPromise).ok()).toBe(true);
      await assertDevanagariTypography(page, 'hi');

      await page.goto('/profile');
      await page.getByTestId('lang-btn-mr').waitFor({ timeout: 15000 });
      const patchMrPromise = page.waitForResponse(
        (res) => res.url().includes('/api/users/me') && res.request().method() === 'PATCH'
      );
      await page.getByTestId('lang-btn-mr').click();
      expect((await patchMrPromise).ok()).toBe(true);
      await page.reload();
      await page.locator('h1').first().waitFor({ timeout: 15000 });
      await expect(page.locator('html')).toHaveAttribute('lang', 'mr');
      expect(await page.evaluate(() => localStorage.getItem('mb_lang'))).toBe('mr');
      await assertDevanagariTypography(page, 'mr');
      await assertNoSevereAxeViolations(page, '/profile [mr @ 1280px]');

      // Test Donate Wizard across en, hi, mr, en-XA
      await checkRouteMultiLang({ page, route: '/donor/donate', slug: 'donate-wizard', loggedIn: true });

      // B) Pharmacist: Verification Detail
      await loginInBrowser(page, pharmEmail, password);
      await page.waitForURL(/\/pharmacist/, { timeout: 15000 });
      await page.locator('h1').first().waitFor({ timeout: 15000 });
      await checkRouteMultiLang({
        page,
        route: `/pharmacist/verification/${donationId}`,
        slug: 'verification-detail',
        loggedIn: true,
      });

      // C) Verified NGO: Find Medicines + Handover Scan
      await loginInBrowser(page, ngoEmail, password);
      await page.waitForURL(/\/ngo\/dashboard/, { timeout: 15000 });
      await page.locator('h1').first().waitFor({ timeout: 15000 });
      await checkRouteMultiLang({ page, route: '/ngo/find', slug: 'ngo-find', loggedIn: true });
      await checkRouteMultiLang({ page, route: '/ngo/handovers/scan', slug: 'handover-scan', loggedIn: true });

      // D) Admin: Analytics
      await loginInBrowser(page, ADMIN_EMAIL, ADMIN_PASSWORD);
      await page.waitForURL(/\/admin/, { timeout: 15000 });
      await page.locator('h1').first().waitFor({ timeout: 15000 });
      await checkRouteMultiLang({ page, route: '/admin/analytics', slug: 'admin-analytics', loggedIn: true });
    } finally {
      // Restore seeded admin preferredLanguage to 'en' so subsequent specs start in English
      try {
        const restoreAuth = await loginViaApi(adminCtx, ADMIN_EMAIL, ADMIN_PASSWORD);
        await adminCtx.patch(`${API_URL}/users/me`, {
          headers: { Authorization: `Bearer ${restoreAuth.token}` },
          data: { preferredLanguage: 'en' },
        });
      } catch {}
      await adminCtx.dispose();
      await donorCtx.dispose();
      await pharmCtx.dispose();
      await ngoCtx.dispose();
    }
  });
});

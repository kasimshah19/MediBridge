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

const CRON_SECRET = process.env.CRON_SECRET || 'qa_e2e_dummy_cron_secret_not_production';

test.describe('Statistical Demand Forecast E2E Flow', () => {
  test('fresh NGO/admin see Insufficient data with progress; after 7 real monthly requirements forecast appears, prefills requirement, 360px & Axe clean', async ({
    page,
    playwright,
  }) => {
    test.setTimeout(120000);
    const tag = uniqueTag();
    const password = 'Password123!';

    const adminCtx = await playwright.request.newContext();
    await loginViaApi(adminCtx, ADMIN_EMAIL, ADMIN_PASSWORD);

    // 1. Register & verify a fresh NGO organization
    const ngoEmail = `fc.e2e.ngo.${tag}@example.com`;
    const ngoPhone = `9${String(tag).slice(-9)}`;
    const ngoCtx = await playwright.request.newContext();
    await registerUserViaApi(ngoCtx, {
      name: 'Forecast Clinic Rep',
      email: ngoEmail,
      phone: ngoPhone,
      password,
      confirmPassword: password,
      role: 'ngo',
      city: 'Pune',
      designation: 'Medical Director',
      organizationName: `Forecast Clinic ${tag}`,
    });
    const ngoAuth = await loginViaApi(ngoCtx, ngoEmail, password);
    const ngoHeaders = { Authorization: `Bearer ${ngoAuth.token}` };

    // Submit org onboarding, upload docs, submit for review & admin verify
    const orgRes = await ngoCtx.post(`${API_URL}/organizations`, {
      headers: ngoHeaders,
      data: {
        name: `Forecast Clinic ${tag}`,
        type: 'ngo',
        registrationNumber: `REG-FC-${tag.slice(-6)}`,
        contactPerson: 'Forecast Clinic Rep',
        email: ngoEmail,
        phone: ngoPhone,
        address: '10 Health Lane',
        city: 'Pune',
        state: 'Maharashtra',
        pincode: '411001',
        location: { lat: 18.5204, lng: 73.8567 },
      },
    });
    expect(orgRes.status()).toBe(201);
    const orgId = (await orgRes.json()).data.organization._id;

    for (const docType of ['registration_certificate', 'id_proof']) {
      const upDoc = await ngoCtx.post(`${API_URL}/organizations/me/documents`, {
        headers: ngoHeaders,
        multipart: {
          type: docType,
          file: {
            name: `${docType}.png`,
            mimeType: 'image/png',
            buffer: VALID_PNG_BUFFER,
          },
        },
      });
      expect(upDoc.status()).toBe(201);
    }

    const subOrgRes = await ngoCtx.post(`${API_URL}/organizations/me/submit`, {
      headers: ngoHeaders,
    });
    expect(subOrgRes.status()).toBe(200);

    const verifyOrgRes = await adminCtx.patch(`${API_URL}/admin/organizations/${orgId}/review`, {
      data: { decision: 'verified', note: 'Verified for E2E forecast test' },
    });
    expect(verifyOrgRes.status()).toBe(200);

    // Refresh NGO login to pick up verified organizationId
    const verifiedNgoAuth = await loginViaApi(ngoCtx, ngoEmail, password);
    const verifiedNgoHeaders = { Authorization: `Bearer ${verifiedNgoAuth.token}` };

    // 2. Fresh NGO opens /ngo/forecast -> sees Insufficient data & progress (0 of 6 months collected)
    await loginInBrowser(page, ngoEmail, password);
    await expect(page).toHaveURL(/\/ngo/);

    await page.goto('/ngo/forecast');
    await expect(page.getByRole('heading', { name: 'Demand Forecast' })).toBeVisible();
    await expect(page.getByText(/Statistical estimate based on MediBridge activity/i).first()).toBeVisible();
    await expect(page.getByText(/0 of 6 months collected/i).first()).toBeVisible();
    await expect(page.getByText(/Insufficient data for a statistical estimate/i).first()).toBeVisible();

    // Check 360px layout + Axe accessibility
    const ngoAxe = await new AxeBuilder({ page })
      .include('main')
      .withTags(['wcag2a', 'wcag2aa'])
      .analyze();
    expect(ngoAxe.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious')).toEqual([]);

    await page.setViewportSize({ width: 360, height: 800 });
    const hasOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 2
    );
    expect(hasOverflow).toBe(false);
    await page.setViewportSize({ width: 1280, height: 800 });

    // NGO cannot open /admin/forecast
    await page.goto('/admin/forecast');
    await expect(page).not.toHaveURL(/\/admin\/forecast/);

    // 3. Create 7 real requirements & assign historical months via non-prod ALLOW_DEV_TIME_TRAVEL helper
    const quantities = [15, 20, 25, 30, 35, 40, 45];
    for (let i = 0; i < quantities.length; i += 1) {
      const reqCreate = await ngoCtx.post(`${API_URL}/requirements`, {
        headers: verifiedNgoHeaders,
        data: {
          medicineName: 'Amoxicillin 500mg',
          genericName: 'Amoxicillin',
          quantityNeeded: quantities[i],
          unit: 'strip',
          urgency: 'routine',
        },
      });
      expect(reqCreate.status()).toBe(201);
      const reqId = (await reqCreate.json()).data.requirement._id;

      const d = new Date();
      d.setUTCDate(10);
      d.setUTCMonth(d.getUTCMonth() - (quantities.length - 1 - i));

      const backdateRes = await adminCtx.post(`${API_URL}/internal/test/backdate-requirement`, {
        headers: { 'x-cron-secret': CRON_SECRET },
        data: { requirementId: reqId, createdAt: d.toISOString() },
      });
      expect(backdateRes.status()).toBe(200);
    }

    // 4. Reload /ngo/forecast -> forecast appears with reliability, accuracy, and prefill action
    await page.goto('/ngo/forecast');
    await expect(page.getByText(/Minimum threshold met/i)).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Amoxicillin 500mg' })).toBeVisible();
    await expect(page.getByText(/Historical accuracy check/i)).toBeVisible();

    await page.getByRole('button', { name: /Create requirement from estimate/i }).click();
    await expect(page).toHaveURL(/\/ngo\/requirements/);
    await expect(page.getByPlaceholder('e.g. Paracetamol 500mg, Amoxicillin...')).toHaveValue('Amoxicillin 500mg');

    // 5. Admin checks /admin/forecast -> sees platform forecast, honesty notice & Axe clean
    await loginInBrowser(page, ADMIN_EMAIL, ADMIN_PASSWORD);
    await expect(page).toHaveURL(/\/admin/);
    await page.goto('/admin/forecast');
    await expect(page.getByRole('heading', { name: 'Demand Forecast' })).toBeVisible();
    await expect(page.getByText('Amoxicillin 500mg').first()).toBeVisible();

    const adminAxe = await new AxeBuilder({ page })
      .include('main')
      .withTags(['wcag2a', 'wcag2aa'])
      .analyze();
    expect(adminAxe.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious')).toEqual([]);

    await adminCtx.dispose();
    await ngoCtx.dispose();
  });
});

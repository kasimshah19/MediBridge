import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {
  API_URL,
  BASE_URL,
  ADMIN_EMAIL,
  ADMIN_PASSWORD,
  loginInBrowser,
  loginViaApi,
  registerUserViaApi,
  uniqueTag,
  VALID_PNG_BUFFER,
} from '../helpers/e2eHelper.js';

async function createDonorWithRejectedItem({ playwright }) {
  const donorCtx = await playwright.request.newContext();
  const tag = uniqueTag('p7').slice(-6);
  const donorEmail = `p7.donor.${tag}@example.com`;
  const password = 'Password123!';

  const donorAuth = await registerUserViaApi(donorCtx, {
    name: `Kavita ${tag} Joshi`,
    email: donorEmail,
    phone: '9876507077',
    password,
    confirmPassword: password,
    role: 'donor',
    city: 'Pune',
  });
  const donorHeaders = { Authorization: `Bearer ${donorAuth.token}` };

  // Opened strip with valid date gets screening-rejected -> status 'rejected', eligible for disposal
  const futureExpiry = new Date(Date.now() + 180 * 24 * 60 * 60 * 1000).toISOString().slice(0, 7);
  const draftRes = await donorCtx.post(`${API_URL}/donations`, {
    headers: donorHeaders,
    data: {
      items: [
        {
          name: `Rejected Strip ${tag}`,
          genericName: 'Ibuprofen',
          manufacturer: 'Cipla',
          batchNumber: `P7B-${tag}`,
          expiryDate: futureExpiry,
          quantity: 2,
          unit: 'strip',
          medicineType: 'tablet',
          packagingCondition: 'opened',
          storageCondition: 'room_temperature',
          isPrescriptionOnly: false,
        },
      ],
      pickupAddress: {
        line1: '18 FC Road',
        area: 'Deccan',
        city: 'Pune',
        district: 'Pune',
        state: 'Maharashtra',
        pincode: '411004',
      },
      preferredTimeSlot: 'Morning 10:00 - 12:00',
      location: { lat: 18.5204, lng: 73.8567 },
      contactPhone: '9876507077',
    },
  });
  expect(draftRes.status()).toBe(201);
  const draftData = (await draftRes.json()).data;
  const donationId = draftData._id;
  const medItem = draftData.items[0];

  expect(
    (
      await donorCtx.post(`${API_URL}/donations/${donationId}/items/${medItem._id}/photos`, {
        headers: donorHeaders,
        multipart: {
          photo: { name: 'med.png', mimeType: 'image/png', buffer: VALID_PNG_BUFFER },
        },
      })
    ).status()
  ).toBe(201);

  expect(
    (
      await donorCtx.post(`${API_URL}/donations/${donationId}/submit`, {
        headers: donorHeaders,
        data: {
          declarations: {
            sealedAndUnused: true,
            storedProperly: true,
            notControlled: true,
            genuineInfo: true,
          },
        },
      })
    ).status()
  ).toBe(200);

  await donorCtx.dispose();
  return { tag, donorEmail, password, donationId };
}

test('Part 7 E2E: admin curates disposal point, donor finds it & logs self-declared disposal, /disposal directory (en/hi/mr, 360px, WCAG AA)', async ({
  browser,
  playwright,
}) => {
  test.setTimeout(150000);
  const scenario = await createDonorWithRejectedItem({ playwright });
  const pointName = `Deccan Pharmacy Drop ${scenario.tag}`;

  const consoleErrors = [];
  const pageErrors = [];

  // 1. Public /disposal checks guidance disclaimer & zero-fake-data state before any admin adds points (if empty) or general load
  const pubContext = await browser.newContext();
  const pubPage = await pubContext.newPage();
  pubPage.on('console', (m) => {
    if (m.type() === 'error') consoleErrors.push(m.text());
  });
  pubPage.on('pageerror', (err) => pageErrors.push(String(err)));

  await pubPage.goto(`${BASE_URL}/disposal`, { waitUntil: 'networkidle' });
  await expect(
    pubPage.getByText(/General guidance only\. Follow your local authorities' rules\./i)
  ).toBeVisible({ timeout: 15000 });

  // 2. Admin logs in, navigates to /admin/disposal-points, creates a curated point
  const adminContext = await browser.newContext();
  const adminPage = await adminContext.newPage();
  adminPage.on('console', (m) => {
    if (m.type() === 'error') consoleErrors.push(m.text());
  });
  adminPage.on('pageerror', (err) => pageErrors.push(String(err)));

  await loginInBrowser(adminPage, ADMIN_EMAIL, ADMIN_PASSWORD);
  await adminPage.waitForURL((u) => u.pathname.includes('/admin/'), { timeout: 20000 });
  await adminPage.goto(`${BASE_URL}/admin/disposal-points`, { waitUntil: 'networkidle' });

  await adminPage.getByRole('button', { name: /Add disposal point/i }).click();
  await adminPage.locator('#dp-name').fill(pointName);
  await adminPage.locator('#dp-type').selectOption('pharmacy');
  await adminPage.locator('#dp-address').fill('25 Fergusson College Rd');
  await adminPage.locator('#dp-city').fill('Pune');
  await adminPage.locator('#dp-state').fill('Maharashtra');
  await adminPage.locator('#dp-pincode').fill('411004');
  await adminPage.locator('#dp-hours').fill('09:00 - 20:00');
  await adminPage.locator('#dp-notes').fill('Accepts expired strips and bottles.');
  await adminPage
    .locator('#dp-ver-notes')
    .fill('Confirmed desk acceptance by phone with licensed pharmacy manager');
  await adminPage.getByRole('button', { name: /^Save$/i }).click();

  await expect(adminPage.getByText(pointName)).toBeVisible({ timeout: 15000 });

  // 3. Donor opens donation detail -> sees Dispose safely card -> finds newly curated point -> self-declares disposal
  const donorContext = await browser.newContext();
  const donorPage = await donorContext.newPage();
  donorPage.on('console', (m) => {
    if (m.type() === 'error') consoleErrors.push(m.text());
  });
  donorPage.on('pageerror', (err) => pageErrors.push(String(err)));

  await loginInBrowser(donorPage, scenario.donorEmail, scenario.password);
  await donorPage.waitForURL((u) => u.pathname.includes('/donor/'), { timeout: 20000 });
  await donorPage.goto(`${BASE_URL}/donor/donations/${scenario.donationId}`, {
    waitUntil: 'networkidle',
  });

  const disposalCard = donorPage.getByTestId('safe-disposal-card');
  await expect(disposalCard).toBeVisible({ timeout: 15000 });
  await expect(disposalCard.getByText(pointName).first()).toBeVisible({ timeout: 15000 });

  await disposalCard.getByLabel(/Curated disposal point/i).selectOption({ label: `${pointName} (Pune)` });
  await disposalCard.locator('input[type="checkbox"]').last().check();
  await disposalCard.getByRole('button', { name: /Confirm self-declared disposal/i }).click();

  await expect(donorPage.getByText(/Self-declared disposal recorded \(DSP-/i)).toBeVisible({
    timeout: 15000,
  });
  await expect(
    donorPage.getByTestId('safe-disposal-card').getByText(/Self-declared disposal has been logged/i)
  ).toBeVisible({ timeout: 15000 });

  // 4. Donor visits /disposal, checks point listing, Report incorrect info button, 3 languages, WCAG AA & 360px
  await donorPage.goto(`${BASE_URL}/disposal`, { waitUntil: 'networkidle' });
  await expect(donorPage.getByText(pointName).first()).toBeVisible({ timeout: 15000 });
  await expect(donorPage.getByRole('button', { name: /Report incorrect info/i }).first()).toBeVisible();

  // Admin checks /admin/disposal Records tab sees DSP record with first name + city (no surname Joshi)
  await adminPage.goto(`${BASE_URL}/admin/disposal`, { waitUntil: 'networkidle' });
  await expect(adminPage.getByText(/DSP-\d{4}-\d{6}/).first()).toBeVisible({ timeout: 15000 });
  await expect(adminPage.getByText(`Kavita (Pune)`).first()).toBeVisible({ timeout: 10000 });
  await expect(adminPage.getByText('Joshi')).toHaveCount(0);

  // Switch en / hi / mr on /disposal
  const langSelect = donorPage.locator('select[aria-label]').first();
  if (await langSelect.count()) {
    await langSelect.selectOption('hi');
    await expect(donorPage.getByRole('heading', { level: 1 })).toContainText(
      /सुरक्षित निपटान और टेक-बैक केंद्र/
    );
    await langSelect.selectOption('mr');
    await expect(donorPage.getByRole('heading', { level: 1 })).toContainText(
      'सुरक्षित विल्हेवाट आणि टेक-बॅक केंद्रे'
    );
    await langSelect.selectOption('en');
  }

  // WCAG AA check on /disposal and /admin/disposal-points
  const axePublic = await new AxeBuilder({ page: donorPage })
    .withTags(['wcag2a', 'wcag2aa'])
    .analyze();
  expect(
    axePublic.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious')
  ).toEqual([]);

  const axeAdmin = await new AxeBuilder({ page: adminPage })
    .withTags(['wcag2a', 'wcag2aa'])
    .analyze();
  expect(
    axeAdmin.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious')
  ).toEqual([]);

  // 360px mobile zero overflow check
  await donorPage.setViewportSize({ width: 360, height: 800 });
  const donorOverflow = await donorPage.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth + 1
  );
  expect(donorOverflow).toBe(false);

  expect(pageErrors).toEqual([]);
  expect(consoleErrors).toEqual([]);

  await pubContext.close();
  await adminContext.close();
  await donorContext.close();
});

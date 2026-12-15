import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {
  API_URL,
  BASE_URL,
  ADMIN_EMAIL,
  ADMIN_PASSWORD,
  loginViaApi,
  registerUserViaApi,
  uniqueTag,
  VALID_PNG_BUFFER,
} from '../helpers/e2eHelper.js';

async function setupPublicImpactScenario({ playwright }) {
  const adminCtx = await playwright.request.newContext();
  const donorCtx = await playwright.request.newContext();
  const pharmCtx = await playwright.request.newContext();
  const ngoCtx = await playwright.request.newContext();

  const tag = uniqueTag('p8');
  const donorEmail = `p8.donor.${tag}@example.com`;
  const pharmEmail = `p8.pharm.${tag}@example.com`;
  const ngoEmail = `p8.ngo.${tag}@example.com`;
  const password = 'Password123!';

  const adminAuth = await loginViaApi(adminCtx, ADMIN_EMAIL, ADMIN_PASSWORD);
  const adminHeaders = { Authorization: `Bearer ${adminAuth.token}` };

  const donorAuth = await registerUserViaApi(donorCtx, {
    name: `Aarav ${tag} Donor`,
    email: donorEmail,
    phone: '9876508011',
    password,
    confirmPassword: password,
    role: 'donor',
    city: 'Pune',
  });
  const donorHeaders = { Authorization: `Bearer ${donorAuth.token}` };

  const futureExpiry = new Date(Date.now() + 210 * 24 * 60 * 60 * 1000).toISOString().slice(0, 7);
  const draftRes = await donorCtx.post(`${API_URL}/donations`, {
    headers: donorHeaders,
    data: {
      items: [
        {
          name: `Paracetamol ${tag}`,
          genericName: 'Paracetamol',
          manufacturer: 'Cipla',
          batchNumber: `P8A-${tag.slice(-5)}`,
          expiryDate: futureExpiry,
          quantity: 6,
          unit: 'strip',
          medicineType: 'tablet',
          packagingCondition: 'sealed',
          storageCondition: 'room_temperature',
          isPrescriptionOnly: false,
        },
        {
          name: `Opened Strip ${tag}`,
          genericName: 'Ibuprofen',
          manufacturer: 'Sun Pharma',
          batchNumber: `P8B-${tag.slice(-5)}`,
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
      contactPhone: '9876508011',
    },
  });
  expect(draftRes.status()).toBe(201);
  const draftData = (await draftRes.json()).data;
  const donationId = draftData._id;
  const goodItem = draftData.items[0];
  const badItem = draftData.items[1];

  for (const item of [goodItem, badItem]) {
    expect(
      (
        await donorCtx.post(`${API_URL}/donations/${donationId}/items/${item._id}/photos`, {
          headers: donorHeaders,
          multipart: {
            photo: { name: 'med.png', mimeType: 'image/png', buffer: VALID_PNG_BUFFER },
          },
        })
      ).status()
    ).toBe(201);
  }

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

  const pharmAuth = await registerUserViaApi(pharmCtx, {
    name: `Pharm ${tag}`,
    email: pharmEmail,
    phone: '9876508022',
    password,
    confirmPassword: password,
    role: 'pharmacist',
    city: 'Pune',
    licenseNumber: `MH-P8-${tag.slice(-6)}`,
    pharmacyName: 'CarePlus Pharmacy',
    registrationState: 'Maharashtra',
  });
  expect(
    (
      await adminCtx.patch(`${API_URL}/admin/users/${pharmAuth.user._id}/review`, {
        headers: adminHeaders,
        data: { decision: 'approved', note: 'Approved for Part 8 E2E' },
      })
    ).status()
  ).toBe(200);

  const pharmApproved = await loginViaApi(pharmCtx, pharmEmail, password);
  const pharmHeaders = { Authorization: `Bearer ${pharmApproved.token}` };
  expect(
    (
      await pharmCtx.post(`${API_URL}/verification/donations/${donationId}/claim`, {
        headers: pharmHeaders,
      })
    ).status()
  ).toBe(200);
  expect(
    (
      await pharmCtx.post(`${API_URL}/verification/items/${goodItem._id}/decision`, {
        headers: pharmHeaders,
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
      })
    ).status()
  ).toBe(200);

  const ngoAuth = await registerUserViaApi(ngoCtx, {
    name: `NGO Coord ${tag}`,
    email: ngoEmail,
    phone: '9876508033',
    password,
    confirmPassword: password,
    role: 'ngo',
    city: 'Pune',
    organizationName: `Seva Clinic ${tag}`,
    designation: 'Coordinator',
  });
  const ngoHeaders = { Authorization: `Bearer ${ngoAuth.token}` };

  const orgRes = await ngoCtx.post(`${API_URL}/organizations`, {
    headers: ngoHeaders,
    data: {
      name: `Seva Clinic ${tag}`,
      type: 'ngo',
      registrationNumber: `REG8-${tag.slice(-6)}`,
      contactPerson: `NGO Coord ${tag}`,
      email: ngoEmail,
      phone: '9876508033',
      address: '44 Clinic Marg',
      city: 'Pune',
      state: 'Maharashtra',
      pincode: '411005',
      location: { lat: 18.5308, lng: 73.8475 },
    },
  });
  expect(orgRes.status()).toBe(201);
  const orgId = (await orgRes.json()).data.organization._id;

  for (const docType of ['registration_certificate', 'id_proof']) {
    expect(
      (
        await ngoCtx.post(`${API_URL}/organizations/me/documents`, {
          headers: ngoHeaders,
          multipart: {
            type: docType,
            file: { name: `${docType}.png`, mimeType: 'image/png', buffer: VALID_PNG_BUFFER },
          },
        })
      ).status()
    ).toBe(201);
  }
  expect(
    (await ngoCtx.post(`${API_URL}/organizations/me/submit`, { headers: ngoHeaders })).status()
  ).toBe(200);
  expect(
    (
      await adminCtx.patch(`${API_URL}/admin/organizations/${orgId}/review`, {
        headers: adminHeaders,
        data: { decision: 'verified', note: 'Verified for Part 8 E2E' },
      })
    ).status()
  ).toBe(200);

  const verifiedNgo = await loginViaApi(ngoCtx, ngoEmail, password);
  const verifiedNgoHeaders = { Authorization: `Bearer ${verifiedNgo.token}` };

  const claimRes = await ngoCtx.post(`${API_URL}/claims`, {
    headers: verifiedNgoHeaders,
    data: {
      donationId,
      medicineIds: [goodItem._id],
      message: 'Need for OPD',
    },
  });
  expect(claimRes.status()).toBe(201);
  const claimId = (await claimRes.json()).data.claim._id;

  expect(
    (
      await donorCtx.post(`${API_URL}/claims/${claimId}/accept`, {
        headers: donorHeaders,
        data: { note: 'Accepted for Part 8 E2E' },
      })
    ).status()
  ).toBe(200);

  const transfersRes = await donorCtx.get(`${API_URL}/transfers/my`, { headers: donorHeaders });
  expect(transfersRes.status()).toBe(200);
  const transfer = (await transfersRes.json()).data.transfers[0];

  const tokenRes = await donorCtx.post(`${API_URL}/transfers/${transfer._id}/handover-token`, {
    headers: donorHeaders,
    data: {},
  });
  expect(tokenRes.status()).toBe(200);
  const rawToken = (await tokenRes.json()).data.token;

  expect(
    (
      await ngoCtx.post(`${API_URL}/transfers/handover/lookup`, {
        headers: verifiedNgoHeaders,
        data: { code: transfer.transferCode, transferCode: transfer.transferCode, token: rawToken },
      })
    ).status()
  ).toBe(200);

  const receiveRes = await ngoCtx.post(`${API_URL}/transfers/${transfer._id}/receive`, {
    headers: verifiedNgoHeaders,
    data: {
      token: rawToken,
      items: [
        {
          medicineId: goodItem._id,
          decision: 'received',
          receivedQuantity: 6,
          checklist: {
            packagingIntact: true,
            batchMatches: true,
            expiryMatches: true,
            quantityMatches: true,
          },
          labelVerified: true,
          note: 'Received completely',
        },
      ],
    },
  });
  expect(receiveRes.status()).toBe(200);

  await adminCtx.dispose();
  await donorCtx.dispose();
  await pharmCtx.dispose();
  await ngoCtx.dispose();

  return { tag };
}

test('Part 8 E2E: Home Live Impact strip links to /impact, real aggregates, chart, methodology, CSV download (en/hi/mr, 360px, WCAG AA)', async ({
  browser,
  playwright,
}) => {
  test.setTimeout(150000);
  await setupPublicImpactScenario({ playwright });

  const consoleErrors = [];
  const pageErrors = [];

  const context = await browser.newContext({ acceptDownloads: true });
  const page = await context.newPage();
  await page.addInitScript(() => {
    window.__mbCls = 0;
    try {
      const po = new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          if (!entry.hadRecentInput) {
            window.__mbCls += entry.value;
          }
        }
      });
      po.observe({ type: 'layout-shift', buffered: true });
    } catch {}
  });
  page.on('console', (m) => {
    if (m.type() === 'error') consoleErrors.push(m.text());
  });
  page.on('pageerror', (err) => pageErrors.push(String(err)));

  // 1. Home Live Impact strip reuses /api/public/impact and links to /impact
  await page.goto(`${BASE_URL}/`, { waitUntil: 'networkidle' });
  await expect(page.getByRole('heading', { name: /Live platform impact/i })).toBeVisible({
    timeout: 15000,
  });
  await page.getByRole('link', { name: /View public impact/i }).first().click();
  await page.waitForURL((u) => u.pathname === '/impact', { timeout: 15000 });

  // Switch to uncached 6-month window if ?months=12 was cached in zero-state by earlier specs
  await page.getByRole('button', { name: '6 months' }).click();

  // 2. /impact displays hero metrics, donor-declared & safety sections, chart & methodology accordion
  await expect(page.getByRole('heading', { level: 1, name: /Public impact dashboard/i })).toBeVisible({
    timeout: 15000,
  });
  await expect(page.getByText(/Units as declared by donors/i).first()).toBeVisible();
  await expect(page.getByText(/items were stopped before reaching a patient/i)).toBeVisible();
  await expect(page.getByRole('heading', { name: /Monthly platform activity/i })).toBeVisible();
  await expect(page.locator('.recharts-wrapper').first()).toBeVisible({ timeout: 10000 });

  // First "How we count" accordion item is open by default; clicking another expands it
  await expect(
    page.getByText(/rather than converting them into estimated rupee values/i)
  ).toBeVisible();
  await page
    .getByRole('button', {
      name: /Why does 'Cities covered' or 'Average days' sometimes show lower numbers/i,
    })
    .click();
  await expect(
    page.getByText(/fewer than 3 contributing records are suppressed/i)
  ).toBeVisible();

  // 3. CSV download triggers cleanly
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: /Download impact aggregates as CSV/i }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe('medibridge-impact-6m.csv');

  // Check direct /impact navigation CLS cleanly before language font-swap interactions
  await page.evaluate(() => {
    window.__mbCls = 0;
  });
  await page.goto(`${BASE_URL}/impact`, { waitUntil: 'networkidle' });
  await expect(page.getByRole('heading', { level: 1, name: /Public impact dashboard/i })).toBeVisible({
    timeout: 15000,
  });
  const directCls = await page.evaluate(() => window.__mbCls || 0);
  expect(directCls).toBeLessThan(0.1);
  await page.getByRole('button', { name: '6 months' }).click();
  await expect(page.locator('.recharts-wrapper').first()).toBeVisible({ timeout: 10000 });

  // 4. Switch languages en -> hi -> mr -> en
  const langSelect = page.locator('select[data-testid="language-switcher"] >> visible=true').first();
  await langSelect.selectOption('hi');
  await expect(page.getByRole('heading', { level: 1 })).toContainText(
    'सार्वजनिक प्रभाव डैशबोर्ड'
  );
  await langSelect.selectOption('mr');
  await expect(page.getByRole('heading', { level: 1 })).toContainText(
    'सार्वजनिक प्रभाव डॅशबोर्ड'
  );
  await langSelect.selectOption('en');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Public impact dashboard');

  // 5. WCAG AA accessibility check
  const axeResult = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa'])
    .analyze();
  expect(
    axeResult.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious')
  ).toEqual([]);

  // 6. 360px mobile zero overflow
  await page.setViewportSize({ width: 360, height: 800 });
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth + 1
  );
  expect(overflow).toBe(false);

  expect(pageErrors).toEqual([]);
  expect(consoleErrors).toEqual([]);

  await context.close();
});

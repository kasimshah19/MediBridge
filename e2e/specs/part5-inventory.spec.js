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

async function setupCompletedHandoverScenario({ playwright }) {
  const adminCtx = await playwright.request.newContext();
  const donorCtx = await playwright.request.newContext();
  const pharmCtx = await playwright.request.newContext();
  const ngoCtx = await playwright.request.newContext();

  const tag = uniqueTag('p5');
  const donorEmail = `p5.donor.${tag}@example.com`;
  const pharmEmail = `p5.pharm.${tag}@example.com`;
  const ngoEmail = `p5.ngo.${tag}@example.com`;
  const password = 'Password123!';

  const adminAuth = await loginViaApi(adminCtx, ADMIN_EMAIL, ADMIN_PASSWORD);
  const adminHeaders = { Authorization: `Bearer ${adminAuth.token}` };

  const donorAuth = await registerUserViaApi(donorCtx, {
    name: `Donor ${tag}`,
    email: donorEmail,
    phone: '9876501011',
    password,
    confirmPassword: password,
    role: 'donor',
    city: 'Pune',
  });
  const donorHeaders = { Authorization: `Bearer ${donorAuth.token}` };

  const futureExpiry = new Date(Date.now() + 210 * 24 * 60 * 60 * 1000).toISOString().slice(0, 7);
  const medName = `Azithromycin ${tag}`;
  const draftRes = await donorCtx.post(`${API_URL}/donations`, {
    headers: donorHeaders,
    data: {
      items: [
        {
          name: medName,
          genericName: 'Azithromycin',
          manufacturer: 'Cipla',
          batchNumber: `P5B-${tag.slice(-5)}`,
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
        line1: '18 Camp Road',
        area: 'Camp',
        city: 'Pune',
        district: 'Pune',
        state: 'Maharashtra',
        pincode: '411001',
      },
      preferredTimeSlot: 'Morning 10:00 - 12:00',
      location: { lat: 18.5204, lng: 73.8567 },
      contactPhone: '9876501011',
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

  const pharmAuth = await registerUserViaApi(pharmCtx, {
    name: `Pharm ${tag}`,
    email: pharmEmail,
    phone: '9876502022',
    password,
    confirmPassword: password,
    role: 'pharmacist',
    city: 'Pune',
    licenseNumber: `MH-PH-${tag.slice(-6)}`,
    pharmacyName: 'CarePlus Pharmacy',
    registrationState: 'Maharashtra',
  });
  expect(
    (
      await adminCtx.patch(`${API_URL}/admin/users/${pharmAuth.user._id}/review`, {
        headers: adminHeaders,
        data: { decision: 'approved', note: 'Approved for Part 5 E2E' },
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
      await pharmCtx.post(`${API_URL}/verification/items/${medItem._id}/decision`, {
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
    phone: '9876503033',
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
      registrationNumber: `REG-${tag.slice(-6)}`,
      contactPerson: `NGO Coord ${tag}`,
      email: ngoEmail,
      phone: '9876503033',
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
  expect((await ngoCtx.post(`${API_URL}/organizations/me/submit`, { headers: ngoHeaders })).status()).toBe(200);
  expect(
    (
      await adminCtx.patch(`${API_URL}/admin/organizations/${orgId}/review`, {
        headers: adminHeaders,
        data: { decision: 'verified', note: 'Verified for Part 5 E2E' },
      })
    ).status()
  ).toBe(200);

  const verifiedNgo = await loginViaApi(ngoCtx, ngoEmail, password);
  const verifiedNgoHeaders = { Authorization: `Bearer ${verifiedNgo.token}` };

  const claimRes = await ngoCtx.post(`${API_URL}/claims`, {
    headers: verifiedNgoHeaders,
    data: {
      donationId,
      medicineIds: [medItem._id],
      message: 'Need for outpatient clinic',
    },
  });
  expect(claimRes.status()).toBe(201);
  const claimId = (await claimRes.json()).data.claim._id;

  const acceptRes = await donorCtx.post(`${API_URL}/claims/${claimId}/accept`, {
    headers: donorHeaders,
    data: { note: 'Accepted for Part 5 E2E' },
  });
  expect(acceptRes.status()).toBe(200);

  const transfersRes = await donorCtx.get(`${API_URL}/transfers/my`, { headers: donorHeaders });
  expect(transfersRes.status()).toBe(200);
  const transfer = (await transfersRes.json()).data.transfers[0];

  // Issue handover token as donor -> lookup & receive as NGO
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
          medicineId: medItem._id,
          decision: 'received',
          receivedQuantity: 8,
          checklist: {
            packagingIntact: true,
            batchMatches: true,
            expiryMatches: true,
            quantityMatches: true,
          },
          labelVerified: true,
          note: 'Checked at clinic reception',
        },
      ],
    },
  });
  expect(receiveRes.status()).toBe(200);

  await adminCtx.dispose();
  await donorCtx.dispose();
  await pharmCtx.dispose();
  await ngoCtx.dispose();

  return { ngoEmail, password, medName, orgName: `Seva Clinic ${tag}` };
}

test('Part 5 E2E: handover -> NGO inventory dispense -> write-off -> CSV report -> Admin overview, a11y & 360px mobile', async ({
  browser,
  playwright,
}) => {
  test.setTimeout(120000);
  const { ngoEmail, password, medName, orgName } = await setupCompletedHandoverScenario({
    playwright,
  });

  const ngoContext = await browser.newContext();
  const page = await ngoContext.newPage();
  const consoleErrors = [];
  const pageErrors = [];
  page.on('console', (m) => {
    if (m.type() === 'error') consoleErrors.push(m.text());
  });
  page.on('pageerror', (err) => pageErrors.push(String(err)));

  await loginInBrowser(page, ngoEmail, password);
  await page.waitForURL((u) => u.pathname.includes('/ngo/'), { timeout: 20000 });
  await page.goto(`${BASE_URL}/ngo/inventory`, { waitUntil: 'networkidle' });

  await expect(page.getByText(medName).first()).toBeVisible({ timeout: 15000 });
  await expect(page.getByText('8 / 8 strip').first()).toBeVisible();

  // Dispense 3 strips
  await page.getByRole('button', { name: /Dispense/i }).first().click();
  await page.locator('#dispense-qty').fill('3');
  await page.locator('#dispense-note').fill('Morning outpatient OPD batch');
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: /Confirm dispense/i }).click();

  await expect(page.getByText('5 / 8 strip').first()).toBeVisible({ timeout: 15000 });

  // Write off remaining 5 strips -> moves out of In stock tab
  await page.getByRole('button', { name: /Write off/i }).first().click();
  await page.getByRole('button', { name: /Confirm write-off/i }).click();
  await expect(page.getByText(/Stock write-off recorded/i)).toBeVisible({ timeout: 10000 });

  // Switch to All lots tab to verify Empty 0 / 8 strip
  await page.getByRole('button', { name: /^All lots/i }).click();
  await expect(page.getByText('0 / 8 strip').first()).toBeVisible({ timeout: 10000 });

  // Download CSV report
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: /Download CSV/i }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toContain('medibridge-inventory');

  // Verify en / hi / mr rendering on NGO Inventory page
  const langSelect = page.locator('select[aria-label]').first();
  if (await langSelect.count()) {
    await langSelect.selectOption('hi');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('इन्वेंटरी');
    await langSelect.selectOption('mr');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('साठा');
    await langSelect.selectOption('en');
  }

  // WCAG & 360px overflow check
  const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  const bad = axe.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious');
  expect(bad).toEqual([]);

  await page.setViewportSize({ width: 360, height: 800 });
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth + 1
  );
  expect(overflow).toBe(false);

  // Admin inventory overview check
  const adminContext = await browser.newContext();
  const adminPage = await adminContext.newPage();
  await loginInBrowser(adminPage, ADMIN_EMAIL, ADMIN_PASSWORD);
  await adminPage.waitForURL((u) => u.pathname.includes('/admin/'), { timeout: 20000 });
  await adminPage.goto(`${BASE_URL}/admin/inventory`, { waitUntil: 'networkidle' });
  await expect(adminPage.getByText(orgName).first()).toBeVisible({ timeout: 15000 });

  expect(pageErrors).toEqual([]);
  expect(consoleErrors).toEqual([]);

  await ngoContext.close();
  await adminContext.close();
});

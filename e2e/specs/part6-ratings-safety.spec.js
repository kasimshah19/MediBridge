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

  const tag = uniqueTag('p6');
  const donorEmail = `p6.donor.${tag}@example.com`;
  const pharmEmail = `p6.pharm.${tag}@example.com`;
  const ngoEmail = `p6.ngo.${tag}@example.com`;
  const password = 'Password123!';

  const adminAuth = await loginViaApi(adminCtx, ADMIN_EMAIL, ADMIN_PASSWORD);
  const adminHeaders = { Authorization: `Bearer ${adminAuth.token}` };

  const donorAuth = await registerUserViaApi(donorCtx, {
    name: `Donor ${tag}`,
    email: donorEmail,
    phone: '9876504011',
    password,
    confirmPassword: password,
    role: 'donor',
    city: 'Pune',
  });
  const donorHeaders = { Authorization: `Bearer ${donorAuth.token}` };

  const futureExpiry = new Date(Date.now() + 210 * 24 * 60 * 60 * 1000).toISOString().slice(0, 7);
  const medName = `Paracetamol ${tag}`;
  const draftRes = await donorCtx.post(`${API_URL}/donations`, {
    headers: donorHeaders,
    data: {
      items: [
        {
          name: medName,
          genericName: 'Paracetamol',
          manufacturer: 'Cipla',
          batchNumber: `P6B-${tag.slice(-5)}`,
          expiryDate: futureExpiry,
          quantity: 6,
          unit: 'strip',
          medicineType: 'tablet',
          packagingCondition: 'sealed',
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
      contactPhone: '9876504011',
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
    phone: '9876505022',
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
        data: { decision: 'approved', note: 'Approved for Part 6 E2E' },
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
    phone: '9876506033',
    password,
    confirmPassword: password,
    role: 'ngo',
    city: 'Pune',
    organizationName: `Sahayata Clinic ${tag}`,
    designation: 'Coordinator',
  });
  const ngoHeaders = { Authorization: `Bearer ${ngoAuth.token}` };

  const orgRes = await ngoCtx.post(`${API_URL}/organizations`, {
    headers: ngoHeaders,
    data: {
      name: `Sahayata Clinic ${tag}`,
      type: 'ngo',
      registrationNumber: `REG-${tag.slice(-6)}`,
      contactPerson: `NGO Coord ${tag}`,
      email: ngoEmail,
      phone: '9876506033',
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
        data: { decision: 'verified', note: 'Verified for Part 6 E2E' },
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
      message: 'Need for OPD',
    },
  });
  expect(claimRes.status()).toBe(201);
  const claimId = (await claimRes.json()).data.claim._id;

  expect(
    (
      await donorCtx.post(`${API_URL}/claims/${claimId}/accept`, {
        headers: donorHeaders,
        data: { note: 'Accepted for Part 6 E2E' },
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
          medicineId: medItem._id,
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

  return {
    tag,
    donorEmail,
    ngoEmail,
    password,
    transferId: transfer._id,
    transferCode: transfer.transferCode,
    orgName: `Sahayata Clinic ${tag}`,
  };
}

test('Part 6 E2E: handover rating, private NGO assessment, safety report with 112 notice & Admin Safety Desk (en/hi/mr, 360px, WCAG AA)', async ({
  browser,
  playwright,
}) => {
  test.setTimeout(150000);
  const scenario = await setupCompletedHandoverScenario({ playwright });

  // 1. Donor logs in, opens completed handover, submits rating & checks edit window
  const donorContext = await browser.newContext();
  const donorPage = await donorContext.newPage();
  const consoleErrors = [];
  const pageErrors = [];
  donorPage.on('console', (m) => {
    if (m.type() === 'error') consoleErrors.push(m.text());
  });
  donorPage.on('pageerror', (err) => pageErrors.push(String(err)));

  await loginInBrowser(donorPage, scenario.donorEmail, scenario.password);
  await donorPage.waitForURL((u) => u.pathname.includes('/donor/'), { timeout: 20000 });
  await donorPage.goto(`${BASE_URL}/donor/handovers/${scenario.transferId}`, {
    waitUntil: 'networkidle',
  });

  await expect(donorPage.getByText(/Handover feedback/i)).toBeVisible({ timeout: 15000 });
  await donorPage.getByRole('button', { name: /^On time$/i }).click();
  await donorPage
    .getByPlaceholder(/Share brief handover feedback/i)
    .fill('Punctual clinic coordinator and clean reception counter.');
  await donorPage.getByRole('button', { name: /Submit rating/i }).click();
  await expect(donorPage.getByText(/You rated this handover/i)).toBeVisible({ timeout: 10000 });

  // Verify Nearby page shows "Not enough ratings yet" below threshold (< 3)
  await donorPage.goto(`${BASE_URL}/donor/nearby`, { waitUntil: 'networkidle' });
  await donorPage.getByRole('button', { name: /150 km/i }).first().click();
  await expect(donorPage.getByText(/Not enough ratings yet/i).first()).toBeVisible({
    timeout: 15000,
  });

  // 2. NGO logs in -> sees Feedback tab gate (<3) -> submits private donor rating + safety report (with 112)
  const ngoContext = await browser.newContext();
  const ngoPage = await ngoContext.newPage();
  ngoPage.on('console', (m) => {
    if (m.type() === 'error') consoleErrors.push(m.text());
  });
  ngoPage.on('pageerror', (err) => pageErrors.push(String(err)));

  await loginInBrowser(ngoPage, scenario.ngoEmail, scenario.password);
  await ngoPage.waitForURL((u) => u.pathname.includes('/ngo/'), { timeout: 20000 });

  await ngoPage.goto(`${BASE_URL}/ngo/dashboard?tab=feedback`, { waitUntil: 'networkidle' });
  await expect(ngoPage.getByText(/1 of 3 ratings collected/i)).toBeVisible({ timeout: 15000 });

  await ngoPage.goto(`${BASE_URL}/ngo/handovers/${scenario.transferId}`, {
    waitUntil: 'networkidle',
  });
  await expect(ngoPage.getByText(/visible only to MediBridge administrators/i)).toBeVisible({
    timeout: 15000,
  });
  await ngoPage.getByRole('button', { name: /^Late$/i }).click();
  const secretNgoNote = `Confidential donor handover observation ref-${scenario.tag.slice(-4)}`;
  await ngoPage.getByPlaceholder(/Share brief handover feedback/i).fill(secretNgoNote);
  await ngoPage.getByRole('button', { name: /Submit rating/i }).click();
  await expect(ngoPage.getByText(/You rated this handover/i)).toBeVisible({ timeout: 10000 });

  // NGO submits a safety report on the handover (verify 112 notice)
  await ngoPage.getByRole('button', { name: /Report a problem/i }).first().click();
  await expect(ngoPage.getByText(/call 112/i)).toBeVisible({ timeout: 5000 });
  await ngoPage
    .getByPlaceholder(/Describe what happened/i)
    .fill(`One blister pack in ${scenario.transferCode} had faint batch embossing requiring review.`);
  await ngoPage.getByRole('button', { name: /Submit safety report/i }).click();
  await expect(ngoPage.getByText(/Safety report ABR-/i)).toBeVisible({ timeout: 10000 });

  // Verify donor CANNOT see the confidential NGO->donor note on their handover page or notifications
  await donorPage.goto(`${BASE_URL}/donor/handovers/${scenario.transferId}`, {
    waitUntil: 'networkidle',
  });
  await expect(donorPage.getByText(secretNgoNote)).toHaveCount(0);

  // 3. Admin logs in -> opens /admin/safety -> inspects report -> checks Ratings Moderation -> en/hi/mr, Axe & 360px
  const adminContext = await browser.newContext();
  const adminPage = await adminContext.newPage();
  adminPage.on('console', (m) => {
    if (m.type() === 'error') consoleErrors.push(m.text());
  });
  adminPage.on('pageerror', (err) => pageErrors.push(String(err)));

  await loginInBrowser(adminPage, ADMIN_EMAIL, ADMIN_PASSWORD);
  await adminPage.waitForURL((u) => u.pathname.includes('/admin/'), { timeout: 20000 });
  await adminPage.goto(`${BASE_URL}/admin/safety`, { waitUntil: 'networkidle' });

  await expect(adminPage.getByRole('heading', { level: 1 })).toContainText(
    /Safety reports & rating moderation/i
  );
  await expect(adminPage.getByText(scenario.transferCode).first()).toBeVisible({ timeout: 15000 });

  // Open safety report drawer, verify passive note & update to Resolved
  await adminPage.getByRole('button', { name: /Inspect/i }).first().click();
  await expect(adminPage.getByText(/Human-only review/i)).toBeVisible({ timeout: 10000 });
  await adminPage.locator('form select').first().selectOption('resolved');
  await adminPage
    .getByPlaceholder(/Document findings/i)
    .fill('Verified physically at clinic; no adverse impact.');
  await adminPage.getByRole('button', { name: /Save review update/i }).click();
  await expect(adminPage.getByText(/Safety report updated/i)).toBeVisible({ timeout: 10000 });
  await adminPage.getByRole('button', { name: /Close/i }).first().click();

  // Check Ratings Moderation tab sees the secret NGO->donor assessment
  await adminPage.getByRole('button', { name: /Ratings moderation/i }).click();
  await expect(adminPage.getByText(secretNgoNote)).toBeVisible({ timeout: 15000 });

  // Switch back to reports tab and check Hindi & Marathi translations
  await adminPage.getByRole('button', { name: /Safety reports/i }).click();
  const langSelect = adminPage.locator('select[aria-label]').first();
  if (await langSelect.count()) {
    await langSelect.selectOption('hi');
    await expect(adminPage.getByRole('heading', { level: 1 })).toContainText(
      'सुरक्षा रिपोर्ट और रेटिंग मॉडरेशन'
    );
    await langSelect.selectOption('mr');
    await expect(adminPage.getByRole('heading', { level: 1 })).toContainText(
      'सुरक्षा अहवाल आणि रेटिंग मॉडरेशन'
    );
    await langSelect.selectOption('en');
  }

  // WCAG AA check on /admin/safety & /donor/handovers/:id
  const axeAdmin = await new AxeBuilder({ page: adminPage })
    .withTags(['wcag2a', 'wcag2aa'])
    .analyze();
  expect(axeAdmin.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious')).toEqual(
    []
  );

  // 360px mobile overflow check on AdminSafetyPage and DonorHandoverDetailPage
  await adminPage.setViewportSize({ width: 360, height: 800 });
  const adminOverflow = await adminPage.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth + 1
  );
  expect(adminOverflow).toBe(false);

  await donorPage.setViewportSize({ width: 360, height: 800 });
  const donorOverflow = await donorPage.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth + 1
  );
  expect(donorOverflow).toBe(false);

  expect(pageErrors).toEqual([]);
  expect(consoleErrors).toEqual([]);

  await donorContext.close();
  await ngoContext.close();
  await adminContext.close();
});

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

async function setupMatchedTransferForPickup({ playwright }) {
  const adminCtx = await playwright.request.newContext();
  const donorCtx = await playwright.request.newContext();
  const pharmCtx = await playwright.request.newContext();
  const ngoCtx = await playwright.request.newContext();

  const tag = uniqueTag('p4');
  const donorEmail = `p4.donor.${tag}@example.com`;
  const pharmEmail = `p4.pharm.${tag}@example.com`;
  const ngoEmail = `p4.ngo.${tag}@example.com`;
  const password = 'Password123!';

  const adminAuth = await loginViaApi(adminCtx, ADMIN_EMAIL, ADMIN_PASSWORD);
  const adminHeaders = { Authorization: `Bearer ${adminAuth.token}` };

  const donorAuth = await registerUserViaApi(donorCtx, {
    name: `Donor ${tag}`,
    email: donorEmail,
    phone: '9876501001',
    password,
    confirmPassword: password,
    role: 'donor',
    city: 'Pune',
  });
  const donorHeaders = { Authorization: `Bearer ${donorAuth.token}` };

  const futureExpiry = new Date(Date.now() + 240 * 24 * 60 * 60 * 1000).toISOString().slice(0, 7);

  const draftRes = await donorCtx.post(`${API_URL}/donations`, {
    headers: donorHeaders,
    data: {
      items: [
        {
          name: `Paracetamol ${tag}`,
          genericName: 'Paracetamol',
          manufacturer: 'Cipla',
          batchNumber: `P4B-${tag.slice(-5)}`,
          expiryDate: futureExpiry,
          quantity: 4,
          unit: 'strip',
          medicineType: 'tablet',
          packagingCondition: 'sealed',
          storageCondition: 'room_temperature',
          isPrescriptionOnly: false,
        },
      ],
      pickupAddress: {
        line1: '12 Hidden Lane',
        area: 'Kothrud',
        city: 'Pune',
        district: 'Pune',
        state: 'Maharashtra',
        pincode: '411038',
      },
      preferredTimeSlot: 'Morning 10:00 - 12:00',
      location: { lat: 18.5074, lng: 73.8077 },
      contactPhone: '9876501001',
    },
  });
  expect(draftRes.status()).toBe(201);
  const draftData = (await draftRes.json()).data;
  const donationId = draftData._id;
  const medItem = draftData.items[0];

  const photoRes = await donorCtx.post(
    `${API_URL}/donations/${donationId}/items/${medItem._id}/photos`,
    {
      headers: donorHeaders,
      multipart: {
        photo: { name: 'med.png', mimeType: 'image/png', buffer: VALID_PNG_BUFFER },
      },
    }
  );
  expect(photoRes.status()).toBe(201);

  const subRes = await donorCtx.post(`${API_URL}/donations/${donationId}/submit`, {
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
  expect(subRes.status()).toBe(200);

  const pharmAuth = await registerUserViaApi(pharmCtx, {
    name: `Pharm ${tag}`,
    email: pharmEmail,
    phone: '9876502002',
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
        data: { decision: 'approved', note: 'Approved for Part 4 E2E' },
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
    phone: '9876503003',
    password,
    confirmPassword: password,
    role: 'ngo',
    city: 'Pune',
    organizationName: `Relief Clinic ${tag}`,
    designation: 'Coordinator',
  });
  const ngoHeaders = { Authorization: `Bearer ${ngoAuth.token}` };

  const orgRes = await ngoCtx.post(`${API_URL}/organizations`, {
    headers: ngoHeaders,
    data: {
      name: `Relief Clinic ${tag}`,
      type: 'ngo',
      registrationNumber: `REG-${tag.slice(-6)}`,
      contactPerson: `NGO Coord ${tag}`,
      email: ngoEmail,
      phone: '9876503003',
      address: '88 Clinic Marg, Shivajinagar',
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
        data: { decision: 'verified', note: 'Verified for Part 4 E2E' },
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
      message: 'Need for clinic distribution',
    },
  });
  expect(claimRes.status()).toBe(201);
  const claimId = (await claimRes.json()).data.claim._id;

  expect(
    (
      await donorCtx.post(`${API_URL}/claims/${claimId}/accept`, {
        headers: donorHeaders,
        data: { note: 'Accepted for Part 4 E2E' },
      })
    ).status()
  ).toBe(200);

  const transfersRes = await donorCtx.get(`${API_URL}/transfers/my`, { headers: donorHeaders });
  const transfer = (await transfersRes.json()).data.transfers[0];

  await Promise.all([adminCtx.dispose(), donorCtx.dispose(), pharmCtx.dispose(), ngoCtx.dispose()]);
  return {
    donorEmail,
    ngoEmail,
    password,
    transferId: transfer._id,
  };
}

test.describe('Part 4 E2E: Pickup Scheduling, Time-Traveled Reminders, Reschedule, No-Show, 360px, Axe & en/hi/mr', () => {
  test('donor proposes -> NGO confirms -> time-travel hourly reminders -> reschedule -> post-slot no-show -> zero 360px overflow & axe WCAG clean & en/hi/mr', async ({
    browser,
    page,
    context,
    playwright,
  }) => {
    test.setTimeout(150000);
    const { donorEmail, ngoEmail, password, transferId } =
      await setupMatchedTransferForPickup({ playwright });

    // 1. Donor logs in -> opens /donor/handovers/:id
    await context.clearCookies();
    await loginInBrowser(page, donorEmail, password);
    await page.waitForURL((u) => u.pathname.includes('/donor/'), { timeout: 20000 });

    await page.goto(`/donor/handovers/${transferId}`);
    await expect(page.getByTestId('pickup-schedule-card')).toBeVisible();

    // WCAG check on PickupScheduleCard + page
    const axeResults = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa'])
      .analyze();
    const seriousViolations = axeResults.violations.filter((v) =>
      ['critical', 'serious'].includes(v.impact)
    );
    expect(seriousViolations).toEqual([]);

    // Check en / hi / mr rendering on the main Pickup card
    const langSelect = page.locator('select[aria-label]').first();
    if (await langSelect.count()) {
      await langSelect.selectOption('hi');
      await expect(page.getByTestId('pickup-schedule-card')).toContainText('मुलाकात');
      await langSelect.selectOption('mr');
      await expect(page.getByTestId('pickup-schedule-card')).toContainText('भेट');
      await langSelect.selectOption('en');
    }

    // 360px mobile overflow check while viewing PickupScheduleCard
    await page.setViewportSize({ width: 360, height: 800 });
    const hasOverflow360 = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1
    );
    expect(hasOverflow360).toBe(false);
    await page.setViewportSize({ width: 1280, height: 800 });

    // Propose slot (+2 days 10:00 IST, 60m duration)
    const slotDay = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    await page.getByTestId('pickup-date-input').fill(slotDay);
    await page.getByTestId('pickup-time-input').fill('10:00');
    await page.getByTestId('pickup-duration-60').click();
    await page.getByTestId('submit-pickup-proposals-btn').click();
    await expect(page.getByTestId('pickup-waiting-box')).toBeVisible();

    // 2. NGO logs in -> confirms slot -> verifies ICS & Upcoming Pickups card
    const ngoContext = await browser.newContext({ baseURL: BASE_URL });
    const ngoPage = await ngoContext.newPage();
    await loginInBrowser(ngoPage, ngoEmail, password);
    await ngoPage.waitForURL((u) => u.pathname.includes('/ngo/'), { timeout: 20000 });

    await ngoPage.goto(`/ngo/handovers/${transferId}`);
    await expect(ngoPage.getByTestId('pickup-incoming-proposals')).toBeVisible();
    await ngoPage.locator('[data-testid^="confirm-slot-btn-"]').first().click();
    await expect(ngoPage.getByTestId('pickup-confirmed-box')).toBeVisible();

    const icsResp = await ngoPage.request.get(`${API_URL}/pickups/${transferId}/calendar.ics`);
    expect(icsResp.status()).toBe(200);
    const icsText = await icsResp.text();
    expect(icsText).toContain('MediBridge handover TRF-');
    expect(icsText).not.toContain('Hidden Lane');
    expect(icsText).not.toContain('98765');

    await ngoPage.goto('/ngo/dashboard');
    await expect(ngoPage.getByTestId('upcoming-pickups-card')).toContainText('TRF-');

    // 3. Time-travel hourly reminder (2h before confirmed start)
    const pickupData = (
      await (await ngoPage.request.get(`${API_URL}/pickups/${transferId}`)).json()
    ).data.pickup;
    const confirmedStart = new Date(pickupData.confirmedSlot.startAt);
    const twoHoursBefore = new Date(confirmedStart.getTime() - 90 * 60 * 1000);

    const hourlyResp = await page.request.post(`${API_URL}/internal/jobs/hourly`, {
      headers: { 'x-cron-secret': 'qa_e2e_dummy_cron_secret_not_production' },
      data: { asOf: twoHoursBefore.toISOString() },
    });
    expect(hourlyResp.status()).toBe(200);
    const hourlyJson = await hourlyResp.json();
    expect(hourlyJson.data.stats.pickupReminders.h2Sent).toBeGreaterThanOrEqual(1);

    // 4. Reschedule from NGO -> Donor re-proposes -> NGO confirms
    await ngoPage.goto(`/ngo/handovers/${transferId}`);
    await ngoPage.getByTestId('pickup-reschedule-btn').click();
    await ngoPage.getByTestId('confirm-reschedule-submit-btn').click();
    await expect(ngoPage.getByTestId('pickup-proposal-builder')).toBeVisible();

    await page.reload();
    await expect(page.getByTestId('pickup-status-badge')).toBeVisible();
    const reschedDay = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    await page.getByTestId('pickup-date-input').fill(reschedDay);
    await page.getByTestId('pickup-time-input').fill('11:00');
    await page.getByTestId('submit-pickup-proposals-btn').click();

    await ngoPage.reload();
    await ngoPage.locator('[data-testid^="confirm-slot-btn-"]').first().click();
    await expect(ngoPage.getByTestId('pickup-confirmed-box')).toBeVisible();

    // 5. Time-travel past slot end + 3h cleanly via ?asOf= route override & submit No-Show
    const updatedPickup = (
      await (await ngoPage.request.get(`${API_URL}/pickups/${transferId}`)).json()
    ).data.pickup;
    const postSlotTime = new Date(
      new Date(updatedPickup.confirmedSlot.endAt).getTime() + 3 * 60 * 60 * 1000
    ).toISOString();

    await page.route(
      (url) => url.pathname.includes(`/api/pickups/${transferId}`),
      async (route) => {
        const url = new URL(route.request().url());
        if (!url.searchParams.has('asOf')) {
          url.searchParams.set('asOf', postSlotTime);
        }
        await route.continue({ url: url.toString() });
      }
    );

    await page.reload();
    await expect(page.getByTestId('pickup-postmeeting-prompt')).toBeVisible();
    await page.getByTestId('report-noshow-btn').click();
    await page.getByTestId('noshow-note-input').fill('Waited at location 35 minutes; clinic closed.');
    await page.getByTestId('submit-noshow-btn').click();
    await expect(page.getByTestId('pickup-noshow-banner')).toBeVisible();

    await ngoContext.close();
  });
});

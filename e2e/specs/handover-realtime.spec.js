import { test, expect } from '@playwright/test';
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

async function setupMatchedTransfer({ playwright, tagSuffix }) {
  const adminCtx = await playwright.request.newContext();
  const donorCtx = await playwright.request.newContext();
  const pharmCtx = await playwright.request.newContext();
  const ngoCtx = await playwright.request.newContext();

  const tag = `${uniqueTag()}${tagSuffix}`;
  const donorEmail = `rt.donor.${tag}@example.com`;
  const pharmEmail = `rt.pharm.${tag}@example.com`;
  const ngoEmail = `rt.ngo.${tag}@example.com`;
  const password = 'Password123!';

  const adminAuth = await loginViaApi(adminCtx, ADMIN_EMAIL, ADMIN_PASSWORD);
  const adminHeaders = { Authorization: `Bearer ${adminAuth.token}` };

  const donorAuth = await registerUserViaApi(donorCtx, {
    name: 'Kiran Donor',
    email: donorEmail,
    phone: '9876501001',
    password,
    confirmPassword: password,
    role: 'donor',
    city: 'Mumbai',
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
          name: `Azithromycin ${tag}`,
          genericName: 'Azithromycin',
          manufacturer: 'Cipla',
          batchNumber: `AZ-${tag.slice(-6)}`,
          expiryDate: futureExpiry,
          quantity: 12,
          unit: 'strip',
          medicineType: 'tablet',
          packagingCondition: 'sealed',
          storageCondition: 'room_temperature',
          isPrescriptionOnly: false,
        },
      ],
      pickupAddress: {
        line1: '15 Marine Lines',
        area: 'Marine Lines',
        city: 'Mumbai',
        district: 'Mumbai',
        state: 'Maharashtra',
        pincode: '400002',
      },
      location: { lat: 19.076, lng: 72.8777 },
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

  // Pharmacist register + admin approve + verify medicine
  const pharmAuth = await registerUserViaApi(pharmCtx, {
    name: 'Dr. Riya Pharmacist',
    email: pharmEmail,
    phone: '9876502002',
    password,
    confirmPassword: password,
    role: 'pharmacist',
    city: 'Mumbai',
    licenseNumber: `MH-PH-${tag.slice(-5)}`,
    pharmacyName: 'CarePlus Pharmacy',
    registrationState: 'Maharashtra',
  });
  expect((await adminCtx.patch(`${API_URL}/admin/users/${pharmAuth.user._id}/review`, {
    headers: adminHeaders,
    data: { decision: 'approved', note: 'Approved for E2E' },
  })).status()).toBe(200);

  const pharmApprovedAuth = await loginViaApi(pharmCtx, pharmEmail, password);
  const pharmHeaders = { Authorization: `Bearer ${pharmApprovedAuth.token}` };

  expect((await pharmCtx.post(`${API_URL}/verification/donations/${donationId}/claim`, {
    headers: pharmHeaders,
  })).status()).toBe(200);

  expect((await pharmCtx.post(`${API_URL}/verification/items/${medItem._id}/decision`, {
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
  })).status()).toBe(200);

  // NGO register + org verify + claim + donor accept
  const ngoAuth = await registerUserViaApi(ngoCtx, {
    name: 'Anand NGO Coord',
    email: ngoEmail,
    phone: '9876503003',
    password,
    confirmPassword: password,
    role: 'ngo',
    city: 'Mumbai',
    organizationName: `Sahara Medical NGO ${tagSuffix}`,
    designation: 'Medical Director',
  });
  const ngoHeaders = { Authorization: `Bearer ${ngoAuth.token}` };

  const orgRes = await ngoCtx.post(`${API_URL}/organizations`, {
    headers: ngoHeaders,
    data: {
      name: `Sahara Medical NGO ${tagSuffix}`,
      type: 'ngo',
      registrationNumber: `NGO-${tag.slice(-6)}`,
      contactPerson: 'Anand Coordinator',
      email: ngoEmail,
      phone: '9876503003',
      address: '88 Dadar West',
      city: 'Mumbai',
      state: 'Maharashtra',
      pincode: '400028',
      location: { lat: 19.0762, lng: 72.878 },
    },
  });
  expect(orgRes.status()).toBe(201);
  const orgId = (await orgRes.json()).data.organization._id;

  for (const docType of ['registration_certificate', 'id_proof']) {
    expect((await ngoCtx.post(`${API_URL}/organizations/me/documents`, {
      headers: ngoHeaders,
      multipart: {
        type: docType,
        file: { name: `${docType}.png`, mimeType: 'image/png', buffer: VALID_PNG_BUFFER },
      },
    })).status()).toBe(201);
  }
  expect((await ngoCtx.post(`${API_URL}/organizations/me/submit`, { headers: ngoHeaders })).status()).toBe(200);
  expect((await adminCtx.patch(`${API_URL}/admin/organizations/${orgId}/review`, {
    headers: adminHeaders,
    data: { decision: 'verified', note: 'Verified' },
  })).status()).toBe(200);

  const verifiedNgoAuth = await loginViaApi(ngoCtx, ngoEmail, password);
  const verifiedNgoHeaders = { Authorization: `Bearer ${verifiedNgoAuth.token}` };

  const claimRes = await ngoCtx.post(`${API_URL}/claims`, {
    headers: verifiedNgoHeaders,
    data: {
      donationId,
      medicineIds: [medItem._id],
      message: 'Need for clinic',
    },
  });
  expect(claimRes.status()).toBe(201);
  const claimId = (await claimRes.json()).data.claim._id;

  expect((await donorCtx.post(`${API_URL}/claims/${claimId}/accept`, {
    headers: donorHeaders,
    data: { note: 'Accepted' },
  })).status()).toBe(200);

  const transfersRes = await donorCtx.get(`${API_URL}/transfers/my`, {
    headers: donorHeaders,
  });
  const tr = (await transfersRes.json()).data.transfers[0];

  return {
    donorEmail,
    ngoEmail,
    password,
    transferId: tr._id,
    transferCode: tr.transferCode,
    orgName: `Sahara Medical NGO ${tagSuffix}`,
    medName: `Azithromycin ${tag}`,
    cleanup: async () => {
      await adminCtx.dispose();
      await donorCtx.dispose();
      await pharmCtx.dispose();
      await ngoCtx.dispose();
    },
  };
}

test.describe('E2E: Real-Time Handover QR State Machine (Donor + NGO Two Contexts)', () => {
  test('donor sees live transition active -> scanned -> verified without reload + responsive 360px', async ({
    browser,
    playwright,
  }) => {
    const scenario = await setupMatchedTransfer({ playwright, tagSuffix: 'RT1' });
    const donorBrowserCtx = await browser.newContext({ viewport: { width: 360, height: 800 } });
    const ngoBrowserCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });

    try {
      const donorPage = await donorBrowserCtx.newPage();
      const ngoPage = await ngoBrowserCtx.newPage();

      // Donor logs in and opens handover detail page at 360px -> must tap Generate handover QR explicitly (never auto-generated)
      await loginInBrowser(donorPage, scenario.donorEmail, scenario.password);
      await donorPage.waitForURL(/.*donor\/dashboard/);
      await expect(donorPage.getByRole('heading').first()).toBeVisible({ timeout: 10000 });
      await donorPage.goto(`/donor/handovers/${scenario.transferId}`, {
        waitUntil: 'domcontentloaded',
      });

      await expect(donorPage.getByTestId('handover-ready-panel')).toBeVisible();
      await donorPage.getByRole('button', { name: /Generate handover QR/i }).click();

      await expect(donorPage.getByTestId('handover-active-qr')).toBeVisible();
      const codeEl = donorPage.locator('.tracking-widest').first();
      await expect(codeEl).toBeVisible();
      const rawTokenCode = (await codeEl.textContent()).trim();
      expect(rawTokenCode).toMatch(/^[A-Z0-9]{5}-[A-Z0-9]{5}$/);

      // Assert no horizontal overflow at 360px in active state
      const overflowActive = await donorPage.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth
      );
      expect(overflowActive).toBe(false);

      // NGO logs in (separate browser context) and performs manual lookup
      await loginInBrowser(ngoPage, scenario.ngoEmail, scenario.password);
      await ngoPage.waitForURL(/.*ngo\/dashboard/);
      await expect(ngoPage.getByRole('heading').first()).toBeVisible({ timeout: 10000 });
      await ngoPage.goto('/ngo/handover/scan', { waitUntil: 'domcontentloaded' });

      await ngoPage.getByRole('button', { name: /Manual Code/i }).click();
      await ngoPage.locator('input[placeholder="TRF-2026-000001"]').fill(scenario.transferCode);
      await ngoPage.locator('input[placeholder="ABCDE-FGHIJ"]').fill(rawTokenCode);
      // Double-clicking Verify Handover Pass must trigger a single guarded lookup cleanly
      await ngoPage.getByRole('button', { name: /Verify Handover Pass/i }).dblclick();

      await expect(ngoPage.getByTestId('ngo-hold-timer')).toBeVisible();
      await expect(ngoPage.getByText(new RegExp(scenario.medName, 'i'))).toBeVisible();

      // Donor screen updates LIVE (via 2s poll, no reload!) to scanned state
      await expect(donorPage.getByTestId('handover-scanned-panel')).toBeVisible({ timeout: 8000 });
      await expect(donorPage.getByTestId('handover-active-qr')).toBeHidden();
      await expect(
        donorPage.getByText(new RegExp(`QR scanned by ${scenario.orgName}`, 'i'))
      ).toBeVisible();
      await expect(donorPage.getByText(/Verifying your medicines, please wait/i)).toBeVisible();

      // Assert no horizontal overflow at 360px in scanned state
      const overflowScanned = await donorPage.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth
      );
      expect(overflowScanned).toBe(false);

      // NGO checks the 4 criteria boxes and confirms physical receipt
      const checkboxes = ngoPage.locator('input[type="checkbox"]');
      const count = await checkboxes.count();
      expect(count).toBe(4);
      for (let i = 0; i < count; i++) {
        await checkboxes.nth(i).check();
      }
      await ngoPage.getByRole('button', { name: /Confirm Physical Receipt/i }).click();
      await expect(ngoPage.getByText(/Receipt decisions recorded/i)).toBeVisible({ timeout: 8000 });

      // Donor screen updates LIVE (no reload!) to payment-style completion screen
      await expect(donorPage.getByTestId('handover-verified-panel')).toBeVisible({ timeout: 8000 });
      await expect(donorPage.getByText(/Handover verified successfully/i)).toBeVisible();
      await expect(donorPage.getByText(/Download Receipt \(PDF\)/i)).toBeVisible();
      await expect(
        donorPage.getByTestId('handover-verified-panel').getByRole('link', { name: /Back to handovers/i })
      ).toBeVisible();
    } finally {
      await donorBrowserCtx.close();
      await ngoBrowserCtx.close();
      await scenario.cleanup();
    }
  });

  test('NGO Cancel scan moves donor screen to cancelled, donor regenerates QR, and short hold expires cleanly', async ({
    browser,
    playwright,
  }) => {
    const scenario = await setupMatchedTransfer({ playwright, tagSuffix: 'RT2' });
    const donorBrowserCtx = await browser.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block' });
    const ngoBrowserCtx = await browser.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block' });

    try {
      const donorPage = await donorBrowserCtx.newPage();
      const ngoPage = await ngoBrowserCtx.newPage();

      await loginInBrowser(donorPage, scenario.donorEmail, scenario.password);
      await donorPage.waitForURL(/.*donor\/dashboard/);
      await expect(donorPage.getByRole('heading').first()).toBeVisible({ timeout: 10000 });
      await donorPage.goto(`/donor/handovers/${scenario.transferId}`, {
        waitUntil: 'domcontentloaded',
      });

      await expect(donorPage.getByTestId('handover-ready-panel')).toBeVisible();
      await donorPage.getByRole('button', { name: /Generate handover QR/i }).click();

      await expect(donorPage.getByTestId('handover-active-qr')).toBeVisible();
      const token1 = (await donorPage.locator('.tracking-widest').first().textContent()).trim();

      await loginInBrowser(ngoPage, scenario.ngoEmail, scenario.password);
      await ngoPage.waitForURL(/.*ngo\/dashboard/);
      await expect(ngoPage.getByRole('heading').first()).toBeVisible({ timeout: 10000 });
      await ngoPage.goto('/ngo/handover/scan', { waitUntil: 'domcontentloaded' });

      await ngoPage.getByRole('button', { name: /Manual Code/i }).click();
      await ngoPage.locator('input[placeholder="TRF-2026-000001"]').fill(scenario.transferCode);
      await ngoPage.locator('input[placeholder="ABCDE-FGHIJ"]').fill(token1);
      await ngoPage.getByRole('button', { name: /Verify Handover Pass/i }).click();
      await expect(ngoPage.getByTestId('ngo-hold-timer')).toBeVisible();

      // Wait for donor to enter scanned state
      await expect(donorPage.getByTestId('handover-scanned-panel')).toBeVisible({ timeout: 8000 });

      // NGO cancels scan via ConfirmDialog
      await ngoPage.getByRole('button', { name: /Cancel scan/i }).click();
      await ngoPage.getByRole('button', { name: /Yes, cancel scan/i }).click();
      await expect(ngoPage.getByText(/cancelled\. Donor has been notified/i)).toBeVisible();

      // Donor sees cancelled state and clicks Generate new QR
      await expect(donorPage.getByTestId('handover-cancelled-panel')).toBeVisible({ timeout: 8000 });
      await expect(donorPage.getByText(/The organization cancelled the scan/i)).toBeVisible();
      await donorPage.getByRole('button', { name: /Generate new QR/i }).click();

      await expect(donorPage.getByTestId('handover-active-qr')).toBeVisible({ timeout: 8000 });
      const token2 = (await donorPage.locator('.tracking-widest').first().textContent()).trim();
      expect(token2).not.toBe(token1);

      // Simulate short 2-second scanExpiresAt on NGO lookup AND reflect expired hold on donor polling
      const shortHoldStart = Date.now();
      await donorPage.route(`**/api/transfers/${scenario.transferId}`, async (route) => {
        if (route.request().method() !== 'GET') {
          await route.continue();
          return;
        }
        const response = await route.fetch();
        const json = await response.json();
        if (json?.data?.handoverStatus) {
          const elapsed = Date.now() - shortHoldStart;
          if (elapsed >= 2200) {
            json.data.handoverStatus.state = 'expired';
          }
        }
        await route.fulfill({ response, json });
      });

      await ngoPage.route('**/api/transfers/handover/lookup', async (route) => {
        if (route.request().method() === 'OPTIONS') {
          await route.continue();
          return;
        }
        const response = await route.fetch();
        const json = await response.json().catch(() => null);
        if (json?.data?.handoverStatus) {
          const shortNow = new Date();
          json.data.handoverStatus.serverTime = shortNow.toISOString();
          json.data.handoverStatus.scanExpiresAt = new Date(shortNow.getTime() + 2000).toISOString();
        }
        await route.fulfill({
          status: response.status(),
          headers: {
            'content-type': 'application/json',
            'access-control-allow-origin': process.env.E2E_BASE_URL || 'http://127.0.0.1:4173',
            'access-control-allow-credentials': 'true',
          },
          body: json ? JSON.stringify(json) : await response.text(),
        });
      });

      await ngoPage.getByRole('button', { name: /Manual Code/i }).click();
      await ngoPage.locator('input[placeholder="TRF-2026-000001"]').fill(scenario.transferCode);
      // Verify old invalidated token1 is rejected cleanly before accepting fresh token2
      await ngoPage.locator('input[placeholder="ABCDE-FGHIJ"]').fill(token1);
      await ngoPage.getByRole('button', { name: /Verify Handover Pass/i }).click();
      await expect(ngoPage.getByText(/Invalid handover token/i)).toBeVisible();

      await ngoPage.locator('input[placeholder="ABCDE-FGHIJ"]').fill(token2);
      await ngoPage.getByRole('button', { name: /Verify Handover Pass/i }).click();
      await expect(ngoPage.getByTestId('ngo-hold-timer')).toBeVisible();

      // Within 10s hold expires on NGO side AND donor sees timed-out state ("The QR expired")
      await expect(ngoPage.getByText(/Verification hold expired/i)).toBeVisible({ timeout: 10000 });
      await expect(donorPage.getByTestId('handover-expired-panel')).toBeVisible({ timeout: 10000 });
      await expect(donorPage.getByText(/The QR expired/i)).toBeVisible();
    } finally {
      await donorBrowserCtx.close();
      await ngoBrowserCtx.close();
      await scenario.cleanup();
    }
  });

  test('donor reload preserves QR without invalidating, logged-out NGO ?code=&token= redirects through login, NGO refresh keeps Step 2, and regenerate invalidates old QR', async ({
    browser,
    playwright,
  }) => {
    const scenario = await setupMatchedTransfer({ playwright, tagSuffix: 'RT3' });
    const donorBrowserCtx = await browser.newContext({ viewport: { width: 360, height: 800 } });
    const donorSecondCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const ngoBrowserCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });

    try {
      const donorPage = await donorBrowserCtx.newPage();
      const ngoPage = await ngoBrowserCtx.newPage();

      await loginInBrowser(donorPage, scenario.donorEmail, scenario.password);
      await donorPage.waitForURL(/.*donor\/dashboard/);
      await expect(donorPage.getByRole('heading').first()).toBeVisible({ timeout: 10000 });
      await donorPage.goto(`/donor/handovers/${scenario.transferId}`, {
        waitUntil: 'domcontentloaded',
      });

      // Track POST /handover-token network calls after explicit click
      let generateCalls = 0;
      donorPage.on('request', (req) => {
        if (req.method() === 'POST' && req.url().includes('/handover-token')) {
          generateCalls += 1;
        }
      });

      await donorPage.getByRole('button', { name: /Generate handover QR/i }).click();
      await expect(donorPage.getByTestId('handover-active-qr')).toBeVisible();
      expect(generateCalls).toBe(1);
      const token1 = (await donorPage.locator('.tracking-widest').first().textContent()).trim();

      // Reload same donor tab -> QR stays active with ZERO extra generate calls
      await donorPage.reload();
      await expect(donorPage.getByTestId('handover-active-qr')).toBeVisible();
      expect((await donorPage.locator('.tracking-widest').first().textContent()).trim()).toBe(token1);
      expect(generateCalls).toBe(1);

      // Opening handover in a fresh context/tab while logged in as same donor does NOT invalidate token1
      const donorSecondPage = await donorSecondCtx.newPage();
      await loginInBrowser(donorSecondPage, scenario.donorEmail, scenario.password);
      await donorSecondPage.waitForURL(/.*donor\/dashboard/);
      await expect(donorSecondPage.getByRole('heading').first()).toBeVisible({ timeout: 10000 });
      await donorSecondPage.goto(`/donor/handovers/${scenario.transferId}`, {
        waitUntil: 'domcontentloaded',
      });
      await expect(donorSecondPage.getByTestId('handover-active-elsewhere-panel')).toBeVisible();
      expect(generateCalls).toBe(1);

      // Explicit Generate new QR creates a brand-new token and invalidates token1
      await donorPage.getByRole('button', { name: /Generate new QR/i }).click();
      await expect
        .poll(async () => (await donorPage.locator('.tracking-widest').first().textContent()).trim())
        .not.toBe(token1);
      const token2 = (await donorPage.locator('.tracking-widest').first().textContent()).trim();
      expect(token2).not.toBe(token1);

      // Logged-out NGO opens QR URL with lowercase + no-hyphen token -> redirected to /login?next=...
      const noHyphenLowerToken = token2.toLowerCase().replace('-', '');
      await ngoPage.goto(
        `/ngo/handover/scan?code=${encodeURIComponent(scenario.transferCode)}&token=${encodeURIComponent(
          noHyphenLowerToken
        )}`
      );
      await ngoPage.waitForURL(/\/login\?next=/);
      await ngoPage.locator('input[type="email"]').fill(scenario.ngoEmail);
      await ngoPage.locator('input[type="password"]').fill(scenario.password);
      await ngoPage.getByRole('button', { name: /Sign In/i }).click();

      // Lands directly on /ngo/handover/scan -> verifies once, cleans query params, and shows Step 2
      await expect(ngoPage.getByTestId('ngo-hold-timer')).toBeVisible({ timeout: 12000 });
      await expect.poll(() => new URL(ngoPage.url()).search).toBe('');

      // NGO tries refreshing page on Step 2 -> preserves verified Step 2 state cleanly without error
      await ngoPage.reload();
      await expect(ngoPage.getByTestId('ngo-hold-timer')).toBeVisible({ timeout: 8000 });
      await expect(ngoPage.getByText(new RegExp(scenario.medName, 'i'))).toBeVisible();

      // Confirm receipt -> donor screen updates live
      const checkboxes = ngoPage.locator('input[type="checkbox"]');
      const count = await checkboxes.count();
      for (let i = 0; i < count; i++) {
        await checkboxes.nth(i).check();
      }
      await ngoPage.getByRole('button', { name: /Confirm Physical Receipt/i }).click();
      await expect(ngoPage.getByText(/Receipt decisions recorded/i)).toBeVisible({ timeout: 8000 });
      await expect(donorPage.getByTestId('handover-verified-panel')).toBeVisible({ timeout: 8000 });
    } finally {
      await donorBrowserCtx.close();
      await donorSecondCtx.close();
      await ngoBrowserCtx.close();
      await scenario.cleanup();
    }
  });
});

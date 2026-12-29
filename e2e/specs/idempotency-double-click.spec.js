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

test.describe('E2E: Frontend Double-Click & Idempotency-Key Protection', () => {
  test('rapid 5 clicks on Generate QR, Accept Claim, and Submit Donation produce strictly one server mutation', async ({
    page,
    playwright,
  }) => {
    const adminCtx = await playwright.request.newContext();
    const donorCtx = await playwright.request.newContext();
    const pharmCtx = await playwright.request.newContext();
    const ngoCtx = await playwright.request.newContext();

    try {
      const tag = uniqueTag();
      const password = 'Password123!';
      const donorEmail = `dbl.donor.${tag}@example.com`;
      const pharmEmail = `dbl.pharm.${tag}@example.com`;
      const ngoEmail = `dbl.ngo.${tag}@example.com`;

      const adminAuth = await loginViaApi(adminCtx, ADMIN_EMAIL, ADMIN_PASSWORD);
      const adminHeaders = { Authorization: `Bearer ${adminAuth.token}` };

      const donorAuth = await registerUserViaApi(donorCtx, {
        name: 'DoubleClick Donor',
        email: donorEmail,
        phone: '9876501111',
        password,
        confirmPassword: password,
        role: 'donor',
        city: 'Mumbai',
      });
      const donorHeaders = { Authorization: `Bearer ${donorAuth.token}` };

      const pharmAuth = await registerUserViaApi(pharmCtx, {
        name: 'Dr. DoubleClick Pharm',
        email: pharmEmail,
        phone: '9876502222',
        password,
        confirmPassword: password,
        role: 'pharmacist',
        city: 'Mumbai',
        licenseNumber: `MH-PH-${tag.slice(-5)}`,
        pharmacyName: 'RapidTest Pharmacy',
        registrationState: 'Maharashtra',
      });
      expect(
        (
          await adminCtx.patch(`${API_URL}/admin/users/${pharmAuth.user._id}/review`, {
            headers: adminHeaders,
            data: { decision: 'approved', note: 'Approved' },
          })
        ).status()
      ).toBe(200);
      const pharmHeaders = {
        Authorization: `Bearer ${(await loginViaApi(pharmCtx, pharmEmail, password)).token}`,
      };

      const ngoAuth = await registerUserViaApi(ngoCtx, {
        name: 'DoubleClick NGO',
        email: ngoEmail,
        phone: '9876503333',
        password,
        confirmPassword: password,
        role: 'ngo',
        city: 'Mumbai',
        organizationName: `DoubleClick Clinic ${tag}`,
        designation: 'Director',
      });
      const ngoHeaders = { Authorization: `Bearer ${ngoAuth.token}` };

      const orgRes = await ngoCtx.post(`${API_URL}/organizations`, {
        headers: ngoHeaders,
        data: {
          name: `DoubleClick Clinic ${tag}`,
          type: 'ngo',
          registrationNumber: `REG-DBL-${tag.slice(-5)}`,
          contactPerson: 'Director',
          email: `org.${tag}@example.com`,
          phone: '9876503334',
          address: '10 Marine Drive',
          city: 'Mumbai',
          state: 'Maharashtra',
          pincode: '400001',
          location: { lat: 19.076, lng: 72.8777 },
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
                file: {
                  name: `${docType}.png`,
                  mimeType: 'image/png',
                  buffer: VALID_PNG_BUFFER,
                },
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
            data: { decision: 'verified', note: 'Verified' },
          })
        ).status()
      ).toBe(200);

      const verifiedNgoAuth = await loginViaApi(ngoCtx, ngoEmail, password);
      const verifiedNgoHeaders = { Authorization: `Bearer ${verifiedNgoAuth.token}` };

      // 1) UI Test: DonateWizard final Submit Donation rapid 5-click burst
      const expiry = new Date(Date.now() + 240 * 86400000).toISOString().slice(0, 7);
      const draftRes = await donorCtx.post(`${API_URL}/donations`, {
        headers: donorHeaders,
        data: {
          items: [
            {
              name: `Paracetamol ${tag}`,
              genericName: 'Acetaminophen',
              manufacturer: 'Cipla',
              batchNumber: `DBL-${tag.slice(-5)}`,
              expiryDate: expiry,
              quantity: 10,
              unit: 'strip',
              medicineType: 'tablet',
              packagingCondition: 'sealed',
              storageCondition: 'room_temperature',
            },
          ],
          pickupAddress: { line1: '10 Marine Drive', city: 'Mumbai', state: 'Maharashtra', pincode: '400001' },
          location: { lat: 19.076, lng: 72.8777 },
          contactPhone: '9876501111',
        },
      });
      expect(draftRes.status()).toBe(201);
      const draftData = (await draftRes.json()).data;
      const donationId = draftData._id;
      const medId = draftData.items[0]._id;

      expect(
        (
          await donorCtx.post(`${API_URL}/donations/${donationId}/items/${medId}/photos`, {
            headers: donorHeaders,
            multipart: {
              photo: { name: 'strip.png', mimeType: 'image/png', buffer: VALID_PNG_BUFFER },
            },
          })
        ).status()
      ).toBe(201);

      let submitPostCount = 0;
      const submitIdempKeys = [];
      page.on('request', (req) => {
        if (req.method() === 'POST' && req.url().includes(`/donations/${donationId}/submit`)) {
          submitPostCount += 1;
          const k = req.headers()['idempotency-key'];
          if (k) submitIdempKeys.push(k);
        }
      });

      await loginInBrowser(page, donorEmail, password);
      await page.waitForURL((url) => !url.pathname.includes('/login'), { timeout: 15000 });
      await page.goto(`/donor/donate/${donationId}`);

      const submitBtnLocator = page.getByRole('button', { name: /Submit donation/i });
      const nextBtn = page.getByRole('button', { name: /Next Step/i });
      for (let i = 0; i < 4; i += 1) {
        if (await submitBtnLocator.first().isVisible().catch(() => false)) break;
        await nextBtn.waitFor({ state: 'visible', timeout: 10000 });
        await nextBtn.click();
        await page.waitForTimeout(300);
      }
      await submitBtnLocator.first().waitFor({ state: 'visible', timeout: 10000 });
      const boxes = page.locator('input[type="checkbox"]');
      const boxCount = await boxes.count();
      for (let i = 0; i < boxCount; i += 1) {
        if (!(await boxes.nth(i).isChecked())) await boxes.nth(i).check();
      }

      await submitBtnLocator.first().click();
      await page.getByText(/Submit Donation for Verification/i).waitFor({ state: 'visible', timeout: 10000 });
      const targetBtn = page.getByRole('button', { name: /Submit donation/i }).last();
      await targetBtn.waitFor({ state: 'visible', timeout: 10000 });

      // Rapid 5 clicks
      const submitRespPromise = page.waitForResponse(
        (res) => res.request().method() === 'POST' && res.url().includes(`/donations/${donationId}/submit`)
      );
      await Promise.all([
        targetBtn.click({ force: true }),
        targetBtn.click({ force: true }),
        targetBtn.click({ force: true }),
        targetBtn.click({ force: true }),
        targetBtn.click({ force: true }),
      ]).catch(() => {});

      const submitHttpResp = await submitRespPromise;
      expect(submitHttpResp.status()).toBe(200);
      await page.getByRole('heading', { name: /Donation submitted/i }).waitFor({ state: 'visible', timeout: 10000 });
      await page.waitForTimeout(300);
      expect(submitPostCount).toBe(1);
      expect(submitIdempKeys).toHaveLength(1);
      expect(submitIdempKeys[0].length).toBeGreaterThanOrEqual(16);

      // 2) Approve item and NGO creates claim -> UI Donor rapid 5 clicks on Accept Claim
      const claimVerifResp = await pharmCtx.post(`${API_URL}/verification/donations/${donationId}/claim`, {
        headers: pharmHeaders,
      });
      if (claimVerifResp.status() !== 200) {
        throw new Error(`claimVerif failed (${claimVerifResp.status()}): ${await claimVerifResp.text()}`);
      }
      expect(
        (
          await pharmCtx.post(`${API_URL}/verification/items/${medId}/decision`, {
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

      const claimRes = await ngoCtx.post(`${API_URL}/claims`, {
        headers: verifiedNgoHeaders,
        data: { donationId, medicineIds: [medId], message: 'Rapid click claim test' },
      });
      expect(claimRes.status()).toBe(201);
      const claimId = (await claimRes.json()).data.claim._id;

      let acceptPostCount = 0;
      const acceptIdempKeys = [];
      page.on('request', (req) => {
        if (req.method() === 'POST' && req.url().includes(`/claims/${claimId}/accept`)) {
          acceptPostCount += 1;
          const k = req.headers()['idempotency-key'];
          if (k) acceptIdempKeys.push(k);
        }
      });

      await page.goto('/donor/matches');
      const acceptTrigger = page.getByRole('button', { name: /Accept Match/i }).first();
      await acceptTrigger.waitFor({ state: 'visible', timeout: 10000 });
      await acceptTrigger.click();
      const confirmAcceptBtn = page.getByRole('button', { name: /Confirm & Accept Match/i }).last();
      await confirmAcceptBtn.waitFor({ state: 'visible', timeout: 10000 });

      const acceptRespPromise = page.waitForResponse(
        (res) => res.request().method() === 'POST' && res.url().includes(`/claims/${claimId}/accept`)
      );
      await Promise.all([
        confirmAcceptBtn.click({ force: true }),
        confirmAcceptBtn.click({ force: true }),
        confirmAcceptBtn.click({ force: true }),
        confirmAcceptBtn.click({ force: true }),
        confirmAcceptBtn.click({ force: true }),
      ]).catch(() => {});

      const acceptHttpResp = await acceptRespPromise;
      expect(acceptHttpResp.status()).toBe(200);
      await page.waitForTimeout(300);
      expect(acceptPostCount).toBe(1);
      expect(acceptIdempKeys).toHaveLength(1);

      const trfList = await (await donorCtx.get(`${API_URL}/transfers/my`, { headers: donorHeaders })).json();
      expect(trfList.data.transfers.length).toBe(1);
      const transferId = trfList.data.transfers[0]._id;

      // 3) UI Donor rapid 5 clicks on Generate Handover QR
      let tokenPostCount = 0;
      const tokenIdempKeys = [];
      page.on('request', (req) => {
        if (req.method() === 'POST' && req.url().includes(`/transfers/${transferId}/handover-token`)) {
          tokenPostCount += 1;
          const k = req.headers()['idempotency-key'];
          if (k) tokenIdempKeys.push(k);
        }
      });

      await page.goto(`/donor/handovers/${transferId}`);
      const genBtn = page.getByRole('button', { name: /Generate handover QR/i });
      await genBtn.waitFor({ state: 'visible' });

      const tokenRespPromise = page.waitForResponse(
        (res) => res.request().method() === 'POST' && res.url().includes(`/transfers/${transferId}/handover-token`)
      );
      await Promise.all([
        genBtn.click({ force: true }),
        genBtn.click({ force: true }),
        genBtn.click({ force: true }),
        genBtn.click({ force: true }),
        genBtn.click({ force: true }),
      ]).catch(() => {});

      const tokenHttpResp = await tokenRespPromise;
      expect(tokenHttpResp.status()).toBe(200);
      await expect(page.getByTestId('handover-active-qr')).toBeVisible();
      await page.waitForTimeout(300);
      expect(tokenPostCount).toBe(1);
      expect(tokenIdempKeys).toHaveLength(1);
    } finally {
      await Promise.all([
        adminCtx.dispose(),
        donorCtx.dispose(),
        pharmCtx.dispose(),
        ngoCtx.dispose(),
      ]);
    }
  });
});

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

async function setupVerifiedNgo(playwright, tag) {
  const ngoCtx = await playwright.request.newContext();
  const adminCtx = await playwright.request.newContext();
  try {
    const ngoEmail = `e2e.guide.ngo.${tag}@example.com`;
    const password = 'Password123!';
    const ngoReg = await registerUserViaApi(ngoCtx, {
      name: 'Guidance NGO Lead',
      email: ngoEmail,
      phone: '9876500911',
      password,
      confirmPassword: password,
      role: 'ngo',
      organizationName: `Sahyadri Care ${tag}`,
      designation: 'Director',
      city: 'Mumbai',
      state: 'Maharashtra',
    });
    const ngoHeaders = { Authorization: `Bearer ${ngoReg.token}` };
    const orgRes = await ngoCtx.post(`${API_URL}/organizations`, {
      headers: ngoHeaders,
      data: {
        name: `Sahyadri Care ${tag}`,
        type: 'ngo',
        registrationNumber: `TRUST-${tag.slice(-6)}`,
        contactPerson: 'Guidance NGO Lead',
        email: ngoEmail,
        phone: '9876500911',
        address: '100 Dadar West Relief Road',
        area: 'Dadar',
        city: 'Mumbai',
        district: 'Mumbai',
        state: 'Maharashtra',
        pincode: '400028',
        location: { lat: 19.076, lng: 72.8777 },
      },
    });
    const org = (await orgRes.json()).data.organization;
    for (const type of ['registration_certificate', 'id_proof']) {
      await ngoCtx.post(`${API_URL}/organizations/me/documents`, {
        headers: ngoHeaders,
        multipart: {
          type,
          file: { name: `${type}.png`, mimeType: 'image/png', buffer: VALID_PNG_BUFFER },
        },
      });
    }
    await ngoCtx.post(`${API_URL}/organizations/me/submit`, { headers: ngoHeaders });
    const adminAuth = await loginViaApi(adminCtx, ADMIN_EMAIL, ADMIN_PASSWORD);
    await adminCtx.patch(`${API_URL}/admin/organizations/${org._id}/review`, {
      headers: { Authorization: `Bearer ${adminAuth.token}` },
      data: { decision: 'verified', note: 'Verified for guidance E2E' },
    });
    return org;
  } finally {
    await ngoCtx.dispose();
    await adminCtx.dispose();
  }
}

async function createDonationForDonor(donorCtx, donorHeaders, tag) {
  const res = await donorCtx.post(`${API_URL}/donations`, {
    headers: donorHeaders,
    data: {
      pickupAddress: {
        line1: '12 Linking Road',
        area: 'Bandra',
        city: 'Mumbai',
        district: 'Mumbai',
        state: 'Maharashtra',
        pincode: '400050',
      },
      location: { lat: 19.076, lng: 72.8777 },
      contactPhone: '9876500922',
      preferredTimeSlot: 'Anytime (9 AM - 6 PM)',
      items: [
        {
          name: `Crocin 650 ${tag}`,
          genericName: 'Paracetamol',
          manufacturer: 'GSK',
          batchNumber: `B-${tag.slice(-5)}`,
          expiryDate: '2028-08',
          quantity: 10,
          unit: 'strip',
          medicineType: 'tablet',
          packagingCondition: 'sealed',
          storageCondition: 'room_temperature',
        },
      ],
    },
  });
  expect(res.status()).toBe(201);
  const don = (await res.json()).data;
  const medId = don.items[0]._id;
  const photoRes = await donorCtx.post(`${API_URL}/donations/${don._id}/items/${medId}/photos`, {
    headers: donorHeaders,
    multipart: {
      photo: { name: 'strip.png', mimeType: 'image/png', buffer: VALID_PNG_BUFFER },
    },
  });
  expect(photoRes.status()).toBe(201);
  const submitRes = await donorCtx.post(`${API_URL}/donations/${don._id}/submit`, {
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
  const submittedDon = (await submitRes.json()).data;
  return {
    donationId: don._id,
    donationCode: submittedDon.donationCode || don.donationCode,
    medId,
  };
}

test.describe('Donor Selected-NGO Guidance & Offer Success Flow', () => {
  test('donor without approved donation sees disabled offer button with verification reason and donation link', async ({
    page,
    playwright,
  }) => {
    test.setTimeout(120000);
    const donorCtx = await playwright.request.newContext();
    try {
      const tag = uniqueTag();
      const org = await setupVerifiedNgo(playwright, `${tag}A`);
      const donorEmail = `e2e.guide.unverified.${tag}@example.com`;
      const password = 'Password123!';
      const donorReg = await registerUserViaApi(donorCtx, {
        name: 'Pending Donation Donor',
        email: donorEmail,
        phone: '9876500933',
        password,
        confirmPassword: password,
        role: 'donor',
        city: 'Mumbai',
        state: 'Maharashtra',
        location: { lat: 19.076, lng: 72.8777 },
      });
      const { donationCode } = await createDonationForDonor(
        donorCtx,
        { Authorization: `Bearer ${donorReg.token}` },
        tag
      );

      await loginInBrowser(page, donorEmail, password);
      await page.waitForURL(/\/donor\/dashboard/, { timeout: 15000 });
      await page.goto('/donor/nearby');
      await page.getByText(org.name).first().waitFor({ timeout: 15000 });
      await page.getByText(org.name).first().click();

      const offerBtn = page.getByRole('button', { name: /Offer medicines to this NGO/i });
      await expect(offerBtn).toBeDisabled();
      await expect(page.getByText(/Your donation must be verified by a pharmacist first\./i)).toBeVisible();
      if (donationCode) {
        await expect(page.getByText(donationCode)).toBeVisible();
      }
      await expect(page.getByRole('link', { name: /View latest donation/i })).toBeVisible();
      await expect(page.getByText(/MediBridge does not deliver; you arrange the meeting/i)).toBeVisible();
    } finally {
      await donorCtx.dispose();
    }
  });

  test('donor with approved donation sends offer to selected NGO, sees success screen, and finds claim in Matches', async ({
    page,
    playwright,
  }) => {
    test.setTimeout(150000);
    const adminCtx = await playwright.request.newContext();
    const pharmCtx = await playwright.request.newContext();
    const donorCtx = await playwright.request.newContext();
    try {
      const tag = uniqueTag();
      const org = await setupVerifiedNgo(playwright, `${tag}B`);
      const password = 'Password123!';

      // Register & approve pharmacist to verify donor donation
      const pharmEmail = `e2e.guide.pharm.${tag}@example.com`;
      const pharmReg = await registerUserViaApi(pharmCtx, {
        name: 'Guidance Pharmacist',
        email: pharmEmail,
        phone: '9876500944',
        password,
        confirmPassword: password,
        role: 'pharmacist',
        licenseNumber: `MH-PH-${tag.slice(-4)}`,
        pharmacyName: 'Guidance Pharmacy',
        registrationState: 'Maharashtra',
        city: 'Mumbai',
        state: 'Maharashtra',
      });
      const adminAuth = await loginViaApi(adminCtx, ADMIN_EMAIL, ADMIN_PASSWORD);
      const revPharm = await adminCtx.patch(`${API_URL}/admin/users/${pharmReg.user._id}/review`, {
        headers: { Authorization: `Bearer ${adminAuth.token}` },
        data: { decision: 'approved', note: 'Approved for guidance E2E' },
      });
      expect(revPharm.status()).toBe(200);
      const pharmAuth = await loginViaApi(pharmCtx, pharmEmail, password);
      const pharmHeaders = { Authorization: `Bearer ${pharmAuth.token}` };

      // Register donor, submit donation, verify & approve via pharmacist API
      const donorEmail = `e2e.guide.approved.${tag}@example.com`;
      const donorReg = await registerUserViaApi(donorCtx, {
        name: 'Approved Donation Donor',
        email: donorEmail,
        phone: '9876500955',
        password,
        confirmPassword: password,
        role: 'donor',
        city: 'Mumbai',
        state: 'Maharashtra',
        location: { lat: 19.076, lng: 72.8777 },
      });
      const { donationId, medId } = await createDonationForDonor(
        donorCtx,
        { Authorization: `Bearer ${donorReg.token}` },
        tag
      );
      const claimTask = await pharmCtx.post(`${API_URL}/verification/donations/${donationId}/claim`, {
        headers: pharmHeaders,
      });
      expect(claimTask.status()).toBe(200);
      const decideRes = await pharmCtx.post(`${API_URL}/verification/items/${medId}/decision`, {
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
      });
      expect(decideRes.status()).toBe(200);

      await loginInBrowser(page, donorEmail, password);
      await page.waitForURL(/\/donor\/dashboard/, { timeout: 15000 });
      await page.goto('/donor/nearby');

      await page.getByText(org.name).first().waitFor({ timeout: 15000 });
      await page.getByText(org.name).first().click();

      const offerBtn = page.getByRole('button', { name: /Offer medicines to this NGO/i });
      await expect(offerBtn).toBeEnabled();
      await offerBtn.click();

      await page.getByPlaceholder(/Can arrange pickup on weekdays/i).fill('Ready after 4 PM daily.');
      await page.getByRole('button', { name: /Send Medicine Offer/i }).click();

      await expect(page.getByText(/Offer Sent Successfully/i)).toBeVisible({ timeout: 15000 });
      await expect(page.getByText(/Claim code:/i)).toBeVisible();
      await expect(page.getByText(/Response deadline:/i)).toBeVisible();
      const claimCode = (await page.locator('strong', { hasText: /^CLM-/ }).first().textContent()).trim();

      await page.getByRole('button', { name: /View my matches/i }).click();
      await page.waitForURL(/\/donor\/matches\?tab=outgoing/, { timeout: 15000 });
      await expect(page.getByText(claimCode)).toBeVisible({ timeout: 15000 });
      await expect(page.getByRole('heading', { name: org.name }).last()).toBeVisible({ timeout: 15000 });
      await expect(page.getByText(/What happens next/i).first()).toBeVisible();
    } finally {
      await adminCtx.dispose();
      await pharmCtx.dispose();
      await donorCtx.dispose();
    }
  });
});

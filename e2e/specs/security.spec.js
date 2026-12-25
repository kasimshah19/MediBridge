import { test, expect } from '@playwright/test';
import {
  API_URL,
  ADMIN_EMAIL,
  ADMIN_PASSWORD,
  VALID_PNG_BUFFER,
  loginViaApi,
  registerUserViaApi,
  uniqueTag,
} from '../helpers/e2eHelper.js';

test.describe('E2E: Security Controls, Suspension & PII Privacy', () => {
  test('suspended user loses access immediately on their next API request', async ({ playwright }) => {
    const adminCtx = await playwright.request.newContext();
    const userCtx = await playwright.request.newContext();

    try {
      const tag = uniqueTag();
      const targetEmail = `suspend.target.${tag}@example.com`;
      const adminAuth = await loginViaApi(adminCtx, ADMIN_EMAIL, ADMIN_PASSWORD);

      const userAuth = await registerUserViaApi(userCtx, {
        name: 'Susp Target',
        email: targetEmail,
        phone: '9876500030',
        password: 'Password123!',
        confirmPassword: 'Password123!',
        role: 'donor',
        city: 'Surat',
      });

      // Works before suspension
      const okRes = await userCtx.get(`${API_URL}/auth/me`, {
        headers: { Authorization: `Bearer ${userAuth.token}` },
      });
      expect(okRes.status()).toBe(200);

      // Admin suspends target
      const suspRes = await adminCtx.patch(`${API_URL}/admin/users/${userAuth.user._id}/status`, {
        headers: { Authorization: `Bearer ${adminAuth.token}` },
        data: { action: 'suspend', reason: 'E2E automated suspension check' },
      });
      expect(suspRes.status()).toBe(200);

      // Existing session fails immediately (401 tokenVersion mismatch or 403 suspended)
      const rejectedRes = await userCtx.get(`${API_URL}/auth/me`, {
        headers: { Authorization: `Bearer ${userAuth.token}` },
      });
      expect([401, 403]).toContain(rejectedRes.status());
    } finally {
      await adminCtx.dispose();
      await userCtx.dispose();
    }
  });

  test('pharmacist verification screens and admin analytics never leak donor phone or street address', async ({
    playwright,
  }) => {
    const adminCtx = await playwright.request.newContext();
    const donorCtx = await playwright.request.newContext();
    const pharmCtx = await playwright.request.newContext();

    try {
      const tag = uniqueTag();
      const donorPhone = '9876543299';
      const donorStreet = '99B Secret Donor Avenue';
      const donor = await registerUserViaApi(donorCtx, {
        name: 'Privacy Donor',
        email: `priv.donor.${tag}@example.com`,
        phone: donorPhone,
        password: 'Password123!',
        confirmPassword: 'Password123!',
        role: 'donor',
        city: 'Bengaluru',
      });

      const expiry = new Date(Date.now() + 200 * 24 * 60 * 60 * 1000).toISOString().slice(0, 7);
      const draft = await donorCtx.post(`${API_URL}/donations`, {
        headers: { Authorization: `Bearer ${donor.token}` },
        data: {
          items: [
            {
              name: 'Cetirizine 10mg',
              batchNumber: 'CET-99',
              expiryDate: expiry,
              quantity: 10,
              unit: 'strip',
              medicineType: 'tablet',
              packagingCondition: 'sealed',
              storageCondition: 'room_temperature',
            },
          ],
          pickupAddress: {
            line1: donorStreet,
            city: 'Bengaluru',
            state: 'Karnataka',
            pincode: '560001',
          },
          location: { lat: 12.9716, lng: 77.5946 },
          contactPhone: donorPhone,
        },
      });
      expect(draft.status()).toBe(201);
      const draftData = (await draft.json()).data;
      const donationId = draftData._id;
      const itemId = draftData.items[0]._id;

      const photoUp = await donorCtx.post(`${API_URL}/donations/${donationId}/items/${itemId}/photos`, {
        headers: { Authorization: `Bearer ${donor.token}` },
        multipart: {
          photo: { name: 'strip.png', mimeType: 'image/png', buffer: VALID_PNG_BUFFER },
        },
      });
      expect(photoUp.status()).toBe(201);

      const subRes = await donorCtx.post(`${API_URL}/donations/${donationId}/submit`, {
        headers: { Authorization: `Bearer ${donor.token}` },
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

      // Approve pharmacist & inspect pharmacist endpoint
      const adminAuth = await loginViaApi(adminCtx, ADMIN_EMAIL, ADMIN_PASSWORD);
      const pharmEmail = `priv.pharm.${tag}@example.com`;
      const pharmReg = await registerUserViaApi(pharmCtx, {
        name: 'Privacy Pharmacist',
        email: pharmEmail,
        phone: '9876500031',
        password: 'Password123!',
        confirmPassword: 'Password123!',
        role: 'pharmacist',
        city: 'Bengaluru',
        licenseNumber: `KA-PH-${tag.slice(-5)}`,
        pharmacyName: 'Wellness Pharmacy',
        registrationState: 'Karnataka',
      });
      const approveRes = await adminCtx.patch(`${API_URL}/admin/users/${pharmReg.user._id}/review`, {
        headers: { Authorization: `Bearer ${adminAuth.token}` },
        data: { decision: 'approved', note: 'Verified for privacy E2E check' },
      });
      expect(approveRes.status()).toBe(200);

      const pharmAuth = await loginViaApi(pharmCtx, pharmEmail, 'Password123!');
      const detailRes = await pharmCtx.get(`${API_URL}/verification/donations/${donationId}`, {
        headers: { Authorization: `Bearer ${pharmAuth.token}` },
      });
      expect(detailRes.status()).toBe(200);
      const detailText = await detailRes.text();
      expect(detailText).not.toContain(donorPhone);
      expect(detailText).not.toContain(donorStreet);

      // Admin analytics zero PII check
      const analyticsRes = await adminCtx.get(`${API_URL}/admin/analytics/overview`, {
        headers: { Authorization: `Bearer ${adminAuth.token}` },
      });
      expect(analyticsRes.status()).toBe(200);
      const analyticsText = await analyticsRes.text();
      expect(analyticsText).not.toContain(donorPhone);
      expect(analyticsText).not.toContain(donorStreet);
    } finally {
      await adminCtx.dispose();
      await donorCtx.dispose();
      await pharmCtx.dispose();
    }
  });

  test('health readiness endpoint reports operational service', async ({ request }) => {
    const res = await request.get(`${API_URL}/health/ready`);
    expect(res.status()).toBe(200);
    const body = await res.json();
    expect(body.status).toBe('ready');
  });
});

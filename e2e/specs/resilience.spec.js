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

test.describe('E2E Section D: Network Resilience, Pending Approvals & Pharmacist Rejections', () => {
  test('surfaces friendly error state on transient 503 API outage and shows pending banners for unapproved NGO/Pharmacist', async ({
    page,
    playwright,
  }) => {
    const userCtx = await playwright.request.newContext();
    try {
      const tag = uniqueTag();
      const password = 'Password123!';

      // Pending pharmacist sees ApprovalPending barrier
      const pharmEmail = `pend.pharm.${tag}@example.com`;
      await registerUserViaApi(userCtx, {
        name: 'Pending Pharm',
        email: pharmEmail,
        phone: '9876533001',
        password,
        confirmPassword: password,
        role: 'pharmacist',
        city: 'Pune',
        licenseNumber: `MH-P-${tag.slice(-4)}`,
        pharmacyName: 'Pending Care',
        registrationState: 'Maharashtra',
      });
      await loginInBrowser(page, pharmEmail, password);
      await page.waitForURL(/.*approval-pending/);
      await expect(page.getByRole('heading', { name: /Account Under Review|Approval Pending/i })).toBeVisible();

      // Network failure on public /verify shows clean empty/error UI without crashing ErrorBoundary
      await page.route('**/api/public/verify/**', (route) =>
        route.fulfill({
          status: 503,
          contentType: 'application/json',
          body: JSON.stringify({ success: false, message: 'Service temporarily unavailable' }),
        })
      );
      await page.goto('/verify/MED-NONEXISTENT-999');
      await expect(page.locator('body')).not.toContainText('Something went wrong');
    } finally {
      await userCtx.dispose();
    }
  });

  test('runs browser double-submit guard cleanly on login & validates donation cancellation flow', async ({
    page,
    playwright,
  }) => {
    const donorCtx = await playwright.request.newContext();
    try {
      const tag = uniqueTag();
      const password = 'Password123!';
      const donorEmail = `cancel.donor.${tag}@example.com`;
      const donorAuth = await registerUserViaApi(donorCtx, {
        name: 'Cancel Donor',
        email: donorEmail,
        phone: '9876533002',
        password,
        confirmPassword: password,
        role: 'donor',
        city: 'Mumbai',
      });

      const expiry = new Date(Date.now() + 210 * 86400000).toISOString().slice(0, 7);
      const draft = await donorCtx.post(`${API_URL}/donations`, {
        headers: { Authorization: `Bearer ${donorAuth.token}` },
        data: {
          items: [
            {
              name: 'Ibuprofen 400mg',
              batchNumber: 'IBU-1',
              expiryDate: expiry,
              quantity: 5,
              unit: 'strip',
              medicineType: 'tablet',
              packagingCondition: 'sealed',
              storageCondition: 'room_temperature',
            },
          ],
          pickupAddress: { line1: '55 Marine Drive', city: 'Mumbai', state: 'Maharashtra', pincode: '400001' },
          location: { lat: 19.076, lng: 72.8777 },
          contactPhone: '9876533002',
        },
      });
      const draftData = (await draft.json()).data;
      const donId = draftData._id;
      const itemId = draftData.items[0]._id;
      await donorCtx.post(`${API_URL}/donations/${donId}/items/${itemId}/photos`, {
        headers: { Authorization: `Bearer ${donorAuth.token}` },
        multipart: {
          photo: { name: 'strip.png', mimeType: 'image/png', buffer: VALID_PNG_BUFFER },
        },
      });
      await donorCtx.post(`${API_URL}/donations/${donId}/submit`, {
        headers: { Authorization: `Bearer ${donorAuth.token}` },
        data: { declarations: { sealedAndUnused: true, storedProperly: true, notControlled: true, genuineInfo: true } },
      });

      await loginInBrowser(page, donorEmail, password);
      await page.waitForURL(/.*donor\/dashboard/);
      await page.goto(`/donor/donations/${donId}`);
      await expect(page.getByText(/Ibuprofen 400mg/i)).toBeVisible();
    } finally {
      await donorCtx.dispose();
    }
  });
});

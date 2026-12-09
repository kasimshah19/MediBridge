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

const MOCK_PIN = {
  house_number: '14',
  road: 'Station Road',
  hamlet: 'Dondaicha',
  town: 'Dondaicha',
  county: 'Shindkheda',
  state_district: 'Dhule District',
  state: 'Maharashtra',
  postcode: '425408',
  display_name: '14 Station Road, Dondaicha, Dhule District, Maharashtra, 425408, India',
  label: 'Dondaicha, Dhule, Maharashtra 425408',
  lat: 21.3223,
  lng: 74.5668,
  area: 'Dondaicha',
  city: 'Dondaicha',
  district: 'Dhule',
  pincode: '425408',
};

test.describe('Donor Donations List 400 Regression, Pharmacist Queue & Admin Donations Oversight', () => {
  test('donor submits donation -> sees it in My Donations and Dashboard -> pharmacist sees in queue -> admin sees in /admin/donations', async ({
    page,
    playwright,
  }) => {
    test.setTimeout(150000);

    await page.route('**/api/geocode/reverse**', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ success: true, data: { location: MOCK_PIN } }),
      });
    });

    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'geolocation', {
        configurable: true,
        value: {
          watchPosition: (successCb) => {
            setTimeout(() => {
              successCb({ coords: { latitude: 21.3223, longitude: 74.5668, accuracy: 25 } });
            }, 25);
            return 1;
          },
          clearWatch: () => {},
        },
      });
    });

    const apiCtx = await playwright.request.newContext();
    try {
      const tag = uniqueTag();
      const donorEmail = `sohel.e2e.${tag}@example.com`;
      const pharmEmail = `pharm.e2e.${tag}@example.com`;
      const password = 'Password123!';

      await registerUserViaApi(apiCtx, {
        name: 'Sohel Shaikh',
        email: donorEmail,
        phone: '9876543219',
        password,
        confirmPassword: password,
        role: 'donor',
        city: 'Dondaicha',
        state: 'Maharashtra',
      });

      const pharmReg = await registerUserViaApi(apiCtx, {
        name: 'Dr. Priya Nair',
        email: pharmEmail,
        phone: '9876543218',
        password,
        confirmPassword: password,
        role: 'pharmacist',
        city: 'Dhule',
        state: 'Maharashtra',
        licenseNumber: `MH-${tag.slice(-6)}`,
        pharmacyName: 'JanSeva Pharmacy',
        registrationState: 'Maharashtra',
      });

      const adminAuth = await loginViaApi(apiCtx, ADMIN_EMAIL, ADMIN_PASSWORD);
      const approveRes = await apiCtx.patch(
        `${API_URL}/admin/users/${pharmReg.user._id || pharmReg.user.id}/review`,
        {
          headers: { Authorization: `Bearer ${adminAuth.token}` },
          data: { decision: 'approved', note: 'Verified state pharmacist license' },
        }
      );
      expect(approveRes.ok()).toBeTruthy();

      // 1. Donor logs in and submits donation
      await loginInBrowser(page, donorEmail, password);
      await page.waitForURL(/\/donor\/dashboard/, { timeout: 15000 });

      await page.goto('/donor/donate');
      await page.getByPlaceholder(/Augmentin 625/i).fill(`Amoxicillin ${tag}`);
      await page.getByPlaceholder(/B240987/i).fill(`B${tag.slice(-5)}`);
      const monthSelect = page.locator('select[aria-label*="Month"]').first();
      const yearSelect = page.locator('select[aria-label*="Year"]').first();
      const now = new Date();
      await monthSelect.selectOption(String(now.getMonth() + 1).padStart(2, '0'));
      await yearSelect.selectOption(String(now.getFullYear() + 2));

      await page.getByRole('button', { name: /Next Step/i }).click();
      await page.getByText(/Photograph Verification Guidelines/i).waitFor({ timeout: 15000 });
      await page.locator('input[type="file"]').first().setInputFiles({
        name: 'strip.png',
        mimeType: 'image/png',
        buffer: VALID_PNG_BUFFER,
      });
      await page.getByText(/Photo Attached/i).waitFor({ timeout: 15000 });
      await page.getByRole('button', { name: /Next Step/i }).click();

      await page.getByTestId('leaflet-location-picker').waitFor({ timeout: 15000 });
      await page.getByRole('button', { name: /Use my current location/i }).click();
      await expect(page.getByLabel(/Area \/ Village/i)).toHaveValue('Dondaicha', { timeout: 15000 });
      await page.getByPlaceholder(/Near Civil Hospital Road/i).fill('14 Station Road Secret Bldg');
      await page.getByLabel(/Contact Phone/i).fill('9876543219').catch(async () => {});

      await page.getByRole('button', { name: /Next Step/i }).click();
      await page.getByText(/Donation Summary Review/i).waitFor({ timeout: 15000 });
      const checkboxes = page.locator('input[type="checkbox"]');
      const cbCount = await checkboxes.count();
      for (let i = 0; i < cbCount; i++) {
        await checkboxes.nth(i).check();
      }
      await page.getByRole('button', { name: /Submit donation/i }).click();
      await page.getByRole('dialog').getByRole('button', { name: /Submit donation/i }).click();

      // What happens next hint visible on success screen
      await expect(page.getByText(/What happens next:/i)).toBeVisible({ timeout: 20000 });
      const refText = await page.getByText(/Reference DON-/i).textContent();
      const donationCode = (refText || '').replace(/^Reference\s+/i, '').trim();
      expect(donationCode).toMatch(/^DON-/);

      // 2. Donor checks /donor/donations (My Donations -> GET /api/donations/my?status=all&page=1&limit=10 -> 200)
      const myDonationsResponsePromise = page.waitForResponse(
        (res) => res.url().includes('/api/donations/my') && res.url().includes('status=all')
      );
      await page.goto('/donor/donations');
      const myDonationsRes = await myDonationsResponsePromise;
      expect(myDonationsRes.status()).toBe(200);
      await expect(page.getByText(donationCode).first()).toBeVisible({ timeout: 15000 });

      // 3. Donor checks /donor/dashboard (Recent donations -> GET /api/donations/my?limit=5 -> 200)
      const dashListPromise = page.waitForResponse(
        (res) => res.url().includes('/api/donations/my') && res.url().includes('limit=5')
      );
      await page.goto('/donor/dashboard');
      const dashListRes = await dashListPromise;
      expect(dashListRes.status()).toBe(200);
      await expect(page.getByText(donationCode).first()).toBeVisible({ timeout: 15000 });

      // 4. Pharmacist sees donation in /pharmacist/verification queue
      await loginInBrowser(page, pharmEmail, password);
      await page.waitForURL(/\/pharmacist\/dashboard/, { timeout: 15000 });
      await page.goto('/pharmacist/verification');
      await expect(page.getByText(donationCode).first()).toBeVisible({ timeout: 15000 });

      // 5. Admin sees donation in /admin/donations, inspects drawer, zero PII leaked
      await loginInBrowser(page, ADMIN_EMAIL, ADMIN_PASSWORD);
      await page.waitForURL(/\/admin\/dashboard/, { timeout: 15000 });
      await page.goto('/admin/donations');
      await expect(page.getByText(donationCode).first()).toBeVisible({ timeout: 15000 });
      const row = page.locator('tr', { hasText: donationCode });
      await expect(row).toContainText('Sohel');
      await row.getByRole('button', { name: /Inspect/i }).click();

      await expect(page.getByText(/Medicines \(1\)/i)).toBeVisible({ timeout: 10000 });
      await expect(page.getByRole('heading', { name: /Status history/i })).toBeVisible();
      await expect(page.getByRole('heading', { name: /Custody timeline/i })).toBeVisible();
      const drawerBody = await page.locator('body').innerText();
      expect(drawerBody).not.toContain('9876543219');
      expect(drawerBody).not.toContain('Secret Bldg');
    } finally {
      await apiCtx.dispose();
    }
  });
});

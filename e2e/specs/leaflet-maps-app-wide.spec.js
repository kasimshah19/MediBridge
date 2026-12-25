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

const DONDAICHA_REVERSE = {
  house_number: '14',
  road: 'Station Road',
  neighbourhood: '',
  suburb: '',
  hamlet: 'Dondaicha',
  village: '',
  town: 'Dondaicha',
  city: '',
  city_district: '',
  county: 'Shindkheda',
  state_district: 'Dhule District',
  state: 'Maharashtra',
  postcode: '425408',
  display_name: '14, Station Road, Dondaicha, Shindkheda, Dhule District, Maharashtra, 425408, India',
  label: 'Dondaicha, Dhule, Maharashtra 425408',
  lat: 21.3223,
  lng: 74.5668,
  area: 'Dondaicha',
  city: 'Dondaicha',
  district: 'Dhule',
  pincode: '425408',
};

const DONDAICHA_SEARCH_RESULTS = [
  {
    ...DONDAICHA_REVERSE,
    label: 'Dondaicha, Dhule, Maharashtra 425408',
    shortLabel: 'Dondaicha, Dhule, Maharashtra 425408',
  },
];

async function mockNominatimProxy(page) {
  await page.route('**/api/geocode/reverse**', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        message: 'Location reverse details retrieved.',
        data: { location: DONDAICHA_REVERSE },
      }),
    });
  });

  await page.route('**/api/geocode/search**', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        message: 'Locations retrieved successfully.',
        data: { results: DONDAICHA_SEARCH_RESULTS },
      }),
    });
  });
}

async function advanceDonorWizardToStep3(page, tag) {
  await page.goto('/donor/donate');
  await page.getByPlaceholder(/Augmentin 625/i).fill(`Dolo-650 ${tag}`);
  await page.getByPlaceholder(/B240987/i).fill(`DON-${tag.slice(-4)}`);
  const monthSelect = page.locator('select[aria-label*="Month"]').first();
  const yearSelect = page.locator('select[aria-label*="Year"]').first();
  const now = new Date();
  await monthSelect.selectOption(String(now.getMonth() + 1).padStart(2, '0'));
  await yearSelect.selectOption(String(now.getFullYear() + 2));

  await page.getByRole('button', { name: /Next Step/i }).click();
  await page.getByText(/Photograph Verification Guidelines/i).waitFor({ timeout: 15000 });
  const fileInput = page.locator('input[type="file"]').first();
  await fileInput.setInputFiles({
    name: 'pack.png',
    mimeType: 'image/png',
    buffer: VALID_PNG_BUFFER,
  });
  await page.getByText(/Photo Attached/i).waitFor({ timeout: 15000 });
  await page.getByRole('button', { name: /Next Step/i }).click();
  await page.getByText(/Pickup Address & Contact Details/i).waitFor({ timeout: 15000 });
}

test.describe('E2E Leaflet Primary Default & Dondaicha Address Accuracy', () => {
  test('never requests maps.googleapis.com, shows zero backup-map-notice, and fills Dondaicha/Dhule/Maharashtra/425408 via GPS + watchPosition end-to-end', async ({
    page,
    playwright,
  }) => {
    test.setTimeout(150000);
    const googleRequests = [];
    const pageErrors = [];
    const consoleErrors = [];

    page.on('request', (req) => {
      if (req.url().includes('maps.googleapis.com')) {
        googleRequests.push(req.url());
      }
    });
    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        const txt = msg.text();
        if (!txt.includes('tile.openstreetmap.org')) {
          consoleErrors.push(txt);
        }
      }
    });

    await mockNominatimProxy(page);
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'geolocation', {
        configurable: true,
        value: {
          watchPosition: (successCb) => {
            setTimeout(() => {
              successCb({
                coords: { latitude: 21.3223, longitude: 74.5668, accuracy: 28 },
              });
            }, 30);
            return 101;
          },
          clearWatch: () => {},
        },
      });
    });

    const donorCtx = await playwright.request.newContext();
    try {
      const tag = uniqueTag();
      const email = `e2e.dondaicha.${tag}@example.com`;
      const password = 'Password123!';
      await registerUserViaApi(donorCtx, {
        name: 'Dondaicha Donor',
        email,
        phone: '9876500123',
        password,
        confirmPassword: password,
        role: 'donor',
        city: 'Mumbai',
        state: 'Maharashtra',
      });

      await loginInBrowser(page, email, password);
      await page.waitForURL(/\/donor\/dashboard/, { timeout: 15000 });

      await advanceDonorWizardToStep3(page, tag);

      // Leaflet renders directly and SILENTLY without any backup notice
      await page.getByTestId('leaflet-location-picker').waitFor({ timeout: 15000 });
      await expect(page.getByTestId('backup-map-notice')).toHaveCount(0);
      await expect(page.locator('.leaflet-control-attribution').first()).toContainText(/OpenStreetMap/i);
      expect(googleRequests).toHaveLength(0);

      // Click "Use my current location" -> Dondaicha GPS fix (21.3223, 74.5668)
      await page.getByRole('button', { name: /Use my current location/i }).click();
      await expect(page.getByText(/Accuracy about 28 m/i)).toBeVisible({ timeout: 15000 });
      await expect(page.getByText(/21\.3223° N, 74\.5668° E/i)).toBeVisible();

      // Verify hierarchical Indian address populated accurately (replacing Mumbai default)
      await expect(page.getByLabel(/Area \/ Village/i)).toHaveValue('Dondaicha');
      await expect(page.getByLabel(/City \/ Town/i)).toHaveValue('Dondaicha');
      await expect(page.getByLabel(/District/i)).toHaveValue('Dhule');
      await expect(page.getByLabel(/^State$/i)).toHaveValue('Maharashtra');
      await expect(page.getByLabel(/PIN Code/i)).toHaveValue('425408');

      // Mismatch chip triggers if user edits pincode away from pin, and clears via Update address from pin
      const pinInput = page.getByLabel(/PIN Code/i);
      await pinInput.fill('400001');
      await expect(page.getByTestId('pin-address-mismatch-chip')).toBeVisible();
      await page.getByTestId('pin-address-mismatch-chip').getByRole('button', { name: /Update address from pin/i }).click();
      await expect(pinInput).toHaveValue('425408');
      await expect(page.getByTestId('pin-address-mismatch-chip')).toHaveCount(0);

      // Step 3 -> Step 4 preview shows Dondaicha / Dhule / Maharashtra / 425408 + LeafletStaticPreview
      await page.getByRole('button', { name: /Next Step/i }).click();
      await page.getByText(/Donation Summary Review/i).waitFor({ timeout: 15000 });
      await expect(page.getByTestId('leaflet-static-preview')).toBeVisible();
      await expect(page.getByText(/Dhule District/i)).toBeVisible();
      await expect(page.getByText(/425408/)).toBeVisible();

      const checkboxes = page.locator('input[type="checkbox"]');
      const cbCount = await checkboxes.count();
      for (let i = 0; i < cbCount; i++) {
        await checkboxes.nth(i).check();
      }
      await page.getByRole('button', { name: /Submit donation/i }).click();
      await page.getByRole('dialog').getByRole('button', { name: /Submit donation/i }).click();
      await page.getByRole('link', { name: /View Donation Details/i }).waitFor({ timeout: 20000 });

      // Donation Detail page shows LeafletStaticPreview + full Dondaicha address
      await page.getByRole('link', { name: /View Donation Details/i }).click();
      await page.getByText(/Pickup Location Details/i).waitFor({ timeout: 15000 });
      await expect(page.getByTestId('leaflet-static-preview')).toBeVisible();
      await expect(page.getByText(/Area \/ Village: Dondaicha/i)).toBeVisible();
      await expect(page.getByText(/Dhule District/i)).toBeVisible();

      // Donor Nearby uses LeafletMapView + Search city or area works via Nominatim proxy
      await page.goto('/donor/nearby');
      await page.getByPlaceholder(/Filter results by organization name/i).waitFor({ timeout: 15000 });
      if ((page.viewportSize()?.width ?? 1280) < 1024) {
        await page.getByRole('button', { name: /^Map$/i }).click();
      }
      await expect(page.getByTestId('leaflet-map-view')).toBeVisible({ timeout: 15000 });
      await expect(page.getByTestId('backup-map-notice')).toHaveCount(0);
      await page.getByRole('button', { name: /Search city or area/i }).click();
      const areaSearch = page.getByRole('combobox', { name: /Search pickup address/i });
      await areaSearch.fill('Dondaicha 425408');
      await page.getByRole('button', { name: /Dondaicha, Dhule, Maharashtra 425408/i }).click();

      expect(googleRequests).toHaveLength(0);
      expect(pageErrors).toEqual([]);
      expect(consoleErrors).toEqual([]);
    } finally {
      await donorCtx.dispose();
    }
  });

  test('360px mobile: denied GPS keeps Nominatim search working, has no horizontal overflow, and page scroll is not trapped', async ({
    page,
    playwright,
  }) => {
    test.setTimeout(120000);
    await page.setViewportSize({ width: 360, height: 800 });
    await mockNominatimProxy(page);
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'geolocation', {
        configurable: true,
        value: {
          watchPosition: (_ok, errCb) => {
            errCb({ code: 1 });
            return 202;
          },
          clearWatch: () => {},
        },
      });
    });

    const donorCtx = await playwright.request.newContext();
    try {
      const tag = uniqueTag();
      const email = `e2e.mob360.${tag}@example.com`;
      const password = 'Password123!';
      await registerUserViaApi(donorCtx, {
        name: 'Mobile 360 Donor',
        email,
        phone: '9876500234',
        password,
        confirmPassword: password,
        role: 'donor',
        city: 'Dhule',
        state: 'Maharashtra',
      });

      await loginInBrowser(page, email, password);
      await page.waitForURL(/\/donor\/dashboard/, { timeout: 15000 });
      await advanceDonorWizardToStep3(page, tag);

      await page.getByTestId('leaflet-location-picker').waitFor({ timeout: 15000 });
      await page.getByRole('button', { name: /Use my current location/i }).click();
      await expect(page.getByRole('alert').filter({ hasText: /denied/i })).toBeVisible();

      // Finish via search even when GPS denied
      const searchBox = page.getByRole('combobox', { name: /Search pickup address/i });
      await searchBox.fill('Dondaicha 425408');
      await page.getByRole('button', { name: /Dondaicha, Dhule, Maharashtra 425408/i }).click();
      await expect(page.getByLabel(/PIN Code/i)).toHaveValue('425408');

      // Check zero horizontal overflow and unobstructed page scroll
      const layout = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
        maxScroll: document.documentElement.scrollHeight - window.innerHeight,
      }));
      expect(layout.scrollWidth).toBeLessThanOrEqual(layout.innerWidth + 2);
      expect(layout.maxScroll).toBeGreaterThan(0);

      await page.mouse.move(180, 420);
      await page.mouse.wheel(0, 400);
      await expect
        .poll(() => page.evaluate(() => window.scrollY || document.documentElement.scrollTop || 0), {
          timeout: 3000,
        })
        .toBeGreaterThan(0);

      // Complete wizard after search fallback
      await page.getByRole('button', { name: /Next Step/i }).click();
      await page.getByText(/Donation Summary Review/i).waitFor({ timeout: 15000 });
      const checkboxes = page.locator('input[type="checkbox"]');
      const cbCount = await checkboxes.count();
      for (let i = 0; i < cbCount; i++) {
        await checkboxes.nth(i).check();
      }
      await page.getByRole('button', { name: /Submit donation/i }).click();
      await page.getByRole('dialog').getByRole('button', { name: /Submit donation/i }).click();
      await page.getByRole('link', { name: /View Donation Details/i }).waitFor({ timeout: 20000 });
    } finally {
      await donorCtx.dispose();
    }
  });

  test('NGO Step 2/4, NGO Find Medicines, Admin Organizations Drawer, Admin Matching & Admin Analytics work silently on Leaflet with zero Google requests', async ({
    page,
    playwright,
  }) => {
    test.setTimeout(150000);
    const googleRequests = [];
    page.on('request', (req) => {
      if (req.url().includes('maps.googleapis.com')) googleRequests.push(req.url());
    });
    await mockNominatimProxy(page);

    const adminCtx = await playwright.request.newContext();
    const ngoCtx = await playwright.request.newContext();
    try {
      const adminAuth = await loginViaApi(adminCtx, ADMIN_EMAIL, ADMIN_PASSWORD);
      const adminHeaders = { Authorization: `Bearer ${adminAuth.token}` };
      const tag = uniqueTag();
      const ngoEmail = `e2e.ngo.leaf.${tag}@example.com`;
      const password = 'Password123!';

      const ngoReg = await registerUserViaApi(ngoCtx, {
        name: 'Dondaicha NGO Lead',
        email: ngoEmail,
        phone: '9876500345',
        password,
        confirmPassword: password,
        role: 'ngo',
        organizationName: `Khandesh Health ${tag}`,
        designation: 'Coordinator',
        city: 'Dhule',
        state: 'Maharashtra',
      });

      await loginInBrowser(page, ngoEmail, password);
      await page.waitForURL(/\/ngo/, { timeout: 15000 });
      await page.goto('/ngo/onboarding');

      await page.getByPlaceholder(/Hope Community Health Trust/i).fill(`Khandesh Health ${tag}`);
      await page.getByPlaceholder(/TRUST-MH-2023-99182/i).fill(`TRUST-${tag.slice(-6)}`);
      await page.getByRole('button', { name: /Next: Map Location/i }).click();

      await page.getByTestId('leaflet-location-picker').waitFor({ timeout: 15000 });
      await expect(page.getByTestId('backup-map-notice')).toHaveCount(0);

      const ngoSearch = page.getByRole('combobox', { name: /Search pickup address/i });
      await ngoSearch.fill('Dondaicha');
      await page.getByRole('button', { name: /Dondaicha, Dhule, Maharashtra 425408/i }).click();
      await expect(page.getByLabel(/Pincode/i)).toHaveValue('425408');

      await page.getByRole('button', { name: /Next: Documents/i }).click();
      await page.getByText(/Step 3:/i).waitFor({ timeout: 15000 });
      const docSelect = page.locator('main select').first();
      const fileInput = page.locator('input[type="file"]').first();
      await docSelect.selectOption('registration_certificate');
      await fileInput.setInputFiles({ name: 'reg.png', mimeType: 'image/png', buffer: VALID_PNG_BUFFER });
      await page.waitForTimeout(400);
      await docSelect.selectOption('id_proof');
      await fileInput.setInputFiles({ name: 'id.png', mimeType: 'image/png', buffer: VALID_PNG_BUFFER });
      await page.waitForTimeout(400);
      await page.getByRole('button', { name: /Next: Review & Submit/i }).click();

      await page.getByText(/Step 4: Review Application Summary/i).waitFor({ timeout: 15000 });
      await expect(page.getByTestId('leaflet-static-preview')).toBeVisible();
      await expect(page.getByText(/Dhule District/i)).toBeVisible();

      // Submit & verify via API for Admin & NGO Find checks
      const myOrgRes = await ngoCtx.get(`${API_URL}/organizations/me`, {
        headers: { Authorization: `Bearer ${ngoReg.token}` },
      });
      const orgId = (await myOrgRes.json()).data.organization._id;
      await ngoCtx.post(`${API_URL}/organizations/me/submit`, {
        headers: { Authorization: `Bearer ${ngoReg.token}` },
      });

      await page.evaluate(() => localStorage.clear());
      await page.context().clearCookies();
      await loginInBrowser(page, ADMIN_EMAIL, ADMIN_PASSWORD);
      await page.waitForURL(/\/admin\/dashboard/, { timeout: 15000 });

      // Admin Organizations Drawer
      await page.goto('/admin/organizations');
      await page.getByText(`Khandesh Health ${tag}`).locator('visible=true').first().click();
      await expect(page.getByTestId('leaflet-static-preview')).toBeVisible({ timeout: 15000 });
      await expect(page.getByTestId('backup-map-notice')).toHaveCount(0);

      await adminCtx.patch(`${API_URL}/admin/organizations/${orgId}/review`, {
        headers: adminHeaders,
        data: { decision: 'verified', note: 'Leaflet default E2E verified' },
      });

      // Admin Matching Map
      await page.goto('/admin/matching');
      await page.getByRole('button', { name: /Organizations Map/i }).click();
      await expect(page.getByTestId('leaflet-map-view')).toBeVisible({ timeout: 15000 });
      await expect(page.getByTestId('backup-map-notice')).toHaveCount(0);

      // Admin Analytics Geography Card
      await page.goto('/admin/analytics');
      await page.getByText(/Geographic Coverage/i).waitFor({ timeout: 15000 });
      const densityCard = page.getByTestId('leaflet-density-layer');
      await densityCard.scrollIntoViewIfNeeded();
      await expect(densityCard).toBeVisible({ timeout: 15000 });
      await expect(densityCard.locator('.leaflet-container')).toBeVisible({ timeout: 15000 });
      await expect(page.getByTestId('backup-map-notice')).toHaveCount(0);

      // NGO Find Medicines
      await page.evaluate(() => localStorage.clear());
      await page.context().clearCookies();
      await loginInBrowser(page, ngoEmail, password);
      await page.waitForURL(/\/ngo\/dashboard/, { timeout: 15000 });
      await page.goto('/ngo/find');
      await page.getByText(/Find Available Medicines/i).waitFor({ timeout: 15000 });
      if ((page.viewportSize()?.width ?? 1280) < 1024) {
        await page.getByRole('button', { name: /^Map$/i }).click();
      }
      await expect(page.getByTestId('leaflet-map-view')).toBeVisible({ timeout: 15000 });
      await expect(page.getByText(/Approximate location/i)).toBeVisible();
      await expect(page.getByTestId('backup-map-notice')).toHaveCount(0);

      expect(googleRequests).toHaveLength(0);
    } finally {
      await adminCtx.dispose();
      await ngoCtx.dispose();
    }
  });
});

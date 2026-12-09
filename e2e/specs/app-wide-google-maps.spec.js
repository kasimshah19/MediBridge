import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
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
import { installGoogleMapsStub } from '../helpers/googleMapsStub.js';

async function expectMapRegionAccessible(page) {
  const regionAxe = await new AxeBuilder({ page })
    .include('[role="region"]:has([data-testid="e2e-google-map-surface"])')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  const regionCriticals = regionAxe.violations.filter(
    (v) => v.impact === 'critical' || v.impact === 'serious'
  );
  expect(regionCriticals, JSON.stringify(regionCriticals)).toEqual([]);

  const mainAxe = await new AxeBuilder({ page })
    .include('main')
    .disableRules(['color-contrast'])
    .analyze();
  const mainCriticals = mainAxe.violations.filter(
    (v) => v.impact === 'critical' || v.impact === 'serious'
  );
  expect(mainCriticals, JSON.stringify(mainCriticals)).toEqual([]);
}

test.describe('E2E App-Wide Google Maps Integration', () => {
  test('never loads Google Maps chunks or API on public landing/about/for-ngos or pharmacist pages', async ({
    page,
    playwright,
  }) => {
    test.setTimeout(90000);
    const mapRequests = [];
    page.on('request', (req) => {
      const url = req.url();
      if (url.includes('maps.googleapis.com') || url.includes('google-maps-')) {
        mapRequests.push(url);
      }
    });

    await page.goto('/');
    await page.locator('h1:visible').first().waitFor({ timeout: 15000 });
    await page.goto('/about');
    await page.locator('h1:visible').first().waitFor({ timeout: 15000 });
    await page.goto('/for-ngos');
    await page.locator('h1:visible').first().waitFor({ timeout: 15000 });
    expect(mapRequests).toHaveLength(0);

    // Register & approve a pharmacist; confirm /pharmacist/verification has zero maps or location leaks
    const adminCtx = await playwright.request.newContext();
    const pharmCtx = await playwright.request.newContext();
    try {
      const adminAuth = await loginViaApi(adminCtx, ADMIN_EMAIL, ADMIN_PASSWORD);
      const tag = uniqueTag();
      const pharmEmail = `e2e.pharm.nomap.${tag}@example.com`;
      const password = 'Password123!';
      const reg = await registerUserViaApi(pharmCtx, {
        name: 'Pharmacist ZeroMap',
        email: pharmEmail,
        phone: '9876500555',
        password,
        confirmPassword: password,
        role: 'pharmacist',
        licenseNumber: `MH-ZM-${tag.slice(-4)}`,
        pharmacyName: 'ZeroMap Pharmacy',
        registrationState: 'Maharashtra',
        city: 'Mumbai',
        state: 'Maharashtra',
      });
      await adminCtx.patch(`${API_URL}/admin/users/${reg.user._id}/review`, {
        headers: { Authorization: `Bearer ${adminAuth.token}` },
        data: { decision: 'approved', note: 'E2E pharmacist verification test' },
      });
      await loginInBrowser(page, pharmEmail, password);
      await page.waitForURL(/\/pharmacist\/dashboard/, { timeout: 15000 });
      await page.goto('/pharmacist/verification');
      await page.locator('h1:visible').first().waitFor({ timeout: 15000 });
      expect(await page.locator('.leaflet-container').count()).toBe(0);
      expect(await page.getByTestId('e2e-google-map-surface').count()).toBe(0);
      expect(mapRequests).toHaveLength(0);
    } finally {
      await adminCtx.dispose();
      await pharmCtx.dispose();
    }
  });

  test('NGO Onboarding Step 2/4, NGO Find Medicines, Admin Organizations Drawer, Admin Matching & Admin Analytics use Google Maps', async ({
    page,
    playwright,
  }) => {
    test.skip(
      !process.env.VITE_GOOGLE_MAPS_API_KEY || !process.env.VITE_GOOGLE_MAPS_MAP_ID,
      'Optional Google Maps upgrade tests require VITE_GOOGLE_MAPS_API_KEY and VITE_GOOGLE_MAPS_MAP_ID'
    );
    test.setTimeout(150000);
    await installGoogleMapsStub(page);

    const adminCtx = await playwright.request.newContext();
    const ngoCtx = await playwright.request.newContext();
    try {
      const adminAuth = await loginViaApi(adminCtx, ADMIN_EMAIL, ADMIN_PASSWORD);
      const adminHeaders = { Authorization: `Bearer ${adminAuth.token}` };

      const tag = uniqueTag();
      const ngoEmail = `e2e.ngo.gmap.${tag}@example.com`;
      const password = 'Password123!';

      const ngoReg = await registerUserViaApi(ngoCtx, {
        name: 'NGO Lead',
        email: ngoEmail,
        phone: '9876500666',
        password,
        confirmPassword: password,
        role: 'ngo',
        organizationName: `Hope Clinic ${tag}`,
        designation: 'Coordinator',
        city: 'Mumbai',
        state: 'Maharashtra',
      });
      await loginInBrowser(page, ngoEmail, password);
      await page.waitForURL(/\/ngo/, { timeout: 15000 });
      await page.goto('/ngo/onboarding');

      // Step 1
      await page.getByPlaceholder(/Hope Community Health Trust/i).fill(`Hope Clinic ${tag}`);
      await page.getByPlaceholder(/TRUST-MH-2023-99182/i).fill(`TRUST-${tag.slice(-6)}`);
      await page.getByRole('button', { name: /Next: Map Location/i }).click();

      // Step 2: GoogleLocationPicker
      await page.getByText(/Step 2: Location & Service Center Pin/i).waitFor({ timeout: 15000 });
      const pickerSurface = page.getByTestId('e2e-google-map-surface').first();
      await pickerSurface.waitFor({ timeout: 15000 });
      await expect(page.locator('.leaflet-container')).toHaveCount(0);
      await pickerSurface.click();

      await page.getByPlaceholder(/Building, street, landmark/i).fill('42 Relief Street');
      await page.getByPlaceholder(/e\.g\. Dondaicha, Solapur, Mumbai/i).fill('Mumbai');
      await page.getByLabel(/^State$/i).selectOption('Maharashtra');
      await page.getByPlaceholder('425408', { exact: true }).fill('400050');
      await page.getByRole('button', { name: /Next: Documents/i }).click();

      // Step 3: upload docs -> Step 4 preview
      await page.getByText(/Step 3:/i).waitFor({ timeout: 15000 });
      const docSelect = page.locator('select').first();
      const fileInput = page.locator('input[type="file"]').first();
      await docSelect.selectOption('registration_certificate');
      await fileInput.setInputFiles({ name: 'reg.png', mimeType: 'image/png', buffer: VALID_PNG_BUFFER });
      await page.waitForTimeout(400);
      await docSelect.selectOption('id_proof');
      await fileInput.setInputFiles({ name: 'id.png', mimeType: 'image/png', buffer: VALID_PNG_BUFFER });
      await page.waitForTimeout(400);
      await page.getByRole('button', { name: /Next: Review & Submit/i }).click();

      await page.getByText(/Step 4: Review Application Summary/i).waitFor({ timeout: 15000 });
      await page.getByTestId('e2e-google-map-surface').first().waitFor({ timeout: 15000 });
      await expect(page.getByRole('link', { name: /Open in Google Maps/i })).toBeVisible();

      // Admin checks /admin/organizations drawer preview, /admin/matching map, /admin/analytics density
      await page.evaluate(() => localStorage.clear());
      await page.context().clearCookies();
      await loginInBrowser(page, ADMIN_EMAIL, ADMIN_PASSWORD);
      await page.waitForURL(/\/admin\/dashboard/, { timeout: 15000 });

      // Submit & approve the draft org via API so it shows in verified list + matching map
      const myOrgRes = await ngoCtx.get(`${API_URL}/organizations/me`, {
        headers: { Authorization: `Bearer ${ngoReg.token}` },
      });
      const orgId = (await myOrgRes.json()).data.organization._id;
      await ngoCtx.post(`${API_URL}/organizations/me/submit`, {
        headers: { Authorization: `Bearer ${ngoReg.token}` },
      });

      // Check Pending Organization Drawer Preview in /admin/organizations
      await page.goto('/admin/organizations');
      const orgCell = page.getByText(`Hope Clinic ${tag}`).locator('visible=true').first();
      await orgCell.waitFor({ timeout: 15000 });
      await orgCell.click();
      await page.getByTestId('e2e-google-map-surface').first().waitFor({ timeout: 15000 });
      await expect(page.locator('.leaflet-container')).toHaveCount(0);

      // Approve org so it appears on Admin Matching Map and can visit /ngo/find
      await adminCtx.patch(`${API_URL}/admin/organizations/${orgId}/review`, {
        headers: adminHeaders,
        data: { decision: 'verified', note: 'E2E verified org for Google Maps suite' },
      });

      // Admin Matching Map Tab + Axe scan
      await page.goto('/admin/matching');
      await page.getByRole('button', { name: /Organizations Map/i }).click();
      await page.getByTestId('e2e-google-map-surface').first().waitFor({ timeout: 15000 });
      await expect(page.locator('.leaflet-container')).toHaveCount(0);
      await expectMapRegionAccessible(page);

      // Admin Analytics Geography Card + Axe scan
      await page.goto('/admin/analytics');
      await page.getByText(/Geographic Coverage/i).waitFor({ timeout: 15000 });
      await page.getByText(/Volume:/i).scrollIntoViewIfNeeded();
      await expect(page.getByTestId('e2e-google-map-surface').first()).toBeVisible({ timeout: 15000 });
      await expect(page.locator('.leaflet-container')).toHaveCount(0);
      await expectMapRegionAccessible(page);

      // NGO Find Medicines page (approximate markers + privacy notice + Google Maps)
      await page.evaluate(() => localStorage.clear());
      await page.context().clearCookies();
      await loginInBrowser(page, ngoEmail, password);
      await page.waitForURL(/\/ngo\/dashboard/, { timeout: 15000 });
      await page.goto('/ngo/find');
      await page.getByText(/Find Available Medicines/i).waitFor({ timeout: 15000 });
      const ngoMapBtn = page.getByRole('button', { name: /^Map$/i });
      if (await ngoMapBtn.isVisible().catch(() => false)) {
        await ngoMapBtn.click();
      }
      await page.getByTestId('e2e-google-map-surface').first().waitFor({ timeout: 15000 });
      await expect(page.getByText(/Approximate location/i)).toBeVisible();
      await expect(page.locator('.leaflet-container')).toHaveCount(0);
      await expectMapRegionAccessible(page);
    } finally {
      await adminCtx.dispose();
      await ngoCtx.dispose();
    }
  });

  test('Accepted handover drawer shows Google pickup preview & Get directions while blocking unauthorized party with 403', async ({
    page,
    playwright,
  }) => {
    test.skip(
      !process.env.VITE_GOOGLE_MAPS_API_KEY || !process.env.VITE_GOOGLE_MAPS_MAP_ID,
      'Optional Google Maps upgrade tests require VITE_GOOGLE_MAPS_API_KEY and VITE_GOOGLE_MAPS_MAP_ID'
    );
    test.setTimeout(150000);
    await installGoogleMapsStub(page);

    const adminCtx = await playwright.request.newContext();
    const donorCtx = await playwright.request.newContext();
    const pharmCtx = await playwright.request.newContext();
    const ngoCtx = await playwright.request.newContext();
    const outsiderCtx = await playwright.request.newContext();
    try {
      const adminAuth = await loginViaApi(adminCtx, ADMIN_EMAIL, ADMIN_PASSWORD);
      const adminHeaders = { Authorization: `Bearer ${adminAuth.token}` };
      const tag = uniqueTag();
      const password = 'Password123!';

      // 1. Donor + approved donation
      const donorEmail = `e2e.hd.don.${tag}@example.com`;
      await registerUserViaApi(donorCtx, {
        name: 'Handover Donor',
        email: donorEmail,
        phone: '9876500881',
        password,
        confirmPassword: password,
        role: 'donor',
        city: 'Mumbai',
        state: 'Maharashtra',
      });
      const donorAuth = await loginViaApi(donorCtx, donorEmail, password);
      const donorHeaders = { Authorization: `Bearer ${donorAuth.token}` };

      const draftRes = await donorCtx.post(`${API_URL}/donations`, {
        headers: donorHeaders,
        data: {
          items: [
            {
              name: `Cetirizine ${tag}`,
              batchNumber: `CET-${tag.slice(-4)}`,
              expiryDate: '2028-08',
              quantity: 2,
              unit: 'strip',
              medicineType: 'tablet',
              packagingCondition: 'sealed',
              storageCondition: 'room_temperature',
            },
          ],
          pickupAddress: { line1: '10 Pali Hill', city: 'Mumbai', state: 'Maharashtra', pincode: '400050' },
          location: { lat: 19.0644, lng: 72.8258 },
          contactPhone: '9876500881',
          preferredTimeSlot: 'Anytime (9 AM - 6 PM)',
        },
      });
      expect(draftRes.status()).toBe(201);
      const draftBody = await draftRes.json();
      const donationId = draftBody.data._id;
      const medId = draftBody.data.items[0]._id;
      const photoRes = await donorCtx.post(`${API_URL}/donations/${donationId}/items/${medId}/photos`, {
        headers: donorHeaders,
        multipart: { photo: { name: 'p.png', mimeType: 'image/png', buffer: VALID_PNG_BUFFER } },
      });
      expect(photoRes.status()).toBe(201);
      const submitRes = await donorCtx.post(`${API_URL}/donations/${donationId}/submit`, {
        headers: donorHeaders,
        data: { declarations: { sealedAndUnused: true, storedProperly: true, notControlled: true, genuineInfo: true } },
      });
      expect(submitRes.status()).toBe(200);

      // 2. Pharmacist approves donation
      const pharmEmail = `e2e.hd.phm.${tag}@example.com`;
      const pharmReg = await registerUserViaApi(pharmCtx, {
        name: 'Handover Pharm',
        email: pharmEmail,
        phone: '9876500882',
        password,
        confirmPassword: password,
        role: 'pharmacist',
        licenseNumber: `MH-HD-${tag.slice(-4)}`,
        pharmacyName: 'HD Pharm',
        registrationState: 'Maharashtra',
        city: 'Mumbai',
      });
      await adminCtx.patch(`${API_URL}/admin/users/${pharmReg.user._id}/review`, {
        headers: adminHeaders,
        data: { decision: 'approved', note: 'OK' },
      });
      const pharmAuth = await loginViaApi(pharmCtx, pharmEmail, password);
      const pharmHeaders = { Authorization: `Bearer ${pharmAuth.token}` };
      await pharmCtx.post(`${API_URL}/verification/donations/${donationId}/claim`, { headers: pharmHeaders });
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
      });

      // 3. Verified NGO + outsider donor
      const ngoEmail = `e2e.hd.ngo.${tag}@example.com`;
      const ngoReg = await registerUserViaApi(ngoCtx, {
        name: 'Handover NGO',
        email: ngoEmail,
        phone: '9876500883',
        password,
        confirmPassword: password,
        role: 'ngo',
        organizationName: `HD Relief ${tag}`,
        designation: 'Lead',
        city: 'Mumbai',
      });
      const ngoHeaders = { Authorization: `Bearer ${ngoReg.token}` };
      const orgCreate = await ngoCtx.post(`${API_URL}/organizations`, {
        headers: ngoHeaders,
        data: {
          name: `HD Relief ${tag}`,
          type: 'ngo',
          registrationNumber: `HD-${tag.slice(-5)}`,
          contactPerson: 'Handover NGO',
          email: ngoEmail,
          phone: '9876500883',
          address: '15 Turner Road',
          city: 'Mumbai',
          state: 'Maharashtra',
          pincode: '400050',
          location: { lat: 19.06, lng: 72.83 },
        },
      });
      const orgId = (await orgCreate.json()).data.organization._id;
      for (const docType of ['registration_certificate', 'id_proof']) {
        await ngoCtx.post(`${API_URL}/organizations/me/documents`, {
          headers: ngoHeaders,
          multipart: { type: docType, file: { name: `${docType}.png`, mimeType: 'image/png', buffer: VALID_PNG_BUFFER } },
        });
      }
      await ngoCtx.post(`${API_URL}/organizations/me/submit`, { headers: ngoHeaders });
      await adminCtx.patch(`${API_URL}/admin/organizations/${orgId}/review`, {
        headers: adminHeaders,
        data: { decision: 'verified', note: 'Verified for handover map check' },
      });

      // 4. Donor offers to NGO -> NGO accepts claim -> outsider gets 403 -> NGO UI opens Handover drawer
      const claimRes = await donorCtx.post(`${API_URL}/claims`, {
        headers: donorHeaders,
        data: { donationId, medicineIds: [medId], organizationId: orgId, message: 'Please collect' },
      });
      const claimId = (await claimRes.json()).data.claim._id;

      // Outsider donor gets 403
      const outEmail = `e2e.hd.out.${tag}@example.com`;
      await registerUserViaApi(outsiderCtx, {
        name: 'Outsider Donor',
        email: outEmail,
        phone: '9876500884',
        password,
        confirmPassword: password,
        role: 'donor',
        city: 'Pune',
      });
      const outAuth = await loginViaApi(outsiderCtx, outEmail, password);

      const ngoFreshAuth = await loginViaApi(ngoCtx, ngoEmail, password);
      const ngoFreshHeaders = { Authorization: `Bearer ${ngoFreshAuth.token}` };
      await ngoCtx.post(`${API_URL}/claims/${claimId}/accept`, {
        headers: ngoFreshHeaders,
        data: { note: 'Accepted' },
      });

      const forbiddenRes = await outsiderCtx.get(`${API_URL}/claims/${claimId}/handover-details`, {
        headers: { Authorization: `Bearer ${outAuth.token}` },
      });
      expect(forbiddenRes.status()).toBe(403);

      // Login as verified NGO -> /ngo/matches -> Accepted -> Handover Coordinates -> Google preview + Get directions
      await loginInBrowser(page, ngoEmail, password);
      await page.waitForURL(/\/ngo\/dashboard/, { timeout: 15000 });
      await page.goto('/ngo/matches?tab=accepted');
      await page.getByRole('button', { name: /Handover Coordinates/i }).first().click();

      await page.getByTestId('e2e-google-map-surface').first().waitFor({ timeout: 15000 });
      const dirLink = page.getByRole('link', { name: /Get directions to pickup/i });
      await expect(dirLink).toBeVisible();
      await expect(dirLink).toHaveAttribute('rel', 'noopener noreferrer');
      await expect(dirLink).toHaveAttribute(
        'href',
        'https://www.google.com/maps/dir/?api=1&destination=19.064400,72.825800'
      );

      // Donor Nearby Organizations: Google Map view + radius 5/10/20 switch + Axe scan
      await page.evaluate(() => localStorage.clear());
      await page.context().clearCookies();
      await loginInBrowser(page, donorEmail, password);
      await page.waitForURL(/\/donor\/dashboard/, { timeout: 15000 });
      await page.goto('/donor/nearby');
      await page.getByPlaceholder(/Filter results by organization name/i).waitFor({ timeout: 15000 });
      if ((page.viewportSize()?.width ?? 1280) < 1024) {
        await page.getByRole('button', { name: /^Map$/i }).click();
      }
      await page.getByTestId('e2e-google-map-surface').first().waitFor({ timeout: 15000 });
      await expect(page.locator('.leaflet-container')).toHaveCount(0);
      await page.getByRole('button', { name: /^5 km$/i }).click();
      await page.getByRole('button', { name: /^10 km$/i }).click();
      await page.getByRole('button', { name: /^20 km$/i }).click();
      await expectMapRegionAccessible(page);
    } finally {
      await adminCtx.dispose();
      await donorCtx.dispose();
      await pharmCtx.dispose();
      await ngoCtx.dispose();
      await outsiderCtx.dispose();
    }
  });

  test('Donor Nearby falls back to Leaflet backup when Google Maps is blocked & supports 360px List/Map toggle', async ({
    page,
    playwright,
  }) => {
    test.skip(
      !process.env.VITE_GOOGLE_MAPS_API_KEY || !process.env.VITE_GOOGLE_MAPS_MAP_ID,
      'Optional Google Maps upgrade failure-fallback test requires VITE_GOOGLE_MAPS_API_KEY and VITE_GOOGLE_MAPS_MAP_ID'
    );
    test.setTimeout(90000);
    await page.setViewportSize({ width: 360, height: 800 });
    await page.route('**/maps.googleapis.com/**', (route) => route.abort());

    const donorCtx = await playwright.request.newContext();
    try {
      const tag = uniqueTag();
      const email = `e2e.nearby.fb.${tag}@example.com`;
      const password = 'Password123!';
      await registerUserViaApi(donorCtx, {
        name: 'Nearby Mobile',
        email,
        phone: '9876500777',
        password,
        confirmPassword: password,
        role: 'donor',
        city: 'Mumbai',
        state: 'Maharashtra',
      });
      await loginInBrowser(page, email, password);
      await page.waitForURL(/\/donor\/dashboard/, { timeout: 15000 });
      await page.goto('/donor/nearby');

      await page.getByRole('button', { name: /^Map$/i }).click();
      await expect(page.getByTestId('backup-map-notice')).toBeVisible({ timeout: 15000 });
      await page.locator('.leaflet-container').waitFor({ timeout: 15000 });

      const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
      expect(scrollWidth).toBeLessThanOrEqual(364);
    } finally {
      await donorCtx.dispose();
    }
  });
});

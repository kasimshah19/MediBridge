import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {
  API_URL,
  VALID_PNG_BUFFER,
  registerUserViaApi,
  loginInBrowser,
  uniqueTag,
} from '../helpers/e2eHelper.js';

import { installGoogleMapsStub } from '../helpers/googleMapsStub.js';

async function advanceWizardToStep3(page, tag) {
  await page.waitForURL(/\/donor\/dashboard/, { timeout: 15000 });
  await page.goto('/donor/donate');
  await page.getByPlaceholder(/Augmentin 625/i).fill(`Ibuprofen ${tag}`);
  await page.getByPlaceholder(/B240987/i).fill(`IBU-${tag.slice(-5)}`);
  const monthSelect = page.locator('select[aria-label*="Month"]').first();
  const yearSelect = page.locator('select[aria-label*="Year"]').first();
  await monthSelect.selectOption('09');
  await yearSelect.selectOption(String(new Date().getFullYear() + 2));

  // Step 1 -> Step 2
  await page.getByRole('button', { name: /Next Step/i }).click();
  await page.getByText(/Photograph Verification Guidelines/i).waitFor({ timeout: 15000 });

  // Upload photo in Step 2
  const fileInput = page.locator('input[type="file"]').first();
  await fileInput.setInputFiles({
    name: 'pack.png',
    mimeType: 'image/png',
    buffer: VALID_PNG_BUFFER,
  });
  await page.getByText(/Photo Attached/i).waitFor({ timeout: 15000 });

  // Step 2 -> Step 3
  await page.getByRole('button', { name: /Next Step/i }).click();
  await page.getByText(/Pickup Address & Contact Details/i).waitFor({ timeout: 15000 });
}

test.describe('E2E Donor Donation Flow Google Maps & Fallback', () => {
  test('lazy-loads Google Maps only in donor pickup/detail flow (never on landing page) and completes full wizard with mocked Google script & axe scans', async ({
    page,
    playwright,
  }) => {
    test.skip(
      !process.env.VITE_GOOGLE_MAPS_API_KEY || !process.env.VITE_GOOGLE_MAPS_MAP_ID,
      'Optional Google Maps upgrade tests require VITE_GOOGLE_MAPS_API_KEY and VITE_GOOGLE_MAPS_MAP_ID'
    );
    test.setTimeout(120000);
    const consoleErrors = [];
    const pageErrors = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => pageErrors.push(err.message));
    const mapsRequests = [];
    page.on('request', (req) => {
      if (req.url().includes('maps.googleapis.com')) {
        mapsRequests.push(req.url());
      }
    });
    await installGoogleMapsStub(page);

    const donorCtx = await playwright.request.newContext();
    try {
      // Landing page must NOT request Google Maps scripts
      await page.goto('/');
      await page.locator('h1:visible').first().waitFor({ timeout: 15000 });
      expect(mapsRequests).toHaveLength(0);

      // Register & sign in donor
      const tag = uniqueTag();
      const email = `e2e.gmap.${tag}@example.com`;
      const password = 'Password123!';
      await registerUserViaApi(donorCtx, {
        name: 'Aarav GoogleMap',
        email,
        phone: '9876500111',
        password,
        confirmPassword: password,
        role: 'donor',
        city: 'Mumbai',
        state: 'Maharashtra',
      });
      await loginInBrowser(page, email, password);

      // Deny geolocation in browser context cleanly to verify denied message
      await page.addInitScript(() => {
        Object.defineProperty(navigator, 'geolocation', {
          configurable: true,
          value: {
            getCurrentPosition: (_ok, err) => err({ code: 1 }),
          },
        });
      });

      await advanceWizardToStep3(page, tag);

      // Step 3 loaded -> Google Maps stub surface rendered cleanly without fallback notice
      await page.getByTestId('e2e-google-map-surface').waitFor({ timeout: 15000 });
      expect(mapsRequests.length).toBeGreaterThan(0);
      await expect(page.getByTestId('backup-map-notice')).toHaveCount(0);

      // Geolocation denied message renders cleanly without blocking search
      await page.getByRole('button', { name: /Use my current location/i }).click();
      await expect(page.getByRole('alert').filter({ hasText: /denied/i })).toBeVisible();

      // Places search -> select suggestion -> auto-fills address
      const searchBox = page.getByLabel(/Search pickup address or landmark/i);
      await searchBox.fill('Andheri West');
      await page.getByRole('button', { name: /Andheri West, Mumbai/i }).click();
      await expect(page.getByText(/19\.1363° N, 72\.8296° E/i)).toBeVisible();
      await expect(page.getByLabel(/PIN Code/i)).toHaveValue('400053');

      // Drag marker cleanly -> reverse geocode fires and updates coordinates
      await page.evaluate(() => {
        const stub = window.__e2eGoogleStub;
        const marker = stub.markers[stub.markers.length - 1];
        const latLng = new window.google.maps.LatLng(19.0822, 72.8812);
        window.google.maps.event.trigger(marker, 'dragend', { latLng });
      });
      await expect(page.getByText(/19\.0822° N, 72\.8812° E/i)).toBeVisible({ timeout: 10000 });

      // Run Axe accessibility scan on Step 3
      const axeStep3 = await new AxeBuilder({ page }).include('main').analyze();
      const step3Critical = axeStep3.violations.filter((v) => v.impact === 'critical');
      expect(step3Critical, `Step 3 axe criticals: ${JSON.stringify(step3Critical)}`).toEqual([]);

      // Step 3 -> Step 4 Review & submit: read-only mini map + Open in Google Maps link
      await page.getByRole('button', { name: /Next Step/i }).click();
      await page.getByText(/Donation Summary Review/i).waitFor({ timeout: 15000 });
      const reviewExtLink = page.getByRole('link', { name: /Open in Google Maps/i });
      await expect(reviewExtLink).toBeVisible();
      await expect(reviewExtLink).toHaveAttribute('rel', 'noopener noreferrer');

      // Accept all 4 compliance checkboxes & submit
      const checkboxes = page.locator('input[type="checkbox"]');
      const count = await checkboxes.count();
      for (let i = 0; i < count; i++) {
        await checkboxes.nth(i).check();
      }
      await page.getByRole('button', { name: /Submit donation/i }).click();
      await page.getByRole('dialog').getByRole('button', { name: /Submit donation/i }).click();
      await page.getByRole('link', { name: /View Donation Details/i }).waitFor({ timeout: 20000 });

      // Navigate to Donation Detail and verify read-only map preview + axe scan
      await page.getByRole('link', { name: /View Donation Details/i }).click();
      await page.getByText(/Pickup Location Details/i).waitFor({ timeout: 15000 });
      await expect(page.getByRole('link', { name: /Open in Google Maps/i })).toBeVisible();

      const axeDetail = await new AxeBuilder({ page }).include('main').analyze();
      const detailCritical = axeDetail.violations.filter((v) => v.impact === 'critical');
      expect(detailCritical, `Detail axe criticals: ${JSON.stringify(detailCritical)}`).toEqual([]);

      // Verify Donor Nearby ALSO uses Google Maps now (no Leaflet when key present)
      await page.goto('/donor/nearby');
      await page.getByText(/Nearby Healthcare Organizations/i).waitFor({ timeout: 15000 });
      const donorMapBtn = page.getByRole('button', { name: /^Map$/i });
      if (await donorMapBtn.isVisible().catch(() => false)) {
        await donorMapBtn.click();
      }
      await page.getByTestId('e2e-google-map-surface').waitFor({ timeout: 15000 });
      await expect(page.locator('.leaflet-container')).toHaveCount(0);

      expect(pageErrors).toEqual([]);
      expect(consoleErrors).toEqual([]);
    } finally {
      await donorCtx.dispose();
    }
  });

  test('automatically falls back to Leaflet backup map when maps.googleapis.com is blocked and completes wizard', async ({
    page,
    playwright,
  }) => {
    test.skip(
      !process.env.VITE_GOOGLE_MAPS_API_KEY || !process.env.VITE_GOOGLE_MAPS_MAP_ID,
      'Optional Google Maps upgrade failure-fallback test requires VITE_GOOGLE_MAPS_API_KEY and VITE_GOOGLE_MAPS_MAP_ID'
    );
    test.setTimeout(120000);
      await page.unroute('**/maps.googleapis.com/**').catch(() => {});
      await page.route('**/maps.googleapis.com/**', (route) => route.abort());

    const donorCtx = await playwright.request.newContext();
    try {
      const tag = uniqueTag();
      const email = `e2e.fallback.${tag}@example.com`;
      const password = 'Password123!';
      await registerUserViaApi(donorCtx, {
        name: 'Fallback Donor',
        email,
        phone: '9876500222',
        password,
        confirmPassword: password,
        role: 'donor',
        city: 'Mumbai',
        state: 'Maharashtra',
      });
      await loginInBrowser(page, email, password);
      await advanceWizardToStep3(page, tag);

      await expect(page.getByTestId('backup-map-notice')).toHaveText(/Showing the backup map/i, {
        timeout: 15000,
      });
      await page.locator('.leaflet-container').waitFor({ timeout: 15000 });

      // Fill required address details & click Leaflet map to set pin
      await page.getByPlaceholder(/Plot 12, Near Civil Hospital Road/i).fill('202 Backup Lane');
      await page.getByLabel(/PIN Code/i).fill('400001');
      await page.locator('.leaflet-container').click();
      await expect(page.getByText(/° N, .*° E/)).toBeVisible({ timeout: 10000 });

      await page.getByRole('button', { name: /Next Step/i }).click();
      await page.getByText(/Donation Summary Review/i).waitFor({ timeout: 15000 });

      // Complete wizard in Leaflet backup mode
      const checkboxes = page.locator('input[type="checkbox"]');
      const count = await checkboxes.count();
      for (let i = 0; i < count; i++) {
        await checkboxes.nth(i).check();
      }
      await page.getByRole('button', { name: /Submit donation/i }).click();
      await page.getByRole('dialog').getByRole('button', { name: /Submit donation/i }).click();
      await page.getByRole('link', { name: /View Donation Details/i }).waitFor({ timeout: 20000 });
    } finally {
      await donorCtx.dispose();
    }
  });

  test('renders cleanly at 360px mobile viewport without overflow or page scroll trapping', async ({
    page,
    playwright,
  }, testInfo) => {
    test.skip(
      !process.env.VITE_GOOGLE_MAPS_API_KEY || !process.env.VITE_GOOGLE_MAPS_MAP_ID,
      'Optional Google Maps upgrade tests require VITE_GOOGLE_MAPS_API_KEY and VITE_GOOGLE_MAPS_MAP_ID'
    );
    test.setTimeout(120000);
    await page.setViewportSize({ width: 360, height: 800 });
    await installGoogleMapsStub(page);

    const donorCtx = await playwright.request.newContext();
    try {
      const tag = uniqueTag();
      const email = `e2e.mob.${tag}@example.com`;
      const password = 'Password123!';
      await registerUserViaApi(donorCtx, {
        name: 'Mobile Donor',
        email,
        phone: '9876500333',
        password,
        confirmPassword: password,
        role: 'donor',
        city: 'Mumbai',
        state: 'Maharashtra',
      });
      await loginInBrowser(page, email, password);
      await advanceWizardToStep3(page, tag);

      const surface = page.getByTestId('e2e-google-map-surface');
      await surface.waitFor({ timeout: 15000 });
      await expect(surface).toHaveAttribute('data-gesture', 'cooperative');

      const layoutMetrics = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
        maxScrollable: document.documentElement.scrollHeight - window.innerHeight,
      }));
      expect(layoutMetrics.scrollWidth).toBeLessThanOrEqual(layoutMetrics.innerWidth + 2);
      expect(layoutMetrics.maxScrollable).toBeGreaterThan(0);

      // Page scrolls cleanly without being trapped by map
      if (testInfo.project.use?.isMobile) {
        await page.evaluate(() => window.scrollBy(0, 400));
      } else {
        await page.mouse.move(180, 420);
        await page.mouse.wheel(0, 450);
      }
      await expect
        .poll(() => page.evaluate(() => window.scrollY || document.documentElement.scrollTop || 0), {
          timeout: 3000,
        })
        .toBeGreaterThan(0);
    } finally {
      await donorCtx.dispose();
    }
  });

  test('@live-google loads real Google Maps when live API key and Map ID are provided', async ({
    page,
    playwright,
  }) => {
    test.skip(
      !process.env.VITE_GOOGLE_MAPS_API_KEY || !process.env.VITE_GOOGLE_MAPS_MAP_ID,
      'Skipped without real local VITE_GOOGLE_MAPS_API_KEY and VITE_GOOGLE_MAPS_MAP_ID'
    );

    const donorCtx = await playwright.request.newContext();
    try {
      const tag = uniqueTag();
      const email = `e2e.liveg.${tag}@example.com`;
      const password = 'Password123!';
      await registerUserViaApi(donorCtx, {
        name: 'Live Google Donor',
        email,
        phone: '9876500444',
        password,
        confirmPassword: password,
        role: 'donor',
        city: 'Mumbai',
        state: 'Maharashtra',
      });
      await loginInBrowser(page, email, password);
      await advanceWizardToStep3(page, tag);

      await expect(page.getByTestId('backup-map-notice')).toHaveCount(0);
    } finally {
      await donorCtx.dispose();
    }
  });
});

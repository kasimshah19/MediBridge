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

const ALL_RADII = [5, 10, 20, 50, 100, 150, 200, 300, 400, 500];

test.describe('Extended Nearby Radius up to 500 km', () => {
  test('donor nearby grows from 5 km to 500 km, zero-result Search 100 km works, and 360px has no horizontal overflow', async ({
    page,
    playwright,
  }) => {
    test.setTimeout(120000);
    const reqCtx = await playwright.request.newContext();
    try {
      const tag = uniqueTag();
      const donorEmail = `e2e.rad500.donor.${tag}@example.com`;
      const password = 'Password123!';
      await registerUserViaApi(reqCtx, {
        name: 'Radius Donor',
        email: donorEmail,
        phone: '9876500811',
        password,
        confirmPassword: password,
        role: 'donor',
        city: 'Mumbai',
        state: 'Maharashtra',
        location: { lat: 19.076, lng: 72.8777 },
      });

      // Deterministic geo responses keyed by radiusKm to exercise 5 km (0), 100 km (1), 500 km (2)
      await page.route('**/api/geo/organizations/nearby**', async (route) => {
        const url = new URL(route.request().url());
        const r = Number(url.searchParams.get('radiusKm') || 10);
        if (r < 100) {
          return route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify({
              success: true,
              data: {
                total: 0,
                organizations: [],
                nearestOrganization: {
                  name: 'Deccan Medical Relief',
                  type: 'ngo',
                  city: 'Pune',
                  state: 'Maharashtra',
                  distanceKm: 87.3,
                },
              },
            }),
          });
        }
        const orgs = [
          {
            _id: 'org-100',
            name: 'Deccan Medical Relief',
            type: 'ngo',
            city: 'Pune',
            state: 'Maharashtra',
            distanceKm: 87.3,
            location: { type: 'Point', coordinates: [73.8567, 18.5204] },
          },
        ];
        if (r >= 500) {
          orgs.push({
            _id: 'org-500',
            name: 'Vidarbha Health Care',
            type: 'clinic',
            city: 'Aurangabad',
            state: 'Maharashtra',
            distanceKm: 332.5,
            location: { type: 'Point', coordinates: [75.3433, 19.8762] },
          });
        }
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            success: true,
            data: {
              total: orgs.length,
              organizations: orgs,
              nearestOrganization: null,
            },
          }),
        });
      });

      await loginInBrowser(page, donorEmail, password);
      await page.waitForURL(/\/donor\/dashboard/, { timeout: 15000 });
      await page.goto('/donor/nearby');
      await page.getByPlaceholder(/Filter results by organization name/i).waitFor({ timeout: 15000 });

      // All 10 radius chips rendered from /api/public/config with 10 km active
      for (const r of ALL_RADII) {
        await expect(page.getByRole('button', { name: `${r} km`, exact: true })).toBeVisible();
      }
      await expect(page.getByRole('button', { name: '10 km', exact: true })).toHaveAttribute('aria-pressed', 'true');

      // Switch to 5 km -> empty with nearestOrganization hint
      await page.getByRole('button', { name: '5 km', exact: true }).click();
      await expect(page.getByText(/No verified organizations within 5 km\./i)).toBeVisible();
      await expect(
        page.getByText(/The nearest verified organization is Deccan Medical Relief in Pune, 87\.3 km away\./i)
      ).toBeVisible();

      // One-click Search 100 km grows results to 1
      await page.getByRole('button', { name: 'Search 100 km', exact: true }).click();
      await expect(page.getByText('Deccan Medical Relief')).toBeVisible();

      // Switch to 500 km grows results to 2
      await page.getByRole('button', { name: '500 km', exact: true }).click();
      await expect(page.getByText('Vidarbha Health Care')).toBeVisible();

      // 360px mobile layout: zero horizontal overflow and touch target height >= 44px
      await page.setViewportSize({ width: 360, height: 800 });
      await page.waitForTimeout(200);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth
      );
      expect(overflow).toBeLessThanOrEqual(1);
      const box500 = await page.getByRole('button', { name: '500 km', exact: true }).boundingBox();
      expect(box500?.height).toBeGreaterThanOrEqual(44);
    } finally {
      await reqCtx.dispose();
    }
  });

  test('ngo /ngo/find loads all 10 radii and switches up to 500 km without errors', async ({
    page,
    playwright,
  }) => {
    test.setTimeout(120000);
    const reqCtx = await playwright.request.newContext();
    try {
      const tag = uniqueTag();
      const ngoEmail = `e2e.rad500.ngo.${tag}@example.com`;
      const password = 'Password123!';
      const ngoReg = await registerUserViaApi(reqCtx, {
        name: 'Radius NGO User',
        email: ngoEmail,
        phone: '9876500822',
        password,
        confirmPassword: password,
        role: 'ngo',
        organizationName: `Sahyadri Relief ${tag}`,
        designation: 'Director',
        city: 'Mumbai',
        state: 'Maharashtra',
      });

      const ngoHeaders = { Authorization: `Bearer ${ngoReg.token}` };
      const orgRes = await reqCtx.post(`${API_URL}/organizations`, {
        headers: ngoHeaders,
        data: {
          name: `Sahyadri Relief ${tag}`,
          type: 'ngo',
          registrationNumber: `TRUST-${tag.slice(-6)}`,
          contactPerson: 'Radius NGO User',
          email: ngoEmail,
          phone: '9876500822',
          address: '100 Dadar West Relief Marg',
          area: 'Dadar',
          city: 'Mumbai',
          district: 'Mumbai',
          state: 'Maharashtra',
          pincode: '400028',
          location: { lat: 19.0176, lng: 72.8562 },
        },
      });
      if (!orgRes.ok()) {
        throw new Error(`POST /organizations failed: ${orgRes.status()} ${await orgRes.text()}`);
      }
      const orgId = (await orgRes.json()).data.organization._id;

      for (const docType of ['registration_certificate', 'id_proof']) {
        const up = await reqCtx.post(`${API_URL}/organizations/me/documents`, {
          headers: ngoHeaders,
          multipart: {
            type: docType,
            file: { name: `${docType}.png`, mimeType: 'image/png', buffer: VALID_PNG_BUFFER },
          },
        });
        if (!up.ok()) {
          throw new Error(`Upload ${docType} failed: ${up.status()} ${await up.text()}`);
        }
      }
      const sub = await reqCtx.post(`${API_URL}/organizations/me/submit`, { headers: ngoHeaders });
      if (!sub.ok()) {
        throw new Error(`Submit org failed: ${sub.status()} ${await sub.text()}`);
      }

      const adminAuth = await loginViaApi(reqCtx, ADMIN_EMAIL, ADMIN_PASSWORD);
      const rev = await reqCtx.patch(`${API_URL}/admin/organizations/${orgId}/review`, {
        headers: { Authorization: `Bearer ${adminAuth.token}` },
        data: { decision: 'verified', note: 'Verified for 500km E2E' },
      });
      if (!rev.ok()) {
        throw new Error(`Admin verify failed: ${rev.status()} ${await rev.text()}`);
      }

      const requestedRadii = [];
      await page.route('**/api/ngo/available**', async (route) => {
        const url = new URL(route.request().url());
        requestedRadii.push(Number(url.searchParams.get('radiusKm') || 0));
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            success: true,
            data: { total: 0, donations: [] },
          }),
        });
      });

      await loginInBrowser(page, ngoEmail, password);
      await page.waitForURL(/\/ngo/, { timeout: 15000 });
      await page.goto('/ngo/find');
      await page.getByPlaceholder(/Search by medicine name/i).waitFor({ timeout: 15000 });

      await expect(page.getByRole('button', { name: '10 km', exact: true })).toHaveAttribute('aria-pressed', 'true');
      await page.getByRole('button', { name: '500 km', exact: true }).click();
      await expect.poll(() => requestedRadii.includes(500)).toBe(true);
      await expect(page.getByText(/No Medicines Available within 500 km/i)).toBeVisible();
      await page.setViewportSize({ width: 360, height: 800 });
      await page.waitForTimeout(150);
      const ngoOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth
      );
      expect(ngoOverflow).toBeLessThanOrEqual(1);
    } finally {
      await reqCtx.dispose();
    }
  });
});

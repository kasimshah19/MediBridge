import { test, expect } from '@playwright/test';
import {
  API_URL,
  registerUserViaApi,
  loginInBrowser,
  uniqueTag,
} from '../helpers/e2eHelper.js';

test.describe('E2E: Strict Role-Based Access Control (RBAC)', () => {
  test('unauthenticated users are redirected from protected dashboard routes to login', async ({ page }) => {
    for (const route of ['/admin/dashboard', '/donor/dashboard', '/pharmacist/verification', '/ngo/requirements']) {
      await page.goto(route, { waitUntil: 'domcontentloaded' });
      await expect(page).toHaveURL(/.*login/);
    }
  });

  test('authenticated donor is blocked from admin, pharmacist, and ngo routes in UI and 403 on API', async ({
    page,
    request,
  }) => {
    const tag = uniqueTag();
    const donorEmail = `rbac.donor.${tag}@example.com`;
    const password = 'Password123!';

    const donorAuth = await registerUserViaApi(request, {
      name: 'RBAC Donor',
      email: donorEmail,
      phone: '9876500010',
      password,
      confirmPassword: password,
      role: 'donor',
      city: 'Pune',
    });

    // API RBAC enforcement returns 403
    for (const apiPath of [
      '/admin/analytics/overview',
      '/admin/users/all',
      '/verification/queue',
      '/requirements/my',
    ]) {
      const apiRes = await request.get(`${API_URL}${apiPath}`, {
        headers: { Authorization: `Bearer ${donorAuth.token}` },
      });
      expect(apiRes.status()).toBe(403);
    }

    // Browser UI redirects away from restricted roles
    await loginInBrowser(page, donorEmail, password);
    await page.waitForURL(/.*donor\/dashboard/);

    await page.goto('/admin/analytics');
    await expect(page).not.toHaveURL(/.*admin\/analytics/);

    await page.goto('/ngo/requirements');
    await expect(page).not.toHaveURL(/.*ngo\/requirements/);
  });

  test('public routes are accessible without credentials', async ({ page }) => {
    for (const route of ['/for-ngos', '/about', '/terms', '/privacy', '/verify']) {
      await page.goto(route);
      await expect(page).toHaveURL(new RegExp(route));
    }
  });
});

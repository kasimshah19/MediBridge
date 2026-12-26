import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {
  API_URL,
  ADMIN_EMAIL,
  ADMIN_PASSWORD,
  VALID_PNG_BUFFER,
  registerUserViaApi,
  loginViaApi,
  loginInBrowser,
  uniqueTag,
} from '../helpers/e2eHelper.js';

test.describe('Verification SLA & Governance E2E', () => {
  test('Pharmacist SLA queue sorting, Admin overdue reassign, Donor appeal & Admin eligibility review (with 360px & Axe)', async ({
    page,
    playwright,
  }) => {
    test.setTimeout(120000);
    const tag = uniqueTag();
    const adminCtx = await playwright.request.newContext();
    await loginViaApi(adminCtx, ADMIN_EMAIL, ADMIN_PASSWORD);

    // 1. Register & approve pharmacist and donor via isolated API contexts
    const pharmCtx = await playwright.request.newContext();
    const pharmEmail = `pharm.sla.${tag}@example.com`;
    const pharmPass = 'TestPass@123';
    const { user: pharmUser } = await registerUserViaApi(pharmCtx, {
      name: `SLA Pharm ${tag}`,
      email: pharmEmail,
      phone: `98${String(tag).slice(-8)}`,
      password: pharmPass,
      confirmPassword: pharmPass,
      role: 'pharmacist',
      city: 'Pune',
      licenseNumber: `MH-SLA-${tag}`,
      pharmacyName: 'Care SLA Pharmacy',
      registrationState: 'Maharashtra',
    });
    const approvePharm = await adminCtx.patch(`${API_URL}/admin/users/${pharmUser._id}/review`, {
      data: { decision: 'approved', note: 'Approved for SLA governance E2E check' },
    });
    expect(approvePharm.ok()).toBe(true);
    await loginViaApi(pharmCtx, pharmEmail, pharmPass);

    const donorCtx = await playwright.request.newContext();
    const donorEmail = `donor.sla.${tag}@example.com`;
    const donorPass = 'TestPass@123';
    await registerUserViaApi(donorCtx, {
      name: `SLA Donor ${tag}`,
      email: donorEmail,
      phone: `97${String(tag).slice(-8)}`,
      password: donorPass,
      confirmPassword: donorPass,
      role: 'donor',
      city: 'Pune',
    });
    await loginViaApi(donorCtx, donorEmail, donorPass);

    // 2. Donor creates 2 donations with valid photos & submits
    const futureExpiry = new Date(Date.now() + 260 * 86400000).toISOString().slice(0, 10);
    const createAndSubmit = async (medName, batchNumber) => {
      const cRes = await donorCtx.post(`${API_URL}/donations`, {
        data: {
          items: [
            {
              name: medName,
              genericName: 'Paracetamol',
              batchNumber,
              expiryDate: futureExpiry,
              quantity: 5,
              unit: 'strip',
              medicineType: 'tablet',
              packagingCondition: 'sealed',
              storageCondition: 'room_temperature',
            },
          ],
          pickupAddress: {
            line1: '10 Test Street',
            city: 'Pune',
            state: 'Maharashtra',
            pincode: '411001',
          },
          location: { lat: 18.5204, lng: 73.8567 },
          contactPhone: '9876500111',
        },
      });
      expect(cRes.status()).toBe(201);
      const created = (await cRes.json()).data;
      const up = await donorCtx.post(
        `${API_URL}/donations/${created._id}/items/${created.items[0]._id}/photos`,
        {
          multipart: {
            photo: {
              name: 'strip.png',
              mimeType: 'image/png',
              buffer: VALID_PNG_BUFFER,
            },
          },
        }
      );
      expect(up.status()).toBe(201);
      const sub = await donorCtx.post(`${API_URL}/donations/${created._id}/submit`, {
        data: {
          declarations: {
            sealedAndUnused: true,
            storedProperly: true,
            notControlled: true,
            genuineInfo: true,
          },
        },
      });
      expect(sub.status()).toBe(200);
      return (await sub.json()).data;
    };

    const donForSla = await createAndSubmit(`Paracetamol 500mg SLA ${tag}`, `BSLA${tag.slice(-4)}`);
    const donForAppeal = await createAndSubmit(`Metformin 500mg Appeal ${tag}`, `BAPP${tag.slice(-4)}`);

    // 3. Reject donForAppeal via pharmacist API so donor can submit an eligible appeal
    await pharmCtx.post(`${API_URL}/verification/donations/${donForAppeal._id}/claim`);
    const rejectRes = await pharmCtx.post(
      `${API_URL}/verification/items/${donForAppeal.items[0]._id}/decision`,
      {
        data: {
          decision: 'rejected',
          reasonCode: 'BATCH_UNVERIFIABLE',
          reason: 'Batch imprint unreadable on first scan.',
        },
      }
    );
    expect(rejectRes.status()).toBe(200);

    const cronSecret = process.env.CRON_SECRET || 'qa_e2e_dummy_cron_secret_not_production';

    // 4. Claim donForSla, backdate submittedAt by 30h, and trigger SLA escalation sweep
    await pharmCtx.post(`${API_URL}/verification/donations/${donForSla._id}/claim`);
    const backdateRes = await adminCtx.post(`${API_URL}/internal/test/backdate-donation`, {
      headers: { 'x-cron-secret': cronSecret },
      data: {
        donationId: donForSla._id,
        submittedAt: new Date(Date.now() - 30 * 3600000).toISOString(),
      },
    });
    expect(backdateRes.status()).toBe(200);

    const slaJobRes = await adminCtx.post(`${API_URL}/internal/jobs/verification-sla`, {
      headers: { 'x-cron-secret': cronSecret },
      data: {},
    });
    expect(slaJobRes.status()).toBe(200);

    // 5. Pharmacist UI: check Overdue SLA badge + sla_first sort in en/hi/mr + 360px + Axe
    await loginInBrowser(page, pharmEmail, pharmPass);
    await page.waitForURL(/\/pharmacist/);
    await expect(page.getByRole('heading').first()).toBeVisible({ timeout: 10000 });
    await page.goto('/pharmacist/verification?tab=all&sort=sla_first', { waitUntil: 'domcontentloaded' });
    await expect(page.getByText(donForSla.donationCode)).toBeVisible();
    const firstSlaBadge = page.locator('[data-testid="sla-badge"]').first();
    await expect(firstSlaBadge).toBeVisible();
    await expect(firstSlaBadge).toContainText(/Overdue/i);

    const switcher = page.getByTestId('language-switcher').first();
    for (const [langCode, expectedBadge] of [
      ['hi', /अतिदेय/],
      ['mr', /अतिदेय/],
    ]) {
      await switcher.selectOption(langCode);
      await expect(page.locator('html')).toHaveAttribute('lang', langCode);
      await expect(page.locator('[data-testid="sla-badge"]').first()).toContainText(expectedBadge);
    }
    await switcher.selectOption('en');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');

    await page.setViewportSize({ width: 360, height: 800 });
    await expect(page.getByText(donForSla.donationCode)).toBeVisible();
    const hasOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 2
    );
    expect(hasOverflow).toBe(false);
    const pharmAxe = await new AxeBuilder({ page })
      .include('main')
      .withTags(['wcag2a', 'wcag2aa'])
      .analyze();
    expect(pharmAxe.violations).toEqual([]);
    await page.setViewportSize({ width: 1280, height: 800 });

    // 6. Donor UI: submit appeal request on rejected donation ("Request a review") + Axe
    await loginInBrowser(page, donorEmail, donorPass);
    await page.waitForURL(/\/donor/);
    await expect(page.getByRole('heading').first()).toBeVisible({ timeout: 10000 });
    await page.goto(`/donor/donations/${donForAppeal._id}`, { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: /Request a review/i }).click();
    await page
      .getByPlaceholder(/merit an administrative eligibility check/i)
      .fill('The batch number imprint is sharp on the upper reverse strip corner.');
    await page.getByRole('button', { name: /Submit appeal/i }).click();
    await expect(page.getByText(/Appeal status:/i)).toBeVisible();

    const donorAxe = await new AxeBuilder({ page })
      .include('main')
      .withTags(['wcag2a', 'wcag2aa'])
      .analyze();
    expect(donorAxe.violations).toEqual([]);

    // 7. Admin UI: verify SLA table Reassign (force-release) + review appeal eligibility + Axe
    await loginInBrowser(page, ADMIN_EMAIL, ADMIN_PASSWORD);
    await page.waitForURL(/\/admin/);
    await expect(page.getByRole('heading').first()).toBeVisible({ timeout: 10000 });
    await page.goto('/admin/verification', { waitUntil: 'domcontentloaded' });
    await expect(page.getByText(donForSla.donationCode).first()).toBeVisible();
    await expect(page.getByRole('button', { name: /^Reassign$/i }).first()).toBeVisible();
    await page.getByRole('button', { name: /^Reassign$/i }).first().click();
    await page.getByRole('button', { name: /^Force Release$/i }).click();
    await expect(page.getByText(/Force-released claim/i)).toBeVisible();

    await expect(page.getByText(donForAppeal.donationCode).first()).toBeVisible();
    await expect(page.getByRole('button', { name: /Mark Reapproval Eligible/i }).first()).toBeVisible();
    await page.getByRole('button', { name: /Mark Reapproval Eligible/i }).first().click();
    await page.getByPlaceholder(/eligibility note/i).fill('Verified donor uploaded legible strip corner.');
    await page.getByRole('button', { name: /Confirm Eligibility Update/i }).click();
    await expect(page.getByText(/reapproval eligible/i).first()).toBeVisible();

    const adminAxe = await new AxeBuilder({ page })
      .include('main')
      .withTags(['wcag2a', 'wcag2aa'])
      .analyze();
    expect(adminAxe.violations).toEqual([]);

    // 8. Public About policy section accessibility
    await page.goto('/about#verification-policy');
    await expect(page.getByText(/Verification Governance & Review SLA/i)).toBeVisible();
    const aboutAxe = await new AxeBuilder({ page })
      .include('main')
      .withTags(['wcag2a', 'wcag2aa'])
      .analyze();
    expect(aboutAxe.violations).toEqual([]);

    await adminCtx.dispose();
    await donorCtx.dispose();
    await pharmCtx.dispose();
  });
});

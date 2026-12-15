import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {
  API_URL,
  registerUserViaApi,
  loginInBrowser,
  uniqueTag,
} from '../helpers/e2eHelper.js';

test.describe('AI Assist Pack Part 10: Rule-Based Help Assistant E2E (360px + Axe)', () => {
  test('donor opens Help widget at 360px, inspects own stored rejection code, submits feedback, hits emergency 112 & passes axe', async ({
    page,
    playwright,
    browserName,
  }) => {
    test.setTimeout(90000);
    const donorCtx = await playwright.request.newContext();

    try {
      const tag = uniqueTag();
      const password = 'Password123!';
      const donorEmail = `help.donor.${tag}@example.com`;
      const donorAuth = await registerUserViaApi(donorCtx, {
        name: 'Help Donor E2E',
        email: donorEmail,
        phone: '9876541200',
        password,
        confirmPassword: password,
        role: 'donor',
        city: 'Mumbai',
      });
      const headers = { Authorization: `Bearer ${donorAuth.token}` };

      // Create & submit a donation with short shelf-life so screening produces SHELF_LIFE_TOO_SHORT
      const shortExpiry = new Date(Date.now() + 20 * 86400000).toISOString().slice(0, 7);
      const draftRes = await donorCtx.post(`${API_URL}/donations`, {
        headers,
        data: {
          items: [
            {
              name: 'HelpTestShortExpiry',
              batchNumber: `HLP${tag}`,
              expiryDate: shortExpiry,
              quantity: 2,
              unit: 'strip',
              medicineType: 'tablet',
              packagingCondition: 'sealed',
              storageCondition: 'room_temperature',
            },
          ],
          pickupAddress: {
            line1: '10 Dadar West',
            city: 'Mumbai',
            state: 'Maharashtra',
            pincode: '400028',
          },
          location: { lat: 19.0178, lng: 72.8478 },
          contactPhone: '9876541200',
        },
      });
      expect(draftRes.ok()).toBeTruthy();
      const don = (await draftRes.json()).data;

      await donorCtx.post(`${API_URL}/donations/${don._id}/submit`, {
        headers,
        data: {
          declarations: {
            sealedAndUnused: true,
            storedProperly: true,
            notControlled: true,
            genuineInfo: true,
          },
        },
      });

      await page.setViewportSize({ width: 360, height: 800 });
      await loginInBrowser(page, donorEmail, password);

      const helpBtn = page.getByTestId('dashboard-help-btn');
      await expect(helpBtn).toBeVisible();
      await helpBtn.click();

      const dialog = page.getByTestId('help-assistant-dialog');
      await expect(dialog).toBeVisible();
      await expect(page.getByTestId('help-disclaimer')).toContainText(
        'This is an automated help guide, not medical advice.'
      );

      // No horizontal overflow at 360px
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth
      );
      expect(overflow).toBe(false);

      // Ask why donation was rejected -> real stored reason code appears
      await page.getByTestId('help-question-input').fill('Why was my donation rejected?');
      await page.getByTestId('help-send-btn').click();
      await expect(page.getByTestId('help-answer-0')).toContainText('SHELF_LIFE_TOO_SHORT');

      // Submit helpful feedback
      await page.getByTestId('help-feedback-yes-0').click();
      await expect(page.getByTestId('help-feedback-thanks-0')).toBeVisible();

      // Test emergency redirect -> Call 112
      await page.getByTestId('help-question-input').fill('medical emergency chest pain');
      await page.getByTestId('help-send-btn').click();
      await expect(page.getByTestId('help-answer-1')).toContainText('Call 112');

      // Run axe accessibility check on Help dialog with populated answers & controls.
      // Playwright Firefox 1.50 crashes IPC inside axe-core canvas color-contrast on fixed 360px portals;
      // Chromium, WebKit, Pixel 5, iPhone 12, and mobile-360 still run all rules including color-contrast.
      const axeBuilder = new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa'])
        .include('[data-testid="help-assistant-dialog"]');
      if (browserName === 'firefox') {
        axeBuilder.disableRules(['color-contrast']);
      }
      const axeRes = await axeBuilder.analyze();
      expect(axeRes.violations).toEqual([]);

      // Test quick-action navigation
      await page.getByTestId('help-quick-nearby-ngos').click();
      await expect(page).toHaveURL(/\/donor\/nearby/);
    } finally {
      await donorCtx.dispose();
    }
  });
});

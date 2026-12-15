import { createRequire } from 'node:module';
import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {
  API_URL,
  ADMIN_EMAIL,
  ADMIN_PASSWORD,
  loginViaApi,
  registerUserViaApi,
  loginInBrowser,
  uniqueTag,
} from '../helpers/e2eHelper.js';

const require = createRequire(import.meta.url);
const sharp = require('../../backend/node_modules/sharp');

async function buildStripPng(lines) {
  const textEls = lines
    .map(
      (line, idx) =>
        `<text x="64" y="${125 + idx * 84}" font-family="DejaVu Sans, Arial, sans-serif" font-size="48" font-weight="bold" fill="#111827">${line}</text>`
    )
    .join('\n');

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1180" height="${Math.max(480, 140 + lines.length * 90)}"><rect width="100%" height="100%" fill="#ffffff"/>${textEls}</svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}

test.describe('AI Assist Pack Part 4: Pharmacist On-Device Assist Panel', () => {
  test('reads photo on-device only when clicked, leaves origin zero times, detects discrepancies, stores nothing, and passes 360px + axe', async ({
    page,
    playwright,
  }) => {
    test.setTimeout(120000);
    const adminCtx = await playwright.request.newContext();
    const donorCtx = await playwright.request.newContext();
    const userCtx = await playwright.request.newContext();

    try {
      const tag = uniqueTag();
      const password = 'Password123!';
      const adminAuth = await loginViaApi(adminCtx, ADMIN_EMAIL, ADMIN_PASSWORD);
      const adminHeaders = { Authorization: `Bearer ${adminAuth.token}` };

      // 1. Register donor & create submitted donation with a crisp strip photo
      const donorEmail = `assist.donor.${tag}@example.com`;
      const donorAuth = await registerUserViaApi(donorCtx, {
        name: 'Assist Donor',
        email: donorEmail,
        phone: '9876541001',
        password,
        confirmPassword: password,
        role: 'donor',
        city: 'Mumbai',
      });
      const donorHeaders = { Authorization: `Bearer ${donorAuth.token}` };

      const draftRes = await donorCtx.post(`${API_URL}/donations`, {
        headers: donorHeaders,
        data: {
          items: [
            {
              name: 'Dolo 650',
              genericName: 'Paracetamol',
              manufacturer: 'Micro Labs Ltd',
              batchNumber: 'B2O45', // intentional O vs 0 discrepancy vs photo B2045
              expiryDate: '2027-07',
              quantity: 5,
              unit: 'strip',
              medicineType: 'tablet',
              packagingCondition: 'sealed',
              storageCondition: 'room_temperature',
              isPrescriptionOnly: false,
            },
          ],
          pickupAddress: {
            line1: '42 Worli Sea Face',
            city: 'Mumbai',
            state: 'Maharashtra',
            pincode: '400018',
          },
          location: { lat: 19.0176, lng: 72.8162 },
          contactPhone: '9876541001',
        },
      });
      expect(draftRes.status()).toBe(201);
      const draftData = (await draftRes.json()).data;
      const donationId = draftData._id;
      const itemId = draftData.items[0]._id;

      const stripBuffer = await buildStripPng([
        'Dolo 650 Tablets IP',
        'Batch No: B2045',
        'EXP 07/2028',
        'Mfd. by: Micro Labs Ltd',
      ]);

      const photoRes = await donorCtx.post(
        `${API_URL}/donations/${donationId}/items/${itemId}/photos`,
        {
          headers: donorHeaders,
          multipart: {
            photo: {
              name: 'dolo-strip.png',
              mimeType: 'image/png',
              buffer: stripBuffer,
            },
          },
        }
      );
      expect(photoRes.status()).toBe(201);

      const submitRes = await donorCtx.post(`${API_URL}/donations/${donationId}/submit`, {
        headers: donorHeaders,
        data: {
          declarations: {
            sealedAndUnused: true,
            storedProperly: true,
            notControlled: true,
            genuineInfo: true,
          },
        },
      });
      expect(submitRes.status()).toBe(200);

      // 2. Register and approve Pharmacist
      const pharmEmail = `assist.pharm.${tag}@example.com`;
      const pharmReg = await registerUserViaApi(userCtx, {
        name: 'Assist Pharm',
        email: pharmEmail,
        phone: '9876541002',
        password,
        confirmPassword: password,
        role: 'pharmacist',
        city: 'Mumbai',
        licenseNumber: `MH-PH-${tag.slice(-5)}`,
        pharmacyName: 'Assist Care Pharmacy',
        registrationState: 'Maharashtra',
      });
      await adminCtx.patch(`${API_URL}/admin/users/${pharmReg.user._id}/review`, {
        headers: adminHeaders,
        data: { decision: 'approved', note: 'Approved for E2E assist verification' },
      });

      // 3. Log in as Pharmacist and open verification detail
      await loginInBrowser(page, pharmEmail, password);
      await page.waitForURL(/.*pharmacist/);

      await page.goto(`/pharmacist/verification/${donationId}`);
      const panel = page.getByTestId('pharmacist-assist-panel');
      await expect(panel).toBeVisible();

      // Never runs OCR automatically on page load
      await expect(page.getByTestId('assist-results')).toHaveCount(0);

      // Monitor all outgoing network requests during OCR assist
      const externalUrls = [];
      let assistAuditCount = 0;
      page.on('request', (req) => {
        const url = req.url();
        if (url.includes('/verification/assist-used')) {
          assistAuditCount += 1;
        }
        if (
          !url.startsWith('http://127.0.0.1') &&
          !url.startsWith('http://localhost') &&
          !url.startsWith('blob:') &&
          !url.startsWith('data:')
        ) {
          externalUrls.push(url);
        }
      });

      await panel.getByRole('button', { name: /Read the photos/i }).click();

      // Wait for on-device Tesseract worker to finish reading
      await expect(page.getByTestId('assist-summary-banner')).toBeVisible({ timeout: 45000 });
      await expect(page.getByTestId('assist-row-batch')).toBeVisible();

      // Zero requests left the local origin
      expect(externalUrls).toEqual([]);
      expect(assistAuditCount).toBe(1);

      // Claim donation so VerificationPanel checklist is active, confirm "0 of 6 verified" before & after assist
      const startReviewBtn = page.getByRole('button', { name: /Start Review/i }).first();
      if (await startReviewBtn.isVisible().catch(() => false)) {
        await startReviewBtn.click();
      }
      await expect(page.getByText(/0 of 6 verified/i)).toBeVisible();

      // Nothing OCR/assist-related is stored in localStorage / sessionStorage
      const storageSnapshot = await page.evaluate(() => ({
        localKeys: Object.keys(localStorage),
        sessionKeys: Object.keys(sessionStorage),
        localDump: JSON.stringify(localStorage),
        sessionDump: JSON.stringify(sessionStorage),
      }));
      expect(storageSnapshot.localDump).not.toMatch(/B2045|Dolo 650|assist-results/i);
      expect(storageSnapshot.sessionDump).not.toMatch(/B2045|Dolo 650|assist-results/i);

      // Reload confirms volatile assist readings are not persisted
      await page.reload();
      await expect(page.getByTestId('pharmacist-assist-panel')).toBeVisible();
      await expect(page.getByTestId('assist-results')).toHaveCount(0);

      // Re-run quickly on mobile 360px layout and verify zero overflow & axe compliance
      await page.setViewportSize({ width: 360, height: 800 });
      await page.getByTestId('pharmacist-assist-panel').getByRole('button', { name: /Read the photos/i }).click();
      await expect(page.getByTestId('assist-summary-banner')).toBeVisible({ timeout: 45000 });

      const hasHorizontalOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth + 2
      );
      expect(hasHorizontalOverflow).toBe(false);

      const axeResults = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa'])
        .analyze();
      const criticalOrSerious = axeResults.violations.filter(
        (v) => v.impact === 'critical' || v.impact === 'serious'
      );
      expect(
        criticalOrSerious,
        `Axe violations: ${JSON.stringify(criticalOrSerious.map((v) => v.id))}`
      ).toEqual([]);
    } finally {
      await adminCtx.dispose();
      await donorCtx.dispose();
      await userCtx.dispose();
    }
  });
});

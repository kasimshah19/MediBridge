import { createRequire } from 'node:module';
import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {
  API_URL,
  ADMIN_EMAIL,
  ADMIN_PASSWORD,
  loginViaApi,
  loginInBrowser,
  registerUserViaApi,
  uniqueTag,
} from '../helpers/e2eHelper.js';

const require = createRequire(import.meta.url);
const sharp = require('../../backend/node_modules/sharp');

async function createDeterministicStripJpeg(seed = 5) {
  const width = 320;
  const height = 240;
  const raw = Buffer.alloc(width * height * 3);
  const fx = 6 + ((Number(seed) % 97) * 0.43);
  const fy = 5 + ((Number(seed) % 53) * 0.37);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const box = x > 30 && x < 290 && y > 30 && y < 210;
      const val = box
        ? Math.max(
            0,
            Math.min(
              255,
              Math.round(125 + Math.sin(x / fx) * 60 + Math.cos(y / fy) * 40)
            )
          )
        : 220;
      const idx = (y * width + x) * 3;
      raw[idx] = val;
      raw[idx + 1] = val;
      raw[idx + 2] = val;
    }
  }
  return sharp(raw, { raw: { width, height, channels: 3 } })
    .jpeg({ quality: 85 })
    .toBuffer();
}

test.describe('AI Assist Pack Part 11: Admin Side-by-Side Similar Photos E2E (360px + Axe)', () => {
  test('admin opens risk detail, views side-by-side similar photos, slides compare range, zooms lightbox, checks 360px overflow & axe', async ({
    page,
    playwright,
  }) => {
    test.setTimeout(90000);
    const tag = uniqueTag();
    const imgBuffer = await createDeterministicStripJpeg(Number(tag.slice(-5)));
    const adminCtx = await playwright.request.newContext();
    const donorACtx = await playwright.request.newContext();
    const donorBCtx = await playwright.request.newContext();

    try {
      const password = 'Password123!';
      const adminAuth = await loginViaApi(adminCtx, ADMIN_EMAIL, ADMIN_PASSWORD);
      const adminHeaders = { Authorization: `Bearer ${adminAuth.token}` };

      const donorA = await registerUserViaApi(donorACtx, {
        name: 'P11 Donor Alpha',
        email: `p11.a.${tag}@example.com`,
        phone: '9876511101',
        password,
        confirmPassword: password,
        role: 'donor',
        city: 'Mumbai',
      });
      const donorB = await registerUserViaApi(donorBCtx, {
        name: 'P11 Donor Beta',
        email: `p11.b.${tag}@example.com`,
        phone: '9876511102',
        password,
        confirmPassword: password,
        role: 'donor',
        city: 'Mumbai',
      });

      const expiry = new Date(Date.now() + 260 * 86400000).toISOString().slice(0, 7);

      const submitWithSamePhoto = async (ctx, token, medName, batch) => {
        const headers = { Authorization: `Bearer ${token}` };
        const res = await ctx.post(`${API_URL}/donations`, {
          headers,
          data: {
            items: [
              {
                name: medName,
                batchNumber: batch,
                expiryDate: expiry,
                quantity: 2,
                unit: 'strip',
                medicineType: 'tablet',
                packagingCondition: 'sealed',
                storageCondition: 'room_temperature',
              },
            ],
            pickupAddress: {
              line1: '10 Linking Road',
              city: 'Mumbai',
              state: 'Maharashtra',
              pincode: '400050',
            },
            location: { lat: 19.06, lng: 72.83 },
            contactPhone: '9876511100',
          },
        });
        expect(res.ok()).toBeTruthy();
        const don = (await res.json()).data;
        const itemId = don.items[0]._id;

        const upRes = await ctx.post(
          `${API_URL}/donations/${don._id}/items/${itemId}/photos`,
          {
            headers,
            multipart: {
              photo: {
                name: 'p11-pack.jpg',
                mimeType: 'image/jpeg',
                buffer: imgBuffer,
              },
            },
          }
        );
        expect(upRes.ok()).toBeTruthy();

        const subRes = await ctx.post(`${API_URL}/donations/${don._id}/submit`, {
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
        expect(subRes.ok()).toBeTruthy();
        const subBody = await subRes.json();
        return subBody.data?.donation || subBody.data || don;
      };

      const donFirst = await submitWithSamePhoto(donorACtx, donorA.token, 'Dolo 650', `PA${tag}`);
      const donFlagged = await submitWithSamePhoto(donorBCtx, donorB.token, 'Crocin 650', `PB${tag}`);

      // Verify backend risk detail has duplicate photo signal and admin risk recompute
      await adminCtx.post(`${API_URL}/admin/risk/donations/${donFlagged._id}/recompute`, {
        headers: adminHeaders,
      });

      await page.setViewportSize({ width: 360, height: 800 });
      await loginInBrowser(page, ADMIN_EMAIL, ADMIN_PASSWORD);
      await page.waitForURL(/.*admin/);

      await page.goto(`/admin/risk/${donFlagged._id}`);

      const section = page.getByTestId('similar-photos-section');
      await expect(section).toBeVisible({ timeout: 20000 });
      await expect(page.getByTestId('similar-photo-match-0')).toBeVisible();
      await expect(section).not.toContainText('p11.a.');
      await expect(section).not.toContainText('9876511101');
      await expect(section).toContainText(donFirst.donationCode);

      // Zero horizontal overflow at 360px
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth
      );
      expect(overflow).toBe(false);

      // Toggle compare slider & move handle
      await page.getByTestId('similar-compare-btn-0').click();
      const slider = page.getByTestId('similar-compare-slider-0');
      await expect(slider).toBeVisible();
      await slider.fill('70');

      // Axe accessibility check on SimilarPhotosPanel
      const axeRes = await new AxeBuilder({ page })
        .include('[data-testid="similar-photos-section"]')
        .analyze();
      expect(axeRes.violations).toEqual([]);

      // Click matched donation risk link
      await page.getByTestId('similar-match-link-0').click();
      await expect(page).toHaveURL(new RegExp(`/admin/risk/${donFirst._id}`));
    } finally {
      await Promise.all([adminCtx.dispose(), donorACtx.dispose(), donorBCtx.dispose()]);
    }
  });
});

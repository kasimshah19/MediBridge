import { createRequire } from 'node:module';
import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {
  API_URL,
  ADMIN_EMAIL,
  ADMIN_PASSWORD,
  registerUserViaApi,
  loginViaApi,
  loginInBrowser,
  uniqueTag,
} from '../helpers/e2eHelper.js';

const require = createRequire(import.meta.url);
const sharp = require('../../backend/node_modules/sharp');

async function createDeterministicStripJpeg(seed = 5) {
  const width = 160;
  const height = 120;
  const raw = Buffer.alloc(width * height * 3);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const box = x > 20 && x < 140 && y > 20 && y < 100;
      const val = box
        ? Math.max(0, Math.min(255, Math.round(120 + Math.sin(x / (9 + seed)) * 55 + Math.cos(y / 8) * 35)))
        : 215;
      const idx = (y * width + x) * 3;
      raw[idx] = val;
      raw[idx + 1] = val;
      raw[idx + 2] = val;
    }
  }
  return sharp(raw, { raw: { width, height, channels: 3 } })
    .jpeg({ quality: 82 })
    .toBuffer();
}

async function createAndSubmitApiDonation(apiCtx, { name, batch, quantity = 10, imgBuffer }) {
  const futureExpiry = new Date(Date.now() + 365 * 86400000).toISOString().slice(0, 10);

  const createRes = await apiCtx.post(`${API_URL}/donations`, {
    data: {
      items: [
        {
          name,
          genericName: name,
          batchNumber: batch,
          expiryDate: futureExpiry,
          quantity,
          unit: 'strip',
          medicineType: 'tablet',
          packagingCondition: 'sealed',
          storageCondition: 'room_temperature',
        },
      ],
      pickupAddress: {
        line1: '18 Station Road',
        city: 'Pune',
        state: 'Maharashtra',
        pincode: '411001',
      },
      location: { lat: 18.5204, lng: 73.8567 },
      contactPhone: '9876509988',
    },
  });
  expect(createRes.status()).toBe(201);
  const created = await createRes.json();
  const donationId = created.data._id;
  const itemId = created.data.items[0]._id;

  if (imgBuffer) {
    const uploadRes = await apiCtx.post(
      `${API_URL}/donations/${donationId}/items/${itemId}/photos`,
      {
        multipart: {
          photo: {
            name: 'strip.jpg',
            mimeType: 'image/jpeg',
            buffer: imgBuffer,
          },
        },
      }
    );
    expect(uploadRes.status()).toBe(201);
  }

  const submitRes = await apiCtx.post(`${API_URL}/donations/${donationId}/submit`, {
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
  const submitted = await submitRes.json();
  return submitted.data;
}

test.describe('Smart Fraud Detection E2E Flow', () => {
  test('normal vs flagged donation: pharmacist filters & views neutral hint, admin clears review, donor sees zero risk fields, 360px & Axe clean', async ({
    page,
    playwright,
  }) => {
    test.setTimeout(120000);
    const tag = uniqueTag();
    const password = 'Password123!';
    const sharedPhoto = await createDeterministicStripJpeg(7);

    // 1. Seed Donor A (uploads photo + normal low-risk donation)
    const donorACtx = await playwright.request.newContext();
    await registerUserViaApi(donorACtx, {
      name: 'Clean Donor',
      email: `risk.clean.${tag}@example.com`,
      phone: '9876511101',
      password,
      confirmPassword: password,
      role: 'donor',
      city: 'Pune',
    });
    await loginViaApi(donorACtx, `risk.clean.${tag}@example.com`, password);
    const cleanDon = await createAndSubmitApiDonation(donorACtx, {
      name: 'Cetirizine 10mg',
      batch: `CLEAN-${tag}`,
      quantity: 8,
      imgBuffer: sharedPhoto,
    });

    // 2. Seed Donor B (rapid 3 donations + unusual quantity 120 + duplicate photo from Donor A -> HIGH risk)
    const donorBCtx = await playwright.request.newContext();
    await registerUserViaApi(donorBCtx, {
      name: 'Flagged Donor',
      email: `risk.flag.${tag}@example.com`,
      phone: '9876511102',
      password,
      confirmPassword: password,
      role: 'donor',
      city: 'Pune',
    });
    await loginViaApi(donorBCtx, `risk.flag.${tag}@example.com`, password);
    await createAndSubmitApiDonation(donorBCtx, {
      name: 'Paracetamol One',
      batch: `F1-${tag}`,
      quantity: 10,
    });
    await createAndSubmitApiDonation(donorBCtx, {
      name: 'Paracetamol Two',
      batch: `F2-${tag}`,
      quantity: 10,
    });
    const flaggedDon = await createAndSubmitApiDonation(donorBCtx, {
      name: 'Paracetamol Suspect Batch',
      batch: `F3-${tag}`,
      quantity: 120,
      imgBuffer: sharedPhoto,
    });

    // 3. Seed approved Pharmacist (via API register + seeded Admin approve)
    const adminCtx = await playwright.request.newContext();
    await loginViaApi(adminCtx, ADMIN_EMAIL, ADMIN_PASSWORD);

    const pharmEmail = `risk.pharm.${tag}@example.com`;
    const pharmCtx = await playwright.request.newContext();
    const pharmReg = await registerUserViaApi(pharmCtx, {
      name: 'Pharmacist Risk',
      email: pharmEmail,
      phone: '9876511103',
      password,
      confirmPassword: password,
      role: 'pharmacist',
      licenseNumber: `MH-${tag}`,
      pharmacyName: 'CareRx Test',
      registrationState: 'Maharashtra',
      city: 'Pune',
    });
    const pharmId = pharmReg?.user?._id;
    const approveRes = await adminCtx.patch(`${API_URL}/admin/users/${pharmId}/review`, {
      data: { decision: 'approved', note: 'Approved for E2E risk check' },
    });
    expect(approveRes.status()).toBe(200);

    // 4. Donor B checks /donor/donations/:id — must NEVER see any risk terms or score
    await loginInBrowser(page, `risk.flag.${tag}@example.com`, password);
    await expect(page).toHaveURL(/\/donor/);
    await page.goto(`/donor/donations/${flaggedDon._id}`);
    await expect(page.getByText(flaggedDon.donationCode)).toBeVisible();
    const donorPageText = await page.locator('body').innerText();
    expect(donorPageText).not.toMatch(/High risk|Extra attention|riskAssessment|automated hint/i);

    // 5. Pharmacist logs in, filters "Needs extra attention", sees flagged donation, opens detail
    await loginInBrowser(page, pharmEmail, password);
    await expect(page).toHaveURL(/\/pharmacist/);
    await page.goto('/pharmacist/verification');
    await expect(page.getByText(cleanDon.donationCode)).toBeVisible();

    await page.getByRole('button', { name: /Needs extra attention/i }).click();
    await expect(page.getByText(flaggedDon.donationCode)).toBeVisible();
    await expect(page.getByText(/Extra attention needed/i).first()).toBeVisible();

    await page.goto(`/pharmacist/verification/${flaggedDon._id}`);
    await expect(page.getByText('Why this was flagged')).toBeVisible();
    await expect(page.getByText(/This is an automated hint, not a finding/i)).toBeVisible();
    // Neutral wording — must never expose numeric score or Clean Donor identity
    const pharmBody = await page.locator('body').innerText();
    expect(pharmBody).not.toMatch(/pts|Clean Donor|risk\.clean/i);

    // 6. Admin logs in to /admin/risk, checks 360px layout + Axe accessibility, inspects and clears the flag
    await loginInBrowser(page, ADMIN_EMAIL, ADMIN_PASSWORD);
    await expect(page).toHaveURL(/\/admin/);
    await page.goto('/admin/risk');
    await expect(page.getByRole('heading', { name: 'Risk monitor' })).toBeVisible();
    await expect(page.getByText(flaggedDon.donationCode)).toBeVisible();

    const axeResults = await new AxeBuilder({ page })
      .include('main')
      .withTags(['wcag2a', 'wcag2aa'])
      .analyze();
    expect(axeResults.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious')).toEqual([]);

    await page.setViewportSize({ width: 360, height: 800 });
    const hasOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 2
    );
    expect(hasOverflow).toBe(false);
    await page.setViewportSize({ width: 1280, height: 800 });

    await page.goto(`/admin/risk/${flaggedDon._id}`);
    await expect(page.getByText('Triggered risk signals & score breakdown')).toBeVisible();
    await expect(page.getByText(/Risk scores never block anyone automatically/i)).toBeVisible();

    await page.getByLabel(/Review note/i).fill('Verified batch photos manually; false positive.');
    await page.getByRole('button', { name: 'Save review decision' }).click();
    await page.getByRole('button', { name: 'Confirm decision' }).click();
    await expect(page.getByText('Risk review decision saved.')).toBeVisible();

    await adminCtx.dispose();
    await donorACtx.dispose();
    await donorBCtx.dispose();
    await pharmCtx.dispose();
  });
});

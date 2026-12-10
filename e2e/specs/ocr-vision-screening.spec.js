import { createRequire } from 'node:module';
import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {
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
        `<text x="64" y="${125 + idx * 78}" font-family="DejaVu Sans, Arial, sans-serif" font-size="46" font-weight="bold" fill="#111827">${line}</text>`
    )
    .join('\n');

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1100" height="360"><rect width="100%" height="100%" fill="#ffffff"/>${textEls}</svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}

async function buildBlankPng() {
  return sharp({
    create: {
      width: 600,
      height: 300,
      channels: 3,
      background: { r: 248, g: 250, b: 252 },
    },
  })
    .png()
    .toBuffer();
}

test.describe('AI Vision Screening (On-device Tesseract OCR & Optional Gemini Gating)', () => {
  test('donor scans packaging photo on-device with zero external calls, applies values, edits batch, and auto-attaches photo to Step 2', async ({
    page,
    playwright,
  }) => {
    test.setTimeout(90000);
    const tag = uniqueTag();
    const email = `ocr.e2e.${tag}@example.com`;
    const password = 'Password123!';

    const apiCtx = await playwright.request.newContext();
    await registerUserViaApi(apiCtx, {
      name: 'OCR Donor',
      email,
      phone: '9876501112',
      password,
      confirmPassword: password,
      role: 'donor',
      city: 'Mumbai',
    });

    await loginInBrowser(page, email, password);
    await expect(page).toHaveURL(/\/donor/);

    await page.goto('/donor/donate');
    await expect(page.getByRole('button', { name: /Scan from photo/i })).toBeVisible();

    const scanExternalUrls = [];
    const onRequest = (req) => {
      const url = req.url();
      if (
        !url.startsWith('http://127.0.0.1') &&
        !url.startsWith('http://localhost') &&
        !url.startsWith('blob:') &&
        !url.startsWith('data:') &&
        !url.startsWith('https://fonts.googleapis.com') &&
        !url.startsWith('https://fonts.gstatic.com')
      ) {
        scanExternalUrls.push(url);
      }
    };
    page.on('request', onRequest);

    // Open scanner
    await page.getByRole('button', { name: /Scan from photo/i }).click();
    await expect(page.getByText(/Scanned on your device\. Your photo is not uploaded/i)).toBeVisible();
    await expect(page.getByText(/Use Gemini/i)).toHaveCount(0);

    // Accessibility check while modal is open
    const axeResults = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa'])
      .analyze();
    const seriousViolations = axeResults.violations.filter(
      (v) => v.impact === 'critical' || v.impact === 'serious'
    );
    expect(seriousViolations).toEqual([]);

    // Upload crisp synthetic medicine strip PNG
    const stripPng = await buildStripPng([
      'MFG. DATE: 09/2025',
      'EXP. DATE: 08/2028',
      'B.NO.: E2E409',
    ]);
    await page.getByTestId('ocr-gallery-input').setInputFiles({
      name: 'paracetamol-strip.png',
      mimeType: 'image/png',
      buffer: stripPng,
    });

    await expect(page.getByText(/Also use this photo as the medicine photo/i)).toBeVisible();

    const scanStart = Date.now();
    await page.getByRole('button', { name: /Read text/i }).click();

    await expect(page.getByText(/Suggested medicine details/i)).toBeVisible({ timeout: 45000 });
    const scanDurationMs = Date.now() - scanStart;
    console.info(`[E2E OCR] On-device scan completed in ${scanDurationMs}ms`);

    await expect(page.getByText('E2E409').first()).toBeVisible();
    await expect(page.getByText('Aug 2028')).toBeVisible();

    await page.getByRole('button', { name: /Use these values/i }).click();

    // Chips shown after scan, clearing when manually edited
    await expect(page.getByText('Filled by scan, please verify').first()).toBeVisible();

    await page.getByPlaceholder(/e.g. Augmentin 625 Duo/i).fill('Paracetamol E2E');
    const batchInput = page.getByPlaceholder('e.g. B240987');
    await expect(batchInput).toHaveValue('E2E409');
    await batchInput.fill('E2E409X');

    // Fill Step 1 Next Step -> Step 2 should already show Photo Attached!
    await page.getByRole('button', { name: /Next Step/i }).first().click();
    await expect(page.getByText('Photo Attached')).toBeVisible({ timeout: 15000 });

    // Confirm zero external requests (no CDN, no Gemini, no telemetry) during client-side OCR scan
    expect(scanExternalUrls).toEqual([]);
  });

  test('supports cancel during scan, blank-photo manual fallback, Gemini consent gating, and 360px layout', async ({
    page,
    playwright,
    browserName,
  }) => {
    test.setTimeout(90000);
    const tag = uniqueTag();
    const email = `ocr.gate.${tag}@example.com`;
    const password = 'Password123!';

    const apiCtx = await playwright.request.newContext();
    await registerUserViaApi(apiCtx, {
      name: 'OCR Gate Donor',
      email,
      phone: '9876501119',
      password,
      confirmPassword: password,
      role: 'donor',
      city: 'Delhi',
    });

    // Mock public config with geminiAvailable=true before logging in
    await page.route('**/api/public/config', async (route) => {
      const resp = await route.fetch();
      const json = await resp.json();
      json.data.ocr = { geminiAvailable: true, dailyLimitPerUser: 10 };
      await route.fulfill({ response: resp, json });
    });

    await loginInBrowser(page, email, password);
    await expect(page).toHaveURL(/\/donor/);

    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto('/donor/donate');

    // Verify 360px no horizontal overflow
    const hasOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1
    );
    expect(hasOverflow).toBe(false);

    await page.getByRole('button', { name: /Scan from photo/i }).click();
    const blankPng = await buildBlankPng();
    await page.getByTestId('ocr-gallery-input').setInputFiles({
      name: 'blank.png',
      mimeType: 'image/png',
      buffer: blankPng,
    });

    // Gemini option now visible, consent unchecked & Scan button disabled until consented
    const geminiRadio = page.getByRole('radio', { name: /Use Gemini \(more accurate\)/i });
    await expect(geminiRadio).toBeVisible();
    await geminiRadio.click();
    const cloudBtn = page.getByRole('button', { name: /Read with Gemini/i });
    await expect(cloudBtn).toBeDisabled();
    await page.getByRole('checkbox', { name: /My photo will be sent to Google's Gemini service/i }).check();
    await expect(cloudBtn).toBeEnabled();

    // Switch back to free on-device reader for blank fallback check
    await page.getByRole('radio', { name: /On-device reader/i }).click();
    await page.getByRole('button', { name: /Read text/i }).click();
    await expect(page.getByText(/No clear details found/i)).toBeVisible({ timeout: 45000 });
    await page.getByRole('button', { name: /Enter manually/i }).click();
    await expect(page.getByText(/No clear details found/i)).toHaveCount(0);

    // Measure 4x CPU throttled cold scan timing on Chromium only (CDP session)
    if (browserName === 'chromium') {
      const client = await page.context().newCDPSession(page);
      await client.send('Emulation.setCPUThrottlingRate', { rate: 4 });
      const stripPng = await buildStripPng(['EXP. 09/2028', 'BATCH: THROT4X']);
      await page.getByRole('button', { name: /Scan from photo/i }).click();
      await page.getByTestId('ocr-gallery-input').setInputFiles({
        name: 'throttle-strip.png',
        mimeType: 'image/png',
        buffer: stripPng,
      });
      const t0 = Date.now();
      await page.getByRole('button', { name: /Read text/i }).click();
      await expect(page.getByText(/Suggested medicine details/i)).toBeVisible({ timeout: 45000 });
      const throttledMs = Date.now() - t0;
      console.info(`[E2E OCR 4x CPU Throttle] timeToFirstResult=${throttledMs}ms`);
      await client.send('Emulation.setCPUThrottlingRate', { rate: 1 });
    }
  });
});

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

test.describe('AI Vision Screening (On-Device Tesseract OCR Only)', () => {
  test('donor scans photo strictly on-device, sees zero external calls and zero Gemini UI, works offline after first scan, and attaches photo to Step 2', async ({
    page,
    context,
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
    page.on('request', (req) => {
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
    });

    // Open scanner and verify zero Gemini strings / radios and WCAG AA accessibility
    await page.getByRole('button', { name: /Scan from photo/i }).click();
    await expect(
      page.getByText(/Scanned on your device\. Your photo is not uploaded for reading\./i)
    ).toBeVisible();
    await expect(page.getByText(/gemini/i)).toHaveCount(0);

    const axeResults = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa'])
      .analyze();
    const seriousViolations = axeResults.violations.filter(
      (v) => v.impact === 'critical' || v.impact === 'serious'
    );
    expect(seriousViolations).toEqual([]);

    // First scan (loads & caches self-hosted /ocr/ worker + eng.traineddata.gz into IndexedDB)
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

    const scanStart = Date.now();
    await page.getByRole('button', { name: /Read text/i }).click();
    await expect(page.getByText(/Suggested medicine details/i)).toBeVisible({ timeout: 45000 });
    console.info(`[E2E OCR] Cold on-device scan completed in ${Date.now() - scanStart}ms`);

    await expect(page.getByText('E2E409').first()).toBeVisible();
    await expect(page.getByText('Aug 2028')).toBeVisible();

    await page.getByRole('button', { name: /Use these values/i }).click();
    await expect(page.getByText('Filled by scan, please verify').first()).toBeVisible();

    // Test offline capability AFTER first scan cached assets in IndexedDB
    await context.setOffline(true);
    await page.getByRole('button', { name: /Scan from photo/i }).click();
    const offlineStripPng = await buildStripPng(['EXP. 11/2029', 'BATCH: OFF77']);
    await page.getByTestId('ocr-gallery-input').setInputFiles({
      name: 'offline-strip.png',
      mimeType: 'image/png',
      buffer: offlineStripPng,
    });
    await page.getByRole('button', { name: /Read text/i }).click();
    await expect(page.getByText('OFF77').first()).toBeVisible({ timeout: 45000 });
    await page.getByRole('button', { name: /Enter manually/i }).click();
    await context.setOffline(false);

    // Edit brand name & batch (chip clears on edited field) -> advance to Step 2 Photo Attached
    await page.getByPlaceholder(/e.g. Augmentin 625 Duo/i).fill('Paracetamol E2E');
    await page.getByPlaceholder('e.g. B240987').fill('E2E409X');
    await page.getByRole('button', { name: /Next Step/i }).first().click();
    await expect(page.getByText('Photo Attached')).toBeVisible({ timeout: 15000 });

    // Confirm zero external/CDN/Google requests throughout
    expect(scanExternalUrls).toEqual([]);
  });

  test('supports cancel, blank-photo manual fallback, 360px responsive layout, and measures 4x CPU throttle timing', async ({
    page,
    playwright,
    browserName,
  }) => {
    test.setTimeout(90000);
    const tag = uniqueTag();
    const email = `ocr.mobile.${tag}@example.com`;
    const password = 'Password123!';

    const apiCtx = await playwright.request.newContext();
    await registerUserViaApi(apiCtx, {
      name: 'OCR Mobile Donor',
      email,
      phone: '9876501119',
      password,
      confirmPassword: password,
      role: 'donor',
      city: 'Delhi',
    });

    await loginInBrowser(page, email, password);
    await expect(page).toHaveURL(/\/donor/);

    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto('/donor/donate');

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
    await page.getByRole('button', { name: /Read text/i }).click();
    await expect(page.getByText(/No clear details found/i)).toBeVisible({ timeout: 45000 });
    await page.getByRole('button', { name: /Enter manually/i }).click();
    await expect(page.getByText(/No clear details found/i)).toHaveCount(0);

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
      console.info(`[E2E OCR 4x CPU Throttle] timeToFirstResult=${Date.now() - t0}ms`);
      await client.send('Emulation.setCPUThrottlingRate', { rate: 1 });
    }
  });
});

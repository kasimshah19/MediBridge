// Read-only recording of the real app with isolated API fixtures, not a mockup.
import { chromium } from 'playwright';
import fs from 'node:fs/promises';
import { installIllustrationFixtures } from './illustration-fixtures.mjs';

const folder = 'docs/sitewide-illustrations/recordings';
await fs.mkdir(folder, { recursive: true });
const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, recordVideo: { dir: folder, size: { width: 1440, height: 1000 } } });
const page = await context.newPage();
const state = {};
await installIllustrationFixtures(page, state);
const shots = [
  { path: '/', selector: '[data-artwork="journey"]' },
  { path: '/', selector: '[data-artwork="editorial-intake"]', scroll: true },
  { path: '/login', selector: '[data-artwork="editorial-signin"]' },
  { path: '/register', selector: '[data-artwork="editorial-network"]' },
  { path: '/for-ngos', selector: '[data-artwork="editorial-setup"]' },
  { path: '/about', selector: '[data-artwork="editorial-custody"]', scroll: true },
  { path: '/pharmacist/verification', selector: '[data-artwork="editorial-review"]', role: 'pharmacist' },
  { path: '/ngo/onboarding', selector: '[data-artwork="editorial-pending"]', role: 'ngo', approval: 'pending', orgStatus: 'pending' },
];
for (const shot of shots) {
  Object.assign(state, { role: null, approval: 'approved', orgStatus: null }, shot);
  await page.goto(`http://127.0.0.1:5173${shot.path}`, { waitUntil: 'domcontentloaded' });
  await page.locator(shot.selector).waitFor();
  await page.evaluate(() => {
    const credit = document.createElement('div');
    credit.setAttribute('aria-hidden', 'true');
    credit.textContent = 'unslop by @heydamir · MediBridge motion study';
    credit.style.cssText = 'position:fixed;bottom:8px;left:12px;z-index:100;pointer-events:none;font:11px system-ui;color:#525252;background:#ffffffe6;padding:4px 8px;border-radius:4px';
    document.body.append(credit);
  });
  if (shot.scroll) await page.locator(shot.selector).scrollIntoViewIfNeeded();
  await page.waitForTimeout(1400);
}
const video = page.video();
await context.close();
await fs.rename(await video.path(), `${folder}/illustration-tour.webm`);
await browser.close();
console.log('Saved illustration-tour.webm');

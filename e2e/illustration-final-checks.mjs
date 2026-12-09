import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { installIllustrationFixtures } from './illustration-fixtures.mjs';

const browser = await chromium.launch();
const results = [];
// Refresh header captures after the last source edits, without Vite HMR in flight.
for (const width of [1440, 768, 360]) {
  const page = await browser.newPage({ viewport: { width, height: 1000 } });
  await installIllustrationFixtures(page, { role: 'ngo' });
  await page.goto('http://127.0.0.1:5173/ngo/onboarding');
  await page.getByRole('heading', { name: 'Register healthcare organization' }).waitFor();
  if (width >= 640) {
    await page.waitForFunction(() => document.querySelector('[data-artwork="editorial-setup"]')?.dataset.revealed === 'true');
    await page.waitForFunction(() => [...document.querySelectorAll('.editorial-art img')].every(img => img.complete && img.naturalWidth > 0));
    await page.waitForTimeout(1000);
  }
  await page.screenshot({ path: `docs/sitewide-illustrations/screenshots/ngo-onboarding-${width}.png`, fullPage: true, animations: 'disabled' });
  await page.close();
}

const reduced = await browser.newContext({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce' });
const page = await reduced.newPage();
await installIllustrationFixtures(page, {});
await page.goto('http://127.0.0.1:5173/for-ngos');
await page.waitForFunction(() => [...document.querySelectorAll('.editorial-art img')].length === 2 && [...document.querySelectorAll('.editorial-art img')].every(img => img.complete && img.naturalWidth > 0));
const styles = await page.locator('.editorial-art img').evaluateAll(imgs => imgs.map(img => ({ opacity: getComputedStyle(img).opacity, transform: getComputedStyle(img).transform, animation: getComputedStyle(img).animationName })));
assert(styles.every(style => style.opacity === '1' && style.transform === 'none' && style.animation === 'none'));
results.push({ check: 'Reduced motion is finished immediately after image decode', passed: true });
await page.goto('http://127.0.0.1:5173/login');
await page.getByText('Email address', { exact: true }).click();
assert.equal(await page.evaluate(() => document.activeElement.id), 'signin-email');
await page.getByLabel('Email address', { exact: true }).fill('preview@example.invalid');
await page.keyboard.press('Tab');
assert.equal(await page.evaluate(() => document.activeElement.matches(':focus-visible')), true);
await page.getByText('Password', { exact: true }).click();
assert.equal(await page.evaluate(() => document.activeElement.id), 'signin-password');
results.push({ check: 'Sign-in labels focus their fields and keyboard focus is visible', passed: true });
await reduced.close();

const fallback = await browser.newContext();
await fallback.addInitScript(() => { window.IntersectionObserver = undefined; });
const legacy = await fallback.newPage();
const errors = [];
legacy.on('pageerror', error => errors.push(error.message));
await installIllustrationFixtures(legacy, {});
await legacy.goto('http://127.0.0.1:5173/for-ngos');
await legacy.waitForFunction(() => document.querySelector('.editorial-art')?.dataset.revealed === 'true');
assert.deepEqual(errors, []);
results.push({ check: 'Missing IntersectionObserver does not crash the app', passed: true });
await fallback.close();
await browser.close();
await fs.writeFile('docs/sitewide-illustrations/final-checks.json', JSON.stringify(results, null, 2));
console.log(results);

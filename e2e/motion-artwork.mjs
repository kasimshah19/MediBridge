// Run from the repository root: node e2e/motion-artwork.mjs
// Isolated API fixtures exercise the actual routes and wizard submit handler.
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';

const out = 'docs/motion-artwork/screenshots';
await fs.mkdir(out, { recursive: true });
const browser = await chromium.launch();
const results = [];
const user = { _id: 'preview-donor', name: 'Preview donor', role: 'donor', approvalStatus: 'approved' };
const draft = {
  _id: 'preview-draft', status: 'draft', donationCode: 'PREVIEW-001',
  items: [{ _id: 'preview-item', name: 'Sealed medicine', batchNumber: 'PREVIEW', expiryDate: '2028-12-31', quantity: 1, unit: 'box', medicineType: 'tablet', packagingCondition: 'sealed', storageCondition: 'room_temperature', photos: [{ _id: 'preview-photo' }] }],
  pickupAddress: { line1: 'Preview pickup', city: 'Mumbai', state: 'Maharashtra', pincode: '400001' },
  location: { coordinates: [72.8777, 19.076] }, contactPhone: '9876543210',
};

for (const width of [1440, 360]) for (const reduced of [false, true]) {
  const context = await browser.newContext({ viewport: { width, height: 1000 }, reducedMotion: reduced ? 'reduce' : 'no-preference', recordVideo: !reduced && width === 1440 ? { dir: 'docs/motion-artwork/recordings', size: { width: 1440, height: 1000 } } : undefined });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  let signedIn = false, rejected = false, failed = false, submissions = 0;
  await page.route('**/*', async route => {
    const url = route.request().url();
    if (!url.includes('localhost:5000')) return route.continue();
    const path = new URL(url).pathname;
    let data = {};
    if (path.includes('/auth/')) data = { user: signedIn ? user : null };
    else if (path.endsWith('/public/stats')) data = { verifiedOrganizations: 0, registeredDonors: 0, verifiedPharmacists: 0, citiesCovered: 0 };
    else if (path.includes('/public/organizations')) data = { organizations: [] };
    else if (path.endsWith('/donations/my')) data = { donations: [], counts: {}, pagination: { page: 1, total: 0, totalPages: 1 } };
    else if (path.endsWith('/submit')) {
      submissions++;
      if (failed) return route.fulfill({ status: 422, json: { message: 'Preview submission failed' } });
      data = { ...draft, status: rejected ? 'screening_rejected' : 'submitted', items: draft.items.map(item => ({ ...item, screening: { status: rejected ? 'rejected' : 'passed' } })) };
    } else if (path.includes('/photos/') && path.endsWith('/file')) {
      return route.fulfill({ status: 200, contentType: 'image/png', body: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aHioAAAAASUVORK5CYII=', 'base64') });
    } else if (path.includes('/donations/preview-draft')) data = draft;
    else if (path.includes('notifications')) data = { notifications: [], unreadCount: 0 };
    await route.fulfill({ status: 200, json: { success: true, data } });
  });

  async function capture(name, selector) {
    const art = page.locator(selector);
    await art.waitFor({ state: 'visible' });
    await art.scrollIntoViewIfNeeded();
    await page.waitForFunction(sel => [...document.querySelectorAll(`${sel} img`)].every(i => i.complete && i.naturalWidth > 0), selector);
    const animations = await art.evaluate(el => el.getAnimations({ subtree: true }).map(a => ({ name: a.animationName, iterations: a.effect.getTiming().iterations })));
    if (reduced) assert.equal(animations.length, 0, 'Reduced motion has no animations');
    else assert(animations.every(a => a.iterations === 1), 'Motion must play once');
    await page.waitForTimeout(1100);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, 'No horizontal overflow');
    const final = await art.locator('img').evaluateAll(imgs => imgs.map(img => ({ opacity: getComputedStyle(img).opacity, transform: getComputedStyle(img).transform })));
    assert(final.every(s => s.opacity === '1' && ['none', 'matrix(1, 0, 0, 1, 0, 0)'].includes(s.transform)), `Finished composition is visible and settled: ${JSON.stringify(final)}`);
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    await page.screenshot({ path: `${out}/${name}-${width}${reduced ? '-reduced' : ''}.png`, fullPage: true });
    results.push({ name, width, reduced, animations, final, errors: [...errors] });
  }

  await page.goto('http://127.0.0.1:5173/');
  await capture('landing', '[data-artwork="journey"]');
  signedIn = true;
  await page.goto('http://127.0.0.1:5173/donor/donations');
  await capture('empty-record', '[data-artwork="record"]');
  assert.equal(await page.getByRole('link', { name: 'Submit donation' }).getAttribute('href'), '/donor/donate');

  async function submitWizard() {
    await page.goto('http://127.0.0.1:5173/donor/donate/preview-draft');
    for (let step = 0; step < 3; step++) await page.getByRole('button', { name: 'Next Step', exact: true }).click();
    await page.getByRole('checkbox').first().waitFor();
    assert.equal(await page.getByRole('checkbox').count(), 4);
    for (const checkbox of await page.getByRole('checkbox').all()) {
      await checkbox.check();
      assert(await checkbox.isChecked());
    }
    await page.getByRole('button', { name: 'Submit donation', exact: true }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Submit donation', exact: true }).click();
  }
  await submitWizard();
  await page.getByRole('heading', { name: 'Donation submitted', exact: true }).waitFor();
  assert(submissions > 0, 'Success follows the submit API response');
  await capture('submission-success', '[data-artwork="success"]');
  await page.getByRole('link', { name: 'View Donation Details' }).waitFor();
  if (width === 1440 && !reduced) {
    rejected = true;
    await submitWizard();
    await page.getByRole('heading', { name: 'Donation safety notice' }).waitFor();
    assert.equal(await page.locator('[data-artwork="success"]').count(), 0);
    rejected = false; failed = true;
    await submitWizard();
    await page.getByText('Preview submission failed', { exact: true }).waitFor();
    assert.equal(await page.locator('[data-artwork="success"]').count(), 0);
  }
  assert.deepEqual(errors, []);
  const video = page.video();
  await context.close();
  if (video) await fs.rename(await video.path(), 'docs/motion-artwork/recordings/motion-desktop.webm');
}
await browser.close();
await fs.writeFile('docs/motion-artwork/browser-results.json', JSON.stringify(results, null, 2));
console.log(`Passed ${results.length} screen/viewport/motion checks; rejected and failed submissions do not show success artwork.`);

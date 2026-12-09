// Run from repo root with Vite on 127.0.0.1:5173: node e2e/illustration-sitewide.mjs
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { installIllustrationFixtures } from './illustration-fixtures.mjs';

const destination = 'docs/sitewide-illustrations';
await fs.mkdir(`${destination}/screenshots`, { recursive: true });
await fs.mkdir(`${destination}/recordings`, { recursive: true });
const cases = [
  { name: 'landing', path: '/', art: 'intake' },
  { name: 'login', path: '/login', art: 'signin', auth: true },
  { name: 'register', path: '/register', art: 'network', auth: true },
  { name: 'for-ngos', path: '/for-ngos', art: 'setup' },
  { name: 'about', path: '/about', art: 'custody' },
  { name: 'donor-dashboard', path: '/donor/dashboard', role: 'donor', existing: 'record' },
  { name: 'donor-matches', path: '/donor/matches', role: 'donor', art: 'matching' },
  { name: 'ngo-matches', path: '/ngo/matches', role: 'ngo', art: 'matching' },
  { name: 'ngo-onboarding', path: '/ngo/onboarding', role: 'ngo', art: 'setup', compact: true },
  { name: 'ngo-pending', path: '/ngo/onboarding', role: 'ngo', approval: 'pending', orgStatus: 'pending', art: 'pending' },
  { name: 'approval-pending', path: '/approval-pending', role: 'pharmacist', approval: 'pending', art: 'pending' },
  { name: 'review-queue', path: '/pharmacist/verification', role: 'pharmacist', art: 'review' },
];
const results = [];
const browser = await chromium.launch();
for (const width of [1440, 768, 360]) for (const reduced of [false, true]) {
  const record = width === 1440 && !reduced;
  const context = await browser.newContext({ viewport: { width, height: 1000 }, reducedMotion: reduced ? 'reduce' : 'no-preference', ...(record ? { recordVideo: { dir: `${destination}/recordings`, size: { width: 1440, height: 1000 } } } : {}) });
  const page = await context.newPage();
  const state = {};
  const errors = [];
  const requests = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('request', request => requests.push({ url: request.url(), type: request.resourceType() }));
  await installIllustrationFixtures(page, state);
  for (const item of cases) {
    Object.assign(state, { role: null, approval: 'approved', orgStatus: null, populated: false, failQueue: false, failClaims: false }, item);
    errors.length = 0; requests.length = 0;
    await page.goto(`http://127.0.0.1:5173${item.path}`, { waitUntil: 'domcontentloaded' });
    await page.locator('h1:visible,h2:visible').first().waitFor();
    const selector = `[data-artwork="${item.existing || `editorial-${item.art}`}"]`;
    const art = page.locator(selector).first();
    await art.waitFor({ state: 'attached' });
    const hidden = (item.auth && width < 1024) || (item.compact && width < 640);
    if (hidden) {
      assert.equal(await art.isVisible(), false, 'Mobile form does not gain decorative height');
      if (item.auth) {
        assert.equal(requests.some(request => request.type === 'image' && /pharmacy-shelf|community-network/.test(request.url)), false, 'Mobile auth does not download desktop artwork');
        const heading = await page.locator('h1').boundingBox();
        assert(heading.y < 300, 'Auth heading stays near the top');
      }
    } else {
      if (item.name === 'landing' && !reduced) assert.equal(await art.getAttribute('data-revealed'), 'false', 'Below-fold scene waits for first visibility');
      await art.scrollIntoViewIfNeeded();
      await page.waitForFunction(sel => [...document.querySelectorAll(`${sel} img`)].every(img => img.complete && img.naturalWidth > 0), selector);
      if (!item.existing) await page.waitForFunction(sel => document.querySelector(sel)?.dataset.revealed === 'true', selector);
      const animations = await art.evaluate(el => el.getAnimations({ subtree: true }).map(a => ({ name: a.animationName, iterations: a.effect.getTiming().iterations })));
      if (reduced) assert.equal(animations.length, 0, 'Reduced motion is immediately static');
      else assert(animations.length > 0 && animations.every(a => a.iterations === 1), 'Every composition has one-shot motion');
      await page.waitForTimeout(1000);
      const layers = await art.locator('img').evaluateAll(imgs => imgs.map(img => ({ opacity: getComputedStyle(img).opacity, transform: getComputedStyle(img).transform })));
      assert(layers.every(layer => layer.opacity === '1' && ['none', 'matrix(1, 0, 0, 1, 0, 0)'].includes(layer.transform)), `Artwork settled: ${item.name}`);
      const overlap = await art.evaluate(el => {
        const r = el.getBoundingClientRect();
        return [...document.querySelectorAll('a,button,input,select,textarea')].filter(control => {
          const b = control.getBoundingClientRect();
          return b.width > 0 && b.height > 0 && r.left < b.right && r.right > b.left && r.top < b.bottom && r.bottom > b.top;
        }).map(control => control.textContent || control.ariaLabel);
      });
      assert.deepEqual(overlap, [], `Artwork does not overlap controls: ${item.name}`);
    }
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, `${item.name} has no overflow at ${width}`);
    assert.deepEqual(errors, [], `${item.name} has no uncaught errors`);
    await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
    if (!reduced || ['login', 'ngo-pending'].includes(item.name)) await page.screenshot({ path: `${destination}/screenshots/${item.name}-${width}${reduced ? '-reduced' : ''}.png`, fullPage: true, animations: 'disabled' });
    results.push({ screen: item.name, path: item.path, width, reduced, artworkVisible: !hidden, overflow: false, errors: [] });
    await fs.writeFile(`${destination}/browser-results.json`, JSON.stringify(results, null, 2));
  }

  // Meaningful guards: search is not a clear queue, errors are not empty success,
  // refresh actually requests data, and populated operational views have no art.
  if (!reduced) {
    Object.assign(state, { role: 'pharmacist', approval: 'approved', orgStatus: null, populated: false });
    await page.goto('http://127.0.0.1:5173/pharmacist/verification');
    await page.getByRole('button', { name: 'Refresh queue', exact: true }).waitFor();
    const before = state.queueRequests;
    await page.getByRole('button', { name: 'Refresh queue', exact: true }).click();
    await page.waitForFunction(() => !!document.querySelector('[data-artwork="editorial-review"]'));
    assert(state.queueRequests > before, 'Refresh really fetches the queue');
    await page.getByRole('textbox', { name: 'Search donations' }).fill('NO-MATCH');
    await page.getByRole('heading', { name: 'No matching donations', exact: true }).waitFor();
    assert.equal(await page.locator('[data-artwork="editorial-review"]').count(), 0);
    await page.getByRole('button', { name: 'Reset filters', exact: true }).click();
    await page.getByRole('button', { name: 'Refresh queue', exact: true }).waitFor();
    state.failQueue = true;
    await page.getByRole('button', { name: 'Refresh queue', exact: true }).click();
    await page.getByRole('alert').filter({ hasText: 'could not be loaded' }).waitFor();
    assert.equal(await page.locator('[data-artwork="editorial-review"]').count(), 0);
    state.failQueue = false; state.populated = true;
    await page.getByRole('button', { name: 'Try again', exact: true }).click();
    await page.getByText('DON-PREVIEW-041', { exact: true }).waitFor();
    assert.equal(await page.locator('.editorial-art').count(), 0);
    await page.screenshot({ path: `${destination}/screenshots/review-queue-populated-${width}.png`, fullPage: true });
    for (const role of ['donor', 'ngo']) {
      Object.assign(state, { role, failClaims: true, populated: false });
      await page.goto(`http://127.0.0.1:5173/${role}/matches`);
      await page.getByText('Matches could not be loaded', { exact: true }).waitFor();
      assert.equal(await page.locator('.editorial-art').count(), 0);
      state.failClaims = false; state.populated = true;
      await page.getByRole('button', { name: 'Try again', exact: true }).click();
      await page.getByRole('button', { name: 'Accept Match', exact: true }).waitFor();
      assert.equal(await page.locator('.editorial-art').count(), 0);
      await page.screenshot({ path: `${destination}/screenshots/${role}-matches-populated-${width}.png`, fullPage: true });
      state.populated = false;
      await page.goto(`http://127.0.0.1:5173/${role}/matches?tab=accepted`);
      await page.getByRole('heading', { name: 'No Accepted Matches Yet', exact: true }).waitFor();
      assert.equal(await page.locator('.editorial-art').count(), 0);
    }
    Object.assign(state, { role: 'pharmacist', approval: 'rejected', populated: false });
    await page.goto('http://127.0.0.1:5173/approval-pending');
    await page.getByRole('heading', { name: 'Verification not approved' }).waitFor();
    assert.equal(await page.locator('.editorial-art').count(), 0);
    Object.assign(state, { role: 'ngo', approval: 'pending', orgStatus: 'rejected' });
    await page.goto('http://127.0.0.1:5173/ngo/onboarding');
    await page.getByText('Administrator Feedback:', { exact: true }).waitFor();
    assert.equal(await page.locator('[data-artwork="editorial-pending"]').count(), 0);
  }
  const video = page.video();
  await context.close();
  if (video) await fs.rename(await video.path(), `${destination}/recordings/sitewide-desktop.webm`);
}
await browser.close();
await fs.writeFile(`${destination}/browser-results.json`, JSON.stringify(results, null, 2));
console.log(`Passed ${results.length} screen/size/motion checks plus filtered, rejected, error, refresh, and populated-state guards.`);

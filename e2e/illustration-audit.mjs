import { chromium } from 'playwright';
import fs from 'node:fs/promises';
import { installIllustrationFixtures } from './illustration-fixtures.mjs';

await fs.mkdir('.tmp/sitewide-before', { recursive: true });
const source = await fs.readFile('frontend/src/routes/AppRoutes.jsx', 'utf8');
const inventory = [...source.matchAll(/<Route path="([^"]+)" element={<(\w+)/g)].map(m => ({ path: m[1], component: m[2] }));
const browser = await chromium.launch();
const results = [];
const routes = inventory.filter(r => !r.path.includes(':') && r.path !== '*');
for (const width of [1440, 360]) {
  const page = await browser.newPage({ viewport: { width, height: 1000 }, reducedMotion: 'reduce' });
  const state = { role: null };
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await installIllustrationFixtures(page, state);
  for (const { path, component } of routes) {
    state.role = path.startsWith('/donor') ? 'donor' : path.startsWith('/pharmacist') ? 'pharmacist' : path.startsWith('/ngo') ? 'ngo' : path.startsWith('/admin') ? 'admin' : ['/profile', '/notifications'].includes(path) ? 'donor' : path === '/approval-pending' ? 'pharmacist' : null;
    state.approval = path === '/approval-pending' ? 'pending' : 'approved';
    state.orgStatus = null;
    const start = errors.length;
    await page.goto('http://127.0.0.1:5173' + path, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(450);
    const name = path === '/' ? 'home' : path.slice(1).replaceAll('/', '-');
    await page.screenshot({ path: `.tmp/sitewide-before/${name}-${width}.png`, fullPage: false });
    results.push({ path, component, width, finalPath: new URL(page.url()).pathname, headings: await page.locator('h1,h2').allTextContents(), errors: errors.slice(start), overflow: await page.evaluate(() => document.documentElement.scrollWidth > innerWidth) });
  }
  for (const [path, role] of [['/donor/donations','donor'], ['/donor/dashboard','donor'], ['/pharmacist/verification','pharmacist'], ['/admin/users','admin']]) {
    state.role = role; state.approval = 'approved'; state.populated = true;
    await page.goto('http://127.0.0.1:5173' + path);
    await page.waitForTimeout(450);
    await page.screenshot({ path: `.tmp/sitewide-before/${path.slice(1).replaceAll('/', '-')}-populated-${width}.png` });
    results.push({ path, width, populated: true, headings: await page.locator('h1,h2').allTextContents(), overflow: await page.evaluate(() => document.documentElement.scrollWidth > innerWidth) });
  }
  await page.close();
}
await browser.close();
await fs.writeFile('.tmp/sitewide-before/route-inventory.json', JSON.stringify(inventory, null, 2));
await fs.writeFile('.tmp/sitewide-before/audit-results.json', JSON.stringify(results, null, 2));
console.log(JSON.stringify({ routes: inventory.length, screens: results.length, errors: results.filter(r => r.errors?.length), overflow: results.filter(r => r.overflow) }, null, 2));

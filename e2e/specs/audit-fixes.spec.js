import { test, expect } from '@playwright/test';
import fs from 'node:fs/promises';
import path from 'node:path';
import { installAuditFixtures, donations, transfers } from '../audit-fixtures.mjs';

// UI contracts only: every API request is intercepted; no live mutations or accounts.
const evidence = path.resolve(import.meta.dirname, '../../docs/frontend-audit-fixes-2026-12-10/after');
await fs.mkdir(evidence, { recursive: true });
for (const width of [360, 768, 1440]) {
  test.describe(`Audit fixes at ${width}px`, () => {
    test.use({ viewport: { width, height: 1000 }, reducedMotion: 'reduce' });
    let state;
    test.beforeEach(async ({ page }) => { state = { role: 'donor', mode: 'rich' }; await installAuditFixtures(page, state); });
    const shot = (page, name) => page.screenshot({ path: path.join(evidence, `${name}-${width}.jpg`), fullPage: true, type: 'jpeg', quality: 78, animations: 'disabled' });

    test('failed resources show an inline error and recover without losing filters', async ({ page }) => {
      for (const route of ['/pharmacist/dashboard','/admin/dashboard','/ngo/dashboard','/donor/handovers','/ngo/requirements','/donor/nearby','/ngo/find','/notifications']) {
        Object.assign(state, { role: route === '/notifications' ? 'donor' : route.split('/')[1], error: true });
        await page.goto(route);
        await expect(page.getByRole('alert').filter({ has: page.getByRole('button', { name: 'Retry', exact: true }) }).first()).toBeVisible();
        await expect(page.getByText('Something went wrong', { exact: true })).toHaveCount(0);
        if (route === '/admin/dashboard') await expect(page.getByText('All organizations reviewed')).toHaveCount(0);
        const search = page.locator('main input[type="text"]').first();
        if (await search.count()) { await search.fill('Audit'); await page.waitForTimeout(100); }
        await shot(page, route.slice(1).replaceAll('/', '-') + '-error');
        state.error = false;
        await page.getByRole('button', { name: 'Retry', exact: true }).first().click();
        await expect(page.getByRole('button', { name: 'Retry', exact: true })).toHaveCount(0);
        if (await search.count()) await expect(search).toHaveValue('Audit');
        await shot(page, route.slice(1).replaceAll('/', '-') + '-recovered');
      }
    });

    test('summary failure preserves independently loaded decisions', async ({ page }) => {
      Object.assign(state, { role: 'pharmacist', errorPaths: ['/verification/summary'] });
      await page.goto('/pharmacist/dashboard');
      await expect(page.getByText('Unable to load review summary')).toBeVisible();
      await expect(page.getByText('Paracetamol 500 mg', { exact: true }).first()).toBeVisible();
      await expect(page.getByRole('button', { name: 'Open queue' })).toBeEnabled();
    });

    test('native roles, auth skip target and password labels work', async ({ page }) => {
      state.role = null;
      await page.goto('/register');
      const donor = page.getByRole('radio').first();
      await donor.focus();
      await page.keyboard.press('ArrowRight');
      await expect(page.getByRole('radio').nth(1)).toBeChecked();
      await expect(page.getByRole('button', { name: 'Continue as pharmacist' })).toBeVisible();
      await page.keyboard.press('ArrowRight');
      await expect(page.getByRole('radio').nth(2)).toBeChecked();
      await shot(page, 'register-keyboard');
      await page.getByRole('button', { name: 'Continue as ngo' }).click();
      await expect(page.getByText('Organization or clinic name *', { exact: true })).toBeVisible();
      await page.goto('/reset-password/audit-token');
      await expect(page.getByLabel('New password', { exact: true })).toBeVisible();
      await expect(page.getByLabel('Confirm new password', { exact: true })).toBeVisible();
      await page.getByRole('button', { name: 'Show password', exact: true }).click();
      await expect(page.getByLabel('New password', { exact: true })).toHaveAttribute('type', 'text');
      await page.getByRole('link', { name: /Skip to/ }).focus();
      await page.keyboard.press('Enter');
      await expect(page.locator('main#main-content')).toBeFocused();
      await page.goto('/verify');
      await expect(page.getByLabel('Medicine ID', { exact: true })).toBeVisible();
    });

    test('drawer contains focus and restores its opener', async ({ page }) => {
      state.role = 'admin';
      await page.goto('/admin/donations');
      const opener = page.getByRole('button', { name: 'Inspect', exact: true }).first();
      await opener.click();
      const dialog = page.getByRole('dialog');
      await expect(dialog).toBeVisible();
      await expect(dialog).toBeFocused();
      for (let i = 0; i < 12; i++) { await page.keyboard.press(i % 3 ? 'Tab' : 'Shift+Tab'); expect(await dialog.evaluate(el => el.contains(document.activeElement))).toBe(true); }
      await page.screenshot({ path: path.join(evidence, `drawer-${width}.jpg`), type: 'jpeg', quality: 80 });
      await page.keyboard.press('Escape');
      await expect(dialog).toHaveCount(0);
      await expect(opener).toBeFocused();
      await opener.click();
      await page.getByRole('button', { name: 'Close drawer' }).click();
      await expect(opener).toBeFocused();
    });

    test('long medicine identities fit, and mobile records expose actions', async ({ page }) => {
      const original = donations[0].items[0].name;
      donations[0].items[0].name = 'Paracetamol extended release tablets with a deliberately long medicine name 500 mg';
      try {
        await page.goto('/donor/donations/art-donation');
        await expect(page.getByText('Donated Medicines (1)', { exact: true })).toBeVisible();
        expect(await page.locator('main').evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
        await shot(page, 'donor-donations-art-donation');
      } finally { donations[0].items[0].name = original; }
      state.role = 'admin';
      for (const route of ['/admin/donations','/admin/users','/admin/matching','/admin/handovers']) {
        await page.goto(route);
        const action = route === '/admin/users' && width >= 768
          ? page.getByRole('button', { name: 'View Profile Details', exact: true }).first()
          : page.getByRole('button', { name: 'Inspect', exact: true }).first();
        if (route === '/admin/donations' || route === '/admin/users') {
          await expect(action).toBeVisible();
          if (width === 360) { const r = await action.boundingBox(); expect(r.y + r.height).toBeLessThan(800); expect(r.x + r.width).toBeLessThanOrEqual(360); }
        }
        expect(await page.locator('main').evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
        if (route === '/admin/matching') {
          await expect(page.locator('td[data-label^="Organization"]').first()).toContainText('Seva Community Health');
          await expect(page.locator('td[data-label="Donor"]').first()).toContainText('Audit donor');
        }
        if (route === '/admin/handovers') {
          await expect(page.locator('td[data-label="Receiving NGO"]').first()).toContainText('Seva Community Health');
          await expect(page.locator('td[data-label="Donor"]').first()).toContainText('Audit donor');
        }
        await shot(page, route.slice(1).replaceAll('/', '-'));
      }
      state.role = 'pharmacist'; await page.goto('/pharmacist/history'); await shot(page,'pharmacist-history');
      state.role = 'ngo'; await page.goto('/ngo/handovers/art-transfer'); await shot(page,'ngo-handover-detail');
    });

    test('analytics keeps trend before secondary metrics and controls usable', async ({ page }) => {
      state.role = 'admin'; await page.goto('/admin/analytics');
      await expect(page.getByText('Platform activity trends', { exact: true })).toBeVisible();
      expect(await page.locator('main').evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
      const trend = await page.getByText('Platform activity trends', { exact: true }).boundingBox();
      const secondary = await page.getByText('More platform metrics', { exact: true }).boundingBox();
      expect(trend.y).toBeLessThan(secondary.y);
      if (width === 360) {
        await page.getByLabel('Date range', { exact: true }).selectOption('ytd');
        await expect(page.getByLabel('Date range', { exact: true })).toHaveValue('ytd');
        await page.getByRole('button', { name: 'More controls' }).click();
        await expect(page.getByLabel('Global trend interval')).toBeVisible();
        await page.getByRole('button', { name: 'Hide controls' }).click();
      }
      await shot(page,'admin-analytics');
    });

    test('filtered history recovers results, counters honor reduced motion and footer makes no health claim', async ({ page }) => {
      await page.goto('/donor/donations');
      await page.getByPlaceholder('Search', { exact: true }).fill('NO-MATCH');
      await page.getByRole('button', { name: 'Clear search', exact: true }).click();
      await expect(page.getByPlaceholder('Search', { exact: true })).toHaveValue('');
      await expect(page.getByText('DON-202612-000041', { exact: true }).filter({ visible: true }).first()).toBeVisible();
      state.role = null; await page.goto('/');
      await expect(page.getByText('Online', { exact: true })).toHaveCount(0);
      await expect(page.locator('a[href="/api/health"]')).toHaveCount(0);
      const objects = page.locator('.journey-object');
      expect(await objects.evaluateAll(es => es.every(e => getComputedStyle(e).animationName === 'none' && getComputedStyle(e).opacity === '1'))).toBe(true);
      await shot(page,'landing-reduced-motion');
    });

    test('successful empty, sparse and loading states remain distinct', async ({ page }) => {
      Object.assign(state, { role: 'donor', mode: 'empty', delay: 1200 });
      await page.goto('/donor/handovers');
      await expect(page.getByText('Loading handovers...', { exact: true })).toBeVisible();
      await expect(page.getByText('No handovers found', { exact: true })).toHaveCount(0);
      await expect(page.getByText('No handovers found', { exact: true })).toBeVisible();
      state.delay = 0;
      for (const mode of ['empty', 'sparse']) {
        state.mode = mode;
        for (const route of ['/admin/dashboard','/pharmacist/dashboard','/admin/donations','/admin/users','/admin/analytics','/admin/matching','/admin/handovers','/pharmacist/history']) {
          state.role = route.split('/')[1];
          await page.goto(route);
          await expect(page.getByRole('status', { name: 'Loading page', exact: true })).toHaveCount(0);
          await page.waitForTimeout(200);
          expect(await page.locator('main').evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
          await expect(page.getByText('Something went wrong', { exact: true })).toHaveCount(0);
          await shot(page, route.slice(1).replaceAll('/', '-') + '-' + mode);
        }
      }
    });

    test('receipt summary reports the server outcome without blanket approval claims', async ({ page }) => {
      state.role = 'ngo';
      for (const outcome of ['received', 'rejected', 'pending']) {
        const result = { ...transfers[0], status: outcome === 'pending' ? 'scheduled' : 'completed', items: [{ ...transfers[0].items[0], status: outcome }] };
        await page.route('**/transfers/handover/lookup', route => route.fulfill({ json: { success: true, data: transfers[0] } }));
        await page.route('**/transfers/art-transfer/receive', route => route.fulfill({ json: { success: true, data: result } }));
        await page.goto('/ngo/handover/scan');
        await page.getByRole('button', { name: 'Manual Code', exact: true }).click();
        await page.getByLabel('10-Character Handover Pass Code *', { exact: true }).fill('ABCDEFGHJK');
        await page.getByRole('button', { name: 'Verify Handover Pass', exact: true }).click();
        if (outcome === 'received') {
          for (const checkbox of await page.getByRole('checkbox').all()) await checkbox.check();
        } else if (outcome === 'rejected') {
          await page.getByRole('button', { name: 'Reject', exact: true }).click();
          await page.getByLabel('Rejection Reason Code').selectOption('PACKAGING_DAMAGED');
        } else await page.getByRole('button', { name: 'Not Presented', exact: true }).click();
        await page.getByRole('button', { name: 'Confirm Physical Receipt', exact: true }).click();
        await expect(page.getByRole('heading', { name: 'Receipt decisions recorded', exact: true })).toBeVisible();
        await expect(page.getByText('Items rejected:', { exact: true })).toBeVisible();
        await expect(page.getByText('Items pending:', { exact: true })).toBeVisible();
        await expect(page.getByText('SHA-256 VERIFIED', { exact: true })).toHaveCount(0);
        await expect(page.getByText(/has been successfully received/)).toHaveCount(0);
        await shot(page, `ngo-receipt-${outcome}`);
      }
    });
  });
}

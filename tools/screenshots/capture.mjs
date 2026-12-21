import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  SHOTS_DIR,
  chromium,
  createSyntheticLabelPng,
  loadEnvTest,
  readDemoState,
  sharp,
} from './common.mjs';
import { DEMO_PASSWORD } from './seed.mjs';

const FOLDERS = ['public', 'auth', 'donor', 'pharmacist', 'ngo', 'admin', 'mobile', 'languages'];
const MAX_SINGLE_BYTES = 395 * 1024; // Target cleanly under 400 KB
const TARGET_TOTAL_MB = 25;

async function waitForPageReady(page) {
  await page.waitForLoadState('domcontentloaded');
  await page.waitForLoadState('networkidle', { timeout: 12000 }).catch(() => {});
  await page
    .waitForFunction(
      () => document.querySelectorAll('[aria-busy="true"]').length === 0,
      { timeout: 10000 }
    )
    .catch(() => {});
  await page.waitForTimeout(450);

  await page.evaluate(() => {
    document.querySelectorAll('[data-hot-toast], .go2072408551').forEach((el) => {
      el.style.display = 'none';
    });
    const wake = Array.from(document.querySelectorAll('div')).find((d) =>
      d.textContent?.includes('MediBridge is waking up')
    );
    if (wake && wake.closest('[role="status"]')) {
      wake.closest('[role="status"]').style.display = 'none';
    }
  });
}

async function signInUi(page, baseUrl, email, password, expectedRegex) {
  await page.context().clearCookies();
  await page.goto(`${baseUrl}/login`);
  await page.evaluate(() => {
    try {
      const lang = localStorage.getItem('mb_lang');
      localStorage.clear();
      sessionStorage.clear();
      if (lang) localStorage.setItem('mb_lang', lang);
    } catch {}
  });
  await page.goto(`${baseUrl}/login`);
  await waitForPageReady(page);
  await page.locator('input[type="email"]').fill(email);
  await page.locator('input[type="password"]').fill(password);
  await page.getByRole('button', { name: /Sign in/i }).click();
  await page.waitForURL(expectedRegex, { timeout: 15000 });
  await waitForPageReady(page);
}

async function compressPng(rawBuf, outPath) {
  let buf = await sharp(rawBuf).png({ compressionLevel: 9, palette: true, quality: 92 }).toBuffer();
  for (const colors of [160, 112, 80, 48]) {
    if (buf.length <= MAX_SINGLE_BYTES) break;
    buf = await sharp(rawBuf).png({ compressionLevel: 9, palette: true, quality: 75, colors }).toBuffer();
  }
  await sharp(buf).toFile(outPath);
  const meta = await sharp(outPath).metadata();
  return { bytes: buf.length, dims: `${meta.width}x${meta.height}` };
}

async function captureItem(
  page,
  baseUrl,
  records,
  diagnostics,
  { file, route, role, viewportLabel, desc, fullPage = false, action = null }
) {
  const outPath = path.join(SHOTS_DIR, file);
  fs.mkdirSync(path.dirname(outPath), { recursive: true });

  const consoleErrors = [];
  const pageErrors = [];
  const serverErrors = [];
  const onConsole = (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text().slice(0, 180));
  };
  const onPageErr = (err) => pageErrors.push(err.message.slice(0, 180));
  const onResp = (resp) => {
    if (resp.status() >= 500) serverErrors.push(`${resp.status()} ${resp.url()}`);
  };
  page.on('console', onConsole);
  page.on('pageerror', onPageErr);
  page.on('response', onResp);

  try {
    if (route) {
      await page.goto(`${baseUrl}${route}`);
      await waitForPageReady(page);
    }
    if (action) {
      await action();
      await page.waitForTimeout(350);
    }
    await waitForPageReady(page);

    const visibleError = await page
      .evaluate(() => {
        const body = document.body?.innerText || '';
        return /something went wrong|unexpected application error/i.test(body);
      })
      .catch(() => false);

    const rawBuf = await page.screenshot({ type: 'png', fullPage });
    const { bytes, dims } = await compressPng(rawBuf, outPath);
    const kb = (bytes / 1024).toFixed(1);

    records.push({
      file,
      route: route || '(modal/state)',
      role,
      viewport: viewportLabel,
      dims,
      kb,
      status: 'OK',
      desc,
    });
    if (consoleErrors.length || pageErrors.length || serverErrors.length || visibleError) {
      diagnostics.push({
        file,
        route: route || '(modal/state)',
        consoleErrors,
        pageErrors,
        serverErrors,
        visibleError,
      });
    }
    console.log(`[OK] ${file} (${dims}, ${kb} KB)`);
  } catch (err) {
    records.push({
      file,
      route: route || '(modal/state)',
      role,
      viewport: viewportLabel,
      dims: '—',
      kb: '—',
      status: 'BLOCKED',
      desc: `${desc} — ${err.message.slice(0, 120)}`,
    });
    diagnostics.push({ file, route: route || '(modal/state)', error: err.message });
    console.warn(`[BLOCKED] ${file}: ${err.message}`);
  } finally {
    page.off('console', onConsole);
    page.off('pageerror', onPageErr);
    page.off('response', onResp);
  }
}

export async function captureScreenshots({ baseUrl, state, browser }) {
  for (const dir of FOLDERS) {
    fs.mkdirSync(path.join(SHOTS_DIR, dir), { recursive: true });
  }

  const records = [];
  const diagnostics = [];
  const tempStripPngPath = path.join(SHOTS_DIR, 'demo-strip.png');
  const tempRegCertPath = path.join(SHOTS_DIR, 'demo-reg-cert.png');
  const tempIdProofPath = path.join(SHOTS_DIR, 'demo-id-proof.png');
  const stripBuf = await createSyntheticLabelPng('PARACETAMOL 500 MG', 'BATCH DEMO2026A · EXP 10/2028');
  const certBuf = await createSyntheticLabelPng('DEMO OUTREACH TRUST', 'REG NGO-DEMO-STEP-03', '#334155', 'DEMO REGISTRATION CERTIFICATE');
  const idBuf = await createSyntheticLabelPng('AUTHORIZED SIGNATORY', 'ID DEMO-SIGN-01', '#334155', 'DEMO VERIFICATION DOCUMENT');
  fs.writeFileSync(tempStripPngPath, stripBuf);
  fs.writeFileSync(tempRegCertPath, certBuf);
  fs.writeFileSync(tempIdProofPath, idBuf);

  const deskCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const pDesk = await deskCtx.newPage();

  try {
    // ── 1. PUBLIC PAGES ───────────────────────────────────────────────
    await captureItem(pDesk, baseUrl, records, diagnostics, {
      file: 'public/01-landing.png',
      route: '/',
      role: 'public',
      viewportLabel: '1440x900',
      desc: 'Landing hero, live safety gates and core workflow',
    });
    await captureItem(pDesk, baseUrl, records, diagnostics, {
      file: 'public/02-for-ngos.png',
      route: '/for-ngos',
      role: 'public',
      viewportLabel: '1440x900',
      desc: 'For NGOs & charitable clinics partner value proposition',
    });
    await captureItem(pDesk, baseUrl, records, diagnostics, {
      file: 'public/03-about.png',
      route: '/about',
      role: 'public',
      viewportLabel: '1440x900',
      desc: 'About MediBridge, pharmacist-first model and compliance',
    });
    await captureItem(pDesk, baseUrl, records, diagnostics, {
      file: 'public/04-terms.png',
      route: '/terms',
      role: 'public',
      viewportLabel: '1440x900',
      desc: 'Terms of service and excluded medicine categories',
    });
    await captureItem(pDesk, baseUrl, records, diagnostics, {
      file: 'public/05-privacy.png',
      route: '/privacy',
      role: 'public',
      viewportLabel: '1440x900',
      desc: 'Privacy policy and minimal PII disclosure rules',
    });
    await captureItem(pDesk, baseUrl, records, diagnostics, {
      file: 'public/06-impact.png',
      route: '/impact',
      role: 'public',
      viewportLabel: '1440x900',
      desc: 'Public platform impact counters and transparent methodology',
    });
    await captureItem(pDesk, baseUrl, records, diagnostics, {
      file: 'public/07-disposal.png',
      route: '/disposal',
      role: 'public',
      viewportLabel: '1440x900',
      desc: 'Public safe disposal map and Dondaicha municipal take-back center',
    });
    await captureItem(pDesk, baseUrl, records, diagnostics, {
      file: 'public/08-verify-lookup.png',
      route: '/verify',
      role: 'public',
      viewportLabel: '1440x900',
      desc: 'Public QR verification passport manual code lookup',
    });
    await captureItem(pDesk, baseUrl, records, diagnostics, {
      file: 'public/09-verify-passport.png',
      route: `/verify/${state.verifiedMedCode}`,
      role: 'public',
      viewportLabel: '1440x900',
      desc: 'Verified QR medicine passport with SHA-256 hash-chained custody timeline',
    });
    await captureItem(pDesk, baseUrl, records, diagnostics, {
      file: 'public/10-unauthorized.png',
      route: '/unauthorized',
      role: 'public',
      viewportLabel: '1440x900',
      desc: 'Role guard 403 unauthorized page',
    });
    await captureItem(pDesk, baseUrl, records, diagnostics, {
      file: 'public/11-not-found.png',
      route: '/non-existent-route-404',
      role: 'public',
      viewportLabel: '1440x900',
      desc: 'Global 404 fallback page with home navigation',
    });

    // ── 2. LANGUAGES (Public) ─────────────────────────────────────────
    await pDesk.goto(`${baseUrl}/`);
    await waitForPageReady(pDesk);
    await captureItem(pDesk, baseUrl, records, diagnostics, {
      file: 'languages/01-landing-hi.png',
      route: null,
      role: 'languages (hi)',
      viewportLabel: '1440x900',
      desc: 'Landing page in Hindi localization',
      action: async () => {
        const sel = pDesk.locator('select[aria-label*="language" i], select').first();
        if (await sel.count()) await sel.selectOption('hi');
      },
    });
    await captureItem(pDesk, baseUrl, records, diagnostics, {
      file: 'languages/02-landing-mr.png',
      route: null,
      role: 'languages (mr)',
      viewportLabel: '1440x900',
      desc: 'Landing page in Marathi localization',
      action: async () => {
        const sel = pDesk.locator('select[aria-label*="language" i], select').first();
        if (await sel.count()) await sel.selectOption('mr');
      },
    });
    await captureItem(pDesk, baseUrl, records, diagnostics, {
      file: 'languages/03-disposal-mr.png',
      route: '/disposal',
      role: 'languages (mr)',
      viewportLabel: '1440x900',
      desc: 'Safe disposal page in Marathi localization',
      action: async () => {
        const sel = pDesk.locator('select[aria-label*="language" i], select').first();
        if (await sel.count()) await sel.selectOption('mr');
      },
    });
    await pDesk.evaluate(() => {
      try {
        localStorage.setItem('mb_lang', 'en');
      } catch {}
    });

    // ── 3. AUTHENTICATION & PENDING GATE ──────────────────────────────
    await captureItem(pDesk, baseUrl, records, diagnostics, {
      file: 'auth/01-login.png',
      route: '/login',
      role: 'auth',
      viewportLabel: '1440x900',
      desc: 'Sign-in screen with Remember Me and language switcher',
    });
    await captureItem(pDesk, baseUrl, records, diagnostics, {
      file: 'auth/02-register-donor.png',
      route: '/register',
      role: 'auth',
      viewportLabel: '1440x900',
      desc: 'Registration form (Donor role selected)',
    });
    await captureItem(pDesk, baseUrl, records, diagnostics, {
      file: 'auth/03-register-pharmacist.png',
      route: '/register',
      role: 'auth',
      viewportLabel: '1440x900',
      desc: 'Registration form (Pharmacist license & state fields)',
      action: async () => {
        const btn = pDesk.getByRole('button', { name: /Pharmacist/i }).first();
        if (await btn.count()) await btn.click();
      },
    });
    await captureItem(pDesk, baseUrl, records, diagnostics, {
      file: 'auth/04-forgot-password.png',
      route: '/forgot-password',
      role: 'auth',
      viewportLabel: '1440x900',
      desc: 'Password recovery email request screen',
    });
    await captureItem(pDesk, baseUrl, records, diagnostics, {
      file: 'auth/05-reset-password.png',
      route: '/reset-password/demo-reset-token-placeholder',
      role: 'auth',
      viewportLabel: '1440x900',
      desc: 'Reset password form with strength indicator',
    });

    // Log in as Pending Pharmacist for /approval-pending
    await signInUi(pDesk, baseUrl, state.accounts.pendingPharmacist, DEMO_PASSWORD, /approval-pending/);
    await captureItem(pDesk, baseUrl, records, diagnostics, {
      file: 'auth/06-approval-pending.png',
      route: '/approval-pending',
      role: 'auth',
      viewportLabel: '1440x900',
      desc: 'Unapproved pharmacist holding gate with license metadata',
    });

    // ── 4. DONOR FLOWS + PROFILE + NOTIFICATIONS + LANGUAGES ──────────
    await signInUi(pDesk, baseUrl, state.accounts.donor, DEMO_PASSWORD, /\/donor/);

    await captureItem(pDesk, baseUrl, records, diagnostics, {
      file: 'auth/07-profile-details.png',
      route: '/profile',
      role: 'shared',
      viewportLabel: '1440x900',
      desc: 'Account Profile details tab',
    });
    await captureItem(pDesk, baseUrl, records, diagnostics, {
      file: 'auth/08-profile-security.png',
      route: '/profile?tab=security',
      role: 'shared',
      viewportLabel: '1440x900',
      desc: 'Account Profile security & password tab',
    });
    await captureItem(pDesk, baseUrl, records, diagnostics, {
      file: 'auth/09-profile-activity.png',
      route: '/profile?tab=activity',
      role: 'shared',
      viewportLabel: '1440x900',
      desc: 'Account Profile security activity timeline',
    });
    await captureItem(pDesk, baseUrl, records, diagnostics, {
      file: 'auth/10-profile-notifications.png',
      route: '/profile?tab=notifications',
      role: 'shared',
      viewportLabel: '1440x900',
      desc: 'Account Web Push & daily digest preferences',
    });
    await captureItem(pDesk, baseUrl, records, diagnostics, {
      file: 'auth/11-notifications.png',
      route: '/notifications',
      role: 'shared',
      viewportLabel: '1440x900',
      desc: 'User notifications inbox across claim & verification events',
    });

    await captureItem(pDesk, baseUrl, records, diagnostics, {
      file: 'donor/01-dashboard.png',
      route: '/donor/dashboard',
      role: 'donor',
      viewportLabel: '1440x900',
      desc: 'Donor dashboard KPIs and Expiring Soon routing suggestion card',
    });

    // Hindi & Marathi dashboard captures
    await captureItem(pDesk, baseUrl, records, diagnostics, {
      file: 'languages/04-donor-dashboard-hi.png',
      route: '/donor/dashboard',
      role: 'languages (hi)',
      viewportLabel: '1440x900',
      desc: 'Donor dashboard in Hindi localization',
      action: async () => {
        const sel = pDesk.locator('select[aria-label*="language" i], select').first();
        if (await sel.count()) await sel.selectOption('hi');
      },
    });
    await captureItem(pDesk, baseUrl, records, diagnostics, {
      file: 'languages/05-donor-dashboard-mr.png',
      route: '/donor/dashboard',
      role: 'languages (mr)',
      viewportLabel: '1440x900',
      desc: 'Donor dashboard in Marathi localization',
      action: async () => {
        const sel = pDesk.locator('select[aria-label*="language" i], select').first();
        if (await sel.count()) await sel.selectOption('mr');
      },
    });
    await pDesk.evaluate(() => {
      try {
        localStorage.setItem('mb_lang', 'en');
      } catch {}
    });
    await pDesk.goto(`${baseUrl}/donor/dashboard`);
    await waitForPageReady(pDesk);
    const restoreEn = pDesk.locator('select[aria-label*="language" i], select').first();
    if (await restoreEn.count()) await restoreEn.selectOption('en').catch(() => {});

    // Donate Wizard Steps 1..4 + OCR Scan Panel + Resume Draft
    await captureItem(pDesk, baseUrl, records, diagnostics, {
      file: 'donor/02-donate-step-1.png',
      route: '/donor/donate',
      role: 'donor',
      viewportLabel: '1440x900',
      desc: 'Donate Wizard Step 1 with medicine form and category chip',
      action: async () => {
        const nameIn = pDesk.locator('input[placeholder*="Dolo" i], input[placeholder*="Paracetamol" i], input[name*="name" i]').first();
        if (await nameIn.count()) {
          await nameIn.fill('Dolo 650');
          await pDesk.waitForTimeout(400);
        }
      },
    });
    await captureItem(pDesk, baseUrl, records, diagnostics, {
      file: 'donor/03-donate-ocr-scan.png',
      route: null,
      role: 'donor',
      viewportLabel: '1440x900',
      desc: 'On-device Tesseract OCR panel with English/Hindi/Marathi selector',
      action: async () => {
        const btn = pDesk.getByRole('button', { name: /Scan from photo|Scan Medicine|Scan strip/i }).first();
        if (await btn.count()) await btn.click();
      },
    });
    // Navigate directly to pre-seeded draft for cleanly populated Step 1 -> Step 2 -> Step 3 -> Step 4!
    await captureItem(pDesk, baseUrl, records, diagnostics, {
      file: 'donor/07-donate-resume-draft.png',
      route: `/donor/donate/${state.donDraftId}`,
      role: 'donor',
      viewportLabel: '1440x900',
      desc: 'Resumed saved draft donation on /donor/donate/:id',
    });
    await captureItem(pDesk, baseUrl, records, diagnostics, {
      file: 'donor/04-donate-step-2-photos.png',
      route: null,
      role: 'donor',
      viewportLabel: '1440x900',
      desc: 'Donate Wizard Step 2 photo upload & synthetic pack photo preview',
      action: async () => {
        const nextBtn = pDesk.getByRole('button', { name: /Next|Continue/i }).first();
        if (await nextBtn.count()) await nextBtn.click();
        await pDesk.waitForTimeout(600);
      },
    });
    await captureItem(pDesk, baseUrl, records, diagnostics, {
      file: 'donor/05-donate-step-3-location.png',
      route: null,
      role: 'donor',
      viewportLabel: '1440x900',
      desc: 'Donate Wizard Step 3 pickup address & Leaflet OpenStreetMap pin',
      action: async () => {
        const nextBtn = pDesk.getByRole('button', { name: /Next|Continue/i }).first();
        if (await nextBtn.count()) await nextBtn.click();
        await pDesk.waitForTimeout(700);
      },
    });
    await captureItem(pDesk, baseUrl, records, diagnostics, {
      file: 'donor/06-donate-step-4-review.png',
      route: null,
      role: 'donor',
      viewportLabel: '1440x900',
      desc: 'Donate Wizard Step 4 clinical declarations & final review',
      action: async () => {
        const nextBtn = pDesk.getByRole('button', { name: /Next|Continue/i }).first();
        if (await nextBtn.count()) await nextBtn.click();
        await pDesk.waitForTimeout(600);
      },
    });

    await captureItem(pDesk, baseUrl, records, diagnostics, {
      file: 'donor/08-my-donations.png',
      route: '/donor/donations',
      role: 'donor',
      viewportLabel: '1440x900',
      desc: 'My Donations directory across approved, pending and screened statuses',
    });
    await captureItem(pDesk, baseUrl, records, diagnostics, {
      file: 'donor/09-my-donations-empty.png',
      route: '/donor/donations',
      role: 'donor',
      viewportLabel: '1440x900',
      desc: 'Empty-state example when filtering My Donations for unmatched keyword',
      action: async () => {
        const searchIn = pDesk.locator('input[type="search"], input[placeholder*="Search" i]').first();
        if (await searchIn.count()) {
          await searchIn.fill('ZZZ_NON_EXISTENT_MEDICINE_EMPTY_STATE');
          await pDesk.waitForTimeout(550);
        }
      },
    });
    await captureItem(pDesk, baseUrl, records, diagnostics, {
      file: 'donor/10-donation-detail-screening.png',
      route: `/donor/donations/${state.don2Id}`,
      role: 'donor',
      viewportLabel: '1440x900',
      desc: 'Donation detail showing approved item and SHELF_LIFE_TOO_SHORT screening notice',
    });
    await captureItem(pDesk, baseUrl, records, diagnostics, {
      file: 'donor/11-offer-medicines-drawer.png',
      route: `/donor/donations/${state.donExpiringId}`,
      role: 'donor',
      viewportLabel: '1440x900',
      desc: 'Offer medicines to nearby verified NGO drawer from donation detail',
      action: async () => {
        const findBtn = pDesk.getByRole('button', { name: /Find a nearby organization/i }).first();
        if (await findBtn.count()) {
          await findBtn.click();
          await pDesk.waitForTimeout(700);
        }
        const ngoCard = pDesk.getByText('Demo Care Clinic').first();
        if (await ngoCard.count()) {
          await ngoCard.click();
          await pDesk.waitForTimeout(600);
        }
      },
    });
    await captureItem(pDesk, baseUrl, records, diagnostics, {
      file: 'donor/12-help-assistant.png',
      route: '/donor/dashboard',
      role: 'donor',
      viewportLabel: '1440x900',
      desc: 'Rule-based Help Assistant showing donor rejection reason code',
      action: async () => {
        await pDesk.getByTestId('dashboard-help-btn').click();
        await pDesk.getByTestId('help-question-input').fill('Why was my donation rejected?');
        await pDesk.getByTestId('help-send-btn').click();
        await pDesk.getByTestId('help-answer-0').waitFor({ timeout: 10000 });
      },
    });
    await captureItem(pDesk, baseUrl, records, diagnostics, {
      file: 'donor/13-expiry-tracker.png',
      route: '/donor/expiry',
      role: 'donor',
      viewportLabel: '1440x900',
      desc: 'Donor expiry tracker with days-left priority chips',
    });
    await captureItem(pDesk, baseUrl, records, diagnostics, {
      file: 'donor/14-nearby-ngos.png',
      route: '/donor/nearby',
      role: 'donor',
      viewportLabel: '1440x900',
      desc: 'Nearby verified clinics map, radius filter & responsiveness badges',
    });
    await captureItem(pDesk, baseUrl, records, diagnostics, {
      file: 'donor/15-matches.png',
      route: '/donor/matches',
      role: 'donor',
      viewportLabel: '1440x900',
      desc: 'Donor matches and clinic claim requests',
    });
    await captureItem(pDesk, baseUrl, records, diagnostics, {
      file: 'donor/16-handovers.png',
      route: '/donor/handovers',
      role: 'donor',
      viewportLabel: '1440x900',
      desc: 'Donor scheduled & completed handovers list',
    });
    await captureItem(pDesk, baseUrl, records, diagnostics, {
      file: 'donor/17-handover-qr.png',
      route: `/donor/handovers/${state.transfer2Id}`,
      role: 'donor',
      viewportLabel: '1440x900',
      desc: 'Live single-use handover QR pass & confirmed pickup schedule',
      action: async () => {
        const genBtn = pDesk.getByRole('button', { name: /Generate.*QR/i }).first();
        if (await genBtn.count()) {
          await genBtn.click();
          await pDesk.waitForTimeout(500);
        }
      },
    });
    await captureItem(pDesk, baseUrl, records, diagnostics, {
      file: 'donor/18-handover-completed-rating.png',
      route: `/donor/handovers/${state.transfer1Id}`,
      role: 'donor',
      viewportLabel: '1440x900',
      desc: 'Completed handover with receipt button, rating & report button',
    });
    await captureItem(pDesk, baseUrl, records, diagnostics, {
      file: 'donor/19-report-problem-modal.png',
      route: null,
      role: 'donor',
      viewportLabel: '1440x900',
      desc: 'Safety / Report Problem modal launched from handover detail',
      action: async () => {
        const repBtn = pDesk.getByRole('button', { name: /Report.*Problem|Report Issue/i }).first();
        if (await repBtn.count()) {
          await repBtn.click();
          await pDesk.waitForTimeout(350);
        }
      },
    });

    // ── 5. PHARMACIST FLOWS ───────────────────────────────────────────
    await signInUi(pDesk, baseUrl, state.accounts.pharmacist, DEMO_PASSWORD, /\/pharmacist/);
    await captureItem(pDesk, baseUrl, records, diagnostics, {
      file: 'pharmacist/01-dashboard.png',
      route: '/pharmacist/dashboard',
      role: 'pharmacist',
      viewportLabel: '1440x900',
      desc: 'Pharmacist verification dashboard KPIs and queue alerts',
    });
    await captureItem(pDesk, baseUrl, records, diagnostics, {
      file: 'pharmacist/02-verification-queue.png',
      route: '/pharmacist/verification',
      role: 'pharmacist',
      viewportLabel: '1440x900',
      desc: 'Pharmacist FIFO verification queue',
    });
    await captureItem(pDesk, baseUrl, records, diagnostics, {
      file: 'pharmacist/03-verification-detail.png',
      route: `/pharmacist/verification/${state.donQueueId}`,
      role: 'pharmacist',
      viewportLabel: '1440x900',
      desc: 'Pharmacist 6-point verification checklist & photo inspection',
    });
    await captureItem(pDesk, baseUrl, records, diagnostics, {
      file: 'pharmacist/04-verification-assist.png',
      route: null,
      role: 'pharmacist',
      viewportLabel: '1440x900',
      desc: 'Pharmacist Assist Panel comparing photo text vs donor form',
      action: async () => {
        const panel = pDesk.getByTestId('pharmacist-assist-panel');
        if (await panel.count()) await panel.scrollIntoViewIfNeeded();
      },
    });
    await captureItem(pDesk, baseUrl, records, diagnostics, {
      file: 'pharmacist/05-history.png',
      route: '/pharmacist/history',
      role: 'pharmacist',
      viewportLabel: '1440x900',
      desc: 'Pharmacist verification audit history (approved & rejected decisions)',
    });
    await captureItem(pDesk, baseUrl, records, diagnostics, {
      file: 'pharmacist/06-expiry.png',
      route: '/pharmacist/expiry',
      role: 'pharmacist',
      viewportLabel: '1440x900',
      desc: 'Pharmacist expiry oversight tracker',
    });

    // ── 6. NGO FLOWS ──────────────────────────────────────────────────
    // First visit onboarding steps 1..4 with fresh NGO account
    await signInUi(pDesk, baseUrl, state.accounts.onboardingNgo, DEMO_PASSWORD, /\/ngo/);
    await captureItem(pDesk, baseUrl, records, diagnostics, {
      file: 'ngo/02-onboarding-step1.png',
      route: '/ngo/onboarding',
      role: 'ngo',
      viewportLabel: '1440x900',
      desc: 'NGO Onboarding Step 1 organization profile form',
      action: async () => {
        await pDesk.locator('input[name="name"]').fill('Dondaicha Outreach Trust').catch(() => {});
        await pDesk.locator('input[name="registrationNumber"]').fill('NGO-DEMO-STEP-03').catch(() => {});
        await pDesk.locator('textarea[name="description"]').fill('Demo rural dispensary providing free essential medicines.').catch(() => {});
      },
    });
    await captureItem(pDesk, baseUrl, records, diagnostics, {
      file: 'ngo/03-onboarding-step2-map.png',
      route: null,
      role: 'ngo',
      viewportLabel: '1440x900',
      desc: 'NGO Onboarding Step 2 interactive Leaflet pin confirmation',
      action: async () => {
        const nextBtn = pDesk.getByRole('button', { name: /Next: Map Location/i }).first();
        if (await nextBtn.count()) await nextBtn.click();
        await pDesk.waitForTimeout(800);
        const mapBox = pDesk.locator('.leaflet-container').first();
        if (await mapBox.count()) {
          await mapBox.click({ position: { x: 240, y: 140 } });
          await pDesk.waitForTimeout(500);
        }
        await pDesk.locator('input[name="address"]').fill('10 Station Road, Dondaicha').catch(() => {});
        await pDesk.locator('input[name="city"]').fill('Dondaicha').catch(() => {});
        await pDesk.locator('select[name="state"]').selectOption('Maharashtra').catch(() => {});
        await pDesk.locator('input[name="pincode"]').fill('425408').catch(() => {});
      },
    });
    await captureItem(pDesk, baseUrl, records, diagnostics, {
      file: 'ngo/04-onboarding-step3-docs.png',
      route: null,
      role: 'ngo',
      viewportLabel: '1440x900',
      desc: 'NGO Onboarding Step 3 verification document upload',
      action: async () => {
        const nextBtn = pDesk.getByRole('button', { name: /Next:/i }).first();
        if (await nextBtn.count()) await nextBtn.click();
        await pDesk.waitForTimeout(700);
        const fileIn = pDesk.locator('main input[type="file"]').first();
        if (await fileIn.count()) {
          await fileIn.setInputFiles(tempRegCertPath);
          await pDesk.getByText(/Uploaded documents \(1 \/ 6\)/i).waitFor({ timeout: 10000 }).catch(() => {});
          await pDesk.waitForTimeout(300);
          const docSel = pDesk.locator('main select').last();
          if (await docSel.count()) await docSel.selectOption('id_proof').catch(() => {});
          await pDesk.waitForTimeout(300);
          await pDesk.locator('main input[type="file"]').first().setInputFiles(tempIdProofPath);
          await pDesk.getByText(/Uploaded documents \(2 \/ 6\)/i).waitFor({ timeout: 10000 }).catch(() => {});
          await pDesk.waitForTimeout(500);
        }
      },
    });
    await captureItem(pDesk, baseUrl, records, diagnostics, {
      file: 'ngo/05-onboarding-step4-review.png',
      route: null,
      role: 'ngo',
      viewportLabel: '1440x900',
      desc: 'NGO Onboarding Step 4 consent checkboxes & final submit review',
      action: async () => {
        const nextBtn = pDesk.getByRole('button', { name: /Next:/i }).first();
        if (await nextBtn.count()) await nextBtn.click();
        await pDesk.waitForTimeout(600);
      },
    });

    // Verified Clinic NGO #1 views
    await signInUi(pDesk, baseUrl, state.accounts.ngo, DEMO_PASSWORD, /\/ngo/);
    await captureItem(pDesk, baseUrl, records, diagnostics, {
      file: 'ngo/01-dashboard.png',
      route: '/ngo/dashboard',
      role: 'ngo',
      viewportLabel: '1440x900',
      desc: 'Verified NGO clinic dashboard KPIs and actions',
    });
    await captureItem(pDesk, baseUrl, records, diagnostics, {
      file: 'ngo/06-find-medicines.png',
      route: '/ngo/find',
      role: 'ngo',
      viewportLabel: '1440x900',
      desc: 'NGO Find Medicines geo-map with category & expiring filters',
    });
    await captureItem(pDesk, baseUrl, records, diagnostics, {
      file: 'ngo/07-requirements.png',
      route: '/ngo/requirements',
      role: 'ngo',
      viewportLabel: '1440x900',
      desc: 'NGO medicine requirements management list',
    });
    await captureItem(pDesk, baseUrl, records, diagnostics, {
      file: 'ngo/08-forecast.png',
      route: '/ngo/forecast',
      role: 'ngo',
      viewportLabel: '1440x900',
      desc: 'NGO statistical demand forecast with honest minimum-data guard',
    });
    await captureItem(pDesk, baseUrl, records, diagnostics, {
      file: 'ngo/09-matches.png',
      route: '/ngo/matches',
      role: 'ngo',
      viewportLabel: '1440x900',
      desc: 'NGO matches & claim proposals list',
    });
    await captureItem(pDesk, baseUrl, records, diagnostics, {
      file: 'ngo/10-handovers.png',
      route: '/ngo/handovers',
      role: 'ngo',
      viewportLabel: '1440x900',
      desc: 'NGO scheduled & completed handovers directory',
    });
    await captureItem(pDesk, baseUrl, records, diagnostics, {
      file: 'ngo/11-handover-scan.png',
      route: '/ngo/handover/scan',
      role: 'ngo',
      viewportLabel: '1440x900',
      desc: 'NGO QR handover scanner and manual pass code intake',
    });
    await captureItem(pDesk, baseUrl, records, diagnostics, {
      file: 'ngo/12-handover-detail.png',
      route: `/ngo/handovers/${state.transfer2Id}`,
      role: 'ngo',
      viewportLabel: '1440x900',
      desc: 'NGO handover detail with pickup schedule & status progression',
    });
    await captureItem(pDesk, baseUrl, records, diagnostics, {
      file: 'ngo/13-inventory.png',
      route: '/ngo/inventory',
      role: 'ngo',
      viewportLabel: '1440x900',
      desc: 'Clinic FEFO inventory lots and outpatient dispense history',
    });

    // ── 7. ADMIN VIEWS ────────────────────────────────────────────────
    await signInUi(pDesk, baseUrl, state.accounts.admin, DEMO_PASSWORD, /\/admin/);
    await captureItem(pDesk, baseUrl, records, diagnostics, {
      file: 'admin/01-dashboard.png',
      route: '/admin/dashboard',
      role: 'admin',
      viewportLabel: '1440x900',
      desc: 'Admin operational command dashboard',
    });
    await captureItem(pDesk, baseUrl, records, diagnostics, {
      file: 'admin/02-analytics.png',
      route: '/admin/analytics',
      role: 'admin',
      viewportLabel: '1440x900',
      desc: 'Admin analytics charts, categories & geographic density map',
    });
    await captureItem(pDesk, baseUrl, records, diagnostics, {
      file: 'admin/03-forecast.png',
      route: '/admin/forecast',
      role: 'admin',
      viewportLabel: '1440x900',
      desc: 'Admin demand forecast & minimum history health panel',
    });
    await captureItem(pDesk, baseUrl, records, diagnostics, {
      file: 'admin/04-risk-list.png',
      route: '/admin/risk',
      role: 'admin',
      viewportLabel: '1440x900',
      desc: 'Admin Risk Monitor queue with heuristic risk scores',
    });
    await captureItem(pDesk, baseUrl, records, diagnostics, {
      file: 'admin/05-risk-similar-photos.png',
      route: `/admin/risk/${state.donRiskFlaggedId}`,
      role: 'admin',
      viewportLabel: '1440x900',
      desc: 'Admin Risk Detail with side-by-side duplicate photo compare slider',
      action: async () => {
        const sim = pDesk.getByTestId('similar-photos-section');
        await sim.waitFor({ timeout: 12000 });
        await sim.scrollIntoViewIfNeeded();
      },
    });
    await captureItem(pDesk, baseUrl, records, diagnostics, {
      file: 'admin/06-anomalies.png',
      route: '/admin/anomalies',
      role: 'admin',
      viewportLabel: '1440x900',
      desc: 'Admin statistical anomaly alerts & 14-day baseline desk',
    });
    await captureItem(pDesk, baseUrl, records, diagnostics, {
      file: 'admin/07-safety-reports.png',
      route: '/admin/safety',
      role: 'admin',
      viewportLabel: '1440x900',
      desc: 'Admin safety abuse reports & rating moderation panel',
    });
    await captureItem(pDesk, baseUrl, records, diagnostics, {
      file: 'admin/08-reports.png',
      route: '/admin/reports',
      role: 'admin',
      viewportLabel: '1440x900',
      desc: 'Admin CSV and PDF compliance report generator',
    });
    await captureItem(pDesk, baseUrl, records, diagnostics, {
      file: 'admin/09-users.png',
      route: '/admin/users',
      role: 'admin',
      viewportLabel: '1440x900',
      desc: 'Admin multi-role users directory',
    });
    await captureItem(pDesk, baseUrl, records, diagnostics, {
      file: 'admin/10-organizations.png',
      route: '/admin/organizations',
      role: 'admin',
      viewportLabel: '1440x900',
      desc: 'Admin organization onboarding & clinic verification directory',
    });
    await captureItem(pDesk, baseUrl, records, diagnostics, {
      file: 'admin/11-pharmacists.png',
      route: '/admin/pharmacists',
      role: 'admin',
      viewportLabel: '1440x900',
      desc: 'Admin pharmacist license queue (pending & approved tabs)',
    });
    await captureItem(pDesk, baseUrl, records, diagnostics, {
      file: 'admin/12-donations.png',
      route: '/admin/donations',
      role: 'admin',
      viewportLabel: '1440x900',
      desc: 'Admin cross-platform donations monitor',
    });
    await captureItem(pDesk, baseUrl, records, diagnostics, {
      file: 'admin/13-verification-log.png',
      route: '/admin/verification',
      role: 'admin',
      viewportLabel: '1440x900',
      desc: 'Admin verification oversight ledger',
    });
    await captureItem(pDesk, baseUrl, records, diagnostics, {
      file: 'admin/14-expiry-unmatched.png',
      route: '/admin/expiry',
      role: 'admin',
      viewportLabel: '1440x900',
      desc: 'Admin expiry oversight & expiring unmatched donations worklist',
    });
    await captureItem(pDesk, baseUrl, records, diagnostics, {
      file: 'admin/15-matching.png',
      route: '/admin/matching',
      role: 'admin',
      viewportLabel: '1440x900',
      desc: 'Admin claims & matching oversight tab',
    });
    await captureItem(pDesk, baseUrl, records, diagnostics, {
      file: 'admin/16-matching-map.png',
      route: null,
      role: 'admin',
      viewportLabel: '1440x900',
      desc: 'Admin verified organizations map tab',
      action: async () => {
        const mapTab = pDesk.getByRole('button', { name: /Map|Organizations Map/i }).first();
        if (await mapTab.count()) {
          await mapTab.click();
          await pDesk.waitForTimeout(800);
        }
      },
    });
    await captureItem(pDesk, baseUrl, records, diagnostics, {
      file: 'admin/17-handovers-custody.png',
      route: '/admin/handovers',
      role: 'admin',
      viewportLabel: '1440x900',
      desc: 'Admin transfers & cryptographic chain-of-custody verification',
    });
    await captureItem(pDesk, baseUrl, records, diagnostics, {
      file: 'admin/18-disposal-points.png',
      route: '/admin/disposal-points',
      role: 'admin',
      viewportLabel: '1440x900',
      desc: 'Admin municipal disposal points directory',
    });
    await captureItem(pDesk, baseUrl, records, diagnostics, {
      file: 'admin/19-inventory.png',
      route: '/admin/inventory',
      role: 'admin',
      viewportLabel: '1440x900',
      desc: 'Admin aggregated clinic inventory overview',
    });
    await captureItem(pDesk, baseUrl, records, diagnostics, {
      file: 'admin/20-medicine-names.png',
      route: '/admin/names',
      role: 'admin',
      viewportLabel: '1440x900',
      desc: 'Admin canonical medicine name aliases & unmapped terms',
    });
    await captureItem(pDesk, baseUrl, records, diagnostics, {
      file: 'admin/21-audit-log.png',
      route: '/admin/audit',
      role: 'admin',
      viewportLabel: '1440x900',
      desc: 'Admin immutable security & operation AuditLog',
    });

    // ── 8. MOBILE 390x844 CAPTURES ────────────────────────────────────
    const mobCtx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    const pMob = await mobCtx.newPage();

    await captureItem(pMob, baseUrl, records, diagnostics, {
      file: 'mobile/01-landing.png',
      route: '/',
      role: 'mobile',
      viewportLabel: '390x844',
      desc: 'Mobile landing page hero & navigation',
    });
    await captureItem(pMob, baseUrl, records, diagnostics, {
      file: 'mobile/02-login.png',
      route: '/login',
      role: 'mobile',
      viewportLabel: '390x844',
      desc: 'Mobile responsive sign-in card',
    });

    await signInUi(pMob, baseUrl, state.accounts.donor, DEMO_PASSWORD, /\/donor/);
    await captureItem(pMob, baseUrl, records, diagnostics, {
      file: 'mobile/03-donor-dashboard.png',
      route: '/donor/dashboard',
      role: 'mobile',
      viewportLabel: '390x844',
      desc: 'Mobile donor dashboard overview',
    });
    await captureItem(pMob, baseUrl, records, diagnostics, {
      file: 'mobile/04-donate-wizard.png',
      route: '/donor/donate',
      role: 'mobile',
      viewportLabel: '390x844',
      desc: 'Mobile Donate Wizard Step 1 medicine form',
    });
    await captureItem(pMob, baseUrl, records, diagnostics, {
      file: 'mobile/05-handover-qr.png',
      route: `/donor/handovers/${state.transfer2Id}`,
      role: 'mobile',
      viewportLabel: '390x844',
      desc: 'Mobile live handover QR pass card',
      action: async () => {
        const genBtn = pMob.getByRole('button', { name: /Generate.*QR/i }).first();
        if (await genBtn.count()) {
          await genBtn.click();
          await pMob.waitForTimeout(600);
        }
      },
    });

    await signInUi(pMob, baseUrl, state.accounts.pharmacist, DEMO_PASSWORD, /\/pharmacist/);
    await captureItem(pMob, baseUrl, records, diagnostics, {
      file: 'mobile/06-verification-detail.png',
      route: `/pharmacist/verification/${state.donQueueId}`,
      role: 'mobile',
      viewportLabel: '390x844',
      desc: 'Mobile pharmacist verification detail checklist',
    });

    await signInUi(pMob, baseUrl, state.accounts.ngo, DEMO_PASSWORD, /\/ngo/);
    await captureItem(pMob, baseUrl, records, diagnostics, {
      file: 'mobile/07-ngo-handover-scan.png',
      route: '/ngo/handover/scan',
      role: 'mobile',
      viewportLabel: '390x844',
      desc: 'Mobile NGO QR handover scanner view',
    });

    await mobCtx.close();
  } finally {
    await deskCtx.close().catch(() => {});
    for (const tmp of [tempStripPngPath, tempRegCertPath, tempIdProofPath]) {
      try {
        if (fs.existsSync(tmp)) fs.unlinkSync(tmp);
      } catch {}
    }
  }

  // Write screenshots/SCREENSHOT_INDEX.md
  let totalBytes = 0;
  for (const r of records) {
    if (r.status === 'OK' && fs.existsSync(path.join(SHOTS_DIR, r.file))) {
      totalBytes += fs.statSync(path.join(SHOTS_DIR, r.file)).size;
    }
  }
  const totalMb = (totalBytes / (1024 * 1024)).toFixed(2);
  const okCount = records.filter((r) => r.status === 'OK').length;
  const blockedCount = records.filter((r) => r.status !== 'OK').length;

  const indexMd = [
    '# MediBridge Screenshot Gallery Index (`screenshots/SCREENSHOT_INDEX.md`)',
    '',
    '> **Demo Dataset Notice:** All screenshots were captured against an isolated local test database using synthetic demo accounts (`Demo Donor`, `Demo Pharmacist`, `Demo Care Clinic`, `Sahyog Health Trust`, `Demo Admin`), masked test phones (`900000000x`), script-generated `sharp` strip labels, and Dondaicha/Dhule test coordinates. No production database records, secrets, or real user data were accessed.',
    '',
    `**Summary:** \`${okCount}\` OK, \`${blockedCount}\` BLOCKED (Total size: \`${totalMb} MB\`, budget limit \`${TARGET_TOTAL_MB} MB\`).`,
    '',
    '| File | Route | Role | Viewport | Dimensions | Size (KB) | What It Shows | Status |',
    '| :--- | :--- | :--- | :--- | :--- | ---: | :--- | :---: |',
    ...records.map(
      (r) =>
        `| [\`${r.file}\`](./${r.file}) | \`${r.route}\` | ${r.role} | ${r.viewport} | ${r.dims} | ${r.kb} | ${r.desc} | ${r.status} |`
    ),
    '',
  ].join('\n');
  fs.writeFileSync(path.join(SHOTS_DIR, 'SCREENSHOT_INDEX.md'), indexMd, 'utf8');

  // Update PAGE_INVENTORY.md statuses cleanly
  const invPath = path.join(SHOTS_DIR, 'PAGE_INVENTORY.md');
  if (fs.existsSync(invPath)) {
    let inv = fs.readFileSync(invPath, 'utf8');
    const byFile = new Map(records.map((r) => [`screenshots/${r.file}`, r]));
    inv = inv
      .split('\n')
      .map((line) => {
        const m = line.match(/`(screenshots\/[^`]+\.png)`\s*\|\s*PENDING\s*\|/);
        if (m && byFile.has(m[1])) {
          const rec = byFile.get(m[1]);
          return line.replace(/PENDING\s*\|$/, `${rec.status} |`);
        }
        return line;
      })
      .join('\n');
    fs.writeFileSync(invPath, inv, 'utf8');
  }

  return { records, diagnostics, totalMb, okCount, blockedCount };
}

async function runCli() {
  loadEnvTest();
  const baseUrl = process.env.CLIENT_URL || 'http://127.0.0.1:5173';
  const state = readDemoState();
  const browser = await chromium.launch();
  try {
    const res = await captureScreenshots({ baseUrl, state, browser });
    console.log(`\n[shots:capture] Captured ${res.okCount} OK, ${res.blockedCount} BLOCKED (${res.totalMb} MB total).`);
    if (res.diagnostics.length) {
      console.log('[shots:capture] Diagnostics (reported, app source untouched):');
      for (const d of res.diagnostics) {
        console.log(` - ${d.file} (${d.route}):`, JSON.stringify(d));
      }
    }
  } finally {
    await browser.close();
  }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  runCli().catch((err) => {
    console.error('[shots:capture] Failed:', err);
    process.exit(1);
  });
}

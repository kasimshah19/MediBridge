import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPORT_DIR = path.resolve(__dirname, '..');
const ROOT_DIR = path.resolve(REPORT_DIR, '..');
const BACKEND_DIR = path.join(ROOT_DIR, 'backend');
const FRONTEND_DIR = path.join(ROOT_DIR, 'frontend');
const RAW_DIR = path.join(REPORT_DIR, 'screenshots/raw');
const LIST_MD_PATH = path.join(REPORT_DIR, 'screenshots/SCREENSHOT_LIST.md');

const require = createRequire(import.meta.url);
const { chromium } = require(path.join(ROOT_DIR, 'e2e/node_modules/playwright'));
const sharp = require(path.join(BACKEND_DIR, 'node_modules/sharp'));

const BACKEND_PORT = '5075';
const FRONTEND_PORT = '4195';
const API_URL = `http://127.0.0.1:${BACKEND_PORT}/api`;
const BASE_URL = `http://127.0.0.1:${FRONTEND_PORT}`;

// Bypass sandbox proxy for loopback QA server
delete process.env.http_proxy;
delete process.env.https_proxy;
delete process.env.HTTP_PROXY;
delete process.env.HTTPS_PROXY;
process.env.NO_PROXY = '127.0.0.1,localhost';
process.env.no_proxy = '127.0.0.1,localhost';

fs.mkdirSync(RAW_DIR, { recursive: true });

async function createLabelPng(line1, line2, accent = '#0F766E') {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="560">
    <rect width="800" height="560" fill="#F8FAFC"/>
    <rect x="40" y="40" width="720" height="480" rx="22" fill="#FFFFFF" stroke="#CBD5E1" stroke-width="4"/>
    <rect x="40" y="40" width="720" height="84" rx="18" fill="${accent}"/>
    <text x="72" y="95" font-family="Arial, sans-serif" font-size="30" font-weight="bold" fill="#FFFFFF">SYNTHETIC DEMO STRIP LABEL</text>
    <text x="72" y="210" font-family="Arial, sans-serif" font-size="42" font-weight="bold" fill="#0F172A">${line1}</text>
    <text x="72" y="275" font-family="monospace" font-size="32" fill="#334155">${line2}</text>
    <text x="72" y="345" font-family="Arial, sans-serif" font-size="24" fill="#475569">SEALED DEMO PACK · TEST DATA ONLY</text>
    <line x1="72" y1="385" x2="728" y2="385" stroke="#E2E8F0" stroke-width="3"/>
    <text x="72" y="445" font-family="monospace" font-size="26" fill="#0F766E">BATCH: DEMO2026   MFG: 04/2026   EXP: 10/2028</text>
  </svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}

async function apiJson(ctx, method, urlPath, { token = null, data = undefined, multipart = undefined } = {}) {
  const headers = token ? { Authorization: `Bearer ${token}` } : {};
  const opts = { headers };
  if (data !== undefined) opts.data = data;
  if (multipart !== undefined) opts.multipart = multipart;
  const res = await ctx[method.toLowerCase()](`${API_URL}${urlPath}`, opts);
  const text = await res.text();
  let json = {};
  try {
    json = JSON.parse(text);
  } catch {}
  if (!res.ok()) {
    throw new Error(`${method} ${urlPath} failed (${res.status()}): ${json.message || text.slice(0, 220)}`);
  }
  return json.data ?? json;
}

async function waitForPageReady(page) {
  await page.waitForLoadState('domcontentloaded');
  await page.waitForLoadState('networkidle', { timeout: 12000 }).catch(() => {});
  // Wait for lazy RouteSkeleton or animated placeholders to settle
  await page
    .waitForFunction(
      () => {
        const busy = document.querySelectorAll('[aria-busy="true"]');
        return busy.length === 0;
      },
      { timeout: 10000 }
    )
    .catch(() => {});
  await page.waitForTimeout(450);

  // Clean transient toast notifications / dev banners without hiding page content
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

async function signInUi(page, email, password, expectedRegex) {
  await page.context().clearCookies();
  await page.goto(`${BASE_URL}/login`);
  await page.evaluate(() => {
    try {
      const lang = localStorage.getItem('mb_lang');
      localStorage.clear();
      sessionStorage.clear();
      if (lang) localStorage.setItem('mb_lang', lang);
    } catch {}
  });
  await page.goto(`${BASE_URL}/login`);
  await waitForPageReady(page);
  await page.locator('input[type="email"]').fill(email);
  await page.locator('input[type="password"]').fill(password);
  await page.getByRole('button', { name: /Sign in/i }).click();
  await page.waitForURL(expectedRegex, { timeout: 15000 });
  await waitForPageReady(page);
}

async function capture(page, records, { file, route, role, viewportLabel, desc, fullPage = false, action = null }) {
  const outPath = path.join(RAW_DIR, file);
  try {
    if (route) {
      await page.goto(`${BASE_URL}${route}`);
      await waitForPageReady(page);
    }
    if (action) {
      await action();
      await page.waitForTimeout(350);
    }
    await waitForPageReady(page);
    const rawBuf = await page.screenshot({ type: 'png', fullPage });
    await sharp(rawBuf).png({ compressionLevel: 9 }).toFile(outPath);
    const meta = await sharp(outPath).metadata();
    records.push({
      file,
      route: route || '(modal/state)',
      role,
      viewport: viewportLabel,
      desc,
      dims: `${meta.width}x${meta.height}`,
      status: 'OK',
    });
    console.log(`[OK] ${file} (${meta.width}x${meta.height}) <- ${route || 'interactive'}`);
  } catch (err) {
    records.push({
      file,
      route: route || '(modal/state)',
      role,
      viewport: viewportLabel,
      desc: `${desc} — Error: ${err.message.slice(0, 120)}`,
      dims: '—',
      status: 'BLOCKED',
    });
    console.warn(`[BLOCKED] ${file}: ${err.message}`);
  }
}

async function main() {
  const { MongoMemoryReplSet } = await import(
    pathToFileURL(path.join(BACKEND_DIR, 'node_modules/mongodb-memory-server/index.js')).href
  );
  const bcrypt = (await import(pathToFileURL(path.join(BACKEND_DIR, 'node_modules/bcryptjs/index.js')).href)).default;
  const mongoose = (await import(pathToFileURL(path.join(BACKEND_DIR, 'node_modules/mongoose/index.js')).href)).default;
  const webpushMod = await import(pathToFileURL(path.join(BACKEND_DIR, 'node_modules/web-push/src/index.js')).href);
  const webpush = webpushMod.default || webpushMod;
  const vapidKeys = webpush.generateVAPIDKeys();

  const replSet = await MongoMemoryReplSet.create({
    instanceOpts: [{ launchTimeout: 60000 }],
    replSet: { count: 1, storageEngine: 'wiredTiger', dbName: 'medibridge_report_demo' },
  });
  const mongoUri = replSet.getUri();
  if (!/demo|test/i.test(mongoUri)) {
    throw new Error(`Refusing unsafe DB URI: ${mongoUri}`);
  }

  process.env.NODE_ENV = 'test';
  process.env.PORT = BACKEND_PORT;
  process.env.MONGODB_URI = mongoUri;
  process.env.JWT_SECRET = 'report_demo_jwt_secret_not_prod_987654321';
  process.env.JWT_EXPIRES_IN = '1d';
  process.env.CRON_SECRET = 'report_demo_cron_secret_not_prod_98765';
  process.env.QR_SIGNING_SECRET = 'report_demo_qr_secret_not_prod_98765432';
  process.env.ALLOW_DEV_TIME_TRAVEL = 'true';
  process.env.STORAGE_DRIVER = 'gridfs';
  process.env.VAPID_PUBLIC_KEY = vapidKeys.publicKey;
  process.env.VAPID_PRIVATE_KEY = vapidKeys.privateKey;
  process.env.VAPID_SUBJECT = 'mailto:demo@example.com';
  process.env.CLIENT_URL = BASE_URL;
  process.env.ADDITIONAL_CORS_ORIGINS = `http://localhost:${FRONTEND_PORT},${BASE_URL}`;

  const { default: connectDB } = await import(pathToFileURL(path.join(BACKEND_DIR, 'src/config/db.js')).href);
  await connectDB();

  const { default: User } = await import(pathToFileURL(path.join(BACKEND_DIR, 'src/models/User.js')).href);
  const { default: Organization } = await import(pathToFileURL(path.join(BACKEND_DIR, 'src/models/Organization.js')).href);
  const { default: Donation } = await import(pathToFileURL(path.join(BACKEND_DIR, 'src/models/Donation.js')).href);
  const { default: Medicine } = await import(pathToFileURL(path.join(BACKEND_DIR, 'src/models/Medicine.js')).href);

  await Promise.all([Organization.syncIndexes().catch(() => {}), Donation.syncIndexes().catch(() => {}), Medicine.syncIndexes().catch(() => {})]);

  const adminEmail = 'demo.admin@example.com';
  const password = 'DemoUser@123';
  await User.create({
    name: 'Demo Admin',
    email: adminEmail,
    phone: '9000000000',
    passwordHash: await bcrypt.hash(password, 8),
    role: 'admin',
    city: 'Dhule',
    state: 'Maharashtra',
    accountStatus: 'active',
    approvalStatus: 'approved',
  });

  const { default: app } = await import(pathToFileURL(path.join(BACKEND_DIR, 'src/app.js')).href);
  const apiServer = app.listen(Number(BACKEND_PORT), '127.0.0.1');

  // Build isolated dist-e2e bundle pointed strictly to 5075
  const distE2eDir = path.join(FRONTEND_DIR, 'dist-e2e');
  const viteBin = path.join(FRONTEND_DIR, 'node_modules/vite/bin/vite.js');
  console.log(`[Screenshots] Building frontend dist-e2e for ${API_URL}...`);
  const bRes = spawnSync(process.execPath, [viteBin, 'build', '--outDir', 'dist-e2e'], {
    cwd: FRONTEND_DIR,
    env: {
      ...process.env,
      NODE_ENV: 'production',
      VITE_API_URL: API_URL,
      VITE_GOOGLE_MAPS_API_KEY: '',
      VITE_GOOGLE_MAPS_MAP_ID: '',
    },
    stdio: 'pipe',
  });
  if (bRes.status !== 0) {
    throw new Error(`Vite build failed: ${bRes.stderr || bRes.stdout}`);
  }

  const previewProc = spawn(
    process.execPath,
    [viteBin, 'preview', '--outDir', 'dist-e2e', '--host', '127.0.0.1', '--port', FRONTEND_PORT, '--strictPort'],
    { cwd: FRONTEND_DIR, env: { ...process.env, VITE_API_URL: API_URL }, stdio: 'ignore' }
  );
  await new Promise((r) => setTimeout(r, 2500));

  const browser = await chromium.launch();
  const records = [];

  try {
    const adminCtx = await browser.newContext();
    const donorCtx = await browser.newContext();
    const donor2Ctx = await browser.newContext();
    const pharmCtx = await browser.newContext();
    const ngo1Ctx = await browser.newContext();
    const ngo2Ctx = await browser.newContext();

    // 1. Seed accounts through real REST endpoints
    const adminAuth = await apiJson(adminCtx.request, 'POST', '/auth/login', {
      data: { email: adminEmail, password },
    });

    const donorAuth = await apiJson(donorCtx.request, 'POST', '/auth/register', {
      data: {
        name: 'Demo Donor',
        email: 'demo.donor@example.com',
        phone: '9000000001',
        password,
        confirmPassword: password,
        role: 'donor',
        city: 'Dhule',
        state: 'Maharashtra',
      },
    });
    const donor2Auth = await apiJson(donor2Ctx.request, 'POST', '/auth/register', {
      data: {
        name: 'Demo Donor Two',
        email: 'demo.donor2@example.com',
        phone: '9000000005',
        password,
        confirmPassword: password,
        role: 'donor',
        city: 'Dhule',
        state: 'Maharashtra',
      },
    });
    const pharmReg = await apiJson(pharmCtx.request, 'POST', '/auth/register', {
      data: {
        name: 'Demo Pharmacist',
        email: 'demo.pharmacist@example.com',
        phone: '9000000002',
        password,
        confirmPassword: password,
        role: 'pharmacist',
        city: 'Dhule',
        state: 'Maharashtra',
        licenseNumber: 'MH-PH-DEMO01',
        pharmacyName: 'Demo Pharmacy',
        registrationState: 'Maharashtra',
      },
    });
    await apiJson(adminCtx.request, 'PATCH', `/admin/users/${pharmReg.user._id}/review`, {
      token: adminAuth.token,
      data: { decision: 'approved', note: 'Approved demo pharmacist license for screenshot run' },
    });
    const pharmAuth = await apiJson(pharmCtx.request, 'POST', '/auth/login', {
      data: { email: 'demo.pharmacist@example.com', password },
    });

    const ngo1Auth = await apiJson(ngo1Ctx.request, 'POST', '/auth/register', {
      data: {
        name: 'Demo Clinic Coordinator',
        email: 'demo.clinic@example.com',
        phone: '9000000003',
        password,
        confirmPassword: password,
        role: 'ngo',
        city: 'Dhule',
        state: 'Maharashtra',
        organizationName: 'Demo Care Clinic',
        designation: 'Medical Coordinator',
      },
    });
    const org1Res = await apiJson(ngo1Ctx.request, 'POST', '/organizations', {
      token: ngo1Auth.token,
      data: {
        name: 'Demo Care Clinic',
        type: 'charitable_clinic',
        registrationNumber: 'NGO-DEMO-DH-01',
        contactPerson: 'Demo Coordinator',
        email: 'clinic.contact@example.com',
        phone: '9000000003',
        address: '12 Station Road, Deopur',
        city: 'Dhule',
        district: 'Dhule',
        state: 'Maharashtra',
        pincode: '424002',
        description: 'Community free outpatient dispensary serving rural Dhule.',
        servicesOffered: ['general_medicine', 'chronic_care'],
        location: { lat: 20.9042, lng: 74.7749 },
      },
    });
    const org1Id = org1Res.organization?._id || org1Res._id;
    const labelPng = await createLabelPng('PARACETAMOL 500 MG', 'BATCH DEMO2026A · EXP 10/2028');
    const amoxPng = await createLabelPng('AMOXICILLIN 500 MG', 'BATCH AMX9901 · EXP 11/2028', '#0284C7');
    const docPng = await createLabelPng('DEMO CLINIC CERTIFICATE', 'REG NGO-DEMO-DH-01', '#334155');
    for (const docType of ['registration_certificate', 'id_proof', 'clinic_license']) {
      await apiJson(ngo1Ctx.request, 'POST', '/organizations/me/documents', {
        token: ngo1Auth.token,
        multipart: {
          type: docType,
          file: { name: `${docType}.png`, mimeType: 'image/png', buffer: docPng },
        },
      });
    }
    await apiJson(ngo1Ctx.request, 'POST', '/organizations/me/submit', { token: ngo1Auth.token });
    await apiJson(adminCtx.request, 'PATCH', `/admin/organizations/${org1Id}/review`, {
      token: adminAuth.token,
      data: { decision: 'verified', note: 'Verified demo charitable clinic' },
    });
    const ngo1Verified = await apiJson(ngo1Ctx.request, 'POST', '/auth/login', {
      data: { email: 'demo.clinic@example.com', password },
    });
    ngo1Auth.token = ngo1Verified.token;

    const ngo2Auth = await apiJson(ngo2Ctx.request, 'POST', '/auth/register', {
      data: {
        name: 'Sahyog Lead',
        email: 'demo.sahyog@example.com',
        phone: '9000000004',
        password,
        confirmPassword: password,
        role: 'ngo',
        city: 'Nashik',
        state: 'Maharashtra',
        organizationName: 'Sahyog Health Trust',
        designation: 'Program Lead',
      },
    });
    const org2Res = await apiJson(ngo2Ctx.request, 'POST', '/organizations', {
      token: ngo2Auth.token,
      data: {
        name: 'Sahyog Health Trust',
        type: 'ngo',
        registrationNumber: 'NGO-DEMO-NSK-02',
        contactPerson: 'Sahyog Coordinator',
        email: 'sahyog.contact@example.com',
        phone: '9000000004',
        address: '45 College Road',
        city: 'Nashik',
        district: 'Nashik',
        state: 'Maharashtra',
        pincode: '422005',
        description: 'Charitable medical relief center in Nashik.',
        servicesOffered: ['general_medicine', 'chronic_care'],
        location: { lat: 19.9975, lng: 73.7898 },
      },
    });
    const org2Id = org2Res.organization?._id || org2Res._id;
    for (const docType of ['registration_certificate', 'id_proof', 'clinic_license']) {
      await apiJson(ngo2Ctx.request, 'POST', '/organizations/me/documents', {
        token: ngo2Auth.token,
        multipart: {
          type: docType,
          file: { name: `${docType}-2.png`, mimeType: 'image/png', buffer: docPng },
        },
      });
    }
    await apiJson(ngo2Ctx.request, 'POST', '/organizations/me/submit', { token: ngo2Auth.token });
    await apiJson(adminCtx.request, 'PATCH', `/admin/organizations/${org2Id}/review`, {
      token: adminAuth.token,
      data: { decision: 'verified', note: 'Verified second demo NGO' },
    });
    const ngo2Verified = await apiJson(ngo2Ctx.request, 'POST', '/auth/login', {
      data: { email: 'demo.sahyog@example.com', password },
    });
    ngo2Auth.token = ngo2Verified.token;

    // Requirements from Demo Care Clinic
    await apiJson(ngo1Ctx.request, 'POST', '/requirements', {
      token: ngo1Auth.token,
      data: {
        medicineName: 'Paracetamol 500mg',
        genericName: 'Paracetamol',
        quantityNeeded: 20,
        unit: 'strip',
        urgency: 'soon',
        description: 'Outpatient fever relief stock',
      },
    });
    await apiJson(ngo1Ctx.request, 'POST', '/requirements', {
      token: ngo1Auth.token,
      data: {
        medicineName: 'Metformin 500mg',
        genericName: 'Metformin',
        quantityNeeded: 15,
        unit: 'strip',
        urgency: 'urgent',
        description: 'Chronic diabetes clinic supply',
      },
    });

    const expLong = new Date(Date.now() + 620 * 86400000).toISOString().slice(0, 7);
    const expShort = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 7);
    const expExpiringApproved = new Date(Date.now() + 120 * 86400000).toISOString().slice(0, 7);

    // 2. Donation #1 -> Complete full workflow through Handover + Inventory + Rating + Custody
    const don1 = await apiJson(donorCtx.request, 'POST', '/donations', {
      token: donorAuth.token,
      data: {
        items: [
          {
            name: 'Paracetamol 500mg',
            genericName: 'Paracetamol',
            batchNumber: 'DEMO2026A',
            expiryDate: expLong,
            quantity: 5,
            unit: 'strip',
            medicineType: 'tablet',
            packagingCondition: 'sealed',
            storageCondition: 'room_temperature',
            manufacturer: 'Generic Demo Labs',
            category: 'analgesic_antipyretic',
            categorySource: 'suggested',
          },
          {
            name: 'Amoxicillin 500mg',
            genericName: 'Amoxicillin',
            batchNumber: 'AMX9901',
            expiryDate: expLong,
            quantity: 4,
            unit: 'strip',
            medicineType: 'capsule',
            packagingCondition: 'sealed',
            storageCondition: 'room_temperature',
            category: 'antibiotic',
            categorySource: 'suggested',
          },
        ],
        pickupAddress: { line1: '24 Civil Lines', city: 'Dhule', state: 'Maharashtra', pincode: '424001' },
        location: { lat: 20.902, lng: 74.778 },
        contactPhone: '9000000001',
        preferredTimeSlot: 'evening',
      },
    });
    for (const [idx, med] of don1.items.entries()) {
      await apiJson(donorCtx.request, 'POST', `/donations/${don1._id}/items/${med._id}/photos`, {
        token: donorAuth.token,
        multipart: {
          photo: { name: `pack-${idx}.png`, mimeType: 'image/png', buffer: idx === 0 ? labelPng : amoxPng },
        },
      });
    }
    const don1Sub = await apiJson(donorCtx.request, 'POST', `/donations/${don1._id}/submit`, {
      token: donorAuth.token,
      data: {
        declarations: { sealedAndUnused: true, storedProperly: true, notControlled: true, genuineInfo: true },
      },
    });

    await apiJson(pharmCtx.request, 'POST', `/verification/donations/${don1._id}/claim`, { token: pharmAuth.token });
    for (const med of don1.items) {
      await apiJson(pharmCtx.request, 'POST', `/verification/items/${med._id}/decision`, {
        token: pharmAuth.token,
        data: {
          decision: 'approved',
          checklist: {
            packagingIntact: true,
            batchReadable: true,
            expiryValid: true,
            storageReliable: true,
            authenticityEstablished: true,
            policyEligible: true,
          },
        },
      });
    }
    const verifiedMedCode = don1Sub.items[0].medicineId;

    // Claim & transfer Amoxicillin item end-to-end; leave Paracetamol approved for Find Medicines / Offer!
    const claim1 = await apiJson(ngo1Ctx.request, 'POST', '/claims', {
      token: ngo1Auth.token,
      data: { donationId: don1._id, medicineIds: [don1.items[1]._id], message: 'Clinic outpatient need' },
    });
    const claim1Id = claim1.claim?._id || claim1._id;
    const accepted1 = await apiJson(donorCtx.request, 'POST', `/claims/${claim1Id}/accept`, {
      token: donorAuth.token,
      data: {},
    });
    let transfer1Id = accepted1.transfer?._id || accepted1.transferId;
    if (!transfer1Id) {
      const trList = await apiJson(donorCtx.request, 'GET', '/transfers/my', { token: donorAuth.token });
      transfer1Id = trList.transfers?.[0]?._id;
    }

    const pass1 = await apiJson(donorCtx.request, 'POST', `/transfers/${transfer1Id}/handover-token`, {
      token: donorAuth.token,
    });
    await apiJson(ngo1Ctx.request, 'POST', '/transfers/handover/lookup', {
      token: ngo1Auth.token,
      data: { token: pass1.token },
    });
    await apiJson(ngo1Ctx.request, 'POST', `/transfers/${transfer1Id}/receive`, {
      token: ngo1Auth.token,
      data: {
        token: pass1.token,
        items: [
          {
            medicineId: don1.items[1]._id,
            decision: 'received',
            receivedQuantity: 4,
            checklist: {
              packagingIntact: true,
              batchMatches: true,
              expiryMatches: true,
              quantityMatches: true,
            },
          },
        ],
      },
    });
    // Dispense 1 strip in NGO inventory
    const lotsRes = await apiJson(ngo1Ctx.request, 'GET', '/inventory/lots', { token: ngo1Auth.token });
    if (lotsRes.lots?.[0]?._id) {
      await apiJson(ngo1Ctx.request, 'POST', `/inventory/lots/${lotsRes.lots[0]._id}/dispense`, {
        token: ngo1Auth.token,
        data: { quantity: 1, purpose: 'outpatient', ageBand: 'adult', practitionerConfirmed: true },
      });
    }
    // Rate handover
    await apiJson(donorCtx.request, 'POST', '/ratings', {
      token: donorAuth.token,
      data: {
        transferId: transfer1Id,
        stars: 5,
        tags: ['on_time', 'well_organized'],
        comment: 'Smooth clinic pickup handover.',
      },
    });

    // 3. Donation #2: Active handover transfer2 (with pickup slots + live QR!)
    const don2 = await apiJson(donorCtx.request, 'POST', '/donations', {
      token: donorAuth.token,
      data: {
        items: [
          {
            name: 'Metformin 500mg',
            genericName: 'Metformin',
            batchNumber: 'MET2026B',
            expiryDate: expExpiringApproved,
            quantity: 3,
            unit: 'strip',
            medicineType: 'tablet',
            packagingCondition: 'sealed',
            storageCondition: 'room_temperature',
            category: 'antidiabetic',
            categorySource: 'suggested',
          },
          {
            name: 'Cetirizine 10mg',
            genericName: 'Cetirizine',
            batchNumber: 'CTZSHORT',
            expiryDate: expShort,
            quantity: 2,
            unit: 'strip',
            medicineType: 'tablet',
            packagingCondition: 'sealed',
            storageCondition: 'room_temperature',
          },
        ],
        pickupAddress: { line1: '24 Civil Lines', city: 'Dhule', state: 'Maharashtra', pincode: '424001' },
        location: { lat: 20.902, lng: 74.778 },
        contactPhone: '9000000001',
      },
    });
    await apiJson(donorCtx.request, 'POST', `/donations/${don2._id}/items/${don2.items[0]._id}/photos`, {
      token: donorAuth.token,
      multipart: { photo: { name: 'met.png', mimeType: 'image/png', buffer: labelPng } },
    });
    await apiJson(donorCtx.request, 'POST', `/donations/${don2._id}/items/${don2.items[1]._id}/photos`, {
      token: donorAuth.token,
      multipart: { photo: { name: 'ctz.png', mimeType: 'image/png', buffer: labelPng } },
    });
    await apiJson(donorCtx.request, 'POST', `/donations/${don2._id}/submit`, {
      token: donorAuth.token,
      data: { declarations: { sealedAndUnused: true, storedProperly: true, notControlled: true, genuineInfo: true } },
    });
    await apiJson(pharmCtx.request, 'POST', `/verification/donations/${don2._id}/claim`, { token: pharmAuth.token });
    await apiJson(pharmCtx.request, 'POST', `/verification/items/${don2.items[0]._id}/decision`, {
      token: pharmAuth.token,
      data: {
        decision: 'approved',
        checklist: {
          packagingIntact: true,
          batchReadable: true,
          expiryValid: true,
          storageReliable: true,
          authenticityEstablished: true,
          policyEligible: true,
        },
      },
    });
    const claim2 = await apiJson(ngo1Ctx.request, 'POST', '/claims', {
      token: ngo1Auth.token,
      data: { donationId: don2._id, medicineIds: [don2.items[0]._id], message: 'Clinic scheduled pickup' },
    });
    const claim2Id = claim2.claim?._id || claim2._id;
    const accepted2 = await apiJson(donorCtx.request, 'POST', `/claims/${claim2Id}/accept`, {
      token: donorAuth.token,
      data: {},
    });
    let transfer2Id = accepted2.transfer?._id || accepted2.transferId;
    if (!transfer2Id) {
      const trList2 = await apiJson(donorCtx.request, 'GET', '/transfers/my', { token: donorAuth.token });
      transfer2Id = trList2.transfers?.find((t) => String(t._id) !== String(transfer1Id))?._id || trList2.transfers?.[0]?._id;
    }
    const slotStart = new Date(Date.now() + 26 * 3600000);
    const slotEnd = new Date(slotStart.getTime() + 3600000);
    const proposed = await apiJson(donorCtx.request, 'POST', `/pickups/${transfer2Id}/propose`, {
      token: donorAuth.token,
      data: { slots: [{ startAt: slotStart.toISOString(), endAt: slotEnd.toISOString() }], note: 'Afternoon handover' },
    });
    const slotId = proposed?.proposals?.[0]?._id;
    if (slotId) {
      await apiJson(ngo1Ctx.request, 'POST', `/pickups/${transfer2Id}/confirm`, {
        token: ngo1Auth.token,
        data: { slotId },
      });
    }
    await apiJson(donorCtx.request, 'POST', `/transfers/${transfer2Id}/handover-token`, {
      token: donorAuth.token,
    });

    // 4. Donation #3 kept pending verification for Pharmacist Queue & Verification Detail + Assist screenshots
    const donQueue = await apiJson(donorCtx.request, 'POST', '/donations', {
      token: donorAuth.token,
      data: {
        items: [
          {
            name: 'Atorvastatin 10mg',
            genericName: 'Atorvastatin',
            batchNumber: 'ATV2026Z',
            expiryDate: expLong,
            quantity: 3,
            unit: 'strip',
            medicineType: 'tablet',
            packagingCondition: 'sealed',
            storageCondition: 'room_temperature',
            category: 'other',
            categorySource: 'manual',
          },
        ],
        pickupAddress: { line1: '24 Civil Lines', city: 'Dhule', state: 'Maharashtra', pincode: '424001' },
        location: { lat: 20.902, lng: 74.778 },
        contactPhone: '9000000001',
      },
    });
    await apiJson(donorCtx.request, 'POST', `/donations/${donQueue._id}/items/${donQueue.items[0]._id}/photos`, {
      token: donorAuth.token,
      multipart: { photo: { name: 'atv.png', mimeType: 'image/png', buffer: labelPng } },
    });
    await apiJson(donorCtx.request, 'POST', `/donations/${donQueue._id}/submit`, {
      token: donorAuth.token,
      data: { declarations: { sealedAndUnused: true, storedProperly: true, notControlled: true, genuineInfo: true } },
    });
    await apiJson(pharmCtx.request, 'POST', `/verification/donations/${donQueue._id}/claim`, { token: pharmAuth.token });

    // 5. Donor2 submits duplicate-photo donation -> triggers Risk Monitor + Similar Photos section
    const dupPng = await createLabelPng('IBUPROFEN 400 MG', 'BATCH DUP2026 · EXP 12/2028', '#B45309');
    const createDupDon = async (ctx, tok, batch) => {
      const d = await apiJson(ctx.request, 'POST', '/donations', {
        token: tok,
        data: {
          items: [
            {
              name: 'Ibuprofen 400mg',
              genericName: 'Ibuprofen',
              batchNumber: batch,
              expiryDate: expLong,
              quantity: 2,
              unit: 'strip',
              medicineType: 'tablet',
              packagingCondition: 'sealed',
              storageCondition: 'room_temperature',
            },
          ],
          pickupAddress: { line1: '18 Ring Road', city: 'Dhule', state: 'Maharashtra', pincode: '424001' },
          location: { lat: 20.905, lng: 74.779 },
          contactPhone: '9000000005',
        },
      });
      await apiJson(ctx.request, 'POST', `/donations/${d._id}/items/${d.items[0]._id}/photos`, {
        token: tok,
        multipart: { photo: { name: 'dup.png', mimeType: 'image/png', buffer: dupPng } },
      });
      await apiJson(ctx.request, 'POST', `/donations/${d._id}/submit`, {
        token: tok,
        data: { declarations: { sealedAndUnused: true, storedProperly: true, notControlled: true, genuineInfo: true } },
      });
      return d;
    };
    await createDupDon(donorCtx, donorAuth.token, 'DUPB1');
    const donRiskFlagged = await createDupDon(donor2Ctx, donor2Auth.token, 'DUPB2');
    await apiJson(adminCtx.request, 'POST', `/admin/risk/donations/${donRiskFlagged._id}/recompute`, {
      token: adminAuth.token,
    });

    // 6. Seed 1 curated disposal point + alias + run hourly maintenance for alerts/stats
    await apiJson(adminCtx.request, 'POST', '/admin/disposal-points', {
      token: adminAuth.token,
      data: {
        name: 'Dhule Municipal Medicine Take-Back Center',
        type: 'municipal',
        address: 'Municipal Health Building, Agra Road',
        city: 'Dhule',
        district: 'Dhule',
        state: 'Maharashtra',
        pincode: '424001',
        location: { lat: 20.9012, lng: 74.7772 },
        openingHours: 'Mon-Sat 10:00 AM - 5:00 PM',
        notes: 'Accepts expired domestic tablets, syrups, and unused strips for biomedical incineration.',
        contact: '02562-200000',
        status: 'active',
        verificationNotes: 'Demo municipal entry verified for report screenshots',
      },
    });
    await apiJson(adminCtx.request, 'POST', '/admin/name-aliases', {
      token: adminAuth.token,
      data: {
        aliasKey: 'democip',
        canonicalKey: 'ciprofloxacin',
        genericKey: 'ciprofloxacin',
        displayName: 'Ciprofloxacin',
        note: 'Demo curated brand alias entry',
      },
    });
    await adminCtx.request.post(`${API_URL}/internal/jobs/hourly`, {
      headers: { 'x-cron-secret': process.env.CRON_SECRET },
      data: {},
    });

    // ══════════════════════════════════════════════════════════════════
    // BROWSER CAPTURES (Desktop 1440x900 & Mobile 390x844)
    // ══════════════════════════════════════════════════════════════════
    const deskCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const pDesk = await deskCtx.newPage();

    // Public pages
    await capture(pDesk, records, { file: '01-public-home.png', route: '/', role: 'public', viewportLabel: '1440x900', desc: 'Landing hero and core value proposition' });
    await capture(pDesk, records, { file: '02-public-about.png', route: '/about', role: 'public', viewportLabel: '1440x900', desc: 'About MediBridge, pharmacist gate and compliance overview' });
    await capture(pDesk, records, { file: '03-public-verify.png', route: `/verify/${verifiedMedCode}`, role: 'public', viewportLabel: '1440x900', desc: 'Public QR passport verification & hash-chained custody timeline' });
    await capture(pDesk, records, { file: '04-public-disposal.png', route: '/disposal', role: 'public', viewportLabel: '1440x900', desc: 'Public safe medicine disposal map and curated take-back centers' });
    await capture(pDesk, records, { file: '05-public-impact.png', route: '/impact', role: 'public', viewportLabel: '1440x900', desc: 'Public transparency dashboard with verified totals & methodology' });
    await capture(pDesk, records, { file: '06-auth-login.png', route: '/login', role: 'auth', viewportLabel: '1440x900', desc: 'User sign-in page with Remember-Me control & language switcher' });
    await capture(pDesk, records, { file: '07-auth-register.png', route: '/register', role: 'auth', viewportLabel: '1440x900', desc: 'Multi-role registration form (Donor / NGO / Pharmacist)' });

    // Hindi and Marathi variants (Home + Disposal)
    await pDesk.goto(`${BASE_URL}/`);
    await waitForPageReady(pDesk);
    await capture(pDesk, records, {
      file: '08-public-home-hindi.png',
      route: null,
      role: 'public (hi)',
      viewportLabel: '1440x900',
      desc: 'Public landing page rendered in Hindi localization',
      action: async () => {
        const sel = pDesk.locator('select[aria-label*="language" i], select').first();
        if (await sel.count()) await sel.selectOption('hi');
      },
    });
    await capture(pDesk, records, {
      file: '09-public-disposal-marathi.png',
      route: '/disposal',
      role: 'public (mr)',
      viewportLabel: '1440x900',
      desc: 'Public safe disposal page rendered in Marathi localization',
      action: async () => {
        const sel = pDesk.locator('select[aria-label*="language" i], select').first();
        if (await sel.count()) await sel.selectOption('mr');
      },
    });
    // Restore English locale cleanly
    await pDesk.evaluate(() => {
      try {
        localStorage.setItem('mb_lang', 'en');
      } catch {}
    });
    const selRestore = pDesk.locator('select').first();
    if (await selRestore.count()) await selRestore.selectOption('en').catch(() => {});

    // Donor views
    await signInUi(pDesk, 'demo.donor@example.com', password, /\/donor/);
    await capture(pDesk, records, { file: '10-donor-dashboard.png', route: '/donor/dashboard', role: 'donor', viewportLabel: '1440x900', desc: 'Donor dashboard overview, summary KPIs & expiring suggestions' });
    await capture(pDesk, records, {
      file: '11-donor-donate-step1.png',
      route: '/donor/donate',
      role: 'donor',
      viewportLabel: '1440x900',
      desc: 'Donate Wizard Step 1 with medicine form, category chip & OCR scan trigger',
      action: async () => {
        const nameInput = pDesk.locator('input[name*="name" i], input[placeholder*="Paracetamol" i]').first();
        if (await nameInput.count()) {
          await nameInput.fill('Dolo 650');
          await pDesk.waitForTimeout(450);
        }
      },
    });
    await capture(pDesk, records, {
      file: '12-donor-ocr-scan-panel.png',
      route: null,
      role: 'donor',
      viewportLabel: '1440x900',
      desc: 'On-device OCR label scanner panel with English/Hindi/Marathi language selector',
      action: async () => {
        const scanBtn = pDesk.getByRole('button', { name: /Scan from photo|Scan Medicine|Scan strip/i }).first();
        if (await scanBtn.count()) await scanBtn.click();
      },
    });
    await capture(pDesk, records, { file: '13-donor-donations.png', route: '/donor/donations', role: 'donor', viewportLabel: '1440x900', desc: 'Donor donations directory with status & screening filters' });
    await capture(pDesk, records, { file: '14-donor-donation-detail.png', route: `/donor/donations/${don2._id}`, role: 'donor', viewportLabel: '1440x900', desc: 'Donation detail showing approved item alongside screening reason SHELF_LIFE_TOO_SHORT' });
    await capture(pDesk, records, { file: '15-donor-nearby.png', route: '/donor/nearby', role: 'donor', viewportLabel: '1440x900', desc: 'Donor Nearby verified NGOs map + fair ranking & response badges' });
    await capture(pDesk, records, { file: '16-donor-matches.png', route: '/donor/matches', role: 'donor', viewportLabel: '1440x900', desc: 'Donor matches and claim proposals workspace' });
    await capture(pDesk, records, { file: '17-donor-expiry.png', route: '/donor/expiry', role: 'donor', viewportLabel: '1440x900', desc: 'Donor expiry tracker with urgency priority chips' });
    await capture(pDesk, records, { file: '18-donor-handovers.png', route: '/donor/handovers', role: 'donor', viewportLabel: '1440x900', desc: 'Donor scheduled & completed handovers list' });
    await capture(pDesk, records, {
      file: '19-donor-handover-qr.png',
      route: `/donor/handovers/${transfer2Id}`,
      role: 'donor',
      viewportLabel: '1440x900',
      desc: 'Live single-use handover QR pass, pickup slot & verification timeline',
      action: async () => {
        const genBtn = pDesk.getByRole('button', { name: /Generate.*QR/i }).first();
        if (await genBtn.count()) {
          await genBtn.click();
          await pDesk.waitForTimeout(500);
        }
      },
    });
    await capture(pDesk, records, { file: '20-donor-completed-rating.png', route: `/donor/handovers/${transfer1Id}`, role: 'donor', viewportLabel: '1440x900', desc: 'Completed transfer details with receipt download and rating status' });
    await capture(pDesk, records, {
      file: '21-donor-help-assistant.png',
      route: '/donor/dashboard',
      role: 'donor',
      viewportLabel: '1440x900',
      desc: 'Deterministic rule-based Help Assistant showing own stored SHELF_LIFE_TOO_SHORT reason',
      action: async () => {
        await pDesk.getByTestId('dashboard-help-btn').click();
        await pDesk.getByTestId('help-question-input').fill('Why was my donation rejected?');
        await pDesk.getByTestId('help-send-btn').click();
        await pDesk.getByTestId('help-answer-0').waitFor({ timeout: 10000 });
      },
    });

    // Pharmacist views
    await signInUi(pDesk, 'demo.pharmacist@example.com', password, /\/pharmacist/);
    await capture(pDesk, records, { file: '22-pharmacist-dashboard.png', route: '/pharmacist/dashboard', role: 'pharmacist', viewportLabel: '1440x900', desc: 'Pharmacist verification dashboard KPIs and queue alerts' });
    await capture(pDesk, records, { file: '23-pharmacist-queue.png', route: '/pharmacist/verification', role: 'pharmacist', viewportLabel: '1440x900', desc: 'Pharmacist pending & claimed verification queue' });
    await capture(pDesk, records, {
      file: '24-pharmacist-verify-detail.png',
      route: `/pharmacist/verification/${donQueue._id}`,
      role: 'pharmacist',
      viewportLabel: '1440x900',
      desc: 'Pharmacist verification workbench with 6-point checklist and Assist Panel',
      action: async () => {
        const panel = pDesk.getByTestId('pharmacist-assist-panel');
        if (await panel.count()) await panel.scrollIntoViewIfNeeded();
      },
    });
    await capture(pDesk, records, { file: '25-pharmacist-history.png', route: '/pharmacist/history', role: 'pharmacist', viewportLabel: '1440x900', desc: 'Pharmacist verification audit history' });

    // NGO views
    await signInUi(pDesk, 'demo.clinic@example.com', password, /\/ngo/);
    await capture(pDesk, records, { file: '26-ngo-dashboard.png', route: '/ngo/dashboard', role: 'ngo', viewportLabel: '1440x900', desc: 'Verified NGO dashboard with response stats, handovers & inventory cards' });
    await capture(pDesk, records, { file: '27-ngo-find-medicines.png', route: '/ngo/find', role: 'ngo', viewportLabel: '1440x900', desc: 'NGO geo-search Find Medicines with map, category filter & expiring filter' });
    await capture(pDesk, records, { file: '28-ngo-requirements.png', route: '/ngo/requirements', role: 'ngo', viewportLabel: '1440x900', desc: 'NGO published medicine requirements manager' });
    await capture(pDesk, records, { file: '29-ngo-forecast.png', route: '/ngo/forecast', role: 'ngo', viewportLabel: '1440x900', desc: 'NGO demand forecast & seasonal outlook panel (minimum data guard shown honestly)' });
    await capture(pDesk, records, { file: '30-ngo-handover-scan.png', route: '/ngo/handover/scan', role: 'ngo', viewportLabel: '1440x900', desc: 'NGO QR handover scanner and manual pass code intake' });
    await capture(pDesk, records, { file: '31-ngo-inventory.png', route: '/ngo/inventory', role: 'ngo', viewportLabel: '1440x900', desc: 'NGO verified FEFO inventory lots after handover receipt & dispensing' });

    // Admin views
    await signInUi(pDesk, adminEmail, password, /\/admin/);
    await capture(pDesk, records, { file: '32-admin-dashboard.png', route: '/admin/dashboard', role: 'admin', viewportLabel: '1440x900', desc: 'Admin command overview with verification, matching & transfer summaries' });
    await capture(pDesk, records, { file: '33-admin-analytics.png', route: '/admin/analytics', role: 'admin', viewportLabel: '1440x900', desc: 'Admin platform analytics charts, categories & help stats' });
    await capture(pDesk, records, { file: '34-admin-risk-list.png', route: '/admin/risk', role: 'admin', viewportLabel: '1440x900', desc: 'Admin Risk Monitor queue with rule-based signal breakdowns' });
    await capture(pDesk, records, {
      file: '35-admin-risk-similar-photos.png',
      route: `/admin/risk/${donRiskFlagged._id}`,
      role: 'admin',
      viewportLabel: '1440x900',
      desc: 'Admin risk detail with Part 11 side-by-side similar photos & compare slider',
      action: async () => {
        const sim = pDesk.getByTestId('similar-photos-section');
        await sim.waitFor({ timeout: 12000 });
        await sim.scrollIntoViewIfNeeded();
      },
    });
    await capture(pDesk, records, { file: '36-admin-anomalies.png', route: '/admin/anomalies', role: 'admin', viewportLabel: '1440x900', desc: 'Admin statistical Anomaly Alerts desk & 14-day baseline indicator' });
    await capture(pDesk, records, { file: '37-admin-organizations.png', route: '/admin/organizations', role: 'admin', viewportLabel: '1440x900', desc: 'Admin organization onboarding & verification directory' });
    await capture(pDesk, records, { file: '38-admin-disposal-points.png', route: '/admin/disposal-points', role: 'admin', viewportLabel: '1440x900', desc: 'Admin curated take-back disposal points manager' });
    await capture(pDesk, records, { file: '39-admin-names.png', route: '/admin/names', role: 'admin', viewportLabel: '1440x900', desc: 'Admin normalized medicine aliases and unmapped terms manager' });
    await capture(pDesk, records, { file: '40-admin-expiry.png', route: '/admin/expiry', role: 'admin', viewportLabel: '1440x900', desc: 'Admin expiry monitor, job history & unmatched expiring worklist' });
    await capture(pDesk, records, { file: '41-admin-audit.png', route: '/admin/audit', role: 'admin', viewportLabel: '1440x900', desc: 'Admin immutable platform AuditLog table with CSV export' });
    await capture(pDesk, records, { file: '42-admin-reports.png', route: '/admin/reports', role: 'admin', viewportLabel: '1440x900', desc: 'Admin CSV/PDF compliance report generator' });

    // Mobile 390x844 views
    const mobCtx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    const pMob = await mobCtx.newPage();
    await capture(pMob, records, { file: '43-mobile-public-home.png', route: '/', role: 'public', viewportLabel: '390x844', desc: 'Mobile responsive landing view (390x844)' });
    await signInUi(pMob, 'demo.donor@example.com', password, /\/donor/);
    await capture(pMob, records, { file: '44-mobile-donor-dashboard.png', route: '/donor/dashboard', role: 'donor', viewportLabel: '390x844', desc: 'Mobile donor dashboard & bottom/drawer navigation' });
    await capture(pMob, records, {
      file: '45-mobile-donor-help.png',
      route: '/donor/dashboard',
      role: 'donor',
      viewportLabel: '390x844',
      desc: 'Mobile Help Assistant drawer rendered cleanly above bottom layout',
      action: async () => {
        await pMob.getByTestId('dashboard-help-btn').click();
        await pMob.getByTestId('help-assistant-dialog').waitFor({ timeout: 8000 });
      },
    });
    await signInUi(pMob, adminEmail, password, /\/admin/);
    await capture(pMob, records, { file: '46-mobile-admin-risk.png', route: `/admin/risk/${donRiskFlagged._id}`, role: 'admin', viewportLabel: '390x844', desc: 'Mobile admin risk detail & responsive tables' });

    await deskCtx.close();
    await mobCtx.close();
  } finally {
    await browser.close().catch(() => {});
    try { previewProc.kill('SIGTERM'); } catch {}
    try { apiServer.closeAllConnections?.(); } catch {}
    await Promise.race([
      new Promise((r) => apiServer.close(r)),
      new Promise((r) => setTimeout(r, 1500)),
    ]);
    await mongoose.disconnect().catch(() => {});
    await replSet.stop().catch(() => {});
    try { fs.rmSync(distE2eDir, { recursive: true, force: true }); } catch {}
  }

  // Write SCREENSHOT_LIST.md
  const lines = [
    '# MediBridge Screenshot Capture Inventory (`report/screenshots/SCREENSHOT_LIST.md`)',
    '',
    '> **Demo Dataset Disclaimer:** All screenshots were captured automatically against an isolated local in-memory test database (`medibridge_report_demo`) using synthetic demo accounts (`Demo Donor`, `Demo Pharmacist`, `Demo Care Clinic`, `Demo Admin`), synthetic label images generated by `sharp`, masked test numbers (`900000000x`), and city `"Dhule"`. Zero production records or real user PII were accessed.',
    '',
    '| File | Route | Role | Viewport | Dimensions | Status | Description |',
    '| :--- | :--- | :--- | :--- | :--- | :--- | :--- |',
    ...records.map(
      (r) => `| \`${r.file}\` | \`${r.route}\` | ${r.role} | ${r.viewport} | ${r.dims} | ${r.status} | ${r.desc} |`
    ),
    '',
    `Total captured: ${records.filter((r) => r.status === 'OK').length} OK, ${records.filter((r) => r.status !== 'OK').length} BLOCKED (out of ${records.length}).`,
    '',
  ];
  fs.writeFileSync(LIST_MD_PATH, lines.join('\n'), 'utf8');
  console.log(`Saved inventory -> ${LIST_MD_PATH}`);
  process.exit(0);
}

main().catch((err) => {
  console.error('take-screenshots failed:', err);
  process.exit(1);
});

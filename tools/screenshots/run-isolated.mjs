import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import {
  BACKEND_DIR,
  FRONTEND_DIR,
  assertSafeTestDbUri,
  chromium,
} from './common.mjs';
import { DEMO_PASSWORD, seedDemoFlows } from './seed.mjs';
import { captureScreenshots } from './capture.mjs';

const BACKEND_PORT = '5078';
const FRONTEND_PORT = '4198';
const API_URL = `http://127.0.0.1:${BACKEND_PORT}/api`;
const BASE_URL = `http://127.0.0.1:${FRONTEND_PORT}`;

// Bypass sandbox proxy for local loopback capture
delete process.env.http_proxy;
delete process.env.https_proxy;
delete process.env.HTTP_PROXY;
delete process.env.HTTPS_PROXY;
process.env.NO_PROXY = '127.0.0.1,localhost';
process.env.no_proxy = '127.0.0.1,localhost';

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
    replSet: { count: 1, storageEngine: 'wiredTiger', dbName: 'medibridge_screenshots_test' },
  });
  const mongoUri = replSet.getUri('medibridge_screenshots_test');
  const dbName = assertSafeTestDbUri(mongoUri);
  console.log(`[run-isolated] Booted isolated test replSet DB="${dbName}"`);

  process.env.NODE_ENV = 'test';
  process.env.PORT = BACKEND_PORT;
  process.env.MONGODB_URI = mongoUri;
  process.env.JWT_SECRET = 'screenshots_test_jwt_secret_not_prod_987654';
  process.env.JWT_EXPIRES_IN = '1d';
  process.env.CRON_SECRET = 'screenshots_test_cron_secret_not_prod';
  process.env.QR_SIGNING_SECRET = 'screenshots_test_qr_secret_not_prod_1234';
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
  await Promise.all([
    Organization.syncIndexes().catch(() => {}),
    Donation.syncIndexes().catch(() => {}),
    Medicine.syncIndexes().catch(() => {}),
  ]);

  const adminEmail = 'demo.admin@example.com';
  await User.create({
    name: 'Demo Admin',
    email: adminEmail,
    phone: '9000000000',
    passwordHash: await bcrypt.hash(DEMO_PASSWORD, 8),
    role: 'admin',
    city: 'Dhule',
    state: 'Maharashtra',
    accountStatus: 'active',
    approvalStatus: 'approved',
  });

  const { default: app } = await import(pathToFileURL(path.join(BACKEND_DIR, 'src/app.js')).href);
  const apiServer = app.listen(Number(BACKEND_PORT), '127.0.0.1');

  const distE2eDir = path.join(FRONTEND_DIR, 'dist-e2e');
  const viteBin = path.join(FRONTEND_DIR, 'node_modules/vite/bin/vite.js');
  console.log(`[run-isolated] Building frontend bundle for ${API_URL}...`);
  const buildRes = spawnSync(process.execPath, [viteBin, 'build', '--outDir', 'dist-e2e'], {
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
  if (buildRes.status !== 0) {
    throw new Error(`Vite build failed: ${buildRes.stderr || buildRes.stdout}`);
  }

  const previewProc = spawn(
    process.execPath,
    [viteBin, 'preview', '--outDir', 'dist-e2e', '--host', '127.0.0.1', '--port', FRONTEND_PORT, '--strictPort'],
    { cwd: FRONTEND_DIR, env: { ...process.env, VITE_API_URL: API_URL }, stdio: 'ignore' }
  );
  await new Promise((r) => setTimeout(r, 2500));

  const browser = await chromium.launch();
  try {
    const state = await seedDemoFlows({
      apiUrl: API_URL,
      cronSecret: process.env.CRON_SECRET,
      adminCreds: { email: adminEmail, password: DEMO_PASSWORD },
      browser,
    });
    console.log(`[run-isolated] Seeded real demo flows cleanly (verifiedMedCode=${state.verifiedMedCode}).`);

    const cap = await captureScreenshots({ baseUrl: BASE_URL, state, browser });
    console.log(
      `\n[run-isolated] COMPLETE: ${cap.okCount} OK, ${cap.blockedCount} BLOCKED, total size ${cap.totalMb} MB.`
    );
    if (cap.diagnostics.length) {
      console.log('\n[run-isolated] PAGE DIAGNOSTICS (console/page/5xx issues observed):');
      for (const d of cap.diagnostics) {
        console.log(JSON.stringify(d));
      }
    } else {
      console.log('[run-isolated] Zero console/page/5xx errors observed across all captured pages.');
    }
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
  process.exit(0);
}

main().catch((err) => {
  console.error('[run-isolated] Fatal error:', err);
  process.exit(1);
});

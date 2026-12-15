import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
import { spawn, spawnSync } from 'child_process';
import fs from 'fs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '../..');
const BACKEND_DIR = path.join(ROOT_DIR, 'backend');
const FRONTEND_DIR = path.join(ROOT_DIR, 'frontend');

const E2E_PORT = process.env.E2E_BACKEND_PORT || '5055';
const FRONTEND_PORT = process.env.E2E_FRONTEND_PORT || '4173';
const API_URL = `http://127.0.0.1:${E2E_PORT}/api`;

async function boot() {
  const { MongoMemoryReplSet } = await import(
    pathToFileURL(path.join(BACKEND_DIR, 'node_modules/mongodb-memory-server/index.js')).href
  );
  const bcrypt = (
    await import(pathToFileURL(path.join(BACKEND_DIR, 'node_modules/bcryptjs/index.js')).href)
  ).default;
  const mongoose = (
    await import(pathToFileURL(path.join(BACKEND_DIR, 'node_modules/mongoose/index.js')).href)
  ).default;

  const replSet = await MongoMemoryReplSet.create({
    instanceOpts: [{ launchTimeout: 60000 }],
    replSet: { count: 1, storageEngine: 'wiredTiger', dbName: 'medibridge_e2e_test' },
  });

  const mongoUri = replSet.getUri();
  if (!/e2e|test/i.test(mongoUri)) {
    throw new Error(`Refusing non-test E2E URI: ${mongoUri}`);
  }

  process.env.NODE_ENV = 'test';
  process.env.PORT = E2E_PORT;
  process.env.MONGODB_URI = mongoUri;
  process.env.JWT_SECRET = 'qa_e2e_dummy_jwt_secret_not_production_32ch';
  process.env.JWT_EXPIRES_IN = '1d';
  process.env.CRON_SECRET = 'qa_e2e_dummy_cron_secret_not_production';
  process.env.ALLOW_DEV_TIME_TRAVEL = 'true';
  process.env.QR_SIGNING_SECRET = 'qa_e2e_dummy_qr_secret_not_production';
  process.env.STORAGE_DRIVER = 'gridfs';
  if (!process.env.VAPID_PUBLIC_KEY || !process.env.VAPID_PRIVATE_KEY) {
    const webpushMod = await import(
      pathToFileURL(path.join(BACKEND_DIR, 'node_modules/web-push/src/index.js')).href
    );
    const webpush = webpushMod.default || webpushMod;
    const vapidKeys = webpush.generateVAPIDKeys();
    process.env.VAPID_PUBLIC_KEY = vapidKeys.publicKey;
    process.env.VAPID_PRIVATE_KEY = vapidKeys.privateKey;
    process.env.VAPID_SUBJECT = 'mailto:e2e@medibridge.local';
  }
  process.env.CLIENT_URL = `http://127.0.0.1:${FRONTEND_PORT}`;
  process.env.ADDITIONAL_CORS_ORIGINS = `http://localhost:${FRONTEND_PORT},http://127.0.0.1:${FRONTEND_PORT},http://localhost:5173`;

  const { default: connectDB } = await import('../../backend/src/config/db.js');
  await connectDB();

  const { default: User } = await import('../../backend/src/models/User.js');
  const { default: Organization } = await import('../../backend/src/models/Organization.js');
  const { default: Donation } = await import('../../backend/src/models/Donation.js');
  const { default: Medicine } = await import('../../backend/src/models/Medicine.js');
  const { default: Pickup } = await import('../../backend/src/models/Pickup.js');
  const { default: InventoryLot } = await import('../../backend/src/models/InventoryLot.js');
  const { default: InventoryMovement } = await import('../../backend/src/models/InventoryMovement.js');
  const { default: Rating } = await import('../../backend/src/models/Rating.js');
  const { default: AbuseReport } = await import('../../backend/src/models/AbuseReport.js');
  const { default: DisposalPoint } = await import('../../backend/src/models/DisposalPoint.js');
  const { default: DisposalRecord } = await import('../../backend/src/models/DisposalRecord.js');

  await Promise.all([
    Organization.syncIndexes().catch(() => {}),
    Donation.syncIndexes().catch(() => {}),
    Medicine.syncIndexes().catch(() => {}),
    Pickup.syncIndexes().catch(() => {}),
    InventoryLot.syncIndexes().catch(() => {}),
    InventoryMovement.syncIndexes().catch(() => {}),
    Rating.syncIndexes().catch(() => {}),
    AbuseReport.syncIndexes().catch(() => {}),
    DisposalPoint.syncIndexes().catch(() => {}),
    DisposalRecord.syncIndexes().catch(() => {}),
  ]);

  const adminEmail = (process.env.E2E_ADMIN_EMAIL || 'admin@medibridge.local').toLowerCase();
  const adminPassword = process.env.E2E_ADMIN_PASSWORD || 'Admin@12345';
  await User.deleteMany({ email: adminEmail });
  await User.create({
    name: 'E2E Administrator',
    email: adminEmail,
    phone: '9999999999',
    passwordHash: await bcrypt.hash(adminPassword, 10),
    role: 'admin',
    city: 'Mumbai',
    accountStatus: 'active',
    approvalStatus: 'approved',
  });

  const { default: app } = await import('../../backend/src/app.js');
  const server = app.listen(Number(E2E_PORT), '127.0.0.1', () => {
    console.log(`[QA-E2E] Backend running at http://127.0.0.1:${E2E_PORT} (MongoMemoryReplSet medibridge_e2e_test, gridfs)`);
  });

  // Build isolated dist-e2e bundle once if missing or E2E_REBUILD=1
  const distE2eDir = path.join(FRONTEND_DIR, 'dist-e2e');
  const viteBin = path.join(FRONTEND_DIR, 'node_modules/vite/bin/vite.js');
  if (process.env.E2E_REBUILD === '1' || !fs.existsSync(path.join(distE2eDir, 'index.html'))) {
    console.log(`[QA-E2E] Building frontend/dist-e2e with VITE_API_URL=${API_URL} ...`);
    const e2eViteEnv = {
      ...process.env,
      NODE_ENV: 'production',
      VITE_API_URL: API_URL,
      VITE_GOOGLE_MAPS_API_KEY: process.env.VITE_GOOGLE_MAPS_API_KEY ?? '',
      VITE_GOOGLE_MAPS_MAP_ID: process.env.VITE_GOOGLE_MAPS_MAP_ID ?? '',
    };
    const buildRes = spawnSync(
      process.execPath,
      [viteBin, 'build', '--outDir', 'dist-e2e'],
      {
        cwd: FRONTEND_DIR,
        env: e2eViteEnv,
        stdio: 'inherit',
      }
    );
    if (buildRes.status !== 0) {
      throw new Error(`Vite dist-e2e build failed with status ${buildRes.status}`);
    }
  }

  console.log(`[QA-E2E] Starting vite preview on http://127.0.0.1:${FRONTEND_PORT} ...`);
  const previewProc = spawn(
    process.execPath,
    [viteBin, 'preview', '--outDir', 'dist-e2e', '--host', '127.0.0.1', '--port', FRONTEND_PORT, '--strictPort'],
    {
      cwd: FRONTEND_DIR,
      env: { ...process.env, VITE_API_URL: API_URL },
      stdio: 'inherit',
    }
  );

  const shutdown = async () => {
    previewProc.kill('SIGTERM');
    await new Promise((r) => server.close(r));
    await mongoose.disconnect().catch(() => {});
    await replSet.stop().catch(() => {});
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

boot().catch((err) => {
  console.error('[QA-E2E] Failed to start QA servers:', err);
  process.exit(1);
});

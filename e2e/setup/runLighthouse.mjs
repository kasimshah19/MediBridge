import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
import { spawn, spawnSync } from 'child_process';
import fs from 'fs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '../..');
const BACKEND_DIR = path.join(ROOT_DIR, 'backend');
const FRONTEND_DIR = path.join(ROOT_DIR, 'frontend');
const REPORT_DIR = path.join(ROOT_DIR, 'docs/test/lighthouse');

const E2E_PORT = '5057';
const FRONTEND_PORT = '4174';
const API_URL = `http://127.0.0.1:${E2E_PORT}/api`;

async function main() {
  fs.mkdirSync(REPORT_DIR, { recursive: true });

  const { MongoMemoryReplSet } = await import(
    pathToFileURL(path.join(BACKEND_DIR, 'node_modules/mongodb-memory-server/index.js')).href
  );
  const bcrypt = (
    await import(pathToFileURL(path.join(BACKEND_DIR, 'node_modules/bcryptjs/index.js')).href)
  ).default;
  const jwt = (
    await import(pathToFileURL(path.join(BACKEND_DIR, 'node_modules/jsonwebtoken/index.js')).href)
  ).default;
  const mongoose = (
    await import(pathToFileURL(path.join(BACKEND_DIR, 'node_modules/mongoose/index.js')).href)
  ).default;

  const replSet = await MongoMemoryReplSet.create({
    instanceOpts: [{ launchTimeout: 60000 }],
    replSet: { count: 1, storageEngine: 'wiredTiger', dbName: 'medibridge_perf_test' },
  });
  const uri = replSet.getUri();
  if (!/test/i.test(uri)) throw new Error(`Refusing non-test DB URI: ${uri}`);

  process.env.NODE_ENV = 'test';
  process.env.PORT = E2E_PORT;
  process.env.MONGODB_URI = uri;
  process.env.JWT_SECRET = 'qa_perf_dummy_jwt_secret_not_prod_12345';
  process.env.CRON_SECRET = 'qa_perf_dummy_cron_secret_not_prod_12345';
  process.env.QR_SIGNING_SECRET = 'qa_perf_dummy_qr_secret_not_prod_12345';
  process.env.STORAGE_DRIVER = 'gridfs';
  process.env.CLIENT_URL = `http://127.0.0.1:${FRONTEND_PORT}`;

  const { default: connectDB } = await import('../../backend/src/config/db.js');
  await connectDB();
  const { default: User } = await import('../../backend/src/models/User.js');
  const admin = await User.create({
    name: 'Perf Admin',
    email: 'perf.admin@medibridge.local',
    phone: '9999999999',
    passwordHash: await bcrypt.hash('Admin@12345', 8),
    role: 'admin',
    city: 'Mumbai',
    accountStatus: 'active',
    approvalStatus: 'approved',
  });
  const adminToken = jwt.sign({ id: admin._id, tokenVersion: 0 }, process.env.JWT_SECRET, { expiresIn: '1h' });

  const { default: app } = await import('../../backend/src/app.js');
  const server = app.listen(Number(E2E_PORT), '127.0.0.1');

  const viteBin = path.join(FRONTEND_DIR, 'node_modules/vite/bin/vite.js');
  const preview = spawn(
    process.execPath,
    [viteBin, 'preview', '--outDir', 'dist-e2e', '--host', '127.0.0.1', '--port', FRONTEND_PORT, '--strictPort'],
    { cwd: FRONTEND_DIR, env: { ...process.env, VITE_API_URL: API_URL }, stdio: 'ignore' }
  );

  await new Promise((r) => setTimeout(r, 2500));

  const targets = [
    { name: 'landing-desktop', url: `http://127.0.0.1:${FRONTEND_PORT}/`, preset: 'desktop' },
    { name: 'landing-mobile', url: `http://127.0.0.1:${FRONTEND_PORT}/`, preset: 'mobile' },
    {
      name: 'admin-analytics-desktop',
      url: `http://127.0.0.1:${FRONTEND_PORT}/admin/analytics`,
      preset: 'desktop',
      cookie: `mb_token=${adminToken}`,
    },
  ];

  const summary = [];
  for (const t of targets) {
    const outFile = path.join(REPORT_DIR, `${t.name}.json`);
    const args = [
      '--yes',
      'lighthouse',
      t.url,
      '--output=json',
      `--output-path=${outFile}`,
      '--chrome-flags=--headless=new --no-sandbox',
      '--only-categories=performance,accessibility,best-practices,seo',
      '--quiet',
    ];
    if (t.preset === 'desktop') args.push('--preset=desktop');
    const hdrPath = path.join(REPORT_DIR, `${t.name}-headers.json`);
    if (t.cookie) {
      fs.writeFileSync(hdrPath, JSON.stringify({ Cookie: t.cookie }));
      args.push(`--extra-headers=${hdrPath}`);
    }

    const res = spawnSync(process.platform === 'win32' ? 'npx.cmd' : 'npx', args, {
      cwd: ROOT_DIR,
      encoding: 'utf-8',
      timeout: 120000,
      shell: process.platform === 'win32',
    });
    if (fs.existsSync(hdrPath)) fs.unlinkSync(hdrPath);
    if (fs.existsSync(outFile)) {
      const json = JSON.parse(fs.readFileSync(outFile, 'utf-8'));
      const cats = json.categories || {};
      summary.push({
        target: t.name,
        performance: Math.round((cats.performance?.score || 0) * 100),
        accessibility: Math.round((cats.accessibility?.score || 0) * 100),
        bestPractices: Math.round((cats['best-practices']?.score || 0) * 100),
        seo: Math.round((cats.seo?.score || 0) * 100),
        lcpMs: Math.round(json.audits?.['largest-contentful-paint']?.numericValue || 0),
        cls: +(json.audits?.['cumulative-layout-shift']?.numericValue || 0).toFixed(3),
      });
    } else {
      summary.push({ target: t.name, error: res.stderr || res.stdout || 'Lighthouse failed' });
    }
  }

  console.log('=== MediBridge Lighthouse Summary ===');
  console.log(JSON.stringify(summary, null, 2));

  preview.kill('SIGTERM');
  server.closeAllConnections?.();
  await new Promise((r) => server.close(r));
  await mongoose.disconnect();
  await replSet.stop();
  process.exit(0);
}

main().catch((err) => {
  console.error('Lighthouse runner failed:', err);
  process.exit(1);
});

import path from 'path';
import { fileURLToPath } from 'url';
import autocannon from 'autocannon';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import sharp from 'sharp';
import mongoose from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function runAutocannon(opts) {
  return new Promise((resolve, reject) => {
    const inst = autocannon(opts, (err, res) => {
      if (err) reject(err);
      else resolve(res);
    });
    autocannon.track(inst, { renderProgressBar: false, renderResultsTable: false });
  });
}

function summarizeAutocannon(name, res) {
  return {
    name,
    requestsPerSecAvg: Math.round(res.requests.average),
    latencyP50Ms: res.latency.p50,
    latencyP95Ms: res.latency.p97_5,
    latencyMaxMs: res.latency.max,
    totalRequests: res.requests.total,
    status2xx: res['2xx'] || 0,
    status4xx: res['4xx'] || 0,
    status5xx: res['5xx'] || 0,
    errors: res.errors || 0,
  };
}

async function main() {
  const replSet = await MongoMemoryReplSet.create({
    instanceOpts: [{ launchTimeout: 60000 }],
    replSet: { count: 1, storageEngine: 'wiredTiger', dbName: 'medibridge_load_test' },
  });
  const uri = replSet.getUri();
  if (!/test/i.test(uri)) {
    throw new Error(`Refusing non-test DB URI: ${uri}`);
  }

  // Configure isolated sandbox in production mode so rate limiters and security middleware are active
  process.env.NODE_ENV = 'production';
  process.env.LOG_LEVEL = 'silent';
  process.env.PORT = '5056';
  process.env.MONGODB_URI = uri;
  process.env.JWT_SECRET = 'qa_load_dummy_jwt_secret_not_prod_123456';
  process.env.JWT_EXPIRES_IN = '1d';
  process.env.CRON_SECRET = 'qa_load_dummy_cron_secret_not_prod_123';
  process.env.QR_SIGNING_SECRET = 'qa_load_dummy_qr_secret_not_prod_1234';
  process.env.STORAGE_DRIVER = 'gridfs';
  process.env.CLIENT_URL = 'http://127.0.0.1:4173';
  process.env.ADDITIONAL_CORS_ORIGINS = 'http://localhost:4173,http://127.0.0.1:4173';

  const { default: connectDB } = await import('../src/config/db.js');
  await connectDB();

  const { default: User } = await import('../src/models/User.js');
  const { default: Organization } = await import('../src/models/Organization.js');
  const { default: Donation } = await import('../src/models/Donation.js');
  const { default: Medicine } = await import('../src/models/Medicine.js');
  const { default: Verification } = await import('../src/models/Verification.js');
  const { default: AuditLog } = await import('../src/models/AuditLog.js');
  const { runConsistencyCheck } = await import('./consistencyCheck.js');

  await Promise.all([
    Organization.syncIndexes(),
    Donation.syncIndexes(),
    Medicine.syncIndexes(),
    Verification.syncIndexes(),
    AuditLog.syncIndexes(),
  ]);

  const pwHash = await bcrypt.hash('Password123!', 8);
  const admin = await User.create({
    name: 'Load Admin',
    email: 'load.admin@test.local',
    phone: '9876500000',
    passwordHash: pwHash,
    role: 'admin',
    city: 'Mumbai',
    accountStatus: 'active',
    approvalStatus: 'approved',
  });
  const pharmacist = await User.create({
    name: 'Load Pharmacist',
    email: 'load.pharm@test.local',
    phone: '9876500002',
    passwordHash: pwHash,
    role: 'pharmacist',
    city: 'Mumbai',
    accountStatus: 'active',
    approvalStatus: 'approved',
    licenseNumber: 'MH-LOAD-001',
    pharmacyName: 'Load Verification Pharmacy',
  });
  const donor = await User.create({
    name: 'Load Donor',
    email: 'load.donor@test.local',
    phone: '9876500001',
    passwordHash: pwHash,
    role: 'donor',
    city: 'Mumbai',
    accountStatus: 'active',
    approvalStatus: 'approved',
  });

  // Seed 20 verified NGOs & 40 donations/medicines
  for (let i = 0; i < 20; i++) {
    const u = await User.create({
      name: `Load NGO ${i}`,
      email: `load.ngo.${i}@test.local`,
      phone: `987651${String(i).padStart(4, '0')}`,
      passwordHash: pwHash,
      role: 'ngo',
      city: 'Mumbai',
      accountStatus: 'active',
      approvalStatus: 'approved',
    });
    await Organization.create({
      ownerId: u._id,
      name: `Clinic ${i}`,
      type: 'ngo',
      registrationNumber: `LOAD-NGO-${i}`,
      contactPerson: `Person ${i}`,
      email: `clinic.${i}@test.local`,
      phone: `987652${String(i).padStart(4, '0')}`,
      address: `${i} Main Road`,
      city: 'Mumbai',
      state: 'Maharashtra',
      pincode: '400001',
      location: { type: 'Point', coordinates: [72.8777 + i * 0.005, 19.076 + i * 0.005] },
      verificationStatus: 'verified',
    });
  }

  let sampleMedCode = 'MED-LOAD-0001';
  const checklistAllTrue = {
    packagingIntact: true,
    batchReadable: true,
    expiryValid: true,
    storageReliable: true,
    authenticityEstablished: true,
    policyEligible: true,
  };
  for (let i = 0; i < 40; i++) {
    const don = await Donation.create({
      donorId: donor._id,
      donationCode: `DON-LOAD-${String(i).padStart(4, '0')}`,
      status: 'approved',
      pickupAddress: { line1: `${i} Park Street`, city: 'Mumbai', state: 'Maharashtra', pincode: '400001' },
      location: { type: 'Point', coordinates: [72.8777, 19.076] },
      contactPhone: donor.phone,
    });
    const expiryDate = new Date(Date.now() + (100 + i) * 86400000);
    const verificationId = new mongoose.Types.ObjectId();
    const med = await Medicine.create({
      donationId: don._id,
      donorId: donor._id,
      medicineId: `MED-LOAD-${String(i + 1).padStart(4, '0')}`,
      name: `Paracetamol ${i}`,
      batchNumber: `B-${i}`,
      expiryDate,
      quantity: 10,
      unit: 'strip',
      medicineType: 'tablet',
      packagingCondition: 'sealed',
      storageCondition: 'room_temperature',
      status: 'approved',
      priority: 'normal',
      verificationState: {
        latestVerificationId: verificationId,
        round: 1,
        lastDecisionAt: new Date(),
      },
    });
    await Verification.create({
      _id: verificationId,
      medicineId: med._id,
      donationId: don._id,
      pharmacistId: pharmacist._id,
      decision: 'approved',
      checklist: checklistAllTrue,
      snapshot: {
        name: med.name,
        batchNumber: med.batchNumber,
        expiryDate,
        quantity: med.quantity,
        packagingCondition: med.packagingCondition,
      },
      round: 1,
      verifiedAt: new Date(),
    });
    don.items = [med._id];
    await don.save();
  }

  // Estimate compressed photo size with Sharp (1200x900 synthetic gradient photo)
  const rawPixels = Buffer.alloc(1200 * 900 * 3);
  for (let i = 0; i < rawPixels.length; i += 3) {
    rawPixels[i] = (i * 13) % 255;
    rawPixels[i + 1] = (i * 29) % 255;
    rawPixels[i + 2] = (i * 47) % 255;
  }
  const sampleRawPng = await sharp(rawPixels, { raw: { width: 1200, height: 900, channels: 3 } })
    .jpeg({ quality: 92 })
    .toBuffer();
  const sampleCompressed = await sharp(sampleRawPng)
    .resize({ width: 1200, withoutEnlargement: true })
    .webp({ quality: 80 })
    .toBuffer();

  const { default: app } = await import('../src/app.js');
  const server = app.listen(5056, '127.0.0.1');
  const baseUrl = 'http://127.0.0.1:5056';

  const adminToken = jwt.sign({ id: admin._id, tokenVersion: 0 }, process.env.JWT_SECRET, { expiresIn: '1h' });
  const donorToken = jwt.sign({ id: donor._id, tokenVersion: 0 }, process.env.JWT_SECRET, { expiresIn: '1h' });

  const memBefore = process.memoryUsage();

  const benchResults = [];
  benchResults.push(
    summarizeAutocannon(
      'GET /api/health (100 conn, 5s - globalLimiter hits 429 at 300/min)',
      await runAutocannon({ url: `${baseUrl}/api/health`, connections: 100, duration: 5 })
    )
  );
  // Use high rate-limit headroom or distinct client IPs via X-Forwarded-For (trust proxy=2) so DB-backed throughput is measured cleanly
  benchResults.push(
    summarizeAutocannon(
      'GET /api/public/verify/:id (25 conn, 5s, unthrottled client IP)',
      await runAutocannon({
        url: `${baseUrl}/api/public/verify/${sampleMedCode}`,
        connections: 25,
        duration: 5,
        headers: { 'X-Forwarded-For': '203.0.113.10' },
      })
    )
  );
  // Test multiple distinct client IPs on geo & analytics via individual fetch burst (avoids single-IP 300/min global cap skewing DB latency)
  benchResults.push(
    summarizeAutocannon(
      'GET /api/geo/organizations/nearby (10 conn, 3s, max 250 reqs)',
      await runAutocannon({
        url: `${baseUrl}/api/geo/organizations/nearby?lat=19.076&lng=72.8777&radiusKm=10`,
        connections: 10,
        amount: 250,
        headers: { Authorization: `Bearer ${donorToken}`, 'X-Forwarded-For': '203.0.113.20' },
      })
    )
  );
  benchResults.push(
    summarizeAutocannon(
      'GET /api/admin/analytics/overview (10 conn, max 250 reqs)',
      await runAutocannon({
        url: `${baseUrl}/api/admin/analytics/overview`,
        connections: 10,
        amount: 250,
        headers: { Authorization: `Bearer ${adminToken}`, 'X-Forwarded-For': '203.0.113.30' },
      })
    )
  );

  // Explicit 429 verification: 20 sequential POST /api/auth/login attempts from one IP -> first 15 return 401, last 5 return 429
  const authStatuses = { 401: 0, 429: 0, other: 0 };
  for (let i = 0; i < 20; i++) {
    const r = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '203.0.113.99' },
      body: JSON.stringify({ email: 'nobody@test.local', password: 'WrongPassword1!' }),
    });
    if (r.status === 401) authStatuses[401]++;
    else if (r.status === 429) authStatuses[429]++;
    else authStatuses.other++;
  }
  const rateLimitBurst = { name: 'POST /api/auth/login (20 reqs from single IP)', ...authStatuses };

  const memAfter = process.memoryUsage();

  // Explain() queries to verify index usage (IXSCAN / GEO_NEAR vs COLLSCAN)
  const medExplain = await Medicine.find({ status: 'approved' }).sort({ expiryDate: 1 }).explain('executionStats');
  const orgGeoExplain = await Organization.collection
    .aggregate([
      {
        $geoNear: {
          near: { type: 'Point', coordinates: [72.8777, 19.076] },
          distanceField: 'dist',
          maxDistance: 10000,
          spherical: true,
          key: 'location',
        },
      },
    ])
    .explain('executionStats');
  const auditExplain = await AuditLog.find().sort({ createdAt: -1 }).limit(50).explain('executionStats');

  const extractStage = (plan) => {
    if (!plan) return 'UNKNOWN';
    if (plan.stages) return plan.stages.map((s) => Object.keys(s)[0]).join(' -> ');
    const walk = (node) => {
      if (!node) return [];
      const cur = node.stage ? [node.stage] : [];
      return cur.concat(walk(node.inputStage)).concat(node.inputStages ? node.inputStages.flatMap(walk) : []);
    };
    return walk(plan.queryPlanner?.winningPlan).join(' -> ') || 'UNKNOWN';
  };

  const consistency = await runConsistencyCheck({ uri });

  const report = {
    memoryMb: {
      beforeRss: +(memBefore.rss / 1048576).toFixed(1),
      beforeHeapUsed: +(memBefore.heapUsed / 1048576).toFixed(1),
      afterRss: +(memAfter.rss / 1048576).toFixed(1),
      afterHeapUsed: +(memAfter.heapUsed / 1048576).toFixed(1),
    },
    storageSizing: {
      rawSampleBytes: sampleRawPng.length,
      sharpWebpCompressedBytes: sampleCompressed.length,
      avgPhotosPerDonation: 3,
      estBytesPerDonationWithMeta: sampleCompressed.length * 3 + 8192,
      atlasM0MaxDonationsEst: Math.floor((512 * 1024 * 1024) / (sampleCompressed.length * 3 + 8192)),
    },
    benchmarks: benchResults,
    rateLimitBurst,
    explainPlans: {
      medicineStatusSort: {
        stage: extractStage(medExplain),
        totalDocsExamined: medExplain.executionStats?.totalDocsExamined,
        nReturned: medExplain.executionStats?.nReturned,
      },
      organizationGeoNear: {
        stage: extractStage(orgGeoExplain),
      },
      auditLogRecentSort: {
        stage: extractStage(auditExplain),
        totalDocsExamined: auditExplain.executionStats?.totalDocsExamined,
      },
    },
    consistency,
  };

  console.log('=== MediBridge QA Load, Storage & Index Report ===');
  console.log(JSON.stringify(report, null, 2));

  server.closeAllConnections?.();
  await new Promise((r) => server.close(r));
  await mongoose.disconnect();
  await replSet.stop();
  process.exit(0);
}

main().catch((err) => {
  console.error('QA load script failed:', err);
  process.exit(1);
});

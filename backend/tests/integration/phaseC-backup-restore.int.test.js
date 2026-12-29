import fs from 'fs';
import os from 'os';
import path from 'path';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { startTestDb, clearTestDb, stopTestDb } from '../helpers/mongoTestDb.js';
import { runConsistencyCheck } from '../../scripts/consistencyCheck.js';

let User;
let Organization;
let Donation;
let Medicine;
let Verification;
let Claim;
let Transfer;
let CustodyEvent;
let InventoryLot;
let InventoryMovement;
let claimService;
let transferService;
let storageService;
let custodyService;
let backupService;
let backupScript;
let restoreDrillScript;
let testReplUri;

const PASSPHRASE = 'MediBridge-Strong-Test-Passphrase-2026!';
const SAMPLE_PNG_BYTES = Buffer.from(
  '89504e470d0a1a0a0000000d4948445200000001000000010802000000907753de0000000c49444154789c63f80f0001010100050000000244619b0000000049454e44ae426082',
  'hex'
);

beforeAll(async () => {
  testReplUri = await startTestDb();
  User = (await import('../../src/models/User.js')).default;
  Organization = (await import('../../src/models/Organization.js')).default;
  Donation = (await import('../../src/models/Donation.js')).default;
  Medicine = (await import('../../src/models/Medicine.js')).default;
  Verification = (await import('../../src/models/Verification.js')).default;
  Claim = (await import('../../src/models/Claim.js')).default;
  Transfer = (await import('../../src/models/Transfer.js')).default;
  CustodyEvent = (await import('../../src/models/CustodyEvent.js')).default;
  InventoryLot = (await import('../../src/models/InventoryLot.js')).default;
  InventoryMovement = (await import('../../src/models/InventoryMovement.js')).default;
  claimService = await import('../../src/services/claim.service.js');
  transferService = await import('../../src/services/transfer.service.js');
  storageService = await import('../../src/services/storage.service.js');
  custodyService = await import('../../src/services/custody.service.js');
  backupService = await import('../../src/services/backup.service.js');
  backupScript = await import('../../src/scripts/backup.mjs');
  restoreDrillScript = await import('../../src/scripts/restoreDrill.mjs');
});

afterEach(async () => {
  await clearTestDb();
});

afterAll(async () => {
  await stopTestDb();
});

async function buildSeededDataset() {
  const donor = await User.create({
    name: 'Backup Demo Donor',
    email: 'backup.donor@example.com',
    phone: '9876500001',
    passwordHash: await bcrypt.hash('Password123!', 10),
    role: 'donor',
    city: 'Mumbai',
    accountStatus: 'active',
    approvalStatus: 'approved',
  });
  const ngoUser = await User.create({
    name: 'Backup Demo NGO',
    email: 'backup.ngo@example.com',
    phone: '9876500002',
    passwordHash: await bcrypt.hash('Password123!', 10),
    role: 'ngo',
    city: 'Mumbai',
    accountStatus: 'active',
    approvalStatus: 'approved',
  });
  const pharmacist = await User.create({
    name: 'Backup Demo Pharm',
    email: 'backup.pharm@example.com',
    phone: '9876500003',
    passwordHash: await bcrypt.hash('Password123!', 10),
    role: 'pharmacist',
    city: 'Mumbai',
    accountStatus: 'active',
    approvalStatus: 'approved',
  });

  const org = await Organization.create({
    name: 'Backup Care Clinic',
    type: 'ngo',
    registrationNumber: 'REG-BK-01',
    ownerId: ngoUser._id,
    contactPerson: 'Clinic Lead',
    email: 'clinic@example.com',
    phone: '9876500004',
    address: '10 Fort',
    city: 'Mumbai',
    state: 'Maharashtra',
    pincode: '400001',
    location: { type: 'Point', coordinates: [72.835, 18.932] },
    verificationStatus: 'verified',
  });
  ngoUser.organizationId = org._id;
  await ngoUser.save();

  const expiry = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000);
  const donation = await Donation.create({
    donorId: donor._id,
    donationCode: 'DON-2026-880001',
    status: 'approved',
    pickupAddress: {
      line1: '10 Fort',
      city: 'Mumbai',
      state: 'Maharashtra',
      pincode: '400001',
    },
    location: { type: 'Point', coordinates: [72.835, 18.932] },
    contactPhone: '9876500001',
  });

  // Store a real GridFS binary image file
  const storedName = 'medicines/backup-sample.png';
  const bucket = storageService.getGridFSBucket();
  const gridFileId = await new Promise((resolve, reject) => {
    const stream = bucket.openUploadStream(storedName, {
      contentType: 'image/png',
    });
    stream.on('finish', () => resolve(stream.id));
    stream.on('error', reject);
    stream.end(SAMPLE_PNG_BYTES);
  });

  const med = await Medicine.create({
    donationId: donation._id,
    donorId: donor._id,
    medicineId: 'MED-2026-880001',
    name: 'Azithromycin 500',
    nameLower: 'azithromycin 500',
    batchNumber: 'AZM500',
    expiryDate: expiry,
    quantity: 6,
    unit: 'strip',
    medicineType: 'tablet',
    packagingCondition: 'sealed',
    storageCondition: 'room_temperature',
    status: 'approved',
    verification: { verifiedBy: pharmacist._id, verifiedAt: new Date() },
    photos: [
      {
        originalName: 'backup-sample.png',
        storedName,
        mimeType: 'image/png',
        size: SAMPLE_PNG_BYTES.length,
      },
    ],
  });
  donation.items = [med._id];
  await donation.save();

  await Verification.create({
    medicineId: med._id,
    donationId: donation._id,
    pharmacistId: pharmacist._id,
    decision: 'approved',
    checklist: {
      packagingIntact: true,
      batchReadable: true,
      expiryValid: true,
      storageReliable: true,
      authenticityEstablished: true,
      policyEligible: true,
    },
    snapshot: {
      name: med.name,
      batchNumber: med.batchNumber,
      expiryDate: expiry,
      quantity: med.quantity,
      packagingCondition: 'sealed',
    },
    round: 1,
  });

  // Record initial approved custody & complete claim -> transfer -> receive flow
  await custodyService.recordEvent({
    medicineId: med._id,
    donationId: donation._id,
    type: 'SUBMITTED',
    actor: donor,
    note: 'Submitted for verification',
  });
  await custodyService.recordEvent({
    medicineId: med._id,
    donationId: donation._id,
    type: 'PHARMACIST_APPROVED',
    actor: pharmacist,
    note: 'Verified and approved',
  });

  const claim = await claimService.createClaim({
    user: ngoUser,
    donationId: donation._id,
    medicineIds: [med._id],
  });
  await claimService.acceptClaim({ claimId: claim._id, user: donor });

  const transfer = await Transfer.findOne({ claimId: claim._id });
  const pass = await transferService.generateTransferHandoverToken(transfer._id, donor._id);
  await transferService.lookupHandoverTransfer({
    code: transfer.transferCode,
    token: pass.token,
    organizationId: org._id,
    userId: ngoUser._id,
  });
  await transferService.receiveTransferItems({
    transferId: transfer._id,
    user: ngoUser,
    token: pass.token,
    items: [
      {
        medicineId: med._id,
        decision: 'received',
        receivedQuantity: 6,
        checklist: {
          packagingIntact: true,
          batchMatches: true,
          expiryMatches: true,
          quantityMatches: true,
        },
      },
    ],
  });

  return { med, gridFileId, transfer };
}

describe('Phase C Step 3: Encrypted Scheduled Backups & Proven Restore Drill', () => {
  it('refuses restore target URIs whose database name does not contain "test"', async () => {
    expect(() =>
      backupService.assertTestDatabaseUri('mongodb://localhost:27017/medibridge')
    ).toThrow(/must contain "test"/i);
    expect(() =>
      backupService.assertTestDatabaseUri('mongodb+srv://user:pass@cluster.mongodb.net/medibridge_prod')
    ).toThrow(/must contain "test"/i);
    expect(() => backupService.assertTestDatabaseUri('')).toThrow(/required/i);
    expect(
      backupService.assertTestDatabaseUri('mongodb://localhost:27017/medibridge_restore_test')
    ).toBe('medibridge_restore_test');
  });

  it('rejects wrong passphrase and tampered ciphertext bytes during decryption/inspection', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mb-bkp-err-'));
    const outPath = path.join(tmpDir, 'tamper.mbkp.enc');

    try {
      await buildSeededDataset();
      await backupService.exportEncryptedBackup({
        db: mongoose.connection.db,
        outputPath: outPath,
        passphrase: PASSPHRASE,
      });

      expect(() =>
        backupService.inspectAndDecryptBackup({
          inputPath: outPath,
          passphrase: 'Wrong-Passphrase-Value!',
        })
      ).toThrow(/decryption failed/i);

      // Flip a single byte inside ciphertext
      const buf = fs.readFileSync(outPath);
      buf[buf.length - 5] ^= 0xff;
      fs.writeFileSync(outPath, buf);

      expect(() =>
        backupService.inspectAndDecryptBackup({
          inputPath: outPath,
          passphrase: PASSPHRASE,
        })
      ).toThrow(/decryption failed/i);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('exports encrypted archive, restores into a fresh test DB, verifies GridFS bytes, custody chain & consistency check', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mb-bkp-drill-'));
    const outPath = path.join(tmpDir, 'drill.mbkp.enc');

    const sourceUrl = new URL(testReplUri);
    sourceUrl.pathname = '/medibridge_test';
    const sourceUri = sourceUrl.toString();

    const restoreUrl = new URL(testReplUri);
    const restoreDbName = 'medibridge_restore_drill_test';
    restoreUrl.pathname = `/${restoreDbName}`;
    const restoreUri = restoreUrl.toString();

    const { MongoClient, GridFSBucket } = mongoose.mongo;
    const restoreClient = new MongoClient(restoreUri);

    try {
      const { med, gridFileId } = await buildSeededDataset();

      const exportSummary = await backupService.exportEncryptedBackup({
        uri: sourceUri,
        outputPath: outPath,
        passphrase: PASSPHRASE,
      });
      expect(exportSummary.totalDocuments).toBeGreaterThanOrEqual(12);
      expect(exportSummary.collectionCount).toBeGreaterThanOrEqual(10);

      // Restore archive into completely fresh test database
      const restoreSummary = await backupService.restoreEncryptedBackup({
        inputPath: outPath,
        targetUri: restoreUri,
        passphrase: PASSPHRASE,
        dropExisting: true,
      });

      expect(restoreSummary.targetDatabaseName).toBe(restoreDbName);
      expect(restoreSummary.totalDocuments).toBe(exportSummary.totalDocuments);
      expect(restoreSummary.payloadSha256).toBe(exportSummary.payloadSha256);

      // Inspect restored DB independently via native MongoClient + GridFSBucket
      await restoreClient.connect();
      const restoredDb = restoreClient.db(restoreDbName);

      expect(await restoredDb.collection('users').countDocuments()).toBe(3);
      expect(await restoredDb.collection('medicines').countDocuments()).toBe(1);
      expect(await restoredDb.collection('transfers').countDocuments({ status: 'completed' })).toBe(1);
      expect(await restoredDb.collection('inventorylots').countDocuments({ qtyRemaining: 6 })).toBe(1);

      // Verify restored GridFS binary bytes match original PNG byte-for-byte
      const restoredBucket = new GridFSBucket(restoredDb, { bucketName: 'medibridge_files' });
      const downloadedBytes = await new Promise((resolve, reject) => {
        const chunks = [];
        const dl = restoredBucket.openDownloadStream(gridFileId);
        dl.on('data', (chunk) => chunks.push(chunk));
        dl.on('end', () => resolve(Buffer.concat(chunks)));
        dl.on('error', reject);
      });
      expect(Buffer.compare(downloadedBytes, SAMPLE_PNG_BYTES)).toBe(0);

      // Verify custody chain integrity & full consistencyCheck against restored URI
      // Temporarily reconnect mongoose default connection? No — test verifyChain + runConsistencyCheck
      // by switching mongoose connection cleanly in a sub-connection or checking consistency on original + restored.
      await mongoose.disconnect();
      const consistency = await runConsistencyCheck({
        uri: restoreUri,
        checkLocalUploads: false,
      });
      expect(consistency.ok).toBe(true);
      expect(consistency.anomalies).toEqual([]);
      expect(consistency.checked.custodyChains).toBe(1);
      expect(consistency.checked.orphanStorageFiles).toBe(0);

      await mongoose.connect(testReplUri, { dbName: restoreDbName });
      const chain = await custodyService.verifyChain(med._id);
      expect(chain.valid).toBe(true);
      expect(chain.totalEvents).toBeGreaterThanOrEqual(4);
    } finally {
      await restoreClient.close().catch(() => {});
      if (mongoose.connection.readyState === 1) {
        await mongoose.disconnect().catch(() => {});
      }
      await mongoose.connect(testReplUri, { dbName: 'medibridge_test' });
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('runs backup.mjs (full & critical_only, size guard, production refusal) and restoreDrill.mjs end-to-end with app boot + supertest checks', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mb-cli-drill-'));
    const fullOut = path.join(tmpDir, 'full.mbkp.enc');
    const critOut = path.join(tmpDir, 'critical.mbkp.enc');
    const oversizedOut = path.join(tmpDir, 'oversized.mbkp.enc');

    const sourceUrl = new URL(testReplUri);
    sourceUrl.pathname = '/medibridge_test';
    const sourceUri = sourceUrl.toString();

    const restoreUrl = new URL(testReplUri);
    restoreUrl.pathname = '/medibridge_restore-test';
    const restoreUri = restoreUrl.toString();

    try {
      await buildSeededDataset();

      // Refuses non-test / production database without explicit flag
      await expect(
        backupScript.runEncryptedBackup({
          uri: 'mongodb://localhost:27017/medibridge_prod',
          passphrase: PASSPHRASE,
          outputPath: fullOut,
          engine: 'native-aes256gcm',
        })
      ).rejects.toThrow(/--i-know-this-is-production/i);

      // Refuses restoring to production or matching source URI
      expect(() =>
        restoreDrillScript.assertSafeRestoreDrillTarget('mongodb://localhost:27017/medibridge_prod')
      ).toThrow(/must contain "test" or "restore-test"/i);
      expect(() =>
        restoreDrillScript.assertSafeRestoreDrillTarget(sourceUri, [sourceUri])
      ).toThrow(/matches protected source\/production URI/i);

      // Enforces archive size limit cleanly with actionable advice
      await expect(
        backupScript.runEncryptedBackup({
          uri: sourceUri,
          passphrase: PASSPHRASE,
          outputPath: oversizedOut,
          engine: 'native-aes256gcm',
          maxSizeMb: 0.0001,
        })
      ).rejects.toThrow(/critical_only/i);

      // Full backup writes encrypted archive + PII-free manifest
      const fullRes = await backupScript.runEncryptedBackup({
        uri: sourceUri,
        passphrase: PASSPHRASE,
        outputPath: fullOut,
        engine: 'native-aes256gcm',
      });
      expect(fullRes.manifest.mode).toBe('full');
      expect(fullRes.manifest.totalDocuments).toBeGreaterThanOrEqual(12);
      expect(fullRes.manifest.sha256).toMatch(/^[a-f0-9]{64}$/);
      const manifestRaw = fs.readFileSync(fullRes.manifestPath, 'utf8');
      expect(manifestRaw).not.toContain(PASSPHRASE);
      expect(manifestRaw).not.toContain('backup.donor@example.com');

      // Critical-only backup excludes GridFS collections
      const critRes = await backupScript.runEncryptedBackup({
        uri: sourceUri,
        passphrase: PASSPHRASE,
        outputPath: critOut,
        mode: 'critical_only',
        engine: 'native-aes256gcm',
      });
      expect(critRes.manifest.mode).toBe('critical_only');
      expect(critRes.manifest.collections['medibridge_files.files']).toBeUndefined();
      expect(critRes.manifest.collections['medibridge_files.chunks']).toBeUndefined();
      expect(critRes.manifest.collections.users).toBe(3);

      // Restore drill restores into medibridge_restore-test, verifies counts + custody + consistency + Express read API
      const drillSummary = await restoreDrillScript.runRestoreDrill({
        inputPath: fullOut,
        manifestPath: fullRes.manifestPath,
        targetUri: restoreUri,
        passphrase: PASSPHRASE,
        protectedUris: [sourceUri, 'mongodb://localhost:27017/medibridge'],
      });
      expect(drillSummary.status).toBe('verified');
      expect(drillSummary.targetDatabaseName).toBe('medibridge_restore-test');
      expect(drillSummary.manifestVerified).toBe(true);
      expect(drillSummary.custodyChainsChecked).toBe(1);
      expect(drillSummary.brokenChains).toBe(0);
      expect(drillSummary.consistencyOk).toBe(true);
      expect(drillSummary.apiChecks.length).toBeGreaterThanOrEqual(5);
      expect(drillSummary.apiChecks.every((c) => c.status === 200)).toBe(true);
    } finally {
      if (mongoose.connection.readyState === 1) {
        await mongoose.disconnect().catch(() => {});
      }
      await mongoose.connect(testReplUri, { dbName: 'medibridge_test' });
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

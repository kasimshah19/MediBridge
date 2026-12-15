import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import request from 'supertest';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { startTestDb, clearTestDb, stopTestDb } from './helpers/mongoTestDb.js';
import { runConsistencyCheck } from '../scripts/consistencyCheck.js';
import { recordEvent, verifyChain } from '../src/services/custody.service.js';
import { runHourlyStartupCatchupIfRequired } from '../src/jobs/notification.job.js';
import {
  CUSTODY_EVENT_TYPES,
  DONATION_STATUS,
  INVENTORY_LOT_STATUS,
  INVENTORY_MOVEMENT_TYPES,
  MEDICINE_STATUS,
  ORG_STATUS,
  PICKUP_STATUS,
  ROLES,
  TRANSFER_ITEM_STATUS,
  TRANSFER_STATUS,
} from '../src/config/constants.js';

const FORBIDDEN_PII_KEYS = new Set([
  'password',
  'passwordHash',
  'contactPhone',
  'line1',
  'street',
  'endpoint',
  'keys',
  'p256dh',
  'auth',
  'verificationNotes',
  'internalNotes',
  'ngoToDonor',
]);

function deepScanForPii(payload, { secretStrings = [], allowKeys = new Set(), pathPrefix = '$' } = {}) {
  const findings = [];
  if (payload === null || payload === undefined) return findings;

  if (typeof payload === 'string') {
    for (const secret of secretStrings) {
      if (secret && payload.includes(secret)) {
        findings.push(`${pathPrefix}: contains secret value "${secret}"`);
      }
    }
    return findings;
  }

  if (Array.isArray(payload)) {
    payload.forEach((item, i) => {
      findings.push(...deepScanForPii(item, { secretStrings, allowKeys, pathPrefix: `${pathPrefix}[${i}]` }));
    });
    return findings;
  }

  if (typeof payload === 'object') {
    for (const [k, v] of Object.entries(payload)) {
      if (FORBIDDEN_PII_KEYS.has(k) && !allowKeys.has(k)) {
        findings.push(`${pathPrefix}.${k}: forbidden key present`);
      }
      if ((k === 'email' || k === 'phone') && !allowKeys.has(k) && v) {
        findings.push(`${pathPrefix}.${k}: personal contact field exposed`);
      }
      findings.push(
        ...deepScanForPii(v, { secretStrings, allowKeys, pathPrefix: `${pathPrefix}.${k}` })
      );
    }
  }
  return findings;
}

describe('Part 9 Integration: Extended qa:consistency, Custody, Flags, Push Logout, Cold-Start Catchup, Notification i18n & Deep PII Scan', () => {
  let app;
  let env;
  let User;
  let Organization;
  let Donation;
  let Medicine;
  let Transfer;
  let Pickup;
  let InventoryLot;
  let InventoryMovement;
  let DisposalPoint;
  let DisposalRecord;
  let PushSubscription;
  let Rating;
  let AbuseReport;
  let JobRun;
  let Notification;

  beforeAll(async () => {
    await startTestDb();
    process.env.JWT_SECRET =
      process.env.JWT_SECRET || 'test_jwt_secret_key_for_part9_integration_12345';

    ({ default: app } = await import('../src/app.js'));
    ({ default: env } = await import('../src/config/env.js'));
    ({ default: User } = await import('../src/models/User.js'));
    ({ default: Organization } = await import('../src/models/Organization.js'));
    ({ default: Donation } = await import('../src/models/Donation.js'));
    ({ default: Medicine } = await import('../src/models/Medicine.js'));
    ({ default: Transfer } = await import('../src/models/Transfer.js'));
    ({ default: Pickup } = await import('../src/models/Pickup.js'));
    ({ default: InventoryLot } = await import('../src/models/InventoryLot.js'));
    ({ default: InventoryMovement } = await import('../src/models/InventoryMovement.js'));
    ({ default: DisposalPoint } = await import('../src/models/DisposalPoint.js'));
    ({ default: DisposalRecord } = await import('../src/models/DisposalRecord.js'));
    ({ default: PushSubscription } = await import('../src/models/PushSubscription.js'));
    ({ default: Rating } = await import('../src/models/Rating.js'));
    ({ default: AbuseReport } = await import('../src/models/AbuseReport.js'));
    ({ default: JobRun } = await import('../src/models/JobRun.js'));
    ({ default: Notification } = await import('../src/models/Notification.js'));
  });

  afterAll(async () => {
    await stopTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();
  });

  async function createSignedInUser({
    role = ROLES.DONOR,
    name = 'Asha Mehta',
    email,
    phone = '9800001122',
    accountStatus = 'active',
    approvalStatus = 'not_required',
  }) {
    const hash = await bcrypt.hash('Password@123', 4);
    const user = await User.create({
      name,
      email,
      phone,
      passwordHash: hash,
      role,
      city: 'Pune',
      accountStatus,
      approvalStatus,
    });
    const token = jwt.sign(
      { id: user._id, role: user.role, tokenVersion: user.tokenVersion || 0 },
      process.env.JWT_SECRET,
      { expiresIn: '1h' }
    );
    return { user, token };
  }

  it('qa:consistency passes on valid full-lifecycle state and detects negative stock, balance mismatches, cancelled-transfer pickups, unlinked disposals & orphan push subscriptions', async () => {
    const { user: donor } = await createSignedInUser({
      role: ROLES.DONOR,
      name: 'Riya Kapoor',
      email: 'riya.p9@example.com',
      phone: '9820001001',
    });
    const { user: ngoUser } = await createSignedInUser({
      role: ROLES.NGO,
      name: 'Seva Staff',
      email: 'seva.p9@example.com',
      phone: '9820002002',
    });

    const org = await Organization.create({
      ownerId: ngoUser._id,
      name: 'Seva Relief Foundation',
      type: 'ngo',
      registrationNumber: 'REG-P9-001',
      contactPerson: 'Seva Staff',
      email: 'contact@seva.org',
      phone: '9820002002',
      address: '10 MG Road',
      city: 'Pune',
      state: 'Maharashtra',
      pincode: '411001',
      location: { type: 'Point', coordinates: [73.8567, 18.5204] },
      verificationStatus: ORG_STATUS.VERIFIED,
    });

    const don = await Donation.create({
      donorId: donor._id,
      donationCode: 'DON-2026-009001',
      status: DONATION_STATUS.COMPLETED,
      submittedAt: new Date(Date.now() - 5 * 86400000),
      pickupAddress: { line1: '42 Secret Street', city: 'Pune', state: 'Maharashtra', pincode: '411001' },
      location: { type: 'Point', coordinates: [73.8567, 18.5204] },
      contactPhone: '9820001001',
    });

    const medTransferred = await Medicine.create({
      donationId: don._id,
      donorId: donor._id,
      medicineId: 'MED-2026-009001',
      name: 'Paracetamol 500mg',
      batchNumber: 'BCH901',
      expiryDate: new Date(Date.now() + 200 * 86400000),
      quantity: 10,
      unit: 'strip',
      medicineType: 'tablet',
      packagingCondition: 'sealed',
      storageCondition: 'room_temperature',
      status: MEDICINE_STATUS.TRANSFERRED,
    });
    const medDisposed = await Medicine.create({
      donationId: don._id,
      donorId: donor._id,
      medicineId: 'MED-2026-009002',
      name: 'Expired Cough Syrup',
      batchNumber: 'BCH902',
      expiryDate: new Date(Date.now() - 10 * 86400000),
      quantity: 2,
      unit: 'bottle',
      medicineType: 'syrup',
      packagingCondition: 'sealed',
      storageCondition: 'room_temperature',
      status: MEDICINE_STATUS.DISPOSED,
    });

    // Custody chain extending through DISPENSED, WRITTEN_OFF, and DISPOSED stays cryptographically valid
    await recordEvent({
      medicineId: medTransferred._id,
      eventType: CUSTODY_EVENT_TYPES.HANDOVER_RECEIVED,
      actorId: ngoUser._id,
      actorRole: ROLES.NGO,
      data: { quantity: 10 },
    });
    await recordEvent({
      medicineId: medTransferred._id,
      eventType: CUSTODY_EVENT_TYPES.DISPENSED,
      actorId: ngoUser._id,
      actorRole: ROLES.NGO,
      data: { quantity: 4, remaining: 6 },
    });
    await recordEvent({
      medicineId: medTransferred._id,
      eventType: CUSTODY_EVENT_TYPES.WRITTEN_OFF,
      actorId: ngoUser._id,
      actorRole: ROLES.NGO,
      data: { quantity: 1, remaining: 5 },
    });
    await recordEvent({
      medicineId: medDisposed._id,
      eventType: CUSTODY_EVENT_TYPES.DISPOSED,
      actorId: donor._id,
      actorRole: ROLES.DONOR,
      data: { method: 'pharmacy' },
    });

    expect((await verifyChain(medTransferred._id)).valid).toBe(true);
    expect((await verifyChain(medDisposed._id)).valid).toBe(true);

    const transfer = await Transfer.create({
      transferCode: 'TRF-2026-009001',
      claimId: new mongoose.Types.ObjectId(),
      donationId: don._id,
      donorId: donor._id,
      organizationId: org._id,
      status: TRANSFER_STATUS.COMPLETED,
      completedAt: new Date(),
      items: [
        {
          medicineId: medTransferred._id,
          medicineCode: 'MED-2026-009001',
          snapshot: {
            name: 'Paracetamol 500mg',
            batchNumber: 'BCH901',
            expiryDate: new Date(Date.now() + 200 * 86400000),
            quantity: 10,
            unit: 'strip',
          },
          status: TRANSFER_ITEM_STATUS.RECEIVED,
          receivedQuantity: 10,
          receivedAt: new Date(),
        },
      ],
    });

    await Pickup.create({
      pickupCode: 'PKP-2026-009001',
      transferId: transfer._id,
      claimId: transfer.claimId,
      donationId: don._id,
      donorId: donor._id,
      organizationId: org._id,
      status: PICKUP_STATUS.COMPLETED,
    });

    const lot = await InventoryLot.create({
      organizationId: org._id,
      transferId: transfer._id,
      medicineId: medTransferred._id,
      medicineCode: 'MED-2026-009001',
      name: 'Paracetamol 500mg',
      batchNumber: 'BCH901',
      expiryDate: new Date(Date.now() + 200 * 86400000),
      unit: 'strip',
      qtyReceived: 10,
      qtyRemaining: 5,
      receivedAt: new Date(),
      status: INVENTORY_LOT_STATUS.IN_STOCK,
    });

    const t0 = new Date(Date.now() - 10000);
    await InventoryMovement.create({
      lotId: lot._id,
      organizationId: org._id,
      type: INVENTORY_MOVEMENT_TYPES.RECEIVED,
      quantity: 10,
      balanceAfter: 10,
      actorUserId: ngoUser._id,
      at: t0,
    });
    await InventoryMovement.create({
      lotId: lot._id,
      organizationId: org._id,
      type: INVENTORY_MOVEMENT_TYPES.DISPENSED,
      quantity: 4,
      balanceAfter: 6,
      purpose: 'outpatient',
      practitionerConfirmed: true,
      actorUserId: ngoUser._id,
      at: new Date(t0.getTime() + 1000),
    });
    await InventoryMovement.create({
      lotId: lot._id,
      organizationId: org._id,
      type: INVENTORY_MOVEMENT_TYPES.WRITTEN_OFF,
      quantity: 1,
      balanceAfter: 5,
      reasonCode: 'damaged',
      actorUserId: ngoUser._id,
      at: new Date(t0.getTime() + 2000),
    });

    const dr = await DisposalRecord.create({
      recordCode: 'DSP-2026-009001',
      actorType: 'donor',
      actorUserId: donor._id,
      donorId: donor._id,
      donationId: don._id,
      medicineIds: [medDisposed._id],
      medicineCodes: ['MED-2026-009002'],
      method: 'pharmacy',
      declaredAt: new Date(),
    });
    expect(dr).toBeTruthy();

    await PushSubscription.create({
      userId: donor._id,
      endpointHash: crypto.createHash('sha256').update('https://push.example.com/1').digest('hex'),
      endpoint: 'https://push.example.com/1',
      keys: { p256dh: 'p256dh-val', auth: 'auth-val' },
    });

    const cleanReport = await runConsistencyCheck();
    expect(cleanReport.ok).toBe(true);
    expect(cleanReport.anomalies).toEqual([]);

    // Now inject the 5 Part 9 anomaly scenarios via raw collection updates (bypassing immutability hooks for negative test)
    await InventoryLot.collection.updateOne({ _id: lot._id }, { $set: { qtyRemaining: -2 } });

    const cancelledTransfer = await Transfer.create({
      transferCode: 'TRF-2026-009002',
      claimId: new mongoose.Types.ObjectId(),
      donationId: don._id,
      donorId: donor._id,
      organizationId: org._id,
      status: TRANSFER_STATUS.CANCELLED,
      items: [],
    });
    await Pickup.create({
      pickupCode: 'PKP-2026-009002',
      transferId: cancelledTransfer._id,
      claimId: cancelledTransfer.claimId,
      donationId: don._id,
      donorId: donor._id,
      organizationId: org._id,
      status: PICKUP_STATUS.CONFIRMED,
    });

    await Medicine.create({
      donationId: don._id,
      donorId: donor._id,
      medicineId: 'MED-2026-009003',
      name: 'Orphan Disposed Med',
      batchNumber: 'BCH903',
      expiryDate: new Date(Date.now() - 5 * 86400000),
      quantity: 1,
      unit: 'strip',
      medicineType: 'tablet',
      packagingCondition: 'sealed',
      storageCondition: 'room_temperature',
      status: MEDICINE_STATUS.DISPOSED,
    });

    await PushSubscription.create({
      userId: new mongoose.Types.ObjectId(),
      endpointHash: crypto.createHash('sha256').update('https://push.example.com/orphan').digest('hex'),
      endpoint: 'https://push.example.com/orphan',
      keys: { p256dh: 'x', auth: 'y' },
    });

    const anomalyReport = await runConsistencyCheck();
    expect(anomalyReport.ok).toBe(false);
    const rulesFound = new Set(anomalyReport.anomalies.map((a) => a.rule));
    expect(rulesFound.has('NEGATIVE_INVENTORY_LOT_STOCK')).toBe(true);
    expect(rulesFound.has('INVENTORY_MOVEMENT_BALANCE_MISMATCH')).toBe(true);
    expect(rulesFound.has('ACTIVE_PICKUP_FOR_CANCELLED_TRANSFER')).toBe(true);
    expect(rulesFound.has('DISPOSED_MEDICINE_WITHOUT_RECORD')).toBe(true);
    expect(rulesFound.has('ORPHAN_PUSH_SUBSCRIPTION')).toBe(true);
  });

  it('removes ONLY the departing device PushSubscription on POST /api/auth/logout', async () => {
    const { user, token } = await createSignedInUser({
      role: ROLES.DONOR,
      email: 'logout.push@example.com',
    });

    const endpointA = 'https://push.example.com/device-A';
    const endpointB = 'https://push.example.com/device-B';
    await PushSubscription.create({
      userId: user._id,
      endpointHash: crypto.createHash('sha256').update(endpointA).digest('hex'),
      endpoint: endpointA,
      keys: { p256dh: 'k1', auth: 'a1' },
    });
    await PushSubscription.create({
      userId: user._id,
      endpointHash: crypto.createHash('sha256').update(endpointB).digest('hex'),
      endpoint: endpointB,
      keys: { p256dh: 'k2', auth: 'a2' },
    });

    const res = await request(app)
      .post('/api/auth/logout')
      .set('Authorization', `Bearer ${token}`)
      .send({ pushEndpoint: endpointA });

    expect(res.status).toBe(200);

    const remaining = await PushSubscription.find({ userId: user._id }).select('+endpoint').lean();
    expect(remaining).toHaveLength(1);
    expect(remaining[0].endpoint).toBe(endpointB);
  });

  it('verifies notification i18n parity across en, hi, and mr locales', () => {
    const localesDir = path.resolve(process.cwd(), '../frontend/src/locales');
    const enNotif = JSON.parse(fs.readFileSync(path.join(localesDir, 'en/notifications.json'), 'utf8'));
    const hiNotif = JSON.parse(fs.readFileSync(path.join(localesDir, 'hi/notifications.json'), 'utf8'));
    const mrNotif = JSON.parse(fs.readFileSync(path.join(localesDir, 'mr/notifications.json'), 'utf8'));

    const flatten = (obj, prefix = '', acc = new Set()) => {
      for (const [k, v] of Object.entries(obj || {})) {
        const key = prefix ? `${prefix}.${k}` : k;
        if (typeof v === 'string') acc.add(key);
        else if (v && typeof v === 'object') flatten(v, key, acc);
      }
      return acc;
    };

    const enKeys = flatten(enNotif);
    const hiKeys = flatten(hiNotif);
    const mrKeys = flatten(mrNotif);
    expect(enKeys.size).toBeGreaterThan(30);
    for (const k of enKeys) {
      expect(hiKeys.has(k)).toBe(true);
      expect(mrKeys.has(k)).toBe(true);
    }

    // Verify every backend notify({ i18nKey }) string exists in en, hi, and mr
    const srcRoot = path.resolve(process.cwd(), 'src');
    const walkJs = (dir, acc = []) => {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, e.name);
        if (e.isDirectory()) walkJs(p, acc);
        else if (e.name.endsWith('.js')) acc.push(p);
      }
      return acc;
    };
    const backendKeys = new Set();
    for (const file of walkJs(srcRoot)) {
      const code = fs.readFileSync(file, 'utf8');
      for (const match of code.matchAll(/i18nKey:\s*['"]([^'"]+)['"]/g)) {
        backendKeys.add(match[1]);
      }
    }
    const getNested = (obj, dotted) => dotted.split('.').reduce((o, part) => o && o[part], obj);
    expect(backendKeys.size).toBeGreaterThanOrEqual(45);
    for (const rawKey of backendKeys) {
      const cleanKey = rawKey.replace(/^notifications\./, '');
      expect(getNested(enNotif, cleanKey)).toBeTruthy();
      expect(getNested(hiNotif, cleanKey)).toBeTruthy();
      expect(getNested(mrNotif, cleanKey)).toBeTruthy();
    }
  });

  it('returns HTTP 404 for feature-flagged routes when each FEATURE_* flag is false', async () => {
    const { token: adminToken } = await createSignedInUser({
      role: ROLES.ADMIN,
      email: 'admin.flags@example.com',
      approvalStatus: 'approved',
    });

    const prev = {
      push: env.FEATURE_PUSH,
      emailDigest: env.FEATURE_EMAIL_DIGEST,
      pickups: env.FEATURE_PICKUPS,
      inventory: env.FEATURE_INVENTORY,
      ratings: env.FEATURE_RATINGS,
      abuseReports: env.FEATURE_ABUSE_REPORTS,
      disposal: env.FEATURE_DISPOSAL,
      impactPublic: env.FEATURE_IMPACT_PUBLIC,
    };

    env.FEATURE_PUSH = false;
    env.FEATURE_PICKUPS = false;
    env.FEATURE_INVENTORY = false;
    env.FEATURE_RATINGS = false;
    env.FEATURE_ABUSE_REPORTS = false;
    env.FEATURE_DISPOSAL = false;
    env.FEATURE_IMPACT_PUBLIC = false;

    try {
      const checks = await Promise.all([
        request(app).get('/api/push/devices').set('Authorization', `Bearer ${adminToken}`),
        request(app).get('/api/pickups/my').set('Authorization', `Bearer ${adminToken}`),
        request(app).get('/api/inventory/lots').set('Authorization', `Bearer ${adminToken}`),
        request(app).get('/api/ratings/my-organization').set('Authorization', `Bearer ${adminToken}`),
        request(app).get('/api/safety-reports/my').set('Authorization', `Bearer ${adminToken}`),
        request(app).get('/api/public/disposal-points'),
        request(app).get('/api/public/impact'),
      ]);
      for (const r of checks) {
        expect(r.status).toBe(404);
        expect(r.body?.code || '').toBe('FEATURE_DISABLED');
      }
    } finally {
      env.FEATURE_PUSH = prev.push;
      env.FEATURE_EMAIL_DIGEST = prev.emailDigest;
      env.FEATURE_PICKUPS = prev.pickups;
      env.FEATURE_INVENTORY = prev.inventory;
      env.FEATURE_RATINGS = prev.ratings;
      env.FEATURE_ABUSE_REPORTS = prev.abuseReports;
      env.FEATURE_DISPOSAL = prev.disposal;
      env.FEATURE_IMPACT_PUBLIC = prev.impactPublic;
    }
  });

  it('startup hourly catch-up recovers due pickup reminders after simulated Render cold start', async () => {
    const { user: donor } = await createSignedInUser({
      role: ROLES.DONOR,
      email: 'cold.donor@example.com',
    });
    const { user: ngoUser } = await createSignedInUser({
      role: ROLES.NGO,
      email: 'cold.ngo@example.com',
    });
    const org = await Organization.create({
      ownerId: ngoUser._id,
      name: 'ColdStart NGO',
      type: 'ngo',
      registrationNumber: 'REG-COLD-1',
      contactPerson: 'NGO Lead',
      email: 'coldorg@example.com',
      phone: '9833334444',
      address: '1 Main Rd',
      city: 'Pune',
      state: 'Maharashtra',
      pincode: '411001',
      verificationStatus: ORG_STATUS.VERIFIED,
    });
    await User.updateOne({ _id: ngoUser._id }, { $set: { organizationId: org._id } });
    const don = await Donation.create({
      donorId: donor._id,
      donationCode: 'DON-2026-009100',
      status: DONATION_STATUS.MATCHED,
    });
    const transfer = await Transfer.create({
      transferCode: 'TRF-2026-009100',
      claimId: new mongoose.Types.ObjectId(),
      donationId: don._id,
      donorId: donor._id,
      organizationId: org._id,
      status: TRANSFER_STATUS.SCHEDULED,
      items: [],
    });

    // Slot starts in 1.5 hours => within H-2 reminder window (and catchup creates notification cleanly)
    const startAt = new Date(Date.now() + 90 * 60 * 1000);
    const endAt = new Date(startAt.getTime() + 60 * 60 * 1000);
    await Pickup.create({
      pickupCode: 'PKP-2026-009100',
      transferId: transfer._id,
      claimId: transfer.claimId,
      donationId: don._id,
      donorId: donor._id,
      organizationId: org._id,
      status: PICKUP_STATUS.CONFIRMED,
      confirmedSlot: { startAt, endAt, confirmedBy: donor._id, confirmedAt: new Date() },
    });

    await runHourlyStartupCatchupIfRequired();

    // Poll briefly for non-blocking catchup completion
    let finishedRun = null;
    for (let i = 0; i < 30; i += 1) {
      finishedRun = await JobRun.findOne({
        name: 'hourly_maintenance',
        trigger: 'startup_catchup',
        status: 'success',
      }).lean();
      if (finishedRun) break;
      await new Promise((r) => setTimeout(r, 100));
    }

    expect(finishedRun).toBeTruthy();
    const reminderNotifs = await Notification.find({ type: 'pickup_reminder' }).lean();
    expect(reminderNotifs.length).toBeGreaterThanOrEqual(2);
  });

  it('deep-scans ALL new Part 4-8 API responses for leaked PII, contacts, coordinates, or secrets', async () => {
    const secretDonorEmail = 'secret.donor.pii@example.com';
    const secretDonorPhone = '9898987777';
    const secretStreet = '999 Private Villa Apt 4';

    const { user: donor, token: donorToken } = await createSignedInUser({
      role: ROLES.DONOR,
      name: 'Rohan SecretSurname',
      email: secretDonorEmail,
      phone: secretDonorPhone,
    });
    const { user: ngoUser, token: ngoToken } = await createSignedInUser({
      role: ROLES.NGO,
      name: 'Clinic Admin',
      email: 'clinic.staff@privateorg.org',
      phone: '9811119999',
    });
    const { token: adminToken } = await createSignedInUser({
      role: ROLES.ADMIN,
      name: 'Platform Admin',
      email: 'admin.pii@medibridge.local',
      phone: '9800000001',
      approvalStatus: 'approved',
    });

    const org = await Organization.create({
      ownerId: ngoUser._id,
      name: 'Hope Care Center',
      type: 'ngo',
      registrationNumber: 'REG-P9-PII',
      contactPerson: 'Clinic Lead',
      email: 'hopecare.secret@org.org',
      phone: '9811119999',
      address: '100 Hope Rd',
      city: 'Pune',
      state: 'Maharashtra',
      pincode: '411001',
      location: { type: 'Point', coordinates: [73.8567, 18.5204] },
      verificationStatus: ORG_STATUS.VERIFIED,
    });
    await User.updateOne({ _id: ngoUser._id }, { $set: { organizationId: org._id } });

    const don = await Donation.create({
      donorId: donor._id,
      donationCode: 'DON-2026-009200',
      status: DONATION_STATUS.COMPLETED,
      pickupAddress: { line1: secretStreet, city: 'Pune', state: 'Maharashtra', pincode: '411001' },
      location: { type: 'Point', coordinates: [73.8567, 18.5204] },
      contactPhone: secretDonorPhone,
    });
    const transfer = await Transfer.create({
      transferCode: 'TRF-2026-009200',
      claimId: new mongoose.Types.ObjectId(),
      donationId: don._id,
      donorId: donor._id,
      organizationId: org._id,
      status: TRANSFER_STATUS.COMPLETED,
      completedAt: new Date(),
      items: [],
    });
    await Pickup.create({
      pickupCode: 'PKP-2026-009200',
      transferId: transfer._id,
      claimId: transfer.claimId,
      donationId: don._id,
      donorId: donor._id,
      organizationId: org._id,
      status: PICKUP_STATUS.COMPLETED,
    });
    await InventoryLot.create({
      organizationId: org._id,
      transferId: transfer._id,
      medicineCode: 'MED-2026-009200',
      name: 'Dolo 650',
      batchNumber: 'DOLO9',
      expiryDate: new Date(Date.now() + 180 * 86400000),
      unit: 'strip',
      qtyReceived: 5,
      qtyRemaining: 5,
      receivedAt: new Date(),
      status: INVENTORY_LOT_STATUS.IN_STOCK,
    });
    await Rating.create({
      transferId: transfer._id,
      raterUserId: donor._id,
      ratedOrgId: org._id,
      direction: 'donor_to_org',
      stars: 5,
      tags: ['on_time'],
      comment: 'Smooth handover experience',
    });
    await Rating.create({
      transferId: transfer._id,
      raterUserId: ngoUser._id,
      ratedUserId: donor._id,
      direction: 'ngo_to_donor',
      stars: 5,
      tags: ['polite'],
      comment: 'Polite donor assessment',
    });
    await AbuseReport.create({
      reportCode: 'ABR-2026-009200',
      reporterId: donor._id,
      reporterRole: ROLES.DONOR,
      targetType: 'organization',
      targetId: org._id,
      category: 'other',
      description: 'Minor scheduling confusion resolved on site',
    });
    await DisposalPoint.create({
      name: 'Pune Municipal Dropoff',
      type: 'municipal',
      address: 'Civic Building',
      city: 'Pune',
      state: 'Maharashtra',
      pincode: '411001',
      location: { type: 'Point', coordinates: [73.8567, 18.5204] },
      verificationNotes: 'Secret internal admin verification note',
      status: 'active',
    });
    await DisposalRecord.create({
      recordCode: 'DSP-2026-009200',
      actorType: 'donor',
      actorUserId: donor._id,
      donorId: donor._id,
      method: 'municipal_collection',
      declaredAt: new Date(),
    });

    const endpointChecks = [
      {
        name: 'GET /api/pickups/:transferId',
        req: request(app).get(`/api/pickups/${transfer._id}`).set('Authorization', `Bearer ${ngoToken}`),
        extraSecrets: ['SecretSurname'],
      },
      {
        name: 'GET /api/admin/pickups',
        req: request(app).get('/api/admin/pickups').set('Authorization', `Bearer ${adminToken}`),
        extraSecrets: [],
      },
      {
        name: 'GET /api/inventory/lots',
        req: request(app).get('/api/inventory/lots').set('Authorization', `Bearer ${ngoToken}`),
        extraSecrets: ['SecretSurname'],
      },
      {
        name: 'GET /api/admin/inventory/overview',
        req: request(app).get('/api/admin/inventory/overview').set('Authorization', `Bearer ${adminToken}`),
        extraSecrets: ['SecretSurname'],
      },
      {
        name: 'GET /api/ratings/my-organization',
        req: request(app).get('/api/ratings/my-organization').set('Authorization', `Bearer ${ngoToken}`),
        extraSecrets: ['SecretSurname'],
      },
      {
        name: 'GET /api/safety-reports/my',
        req: request(app).get('/api/safety-reports/my').set('Authorization', `Bearer ${donorToken}`),
        extraSecrets: ['SecretSurname'],
      },
      {
        name: 'GET /api/public/disposal-points',
        req: request(app).get('/api/public/disposal-points'),
        extraSecrets: ['SecretSurname'],
      },
      {
        name: 'GET /api/admin/disposal/summary',
        req: request(app).get('/api/admin/disposal/summary').set('Authorization', `Bearer ${adminToken}`),
        extraSecrets: ['SecretSurname'],
      },
      {
        name: 'GET /api/public/impact',
        req: request(app).get('/api/public/impact'),
        extraSecrets: ['SecretSurname'],
      },
    ];

    const baseSecrets = [
      secretDonorEmail,
      secretDonorPhone,
      secretStreet,
      'Secret internal admin verification note',
      'Polite donor assessment',
      'hopecare.secret@org.org',
      'clinic.staff@privateorg.org',
    ];

    for (const check of endpointChecks) {
      const res = await check.req;
      expect({ endpoint: check.name, status: res.status }).toEqual({
        endpoint: check.name,
        status: 200,
      });
      const leaks = deepScanForPii(res.body.data, {
        secretStrings: [...baseSecrets, ...check.extraSecrets],
      });
      expect({ endpoint: check.name, leaks }).toEqual({ endpoint: check.name, leaks: [] });
    }
  });
});

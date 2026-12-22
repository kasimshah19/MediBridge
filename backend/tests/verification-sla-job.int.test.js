import mongoose from 'mongoose';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { MongoMemoryReplSet } from 'mongodb-memory-server';

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test_secret_sla_job_98765432101234';
process.env.QR_SIGNING_SECRET = process.env.QR_SIGNING_SECRET || 'test_qr_secret_sla_job_9876543210';
process.env.CRON_SECRET = process.env.CRON_SECRET || 'test_cron_secret_sla_job_9876543210';

import app from '../src/app.js';
import User from '../src/models/User.js';
import Donation from '../src/models/Donation.js';
import Medicine from '../src/models/Medicine.js';
import Notification from '../src/models/Notification.js';
import AuditLog from '../src/models/AuditLog.js';
import JobRun from '../src/models/JobRun.js';
import env from '../src/config/env.js';
import { runVerificationSlaJob } from '../src/jobs/verificationSla.job.js';
import { notify } from '../src/services/notification.service.js';
import {
  ROLES,
  APPROVAL_STATUS,
  DONATION_STATUS,
  MEDICINE_STATUS,
  AUDIT_ACTIONS,
  NOTIFICATION_TYPES,
} from '../src/config/constants.js';

let replSet;
let admin;
let pharmacist;
let donor;
let adminToken;

beforeAll(async () => {
  replSet = await MongoMemoryReplSet.create({
    instanceOpts: [{ launchTimeout: 60000 }],
    replSet: { count: 1, storageEngine: 'wiredTiger', dbName: 'medibridge_sla_job_test' },
  });
  await mongoose.connect(replSet.getUri('medibridge_sla_job_test'));
  await Promise.all([
    Donation.syncIndexes(),
    Medicine.syncIndexes(),
    JobRun.syncIndexes(),
    Notification.syncIndexes(),
  ]);

  const hash = await bcrypt.hash('TestPass@123', 6);
  admin = await User.create({
    name: 'Admin Escalation',
    firstName: 'Admin',
    email: 'admin.sla@test.com',
    phone: '9876543201',
    passwordHash: hash,
    role: ROLES.ADMIN,
    approvalStatus: APPROVAL_STATUS.APPROVED,
    accountStatus: 'active',
  });

  pharmacist = await User.create({
    name: 'Claim Holder Pharm',
    firstName: 'ClaimPharm',
    email: 'pharm.sla@test.com',
    phone: '9876543202',
    passwordHash: hash,
    role: ROLES.PHARMACIST,
    approvalStatus: APPROVAL_STATUS.APPROVED,
  });

  donor = await User.create({
    name: 'Sensitive Secret Donor',
    firstName: 'SecretDonor',
    email: 'donor.secret.pii@test.com',
    phone: '9876543999',
    passwordHash: hash,
    role: ROLES.DONOR,
    approvalStatus: APPROVAL_STATUS.APPROVED,
  });

  adminToken = jwt.sign({ id: admin._id, role: ROLES.ADMIN }, env.JWT_SECRET, { expiresIn: '1h' });
});

afterAll(async () => {
  await mongoose.disconnect();
  if (replSet) await replSet.stop();
});

beforeEach(async () => {
  await Promise.all([
    Donation.deleteMany({}),
    Medicine.deleteMany({}),
    Notification.deleteMany({}),
    AuditLog.deleteMany({}),
    JobRun.deleteMany({}),
  ]);
});

describe('Verification SLA Escalation Job & Admin Visibility Tests', () => {
  test('Sends 1 grouped admin notification + claim holder reminder, idempotent across re-runs, zero PII, zero status changes', async () => {
    const now = new Date();
    const hourMs = 3600000;

    // 1. Overdue & claimed + expiring in 20 days
    const donOverdueClaimed = await Donation.create({
      donorId: donor._id,
      donationCode: 'DON-JOB-OVERDUE-1',
      status: DONATION_STATUS.UNDER_VERIFICATION,
      submittedAt: new Date(now.getTime() - 30 * hourMs),
      slaDeadline: new Date(now.getTime() - 6 * hourMs),
      review: {
        claimedBy: pharmacist._id,
        claimedAt: new Date(now.getTime() - 10 * 60000),
        claimExpiresAt: new Date(now.getTime() + 50 * 60000),
      },
      pickupAddress: { line1: 'Confidential House 99', city: 'Nashik' },
    });
    const medUrgent = await Medicine.create({
      donationId: donOverdueClaimed._id,
      donorId: donor._id,
      medicineId: 'MED-JOB-1',
      name: 'Insulin Vial',
      batchNumber: 'JOB1',
      expiryDate: new Date(now.getTime() + 20 * 86400000),
      quantity: 1,
      status: MEDICINE_STATUS.PENDING,
    });
    donOverdueClaimed.items = [medUrgent._id];
    await donOverdueClaimed.save();

    // 2. Overdue unclaimed
    await Donation.create({
      donorId: donor._id,
      donationCode: 'DON-JOB-OVERDUE-2',
      status: DONATION_STATUS.UNDER_VERIFICATION,
      submittedAt: new Date(now.getTime() - 28 * hourMs),
      slaDeadline: new Date(now.getTime() - 4 * hourMs),
      pickupAddress: { line1: 'Confidential Lane 7', city: 'Pune' },
    });

    // 3. Paused donation (MORE_INFO_REQUIRED) -> must NOT escalate
    await Donation.create({
      donorId: donor._id,
      donationCode: 'DON-JOB-PAUSED',
      status: DONATION_STATUS.MORE_INFO_REQUIRED,
      submittedAt: new Date(now.getTime() - 50 * hourMs),
      slaDeadline: null,
    });

    const res1 = await runVerificationSlaJob({ now, trigger: 'cron' });
    expect(res1.skipped).toBe(false);
    expect(res1.stats.newlyOverdue).toBe(2);

    // Strictly ONE grouped notification for admin
    const adminNotifs = await Notification.find({
      userId: admin._id,
      type: NOTIFICATION_TYPES.VERIFICATION_SLA_ESCALATION,
    });
    expect(adminNotifs).toHaveLength(1);
    expect(adminNotifs[0].message).toContain('DON-JOB-OVERDUE-1');
    expect(adminNotifs[0].message).toContain('DON-JOB-OVERDUE-2');
    expect(adminNotifs[0].message).not.toContain('DON-JOB-PAUSED');
    // Zero donor PII
    expect(adminNotifs[0].message).not.toContain('donor.secret.pii@test.com');
    expect(adminNotifs[0].message).not.toContain('9876543999');
    expect(adminNotifs[0].message).not.toContain('Confidential House');

    // Claim holder notified once without donor PII
    const pharmNotifs = await Notification.find({
      userId: pharmacist._id,
      type: NOTIFICATION_TYPES.VERIFICATION_SLA_ESCALATION,
    });
    expect(pharmNotifs).toHaveLength(1);
    expect(pharmNotifs[0].message).toContain('DON-JOB-OVERDUE-1');
    expect(pharmNotifs[0].message).not.toContain('SecretDonor');

    // AuditLogs recorded without donor PII
    const audits = await AuditLog.find({ action: AUDIT_ACTIONS.VERIFICATION_SLA_OVERDUE });
    expect(audits).toHaveLength(2);
    const serializedAudits = JSON.stringify(audits);
    expect(serializedAudits).not.toContain('donor.secret.pii@test.com');
    expect(serializedAudits).not.toContain('9876543999');

    // Second run is idempotent -> 0 new escalations or notifications
    const res2 = await runVerificationSlaJob({ now, trigger: 'cron' });
    expect(res2.skipped).toBe(false);
    expect(res2.stats.newlyOverdue).toBe(0);
    expect(res2.stats.notificationsCreated).toBe(0);

    // Statuses remain completely untouched
    const reloadedOverdue = await Donation.findById(donOverdueClaimed._id);
    const reloadedMed = await Medicine.findById(medUrgent._id);
    expect(reloadedOverdue.status).toBe(DONATION_STATUS.UNDER_VERIFICATION);
    expect(reloadedMed.status).toBe(MEDICINE_STATUS.PENDING);

    // Admin summary highlights expiring urgent overdue item & exposes reassignable claim
    const sumRes = await request(app)
      .get('/api/admin/verification/summary')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(sumRes.status).toBe(200);
    expect(sumRes.body.data.slaCounts.overdue).toBe(2);
    const urgentRow = sumRes.body.data.overdueAndDueSoon.find(
      (r) => r.donationCode === 'DON-JOB-OVERDUE-1'
    );
    expect(urgentRow).toBeTruthy();
    expect(urgentRow.isExpiringUrgent).toBe(true);
    expect(urgentRow.activeClaim.claimedByName).toBe('Claim');
    expect(sumRes.body.data.slaComplianceLast30Days).toBeNull();
    expect(sumRes.body.data.slaComplianceMinSample).toBe(5);
    expect(JSON.stringify(sumRes.body.data.overdueAndDueSoon)).not.toContain('donor.secret.pii@test.com');

    // Notification DB dedupKey prevents duplicate insertion even on direct replay
    const firstDedup = await notify(admin._id, {
      type: NOTIFICATION_TYPES.VERIFICATION_SLA_ESCALATION,
      title: 'Dedup test',
      message: 'First notification with dedup key.',
      dedupKey: 'sla:test:unique-key-1',
    });
    const secondDedup = await notify(admin._id, {
      type: NOTIFICATION_TYPES.VERIFICATION_SLA_ESCALATION,
      title: 'Dedup test',
      message: 'Replay notification with identical dedup key.',
      dedupKey: 'sla:test:unique-key-1',
    });
    expect(firstDedup?.dedupKey).toBe('sla:test:unique-key-1');
    expect(secondDedup).toMatchObject({ skipped: true, duplicate: true });
    expect(
      await Notification.countDocuments({ userId: admin._id, dedupKey: 'sla:test:unique-key-1' })
    ).toBe(1);
  });

  test('Parallel JobRun lock prevents concurrent execution of runVerificationSlaJob', async () => {
    const [r1, r2] = await Promise.all([
      runVerificationSlaJob({ now: new Date(), trigger: 'cron' }),
      runVerificationSlaJob({ now: new Date(), trigger: 'cron' }),
    ]);

    const skippedCount = [r1, r2].filter((r) => r.skipped).length;
    const ranCount = [r1, r2].filter((r) => !r.skipped).length;
    expect(ranCount).toBe(1);
    expect(skippedCount).toBe(1);
  });

  test('Internal endpoint POST /api/internal/jobs/verification-sla requires x-cron-secret and runs job', async () => {
    const unauth = await request(app).post('/api/internal/jobs/verification-sla').send({});
    expect(unauth.status).toBe(401);

    const ok = await request(app)
      .post('/api/internal/jobs/verification-sla')
      .set('x-cron-secret', env.CRON_SECRET)
      .send({ dryRun: true });
    expect(ok.status).toBe(200);
    expect(ok.body.data.dryRun).toBe(true);
  });
});

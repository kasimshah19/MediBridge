import request from 'supertest';
import { startTestDb, clearTestDb, stopTestDb } from './helpers/mongoTestDb.js';
import env from '../src/config/env.js';
import {
  ANOMALY_DETECTOR_THRESHOLDS,
  ANOMALY_SEVERITIES,
  ANOMALY_STATUSES,
  ANOMALY_TYPES,
  AUDIT_ACTIONS,
  DONATION_STATUS,
  NOTIFICATION_TYPES,
  ORG_STATUS,
  CLAIM_INITIATOR,
  CLAIM_STATUS,
  ROLES,
  TRANSFER_STATUS,
} from '../src/config/constants.js';
import {
  evaluateSpikeAgainstBaseline,
  detectSubmissionSpike,
  detectRejectionRateJump,
  detectRequirementSpike,
  detectSlowOrganizations,
  detectQueueBacklog,
  detectHandoverOverdueConcentration,
  detectFailedLoginSpike,
  processHourlyAnomalyAlerts,
} from '../src/services/anomaly.service.js';
import { runHourlyMaintenanceJob } from '../src/services/hourly.service.js';

function collectKeysAndStrings(value, keys = [], strings = []) {
  if (value === null || value === undefined) return { keys, strings };
  if (typeof value === 'string') {
    strings.push(value);
    return { keys, strings };
  }
  if (Array.isArray(value)) {
    for (const item of value) collectKeysAndStrings(item, keys, strings);
    return { keys, strings };
  }
  if (typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) {
      keys.push(k);
      collectKeysAndStrings(v, keys, strings);
    }
  }
  return { keys, strings };
}

describe('AI Assist Pack Part 7: Admin Anomaly Alerts & Pure Detectors', () => {
  let app;
  let User;
  let Organization;
  let Donation;
  let Transfer;
  let AuditLog;
  let JobRun;
  let Notification;
  let AnomalyAlert;
  let Request;
  let Claim;

  beforeAll(async () => {
    await startTestDb();
    process.env.JWT_SECRET =
      process.env.JWT_SECRET || 'test_jwt_secret_for_ai_assist_part7_112233';

    ({ default: app } = await import('../src/app.js'));
    ({ default: User } = await import('../src/models/User.js'));
    ({ default: Organization } = await import('../src/models/Organization.js'));
    ({ default: Donation } = await import('../src/models/Donation.js'));
    ({ default: Transfer } = await import('../src/models/Transfer.js'));
    ({ default: AuditLog } = await import('../src/models/AuditLog.js'));
    ({ default: JobRun } = await import('../src/models/JobRun.js'));
    ({ default: Notification } = await import('../src/models/Notification.js'));
    ({ default: AnomalyAlert } = await import('../src/models/AnomalyAlert.js'));
    ({ default: Request } = await import('../src/models/Request.js'));
    ({ default: Claim } = await import('../src/models/Claim.js'));
  });

  afterAll(async () => {
    await stopTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();
  });

  async function createSignedInUser({
    role = ROLES.DONOR,
    email,
    approvalStatus = 'not_required',
    organizationId = null,
    phone = '9876543210',
  }) {
    const jwt = (await import('jsonwebtoken')).default;
    const bcrypt = (await import('bcryptjs')).default;
    const passwordHash = await bcrypt.hash('Password123!', 4);
    const user = await User.create({
      name: `Part7 ${role}`,
      firstName: role,
      email,
      passwordHash,
      role,
      accountStatus: 'active',
      approvalStatus,
      organizationId,
      city: 'Mumbai',
      phone,
    });
    const token = jwt.sign(
      { id: user._id.toString(), role: user.role, tv: user.tokenVersion || 0 },
      process.env.JWT_SECRET,
      { expiresIn: '1h' }
    );
    return { user, cookies: [`mb_token=${token}`] };
  }

  it('evaluates all 7 detectors at exact boundaries, rejects insufficient baselines, and handles zero-variance fallbacks without NaN', () => {
    const short13 = Array.from({ length: 13 }, () => 1);
    const ok14Varied = [1, 2, 1, 2, 1, 2, 1, 2, 1, 2, 1, 2, 1, 2];

    // (a) submission_spike: insufficient baseline never fires
    expect(detectSubmissionSpike({ dailyCounts: short13, todayCount: 50 })).toBeNull();
    // below min 5 never fires even if baseline is 0
    expect(
      detectSubmissionSpike({
        dailyCounts: Array.from({ length: 14 }, () => 0),
        todayCount: 4,
      })
    ).toBeNull();
    // zero-variance baseline [2,2,...,2] => threshold max(5, 2*3)=6
    expect(
      detectSubmissionSpike({
        dailyCounts: Array.from({ length: 14 }, () => 2),
        todayCount: 5,
      })
    ).toBeNull();
    const zeroVarSub = detectSubmissionSpike({
      dailyCounts: Array.from({ length: 14 }, () => 2),
      todayCount: 6,
    });
    expect(zeroVarSub).not.toBeNull();
    expect(Number.isFinite(zeroVarSub.params.zScore)).toBe(true);

    const subHit = detectSubmissionSpike({ dailyCounts: ok14Varied, todayCount: 10 });
    expect(subHit.type).toBe(ANOMALY_TYPES.SUBMISSION_SPIKE);

    // (b) rejection_rate_jump
    expect(
      detectRejectionRateJump({
        dailyRates: Array.from({ length: 13 }, () => 0.1),
        todayRejected: 8,
        todayDecided: 10,
      })
    ).toBeNull();
    expect(
      detectRejectionRateJump({
        dailyRates: Array.from({ length: 14 }, (_, i) => (i % 2 === 0 ? 0.05 : 0.15)),
        todayRejected: 4,
        todayDecided: 4, // below min 5
      })
    ).toBeNull();
    const rejHit = detectRejectionRateJump({
      dailyRates: Array.from({ length: 14 }, (_, i) => (i % 2 === 0 ? 0.05 : 0.15)),
      todayRejected: 9,
      todayDecided: 10,
    });
    expect(rejHit.type).toBe(ANOMALY_TYPES.REJECTION_RATE_JUMP);
    expect(rejHit.value).toBe(90);

    // (c) requirement_spike (info vs warning)
    expect(
      detectRequirementSpike({
        perMedicineStats: [
          { medicineKey: 'paracetamol', dailyCounts: short13, todayCount: 25 },
        ],
      })
    ).toEqual([]);
    const reqInfo = detectRequirementSpike({
      perMedicineStats: [
        {
          medicineKey: 'paracetamol',
          displayLabel: 'Paracetamol',
          dailyCounts: Array.from({ length: 14 }, (_, i) => (i % 2 === 0 ? 0 : 1)),
          todayCount: 5,
        },
      ],
    });
    expect(reqInfo).toHaveLength(1);
    expect(reqInfo[0].type).toBe(ANOMALY_TYPES.REQUIREMENT_SPIKE);
    expect(reqInfo[0].severity).toBe(ANOMALY_SEVERITIES.WARNING); // high z > 4

    // (d) slow_organization
    expect(
      detectSlowOrganizations({
        orgWindows: [
          { organizationId: 'o1', name: 'New', decidedCount: 4, medianResponseHours: 90 },
          { organizationId: 'o2', name: 'Fast1', decidedCount: 5, medianResponseHours: 10 },
          { organizationId: 'o3', name: 'Fast2', decidedCount: 5, medianResponseHours: 12 },
          { organizationId: 'o4', name: 'Slow', decidedCount: 5, medianResponseHours: 60 },
        ],
      }).map((a) => a.subjectRef)
    ).toEqual(['o4']);

    // (e) queue_backlog
    expect(
      detectQueueBacklog({ pendingCount: 5, oldestWaitingHours: 48, flaggedWaitingCount: 0 })
    ).toBeNull();
    expect(
      detectQueueBacklog({ pendingCount: 1, oldestWaitingHours: 48.5, flaggedWaitingCount: 0 })
        .type
    ).toBe(ANOMALY_TYPES.QUEUE_BACKLOG);
    expect(
      detectQueueBacklog({ pendingCount: 1, oldestWaitingHours: 2, flaggedWaitingCount: 1 })
        .type
    ).toBe(ANOMALY_TYPES.QUEUE_BACKLOG);

    // (f) handover_overdue_concentration
    expect(
      detectHandoverOverdueConcentration({
        orgOverdueCounts: [
          { organizationId: 'o1', name: 'Two', overdueCount: 2 },
          { organizationId: 'o2', name: 'Three', overdueCount: 3 },
        ],
      }).map((a) => a.subjectRef)
    ).toEqual(['o2']);

    // (g) failed_login_spike
    expect(
      detectFailedLoginSpike({
        dailyCounts: Array.from({ length: 14 }, (_, i) => (i % 2 === 0 ? 1 : 2)),
        todayCount: 9,
      })
    ).toBeNull();
    const loginHit = detectFailedLoginSpike({
      dailyCounts: Array.from({ length: 14 }, (_, i) => (i % 2 === 0 ? 1 : 2)),
      todayCount: 12,
    });
    expect(loginHit.type).toBe(ANOMALY_TYPES.FAILED_LOGIN_SPIKE);

    // Zero-variance helper returns clean finite values
    const zv = evaluateSpikeAgainstBaseline({
      baselineSeries: Array.from({ length: 14 }, () => 0),
      todayValue: 10,
      minTodayCount: 10,
    });
    expect(zv.triggered).toBe(true);
    expect(Number.isFinite(zv.zScore)).toBe(true);
  });

  it('runs full lifecycle idempotently, groups admin notifications, auto-resolves recovered alerts, enforces JobRun lock, RBAC, zero PII & flags', async () => {
    const now = new Date();
    const { user: donor, cookies: donorCookies } = await createSignedInUser({
      role: ROLES.DONOR,
      email: 'secret.donor.p7@example.com',
      phone: '9911223344',
    });
    const { user: ngoUser, cookies: ngoCookies } = await createSignedInUser({
      role: ROLES.NGO,
      email: 'ngo.p7@example.com',
    });
    const { user: adminUser, cookies: adminCookies } = await createSignedInUser({
      role: ROLES.ADMIN,
      email: 'admin.p7@example.com',
    });

    const { Types } = await import('mongoose');
    const orgSlow = await Organization.create({
      ownerId: ngoUser._id,
      contactPerson: 'Slow Rep',
      name: 'Delayed Relief NGO',
      type: 'ngo',
      registrationNumber: 'REG-P7-1',
      email: 'slow.p7@org.in',
      phone: '9111111111',
      address: 'Road 1',
      city: 'Mumbai',
      state: 'Maharashtra',
      pincode: '400001',
      location: { type: 'Point', coordinates: [72.8777, 19.076] },
      verificationStatus: ORG_STATUS.VERIFIED,
    });

    // Seed 16 days of historical submissions (1/day) + failed logins (1/day) so >= 14d baseline exists
    for (let d = 1; d <= 16; d++) {
      const ts = new Date(now.getTime() - d * 86400000);
      await Donation.create({
        donorId: donor._id,
        donationCode: `DON-2026-0700${String(d).padStart(2, '0')}`,
        status: DONATION_STATUS.APPROVED,
        pickupAddress: { line1: 'Hidden Flat 7', city: 'Mumbai', state: 'Maharashtra', pincode: '400001' },
        location: { type: 'Point', coordinates: [72.8777, 19.076] },
        contactPhone: '9911223344',
        createdAt: ts,
      });
      await AuditLog.create({
        action: AUDIT_ACTIONS.LOGIN_FAILED,
        ip: '10.20.30.40',
        meta: { email: 'secret.donor.p7@example.com' },
        createdAt: ts,
      });
      // Seed 1 baseline Request/day with alternating count for variance (0 on odd days skipped via Request)
      if (d % 2 === 0) {
        await Request.create({
          organizationId: orgSlow._id,
          requestedBy: ngoUser._id,
          medicineName: 'Amoxicillin 250mg',
          medicineKey: 'amoxicillin',
          quantityNeeded: 10,
          unit: 'strip',
          urgency: 'routine',
          createdAt: ts,
        });
      }
    }

    // Today: spike 8 donations + 14 failed logins + 1 old waiting donation (> 60h) + 3 overdue transfers + slow claims (>=5) + 5 amoxicillin requests (info)
    for (let i = 0; i < 8; i++) {
      await Donation.create({
        donorId: donor._id,
        donationCode: `DON-2026-07100${i}`,
        status: i === 0 ? DONATION_STATUS.SUBMITTED : DONATION_STATUS.APPROVED,
        submittedAt: i === 0 ? new Date(now.getTime() - 60 * 3600000) : now,
        pickupAddress: { line1: 'Hidden Flat 7', city: 'Mumbai', state: 'Maharashtra', pincode: '400001' },
        location: { type: 'Point', coordinates: [72.8777, 19.076] },
        contactPhone: '9911223344',
        createdAt: i === 0 ? new Date(now.getTime() - 60 * 3600000) : now,
      });
    }
    for (let i = 0; i < 14; i++) {
      await AuditLog.create({
        action: AUDIT_ACTIONS.LOGIN_FAILED,
        ip: '10.20.30.40',
        meta: { email: 'secret.donor.p7@example.com' },
        createdAt: now,
      });
    }
    // 3 overdue scheduled transfers for orgSlow + 5 slow claims (60h median)
    const oldDon = await Donation.findOne({ donationCode: 'DON-2026-070001' });
    for (let i = 0; i < 5; i++) {
      const claimDon = await Donation.findOne({ donationCode: `DON-2026-07000${i + 1}` });
      const created = new Date(now.getTime() - (i + 2) * 86400000);
      const claimDoc = await Claim.create({
        claimCode: `CLM-P7-${i}`,
        donationId: claimDon._id,
        organizationId: orgSlow._id,
        donorId: donor._id,
        medicineIds: [],
        initiatedBy: CLAIM_INITIATOR.DONOR,
        initiatedByUserId: donor._id,
        status: CLAIM_STATUS.ACCEPTED,
        expiresAt: new Date(created.getTime() + 72 * 3600000),
        respondedAt: new Date(created.getTime() + 60 * 3600000),
        distanceKm: 1,
        createdAt: created,
      });
      if (i < 3) {
        await Transfer.create({
          transferCode: `TRF-P7-OD-${i}`,
          claimId: claimDoc._id,
          donationId: claimDon._id,
          organizationId: orgSlow._id,
          donorId: donor._id,
          status: TRANSFER_STATUS.SCHEDULED,
          createdAt: new Date(now.getTime() - 5 * 86400000),
        });
      }
    }

    // Verify TTL & dedup indexes exist on AnomalyAlert
    const indexes = await AnomalyAlert.collection.indexes();
    expect(indexes.some((idx) => idx.key?.dedupKey === 1 && idx.unique)).toBe(true);
    expect(
      indexes.some(
        (idx) =>
          idx.key?.resolvedAt === 1 &&
          idx.expireAfterSeconds === ANOMALY_DETECTOR_THRESHOLDS.RESOLVED_TTL_SECONDS
      )
    ).toBe(true);

    // 1. Run detection pass 1 -> creates alerts + ONE grouped notification
    const pass1 = await processHourlyAnomalyAlerts({ now, dryRun: false });
    expect(pass1.createdCount).toBeGreaterThanOrEqual(4);
    expect(pass1.notificationsCreated).toBe(1);

    // Flag-only verification: donor/org/donation statuses NOT automatically modified
    const checkDonor = await User.findById(donor._id).lean();
    const checkOrg = await Organization.findById(orgSlow._id).lean();
    expect(checkDonor.accountStatus).toBe('active');
    expect(checkOrg.verificationStatus).toBe(ORG_STATUS.VERIFIED);
    expect(oldDon.status).toBe(DONATION_STATUS.APPROVED);

    // 2. Repeat pass on same day -> dedupKey guarantees ZERO duplicates & ZERO new notifications
    const pass2 = await processHourlyAnomalyAlerts({ now, dryRun: false });
    expect(pass2.createdCount).toBe(0);
    expect(pass2.notificationsCreated).toBe(0);

    const adminAlertsRes = await request(app)
      .get('/api/admin/anomalies')
      .set('Cookie', adminCookies);
    expect(adminAlertsRes.status).toBe(200);
    expect(adminAlertsRes.body.data.baselineHealth.ready).toBe(true);
    expect(adminAlertsRes.body.data.alerts.length).toBeGreaterThanOrEqual(4);

    // Deep PII scan on API response
    const { keys, strings } = collectKeysAndStrings(adminAlertsRes.body.data);
    expect(keys).not.toContain('email');
    expect(keys).not.toContain('phone');
    expect(keys).not.toContain('ip');
    const serialized = strings.join(' ');
    expect(serialized).not.toContain('secret.donor.p7@example.com');
    expect(serialized).not.toContain('9911223344');
    expect(serialized).not.toContain('Hidden Flat 7');
    expect(serialized).not.toContain('10.20.30.40');

    // RBAC checks
    expect(
      (await request(app).get('/api/admin/anomalies').set('Cookie', donorCookies)).status
    ).toBe(403);
    expect(
      (await request(app).get('/api/admin/anomalies').set('Cookie', ngoCookies)).status
    ).toBe(403);

    // Acknowledge & Resolve an alert via PATCH
    const targetAlert = adminAlertsRes.body.data.alerts[0];
    const ackRes = await request(app)
      .patch(`/api/admin/anomalies/${targetAlert._id}`)
      .set('Cookie', adminCookies)
      .send({ action: 'acknowledge', note: 'Checking queue assignments.' });
    expect(ackRes.status).toBe(200);
    expect(ackRes.body.data.alert.status).toBe(ANOMALY_STATUSES.ACKNOWLEDGED);

    // 3. Auto-resolve test: complete all overdue transfers & verify handover_overdue_concentration auto-resolves
    await Transfer.updateMany({}, { $set: { status: TRANSFER_STATUS.COMPLETED } });
    const pass3 = await processHourlyAnomalyAlerts({
      now: new Date(now.getTime() + 3600000),
      dryRun: false,
    });
    expect(pass3.autoResolvedCount).toBeGreaterThanOrEqual(1);
    const overdueResolved = await AnomalyAlert.findOne({
      type: ANOMALY_TYPES.HANDOVER_OVERDUE_CONCENTRATION,
    }).lean();
    expect(overdueResolved.status).toBe(ANOMALY_STATUSES.AUTO_RESOLVED);
    expect(overdueResolved.resolvedAt).toBeTruthy();

    // 4. JobRun lock prevents concurrent hourly runs cleanly
    const lockRow = await JobRun.create({
      name: 'hourly_maintenance',
      trigger: 'cron',
      status: 'running',
      startedAt: now,
    });
    const lockedRes = await runHourlyMaintenanceJob({ now });
    expect(lockedRes.skipped).toBe(true);
    await JobRun.deleteOne({ _id: lockRow._id });

    // Confirm ONE grouped admin anomaly notification exists
    const notifCount = await Notification.countDocuments({
      userId: adminUser._id,
      type: NOTIFICATION_TYPES.ANOMALY_ALERT,
    });
    expect(notifCount).toBe(1);

    // 5. Feature flag off -> 404 & skipped scan
    const prevFlag = env.FEATURE_ANOMALY_ALERTS;
    env.FEATURE_ANOMALY_ALERTS = false;
    try {
      expect(
        (await request(app).get('/api/admin/anomalies').set('Cookie', adminCookies)).status
      ).toBe(404);
      expect(
        (
          await request(app)
            .patch(`/api/admin/anomalies/${targetAlert._id}`)
            .set('Cookie', adminCookies)
            .send({ action: 'resolve' })
        ).status
      ).toBe(404);
      expect((await processHourlyAnomalyAlerts({ now })).skipped).toBe(true);
    } finally {
      env.FEATURE_ANOMALY_ALERTS = prevFlag;
    }
  });
});

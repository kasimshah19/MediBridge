import request from 'supertest';
import { startTestDb, clearTestDb, stopTestDb } from './helpers/mongoTestDb.js';
import env from '../src/config/env.js';
import {
  ROLES,
  ORG_STATUS,
  DONATION_STATUS,
  MEDICINE_STATUS,
  REQUEST_STATUS,
  CLAIM_STATUS,
  CLAIM_INITIATOR,
  NOTIFICATION_TYPES,
} from '../src/config/constants.js';
import {
  computeUrgencyBoost,
  evaluateFeasibility,
  suggestRecipients,
  getAdminRoutingWorklist,
  processHourlyRoutingAlerts,
} from '../src/services/routing.service.js';
import { refreshAllVerifiedOrgStats } from '../src/services/orgStats.service.js';
import { runHourlyMaintenanceJob } from '../src/services/hourly.service.js';
import { nowIST } from '../src/utils/dates.js';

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

function futureExpiryDaysFromNow(days, now = new Date()) {
  return nowIST(now).plus({ days }).endOf('day').toJSDate();
}

describe('AI Assist Pack Part 6: Expiry-Aware Routing Suggestions', () => {
  let app;
  let User;
  let Organization;
  let Donation;
  let Medicine;
  let Request;
  let Claim;
  let Notification;

  beforeAll(async () => {
    await startTestDb();
    process.env.JWT_SECRET =
      process.env.JWT_SECRET || 'test_jwt_secret_for_ai_assist_part6_998877';

    ({ default: app } = await import('../src/app.js'));
    ({ default: User } = await import('../src/models/User.js'));
    ({ default: Organization } = await import('../src/models/Organization.js'));
    ({ default: Donation } = await import('../src/models/Donation.js'));
    ({ default: Medicine } = await import('../src/models/Medicine.js'));
    ({ default: Request } = await import('../src/models/Request.js'));
    ({ default: Claim } = await import('../src/models/Claim.js'));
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
    email,
    approvalStatus = 'not_required',
    organizationId = null,
    name = `Test ${role}`,
    phone = '9876543210',
  }) {
    const jwt = (await import('jsonwebtoken')).default;
    const bcrypt = (await import('bcryptjs')).default;
    const passwordHash = await bcrypt.hash('Password123!', 4);
    const user = await User.create({
      name,
      firstName: name.split(' ')[0],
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

  it('enforces feasibility sample threshold >= 5, calculates urgency boost cleanly, and warns when response + pickup margin exceeds remaining days', () => {
    const belowSample = evaluateFeasibility({
      minDaysLeft: 1,
      orgStats: {
        claimsAccepted: 4,
        claimsDeclined: 0,
        claimsExpiredNoResponse: 0,
        medianResponseHours: 96,
      },
      minSample: 5,
      pickupMarginHours: 24,
    });
    expect(belowSample.hasEnoughSample).toBe(false);
    expect(belowSample.typicalResponseHours).toBeNull();
    expect(belowSample.mayNotReachInTime).toBe(false);

    const tightWarn = evaluateFeasibility({
      minDaysLeft: 2, // 48h available
      orgStats: {
        claimsAccepted: 5,
        claimsDeclined: 0,
        claimsExpiredNoResponse: 0,
        medianResponseHours: 30, // 30 + 24 = 54h > 48h
      },
      minSample: 5,
      pickupMarginHours: 24,
    });
    expect(tightWarn.hasEnoughSample).toBe(true);
    expect(tightWarn.typicalResponseHours).toBe(30);
    expect(tightWarn.mayNotReachInTime).toBe(true);

    const comfortable = evaluateFeasibility({
      minDaysLeft: 15, // 360h available
      orgStats: {
        claimsAccepted: 5,
        claimsDeclined: 0,
        claimsExpiredNoResponse: 0,
        medianResponseHours: 6, // 6 + 24 = 30h <= 360h
      },
      minSample: 5,
      pickupMarginHours: 24,
    });
    expect(comfortable.hasEnoughSample).toBe(true);
    expect(comfortable.typicalResponseHours).toBe(6);
    expect(comfortable.mayNotReachInTime).toBe(false);

    expect(computeUrgencyBoost({ minDaysLeft: 5 })).toBeGreaterThan(
      computeUrgencyBoost({ minDaysLeft: 25 })
    );
    expect(computeUrgencyBoost({ minDaysLeft: 25 })).toBeGreaterThan(
      computeUrgencyBoost({ minDaysLeft: 40 })
    );
  });

  it('filters boundaries (45 included, 46 excluded, 0 included, expired/reserved excluded), ranks top 3, hides donor PII, enforces RBAC & flags, and sends idempotent hourly admin alerts', async () => {
    const now = new Date();
    const { user: donorOwner, cookies: donorCookies } = await createSignedInUser({
      role: ROLES.DONOR,
      email: 'donor.owner.p6@example.com',
      name: 'Secret Donor Name',
      phone: '9988776655',
    });
    const { cookies: otherDonorCookies } = await createSignedInUser({
      role: ROLES.DONOR,
      email: 'donor.other.p6@example.com',
      name: 'Other Donor',
    });
    const { user: ngoUser, cookies: ngoCookies } = await createSignedInUser({
      role: ROLES.NGO,
      email: 'ngo.p6@example.com',
    });
    const { user: adminUser, cookies: adminCookies } = await createSignedInUser({
      role: ROLES.ADMIN,
      email: 'admin.p6@example.com',
    });

    const { Types } = await import('mongoose');
    // Create 4 verified organizations near Mumbai + 1 unverified
    const orgs = await Organization.create([
      {
        ownerId: ngoUser._id,
        contactPerson: 'Alpha Rep',
        name: 'Alpha Urgent Clinic',
        type: 'ngo',
        registrationNumber: 'REG-P6-1',
        email: 'alpha.p6@org.in',
        phone: '9111111111',
        address: 'Addr 1',
        city: 'Mumbai',
        state: 'Maharashtra',
        pincode: '400001',
        location: { type: 'Point', coordinates: [72.885, 19.076] }, // ~0.8 km
        verificationStatus: ORG_STATUS.VERIFIED,
      },
      {
        ownerId: new Types.ObjectId(),
        contactPerson: 'Beta Rep',
        name: 'Beta Slow Relief',
        type: 'ngo',
        registrationNumber: 'REG-P6-2',
        email: 'beta.p6@org.in',
        phone: '9222222222',
        address: 'Addr 2',
        city: 'Mumbai',
        state: 'Maharashtra',
        pincode: '400002',
        location: { type: 'Point', coordinates: [72.895, 19.076] }, // ~1.8 km
        verificationStatus: ORG_STATUS.VERIFIED,
      },
      {
        ownerId: new Types.ObjectId(),
        contactPerson: 'Gamma Rep',
        name: 'Gamma Standard Care',
        type: 'ngo',
        registrationNumber: 'REG-P6-3',
        email: 'gamma.p6@org.in',
        phone: '9333333333',
        address: 'Addr 3',
        city: 'Mumbai',
        state: 'Maharashtra',
        pincode: '400003',
        location: { type: 'Point', coordinates: [72.905, 19.076] }, // ~2.9 km
        verificationStatus: ORG_STATUS.VERIFIED,
      },
      {
        ownerId: new Types.ObjectId(),
        contactPerson: 'Delta Rep',
        name: 'Delta Far Org',
        type: 'ngo',
        registrationNumber: 'REG-P6-4',
        email: 'delta.p6@org.in',
        phone: '9444444444',
        address: 'Addr 4',
        city: 'Pune',
        state: 'Maharashtra',
        pincode: '411001',
        location: { type: 'Point', coordinates: [73.8567, 18.5204] }, // ~120 km
        verificationStatus: ORG_STATUS.VERIFIED,
      },
      {
        ownerId: new Types.ObjectId(),
        contactPerson: 'Pending Rep',
        name: 'Pending Unverified Org',
        type: 'ngo',
        registrationNumber: 'REG-P6-5',
        email: 'pending.p6@org.in',
        phone: '9555555555',
        address: 'Addr 5',
        city: 'Mumbai',
        state: 'Maharashtra',
        pincode: '400005',
        location: { type: 'Point', coordinates: [72.878, 19.076] },
        verificationStatus: ORG_STATUS.PENDING,
      },
    ]);

    const [orgAlpha, orgBeta, orgGamma] = orgs;
    await User.updateOne({ _id: ngoUser._id }, { $set: { organizationId: orgAlpha._id } });

    // Alpha requires Paracetamol urgently; Delta also has open req but is 120 km away
    await Request.create([
      {
        organizationId: orgAlpha._id,
        requestedBy: ngoUser._id,
        medicineName: 'Paracetamol 500mg',
        quantityNeeded: 20,
        unit: 'strip',
        urgency: 'urgent',
        status: REQUEST_STATUS.OPEN,
      },
      {
        organizationId: orgGamma._id,
        requestedBy: ngoUser._id,
        medicineName: 'Paracetamol 500mg',
        quantityNeeded: 10,
        unit: 'strip',
        urgency: 'soon',
        status: REQUEST_STATUS.OPEN,
      },
    ]);

    // Seed OrgStats for Beta: 5 claims accepted with 60h median (triggers warning when minDaysLeft = 1 or 2)
    // and Alpha: 6 claims accepted with 4h median
    const histDonation = await Donation.create({
      donorId: donorOwner._id,
      donationCode: 'DON-2026-090001',
      status: DONATION_STATUS.COMPLETED,
      pickupAddress: { line1: 'Hidden Flat 9B', city: 'Mumbai', state: 'Maharashtra', pincode: '400001' },
      location: { type: 'Point', coordinates: [72.8777, 19.076] },
      contactPhone: '9988776655',
    });
    for (let i = 0; i < 6; i++) {
      const hDon = await Donation.create({
        donorId: donorOwner._id,
        donationCode: `DON-2026-0901${i}`,
        status: DONATION_STATUS.COMPLETED,
        pickupAddress: { line1: 'Hidden Street', city: 'Mumbai', state: 'Maharashtra', pincode: '400001' },
        location: { type: 'Point', coordinates: [72.8777, 19.076] },
        contactPhone: '9988776655',
      });
      const created = new Date(now.getTime() - (i + 15) * 86400000);
      await Claim.create({
        claimCode: `CLM-P6-A-${i}`,
        donationId: hDon._id,
        organizationId: orgAlpha._id,
        donorId: donorOwner._id,
        medicineIds: [],
        initiatedBy: CLAIM_INITIATOR.DONOR,
        initiatedByUserId: donorOwner._id,
        status: CLAIM_STATUS.COMPLETED,
        expiresAt: new Date(created.getTime() + 72 * 3600000),
        respondedAt: new Date(created.getTime() + 4 * 3600000),
        distanceKm: 1,
        createdAt: created,
      });
      await Claim.create({
        claimCode: `CLM-P6-B-${i}`,
        donationId: hDon._id,
        organizationId: orgBeta._id,
        donorId: donorOwner._id,
        medicineIds: [],
        initiatedBy: CLAIM_INITIATOR.DONOR,
        initiatedByUserId: donorOwner._id,
        status: CLAIM_STATUS.COMPLETED,
        expiresAt: new Date(created.getTime() + 72 * 3600000),
        respondedAt: new Date(created.getTime() + 60 * 3600000),
        distanceKm: 2,
        createdAt: created,
      });
    }
    await refreshAllVerifiedOrgStats({ now });

    // Primary test donation containing boundary items: 45d (in), 46d (out), 0d (in), expired (out), reserved (out)
    const testDonation = await Donation.create({
      donorId: donorOwner._id,
      donationCode: 'DON-2026-090999',
      status: DONATION_STATUS.APPROVED,
      pickupAddress: {
        line1: 'Private Secret Tower 404',
        city: 'Mumbai',
        state: 'Maharashtra',
        pincode: '400001',
      },
      location: { type: 'Point', coordinates: [72.8777, 19.076] },
      contactPhone: '9988776655',
    });

    const med45 = await Medicine.create({
      donationId: testDonation._id,
      donorId: donorOwner._id,
      medicineId: 'MED-2026-P6-45',
      name: 'Paracetamol 500mg',
      batchNumber: 'P6B45',
      expiryDate: futureExpiryDaysFromNow(45, now),
      quantity: 12,
      unit: 'strip',
      medicineType: 'tablet',
      packagingCondition: 'sealed',
      storageCondition: 'room_temperature',
      status: MEDICINE_STATUS.APPROVED,
    });
    const med46 = await Medicine.create({
      donationId: testDonation._id,
      donorId: donorOwner._id,
      medicineId: 'MED-2026-P6-46',
      name: 'Paracetamol 500mg Day46',
      batchNumber: 'P6B46',
      expiryDate: futureExpiryDaysFromNow(46, now),
      quantity: 10,
      unit: 'strip',
      medicineType: 'tablet',
      packagingCondition: 'sealed',
      storageCondition: 'room_temperature',
      status: MEDICINE_STATUS.APPROVED,
    });
    const med0 = await Medicine.create({
      donationId: testDonation._id,
      donorId: donorOwner._id,
      medicineId: 'MED-2026-P6-00',
      name: 'Paracetamol 500mg Today',
      batchNumber: 'P6B00',
      expiryDate: futureExpiryDaysFromNow(0, now),
      quantity: 5,
      unit: 'strip',
      medicineType: 'tablet',
      packagingCondition: 'sealed',
      storageCondition: 'room_temperature',
      status: MEDICINE_STATUS.APPROVED,
    });
    const medExpired = await Medicine.create({
      donationId: testDonation._id,
      donorId: donorOwner._id,
      medicineId: 'MED-2026-P6-EXP',
      name: 'Old Medicine',
      batchNumber: 'P6EXP',
      expiryDate: new Date(now.getTime() - 2 * 86400000),
      quantity: 3,
      unit: 'strip',
      medicineType: 'tablet',
      packagingCondition: 'sealed',
      storageCondition: 'room_temperature',
      status: MEDICINE_STATUS.APPROVED,
    });
    const medReserved = await Medicine.create({
      donationId: testDonation._id,
      donorId: donorOwner._id,
      medicineId: 'MED-2026-P6-RES',
      name: 'Reserved Paracetamol',
      batchNumber: 'P6RES',
      expiryDate: futureExpiryDaysFromNow(10, now),
      quantity: 8,
      unit: 'strip',
      medicineType: 'tablet',
      packagingCondition: 'sealed',
      storageCondition: 'room_temperature',
      status: MEDICINE_STATUS.APPROVED,
      reservation: { claimId: histDonation._id, reservedAt: now },
    });

    await Donation.updateOne(
      { _id: testDonation._id },
      { $set: { items: [med45._id, med46._id, med0._id, medExpired._id, medReserved._id] } }
    );

    const claimCountBefore = await Claim.countDocuments();
    const notifCountBefore = await Notification.countDocuments();

    // 1. Direct service boundary & top-3 verification
    const svcRes = await suggestRecipients(testDonation, { now, urgentDays: 45 });
    const eligibleCodes = svcRes.eligibleItems.map((it) => it.medicineCode);
    expect(eligibleCodes).toContain('MED-2026-P6-00');
    expect(eligibleCodes).toContain('MED-2026-P6-45');
    expect(eligibleCodes).not.toContain('MED-2026-P6-46');
    expect(eligibleCodes).not.toContain('MED-2026-P6-EXP');
    expect(eligibleCodes).not.toContain('MED-2026-P6-RES');
    expect(svcRes.minDaysLeft).toBe(0);
    expect(svcRes.suggestions.length).toBe(3);
    expect(svcRes.suggestions.map((s) => s.organization.name)).not.toContain(
      'Pending Unverified Org'
    );
    expect(svcRes.suggestions[0].organization.name).toBe('Alpha Urgent Clinic');
    expect(svcRes.suggestions[0].feasibility.hasEnoughSample).toBe(true);
    expect(svcRes.suggestions[0].feasibility.typicalResponseHours).toBe(4);
    const betaEntry = svcRes.suggestions.find(
      (s) => s.organization.name === 'Beta Slow Relief'
    );
    expect(betaEntry.feasibility.mayNotReachInTime).toBe(true);
    const gammaEntry = svcRes.suggestions.find(
      (s) => s.organization.name === 'Gamma Standard Care'
    );
    expect(gammaEntry.feasibility.hasEnoughSample).toBe(false);
    expect(gammaEntry.feasibility.typicalResponseHours).toBeNull();

    // Calling suggestRecipients must NOT create any claim or notification automatically
    expect(await Claim.countDocuments()).toBe(claimCountBefore);
    expect(await Notification.countDocuments()).toBe(notifCountBefore);

    // 2. HTTP RBAC & Zero PII checks
    const donorOk = await request(app)
      .get(`/api/routing/suggestions/${testDonation._id}`)
      .set('Cookie', donorCookies);
    expect(donorOk.status).toBe(200);
    expect(donorOk.body.data.suggestions.length).toBe(3);

    const { keys, strings } = collectKeysAndStrings(donorOk.body.data);
    expect(keys).not.toContain('contactPhone');
    expect(keys).not.toContain('email');
    expect(strings.join(' ')).not.toContain('Private Secret Tower 404');
    expect(strings.join(' ')).not.toContain('9988776655');
    expect(strings.join(' ')).not.toContain('Secret Donor Name');

    expect(
      (
        await request(app)
          .get(`/api/routing/suggestions/${testDonation._id}`)
          .set('Cookie', otherDonorCookies)
      ).status
    ).toBe(403);
    expect(
      (
        await request(app)
          .get(`/api/routing/suggestions/${testDonation._id}`)
          .set('Cookie', ngoCookies)
      ).status
    ).toBe(403);
    expect(
      (
        await request(app)
          .get(`/api/routing/suggestions/${testDonation._id}`)
          .set('Cookie', adminCookies)
      ).status
    ).toBe(200);

    // 3. NGO /api/ngo/available?expiringSoon=true&sort=expiry_soonest excludes 46d
    const ngoAvail = await request(app)
      .get('/api/ngo/available?radiusKm=10&expiringSoon=true&sort=expiry_soonest')
      .set('Cookie', ngoCookies);
    expect(ngoAvail.status).toBe(200);
    const ngoMedCodes = ngoAvail.body.data.donations.flatMap((d) =>
      d.items.map((m) => m.name)
    );
    expect(ngoMedCodes).toContain('Paracetamol 500mg Today');
    expect(ngoMedCodes).toContain('Paracetamol 500mg');
    expect(ngoMedCodes).not.toContain('Paracetamol 500mg Day46');

    // 4. Admin worklist & hourly idempotent notification checks
    const adminWorklistRes = await request(app)
      .get('/api/admin/routing/worklist')
      .set('Cookie', adminCookies);
    expect(adminWorklistRes.status).toBe(200);
    expect(adminWorklistRes.body.data.totalItems).toBe(2);
    expect(
      JSON.stringify(adminWorklistRes.body.data)
    ).not.toContain('Private Secret Tower 404');
    expect(JSON.stringify(adminWorklistRes.body.data)).not.toContain('9988776655');

    expect(
      (
        await request(app)
          .get('/api/admin/routing/worklist')
          .set('Cookie', donorCookies)
      ).status
    ).toBe(403);

    const wlSvc = await getAdminRoutingWorklist({ now });
    expect(wlSvc.items.map((i) => i.medicineCode)).toEqual([
      'MED-2026-P6-00',
      'MED-2026-P6-45',
    ]);

    // Hourly alerts: run 1 notifies admin ONCE, run 2 is idempotent (0 new notifications)
    const alertRun1 = await processHourlyRoutingAlerts({ now, dryRun: false });
    expect(alertRun1.newlyAlerted).toBe(2);
    expect(alertRun1.notificationsCreated).toBe(1);

    const alertRun2 = await processHourlyRoutingAlerts({ now, dryRun: false });
    expect(alertRun2.newlyAlerted).toBe(0);
    expect(alertRun2.notificationsCreated).toBe(0);

    const adminNotifs = await Notification.find({
      userId: adminUser._id,
      type: NOTIFICATION_TYPES.EXPIRY_WARNING,
    }).lean();
    expect(adminNotifs.length).toBe(1);
    expect(adminNotifs[0].message).toContain('DON-2026-090999');
    expect(adminNotifs[0].message).not.toContain('Private Secret Tower');

    // Full hourly job wires routingAlerts cleanly
    const hourlyRes = await runHourlyMaintenanceJob({
      now: new Date(now.getTime() + 60000),
      dryRun: true,
    });
    expect(hourlyRes.stats.routingAlerts).toBeDefined();

    // Active claim removes donation from unmatched worklist
    await Claim.create({
      claimCode: 'CLM-P6-ACTIVE',
      donationId: testDonation._id,
      organizationId: orgAlpha._id,
      donorId: donorOwner._id,
      medicineIds: [med45._id],
      initiatedBy: CLAIM_INITIATOR.DONOR,
      initiatedByUserId: donorOwner._id,
      status: CLAIM_STATUS.PENDING,
      expiresAt: new Date(now.getTime() + 72 * 3600000),
      distanceKm: 1,
    });
    const afterClaimWl = await getAdminRoutingWorklist({ now });
    expect(afterClaimWl.totalItems).toBe(0);

    // 5. Flag off -> 404 on routes & alerts skipped
    const prevFlag = env.FEATURE_ROUTING_SUGGESTIONS;
    env.FEATURE_ROUTING_SUGGESTIONS = false;
    try {
      expect(
        (
          await request(app)
            .get(`/api/routing/suggestions/${testDonation._id}`)
            .set('Cookie', donorCookies)
        ).status
      ).toBe(404);
      expect(
        (
          await request(app)
            .get('/api/admin/routing/worklist')
            .set('Cookie', adminCookies)
        ).status
      ).toBe(404);
      const skippedJob = await processHourlyRoutingAlerts({ now });
      expect(skippedJob.skipped).toBe(true);
    } finally {
      env.FEATURE_ROUTING_SUGGESTIONS = prevFlag;
    }
  });
});

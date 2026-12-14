import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import request from 'supertest';
import mongoose from 'mongoose';
import { startTestDb, clearTestDb, stopTestDb } from './helpers/mongoTestDb.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

describe('Part 4 Backend: Pickup Scheduling, Boundaries, Race Confirm, Reminders, ICS & No-Show', () => {
  let app;
  let User;
  let Organization;
  let Donation;
  let Medicine;
  let Claim;
  let Transfer;
  let Pickup;
  let Notification;
  let pickupService;
  let transferService;
  let hourlyService;

  beforeAll(async () => {
    await startTestDb();
    process.env.JWT_SECRET =
      process.env.JWT_SECRET || 'test_jwt_secret_key_for_part4_pickup_tests_12345';
    process.env.CRON_SECRET = process.env.CRON_SECRET || 'part4_test_cron_secret_12345';
    process.env.ALLOW_DEV_TIME_TRAVEL = 'true';

    ({ default: app } = await import('../src/app.js'));
    ({ default: User } = await import('../src/models/User.js'));
    ({ default: Organization } = await import('../src/models/Organization.js'));
    ({ default: Donation } = await import('../src/models/Donation.js'));
    ({ default: Medicine } = await import('../src/models/Medicine.js'));
    ({ default: Claim } = await import('../src/models/Claim.js'));
    ({ default: Transfer } = await import('../src/models/Transfer.js'));
    ({ default: Pickup } = await import('../src/models/Pickup.js'));
    ({ default: Notification } = await import('../src/models/Notification.js'));

    pickupService = await import('../src/services/pickup.service.js');
    transferService = await import('../src/services/transfer.service.js');
    hourlyService = await import('../src/services/hourly.service.js');
  }, 60000);

  afterAll(async () => {
    await stopTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();
  });

  async function seedActiveTransferScenario({ transferCreatedAt = new Date() } = {}) {
    const donorReg = await request(app).post('/api/auth/register').send({
      name: 'Riya Deshmukh',
      email: `donor.${Date.now()}.${Math.floor(Math.random() * 10000)}@example.com`,
      phone: '9876501111',
      password: 'Password123!',
      confirmPassword: 'Password123!',
      role: 'donor',
      city: 'Pune',
      preferredLanguage: 'mr',
    });
    const donorUser = donorReg.body.data.user;
    const donorToken = donorReg.body.data.token;

    const jwt = (await import('jsonwebtoken')).default;
    const bcrypt = (await import('bcryptjs')).default;

    const ngoUser = await User.create({
      name: 'Seva Clinic Coord',
      email: `ngo.${Date.now()}.${Math.floor(Math.random() * 1000)}@example.com`,
      phone: '9876502222',
      passwordHash: await bcrypt.hash('Password123!', 4),
      role: 'ngo',
      city: 'Pune',
      accountStatus: 'active',
      approvalStatus: 'approved',
    });

    const org = await Organization.create({
      name: 'Seva Health NGO',
      type: 'ngo',
      ownerId: ngoUser._id,
      contactPerson: 'Seva Clinic Coord',
      registrationNumber: `NGO-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      email: `seva.${Date.now()}@ngo.test`,
      phone: '9876599999',
      address: '42 Secret Clinic Lane, Kothrud',
      city: 'Pune',
      state: 'Maharashtra',
      pincode: '411038',
      location: { type: 'Point', coordinates: [73.81, 18.51] },
      verificationStatus: 'verified',
    });
    ngoUser.organizationId = org._id;
    await ngoUser.save();
    const ngoToken = jwt.sign(
      { id: ngoUser._id, role: 'ngo', tv: ngoUser.tokenVersion },
      process.env.JWT_SECRET,
      { expiresIn: '1h' }
    );

    const otherUser = await User.create({
      name: 'Other Donor',
      email: `other.${Date.now()}.${Math.floor(Math.random() * 1000)}@example.com`,
      phone: '9876503333',
      passwordHash: await bcrypt.hash('Password123!', 4),
      role: 'donor',
      city: 'Pune',
      accountStatus: 'active',
      approvalStatus: 'approved',
    });
    const otherToken = jwt.sign(
      { id: otherUser._id, role: 'donor', tv: otherUser.tokenVersion },
      process.env.JWT_SECRET,
      { expiresIn: '1h' }
    );

    const adminUser = await User.create({
      name: 'System Admin',
      email: `admin.${Date.now()}.${Math.floor(Math.random() * 1000)}@example.com`,
      phone: '9876504444',
      passwordHash: await bcrypt.hash('Password123!', 4),
      role: 'admin',
      city: 'Mumbai',
      accountStatus: 'active',
      approvalStatus: 'approved',
    });
    const adminToken = jwt.sign(
      { id: adminUser._id, role: 'admin', tv: adminUser.tokenVersion },
      process.env.JWT_SECRET,
      { expiresIn: '1h' }
    );

    const donation = await Donation.create({
      donorId: donorUser._id,
      donationCode: `DON-2026-${Math.floor(100000 + Math.random() * 800000)}`,
      status: 'matched',
      pickupAddress: {
        line1: '101 Hidden Home Street',
        city: 'Pune',
        state: 'Maharashtra',
        pincode: '411001',
      },
      preferredTimeSlot: 'Morning 09:00 - 11:00',
      location: { type: 'Point', coordinates: [73.8567, 18.5204] },
      matchedOrganizationId: org._id,
    });

    const med = await Medicine.create({
      medicineId: `MED-2026-${Math.floor(100000 + Math.random() * 800000)}`,
      donationId: donation._id,
      donorId: donorUser._id,
      name: 'Paracetamol 500mg',
      batchNumber: 'BATCH-P4',
      expiryDate: new Date(Date.now() + 200 * 24 * 60 * 60 * 1000),
      quantity: 2,
      unit: 'strip',
      type: 'tablet',
      status: 'reserved',
      reservedForOrganizationId: org._id,
    });

    const claim = await Claim.create({
      claimCode: `CLM-2026-${Math.floor(100000 + Math.random() * 800000)}`,
      donationId: donation._id,
      donorId: donorUser._id,
      organizationId: org._id,
      initiatedBy: 'ngo',
      initiatedByUserId: ngoUser._id,
      distanceKm: 4.5,
      medicineIds: [med._id],
      itemsSnapshot: [
        {
          medicineId: med._id,
          name: med.name,
          batchNumber: med.batchNumber,
          expiryDate: med.expiryDate,
          quantity: med.quantity,
          unit: med.unit,
        },
      ],
      status: 'accepted',
      expiresAt: new Date(Date.now() + 48 * 60 * 60 * 1000),
    });

    const transfer = await transferService.createTransferForClaim(claim);
    if (transferCreatedAt) {
      await Transfer.updateOne({ _id: transfer._id }, { $set: { createdAt: transferCreatedAt } });
    }
    const reloadedTransfer = await Transfer.findById(transfer._id);

    return {
      donorUser,
      donorToken,
      ngoUser,
      ngoToken,
      org,
      otherToken,
      adminUser,
      adminToken,
      donation,
      med,
      claim,
      transfer: reloadedTransfer,
    };
  }

  test('validates strict IST time boundaries, lead time, 14-day window, transfer lifetime, overlap, and duration', () => {
    // Anchor now at 2026-06-10 04:00:00 IST (= 2026-06-09T22:30:00.000Z)
    const now = new Date('2026-06-10T04:00:00+05:30');
    const transferCreatedAt = new Date('2026-06-10T03:00:00+05:30');

    // Exact lower boundaries: 07:00 IST start, 30 min duration -> VALID
    expect(() =>
      pickupService.validatePickupSlots(
        [
          {
            startAt: '2026-06-10T07:00:00+05:30',
            endAt: '2026-06-10T07:30:00+05:30',
          },
        ],
        { transferCreatedAt, now }
      )
    ).not.toThrow();

    // 06:59 IST start -> INVALID
    expect(() =>
      pickupService.validatePickupSlots(
        [
          {
            startAt: '2026-06-10T06:59:00+05:30',
            endAt: '2026-06-10T07:59:00+05:30',
          },
        ],
        { transferCreatedAt, now }
      )
    ).toThrow(/07:00 and 21:00 IST/);

    // Exact 21:00 IST end (180 mins max duration) -> VALID
    expect(() =>
      pickupService.validatePickupSlots(
        [
          {
            startAt: '2026-06-10T18:00:00+05:30',
            endAt: '2026-06-10T21:00:00+05:30',
          },
        ],
        { transferCreatedAt, now }
      )
    ).not.toThrow();

    // 21:01 IST end -> INVALID
    expect(() =>
      pickupService.validatePickupSlots(
        [
          {
            startAt: '2026-06-10T19:01:00+05:30',
            endAt: '2026-06-10T21:01:00+05:30',
          },
        ],
        { transferCreatedAt, now }
      )
    ).toThrow(/07:00 and 21:00 IST/);

    // Lead time < 2h (05:59 IST when now=04:00 IST) -> INVALID
    const nowDay = new Date('2026-06-10T08:00:00+05:30');
    expect(() =>
      pickupService.validatePickupSlots(
        [
          {
            startAt: '2026-06-10T09:59:00+05:30',
            endAt: '2026-06-10T10:30:00+05:30',
          },
        ],
        { transferCreatedAt, now: nowDay }
      )
    ).toThrow(/2 hours/);

    // Duration 29m and 181m -> INVALID
    expect(() =>
      pickupService.validatePickupSlots(
        [
          {
            startAt: '2026-06-11T10:00:00+05:30',
            endAt: '2026-06-11T10:29:00+05:30',
          },
        ],
        { transferCreatedAt, now: nowDay }
      )
    ).toThrow(/30 and 180/);
    expect(() =>
      pickupService.validatePickupSlots(
        [
          {
            startAt: '2026-06-11T10:00:00+05:30',
            endAt: '2026-06-11T13:01:00+05:30',
          },
        ],
        { transferCreatedAt, now: nowDay }
      )
    ).toThrow(/30 and 180/);

    // Overlapping vs touching slots
    expect(() =>
      pickupService.validatePickupSlots(
        [
          { startAt: '2026-06-11T10:00:00+05:30', endAt: '2026-06-11T11:00:00+05:30' },
          { startAt: '2026-06-11T10:30:00+05:30', endAt: '2026-06-11T11:30:00+05:30' },
        ],
        { transferCreatedAt, now: nowDay }
      )
    ).toThrow(/overlap/i);

    expect(() =>
      pickupService.validatePickupSlots(
        [
          { startAt: '2026-06-11T10:00:00+05:30', endAt: '2026-06-11T11:00:00+05:30' },
          { startAt: '2026-06-11T11:00:00+05:30', endAt: '2026-06-11T12:00:00+05:30' },
        ],
        { transferCreatedAt, now: nowDay }
      )
    ).not.toThrow();

    // Beyond 14 days from now -> INVALID
    expect(() =>
      pickupService.validatePickupSlots(
        [
          {
            startAt: '2026-06-25T10:00:00+05:30',
            endAt: '2026-06-25T11:00:00+05:30',
          },
        ],
        { transferCreatedAt, now: nowDay }
      )
    ).toThrow(/14 days/);

    // Beyond transfer lifetime (created 13 days ago, slot in 2 days) -> INVALID
    const oldTransferCreated = new Date('2026-05-28T08:00:00+05:30');
    expect(() =>
      pickupService.validatePickupSlots(
        [
          {
            startAt: '2026-06-12T10:00:00+05:30',
            endAt: '2026-06-12T11:00:00+05:30',
          },
        ],
        { transferCreatedAt: oldTransferCreated, now: nowDay }
      )
    ).toThrow(/14-day handover deadline/);
  });

  test('enforces auth matrix, atomic parallel confirm, 3-round & 2-reschedule caps, and privacy-safe ICS export', async () => {
    const {
      donorToken,
      ngoToken,
      otherToken,
      adminToken,
      transfer,
      claim,
    } = await seedActiveTransferScenario();

    // Auto-created PKP code exists cleanly
    const initialGet = await request(app)
      .get(`/api/pickups/${transfer._id}`)
      .set('Authorization', `Bearer ${donorToken}`);
    expect(initialGet.status).toBe(200);
    expect(initialGet.body.data.pickup.pickupCode).toMatch(/^PKP-\d{4}-\d{6}$/);
    expect(initialGet.body.data.pickup.status).toBe('proposed');
    expect(initialGet.body.data.pickup.preferredTimeSlot).toBe('Morning 09:00 - 11:00');

    // Admin has read-only access on GET /:transferId, forbidden on mutate
    const adminRead = await request(app)
      .get(`/api/pickups/${transfer._id}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(adminRead.status).toBe(200);

    // Unrelated donor blocked (403)
    const otherRead = await request(app)
      .get(`/api/pickups/${transfer._id}`)
      .set('Authorization', `Bearer ${otherToken}`);
    expect(otherRead.status).toBe(403);

    // Deterministic IST morning slots tomorrow
    const tomorrowDate = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const slotA = {
      startAt: `${tomorrowDate}T10:00:00+05:30`,
      endAt: `${tomorrowDate}T11:00:00+05:30`,
    };
    const slotB = {
      startAt: `${tomorrowDate}T14:00:00+05:30`,
      endAt: `${tomorrowDate}T15:00:00+05:30`,
    };

    // Round 1: Donor proposes 2 slots
    const propRes = await request(app)
      .post(`/api/pickups/${transfer._id}/propose`)
      .set('Authorization', `Bearer ${donorToken}`)
      .send({ slots: [slotA, slotB] });
    expect(propRes.status).toBe(200);
    expect(propRes.body.data.pickup.proposalRounds).toBe(1);
    const slotAId = propRes.body.data.pickup.proposals[0]._id;
    const slotBId = propRes.body.data.pickup.proposals[1]._id;

    // Proposer cannot confirm their own slot (403)
    const selfConfirm = await request(app)
      .post(`/api/pickups/${transfer._id}/confirm`)
      .set('Authorization', `Bearer ${donorToken}`)
      .send({ slotId: slotAId });
    expect(selfConfirm.status).toBe(403);

    // ICS export blocked before confirmation (409)
    const icsBefore = await request(app)
      .get(`/api/pickups/${transfer._id}/calendar.ics`)
      .set('Authorization', `Bearer ${donorToken}`);
    expect(icsBefore.status).toBe(409);

    // Parallel confirm race: two simultaneous NGO confirm requests -> strictly ONE wins (200) and ONE gets 409!
    const [race1, race2] = await Promise.all([
      request(app)
        .post(`/api/pickups/${transfer._id}/confirm`)
        .set('Authorization', `Bearer ${ngoToken}`)
        .send({ slotId: slotAId }),
      request(app)
        .post(`/api/pickups/${transfer._id}/confirm`)
        .set('Authorization', `Bearer ${ngoToken}`)
        .send({ slotId: slotBId }),
    ]);
    const statuses = [race1.status, race2.status].sort();
    expect(statuses).toEqual([200, 409]);

    // Transfer & Claim statuses stay untouched (QR handover rules remain intact)
    const trAfterConfirm = await Transfer.findById(transfer._id);
    const claimAfterConfirm = await Claim.findById(claim._id);
    expect(trAfterConfirm.status).toBe('scheduled');
    expect(claimAfterConfirm.status).toBe('accepted');

    // ICS export succeeds when confirmed and leaks ZERO address, phone, or PII
    const icsRes = await request(app)
      .get(`/api/pickups/${transfer._id}/calendar.ics`)
      .set('Authorization', `Bearer ${donorToken}`);
    expect(icsRes.status).toBe(200);
    expect(icsRes.headers['content-type']).toContain('text/calendar');
    expect(icsRes.text).toContain('BEGIN:VCALENDAR');
    expect(icsRes.text).toContain(`SUMMARY:MediBridge handover ${transfer.transferCode}`);
    expect(icsRes.text).not.toContain('Hidden Home Street');
    expect(icsRes.text).not.toContain('Secret Clinic Lane');
    expect(icsRes.text).not.toContain('98765');

    // Upcoming pickups list returns this confirmed pickup
    const myUpcoming = await request(app)
      .get('/api/pickups/my?status=upcoming')
      .set('Authorization', `Bearer ${donorToken}`);
    expect(myUpcoming.status).toBe(200);
    expect(myUpcoming.body.data.items).toHaveLength(1);

    // Reschedule #1 + Round 2
    const resched1 = await request(app)
      .post(`/api/pickups/${transfer._id}/reschedule`)
      .set('Authorization', `Bearer ${donorToken}`)
      .send({ reason: 'Clinic doctor delayed', slots: [slotB] });
    expect(resched1.status).toBe(200);
    expect(resched1.body.data.pickup.rescheduleCount).toBe(1);
    const r2SlotId = resched1.body.data.pickup.proposals[0]._id;

    // Confirm #2 so we can test Reschedule #2 -> Confirm #3 -> Reschedule #3 rejected 409
    const conf2 = await request(app)
      .post(`/api/pickups/${transfer._id}/confirm`)
      .set('Authorization', `Bearer ${ngoToken}`)
      .send({ slotId: r2SlotId });
    expect(conf2.status).toBe(200);

    // Decline & counter-propose consumes Round 3 during Reschedule #2
    const resched2 = await request(app)
      .post(`/api/pickups/${transfer._id}/reschedule`)
      .set('Authorization', `Bearer ${ngoToken}`)
      .send({ reason: 'Traffic closure', slots: [slotA] });
    expect(resched2.status).toBe(200);
    expect(resched2.body.data.pickup.rescheduleCount).toBe(2);
    expect(resched2.body.data.pickup.proposalRounds).toBe(3);

    // Decline by donor when round already = 3 -> 4th round counter-proposal must return 409!
    const declineAndExceed = await request(app)
      .post(`/api/pickups/${transfer._id}/decline`)
      .set('Authorization', `Bearer ${donorToken}`)
      .send({ note: 'Cannot make afternoon', slots: [slotB] });
    expect(declineAndExceed.status).toBe(409);

    // Confirm Round 3 slot, then 3rd reschedule exceeds MAX_RESCHEDULE_COUNT (2) -> 409
    const conf3 = await request(app)
      .post(`/api/pickups/${transfer._id}/confirm`)
      .set('Authorization', `Bearer ${donorToken}`)
      .send({ slotId: resched2.body.data.pickup.proposals[0]._id });
    expect(conf3.status).toBe(200);

    const resched3 = await request(app)
      .post(`/api/pickups/${transfer._id}/reschedule`)
      .set('Authorization', `Bearer ${donorToken}`)
      .send({ reason: 'Once too many' });
    expect(resched3.status).toBe(409);
  });

  test('hourly job sends generic 24h & 2h reminders and post-meeting prompt once (idempotent with time travel)', async () => {
    const { donorToken, ngoToken, donorUser, transfer } = await seedActiveTransferScenario();

    const dayFuture = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const startIso = `${dayFuture}T10:00:00+05:30`;
    const endIso = `${dayFuture}T11:00:00+05:30`;

    const prop = await request(app)
      .post(`/api/pickups/${transfer._id}/propose`)
      .set('Authorization', `Bearer ${donorToken}`)
      .send({ slots: [{ startAt: startIso, endAt: endIso }] });
    expect(prop.status).toBe(200);

    const slotId = prop.body.data.pickup.proposals[0]._id;
    const conf = await request(app)
      .post(`/api/pickups/${transfer._id}/confirm`)
      .set('Authorization', `Bearer ${ngoToken}`)
      .send({ slotId });
    expect(conf.status).toBe(200);

    const startMs = new Date(startIso).getTime();
    const endMs = new Date(endIso).getTime();

    // 1) 24h window: start - 20h -> sends h24 reminder once to both parties (NO address/phone)
    const t20hBefore = new Date(startMs - 20 * 60 * 60 * 1000);
    const run24a = await hourlyService.runHourlyMaintenanceJob({ now: t20hBefore });
    expect(run24a.stats.pickupReminders.h24Sent).toBe(1);
    const run24b = await hourlyService.runHourlyMaintenanceJob({ now: t20hBefore });
    expect(run24b.stats.pickupReminders.h24Sent).toBe(0);

    const h24Notif = await Notification.findOne({
      userId: donorUser._id,
      type: 'pickup_reminder',
    });
    expect(h24Notif.message).not.toContain('Hidden Home Street');
    expect(h24Notif.message).not.toContain('98765');

    // 2) 2h window: start - 1.5h -> sends h2 reminder once
    const t90mBefore = new Date(startMs - 90 * 60 * 1000);
    const run2a = await hourlyService.runHourlyMaintenanceJob({ now: t90mBefore });
    expect(run2a.stats.pickupReminders.h2Sent).toBe(1);
    const run2b = await hourlyService.runHourlyMaintenanceJob({ now: t90mBefore });
    expect(run2b.stats.pickupReminders.h2Sent).toBe(0);

    // 3) Post-slot prompt: end + 2h10m -> sends pickup_prompt once
    const tAfterEnd = new Date(endMs + 130 * 60 * 1000);
    const runPromptA = await hourlyService.runHourlyMaintenanceJob({ now: tAfterEnd });
    expect(runPromptA.stats.noShowPrompts.flagged).toBe(1);
    const runPromptB = await hourlyService.runHourlyMaintenanceJob({ now: tAfterEnd });
    expect(runPromptB.stats.noShowPrompts.flagged).toBe(0);

    const promptNotif = await Notification.findOne({
      userId: donorUser._id,
      type: 'pickup_prompt',
    });
    expect(promptNotif).toBeTruthy();
  });

  test('no-show report requires slot end + min note, flags admins at >=3 in 60d without suspension, and propagates cancel/complete', async () => {
    const { donorToken, ngoToken, donorUser, ngoUser, org, adminUser, adminToken, transfer } =
      await seedActiveTransferScenario();

    const dayFuture = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const startIso = `${dayFuture}T15:00:00+05:30`;
    const endIso = `${dayFuture}T16:00:00+05:30`;

    const prop = await request(app)
      .post(`/api/pickups/${transfer._id}/propose`)
      .set('Authorization', `Bearer ${ngoToken}`)
      .send({ slots: [{ startAt: startIso, endAt: endIso }] });
    const conf = await request(app)
      .post(`/api/pickups/${transfer._id}/confirm`)
      .set('Authorization', `Bearer ${donorToken}`)
      .send({ slotId: prop.body.data.pickup.proposals[0]._id });
    expect(conf.status).toBe(200);

    // Cannot report no-show BEFORE slot end -> 409
    const earlyNoShow = await request(app)
      .post(`/api/pickups/${transfer._id}/no-show`)
      .set('Authorization', `Bearer ${donorToken}`)
      .send({
        reasonCode: 'NOT_AT_LOCATION',
        note: 'Waited 30 mins outside the clinic',
      });
    expect(earlyNoShow.status).toBe(409);

    // Seed 2 prior no-shows against same org in last 60 days so next report hits threshold = 3
    const endTime = new Date(endIso);
    const postSlotNow = new Date(endTime.getTime() + 3 * 60 * 60 * 1000);
    for (let i = 0; i < 2; i += 1) {
      await Pickup.create({
        pickupCode: `PKP-2026-99000${i}`,
        transferId: new mongoose.Types.ObjectId(),
        claimId: new mongoose.Types.ObjectId(),
        donationId: new mongoose.Types.ObjectId(),
        donorId: donorUser._id,
        organizationId: org._id,
        status: 'no_show_org',
        noShow: {
          reportedBy: donorUser._id,
          role: 'org',
          reasonCode: 'UNREACHABLE',
          note: 'Historical test no show entry',
          at: new Date(postSlotNow.getTime() - (i + 1) * 5 * 24 * 60 * 60 * 1000),
        },
      });
    }

    // Time-travel past slot end and submit 3rd no-show -> marks no_show_org + flags admin once (no auto suspension!)
    const noShowRes = await request(app)
      .post(`/api/pickups/${transfer._id}/no-show`)
      .set('Authorization', `Bearer ${donorToken}`)
      .set('x-test-now', postSlotNow.toISOString())
      .send({
        reasonCode: 'CLOSED_PREMISES',
        note: 'Reached location on time; gate remained locked for 40 minutes.',
      });
    expect(noShowRes.status).toBe(200);
    expect(noShowRes.body.data.pickup.status).toBe('no_show_org');

    // Counterparty remains ACTIVE (never auto-suspended) and receives dispute notice
    const reloadedNgo = await User.findById(ngoUser._id);
    expect(reloadedNgo.accountStatus).toBe('active');
    const orgNotif = await Notification.findOne({ userId: ngoUser._id, type: 'pickup_no_show' });
    expect(orgNotif).toBeTruthy();
    const adminFlagNotif = await Notification.findOne({
      userId: adminUser._id,
      type: 'pickup_no_show',
    });
    expect(adminFlagNotif).toBeTruthy();

    // Admin oversight endpoint returns filtered no-shows and 60d counters
    const adminRes = await request(app)
      .get('/api/admin/pickups?noShow=true')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(adminRes.status).toBe(200);
    expect(adminRes.body.data.summary.orgNoShow60dTotal).toBeGreaterThanOrEqual(3);
    expect(adminRes.body.data.summary.flaggedAccounts60d).toBeGreaterThanOrEqual(1);

    // Propagation: cancel and complete on separate transfers update Pickup status cleanly
    const s2 = await seedActiveTransferScenario();
    await pickupService.cancelPickupForTransfer(s2.transfer._id, {
      by: s2.donorUser._id,
      reason: 'Donor cancelled match',
    });
    const p2 = await Pickup.findOne({ transferId: s2.transfer._id });
    expect(p2.status).toBe('cancelled');

    const s3 = await seedActiveTransferScenario();
    await pickupService.markPickupCompletedForTransfer(s3.transfer._id, {
      by: s3.ngoUser._id,
    });
    const p3 = await Pickup.findOne({ transferId: s3.transfer._id });
    expect(p3.status).toBe('completed');
  });

  test('all 7 pickup notification types have en/hi/mr i18n keys', () => {
    const expectedKeys = [
      'pickupProposed',
      'pickupConfirmed',
      'pickupDeclined',
      'pickupRescheduled',
      'pickupReminder24h',
      'pickupReminder2h',
      'pickupPrompt',
      'pickupNoShow',
    ];
    for (const lang of ['en', 'hi', 'mr']) {
      const filePath = path.resolve(__dirname, `../../frontend/src/locales/${lang}/notifications.json`);
      const json = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      for (const k of expectedKeys) {
        expect(json[k]?.title).toBeTruthy();
        expect(json[k]?.message).toBeTruthy();
      }
    }
  });
});

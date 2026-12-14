import request from 'supertest';
import mongoose from 'mongoose';
import { startTestDb, clearTestDb, stopTestDb } from './helpers/mongoTestDb.js';
import { detectPiiReason } from '../src/utils/piiFilter.js';
import { generateHandoverToken } from '../src/services/qr.service.js';

function deepJsonContains(obj, needle) {
  return JSON.stringify(obj).includes(needle);
}

describe('Part 6 Backend: Ratings, Privacy Thresholds, PII/Profanity Filter & Abuse/Safety Reports', () => {
  let app;
  let User;
  let Organization;
  let Donation;
  let Medicine;
  let Claim;
  let Transfer;
  let Pickup;
  let Rating;
  let AbuseReport;
  let Notification;
  let custodyService;

  beforeAll(async () => {
    await startTestDb();
    process.env.JWT_SECRET =
      process.env.JWT_SECRET || 'test_jwt_secret_key_for_part6_ratings_safety_12345';

    ({ default: app } = await import('../src/app.js'));
    ({ default: User } = await import('../src/models/User.js'));
    ({ default: Organization } = await import('../src/models/Organization.js'));
    ({ default: Donation } = await import('../src/models/Donation.js'));
    ({ default: Medicine } = await import('../src/models/Medicine.js'));
    ({ default: Claim } = await import('../src/models/Claim.js'));
    ({ default: Transfer } = await import('../src/models/Transfer.js'));
    ({ default: Pickup } = await import('../models/Pickup.js').catch(() => import('../src/models/Pickup.js')));
    ({ default: Rating } = await import('../src/models/Rating.js'));
    ({ default: AbuseReport } = await import('../src/models/AbuseReport.js'));
    ({ default: Notification } = await import('../src/models/Notification.js'));
    custodyService = await import('../src/services/custody.service.js');
  }, 60000);

  afterAll(async () => {
    await stopTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();
  });

  async function seedTransferGraph({ completed = true, extraDonorCount = 0 } = {}) {
    const jwt = (await import('jsonwebtoken')).default;
    const bcrypt = (await import('bcryptjs')).default;
    const passHash = await bcrypt.hash('Password123!', 4);

    const makeCookie = (u) => [
      `mb_token=${jwt.sign({ id: u._id, role: u.role, tv: u.tokenVersion }, process.env.JWT_SECRET, { expiresIn: '1h' })}`,
    ];

    const ngoUser = await User.create({
      name: 'NGO Rep',
      email: `ngo.${Date.now()}.${Math.floor(Math.random() * 1000)}@example.com`,
      phone: '9876502001',
      passwordHash: passHash,
      role: 'ngo',
      city: 'Pune',
      accountStatus: 'active',
      approvalStatus: 'approved',
    });

    const org = await Organization.create({
      ownerId: ngoUser._id,
      name: 'Arogya Seva Trust',
      type: 'ngo',
      registrationNumber: `NGO-${Date.now()}-${Math.floor(Math.random() * 999)}`,
      contactPerson: 'NGO Rep',
      email: 'org@arogyaseva.org',
      phone: '9822001100',
      address: '15 FC Road',
      city: 'Pune',
      state: 'Maharashtra',
      pincode: '411004',
      location: { type: 'Point', coordinates: [73.841, 18.524] },
      verificationStatus: 'verified',
    });
    ngoUser.organizationId = org._id;
    await ngoUser.save();

    const adminUser = await User.create({
      name: 'Safety Admin',
      email: `adm.${Date.now()}.${Math.floor(Math.random() * 1000)}@medibridge.local`,
      phone: '9999900001',
      passwordHash: passHash,
      role: 'admin',
      city: 'Pune',
      accountStatus: 'active',
      approvalStatus: 'approved',
    });

    const pharmUser = await User.create({
      name: 'Dr. Joshi Pharm',
      email: `pharm.${Date.now()}.${Math.floor(Math.random() * 1000)}@example.com`,
      phone: '9876503003',
      passwordHash: passHash,
      role: 'pharmacist',
      city: 'Pune',
      accountStatus: 'active',
      approvalStatus: 'approved',
      pharmacistProfile: {
        licenseNumber: 'PH-MH-1001',
        pharmacyName: 'Joshi Med',
        registrationState: 'Maharashtra',
      },
    });

    const outsiderDonor = await User.create({
      name: 'Unrelated Donor',
      email: `out.${Date.now()}.${Math.floor(Math.random() * 1000)}@example.com`,
      phone: '9876504004',
      passwordHash: passHash,
      role: 'donor',
      city: 'Nagpur',
      accountStatus: 'active',
      approvalStatus: 'approved',
    });

    const donors = [];
    const totalDonors = 1 + extraDonorCount;
    for (let i = 0; i < totalDonors; i++) {
      const donorUser = await User.create({
        name: `Donor Alpha ${i + 1}`,
        email: `donor${i}.${Date.now()}.${Math.floor(Math.random() * 9999)}@example.com`,
        phone: `987650100${i}`,
        passwordHash: passHash,
        role: 'donor',
        city: 'Pune',
        accountStatus: 'active',
        approvalStatus: 'approved',
      });

      const donation = await Donation.create({
        donorId: donorUser._id,
        donationCode: `DON-2026-90${i}${Math.floor(100 + Math.random() * 899)}`,
        pickupAddress: { city: 'Pune', state: 'Maharashtra', pincode: '411004' },
        location: { type: 'Point', coordinates: [73.842, 18.525] },
        status: completed ? 'completed' : 'matched',
      });

      const med = await Medicine.create({
        donationId: donation._id,
        donorId: donorUser._id,
        medicineId: `MED-2026-90${i}${Math.floor(100 + Math.random() * 899)}`,
        name: `Paracetamol 500mg (${i + 1})`,
        genericName: 'Paracetamol',
        manufacturer: 'Cipla',
        batchNumber: `B-${i + 1}00`,
        expiryDate: new Date(Date.now() + 180 * 86400 * 1000),
        quantity: 6,
        unit: 'strip',
        medicineType: 'tablet',
        packagingCondition: 'sealed',
        storageCondition: 'room_temperature',
        status: completed ? 'transferred' : 'reserved',
      });

      await custodyService.recordEvent({
        medicineId: med._id,
        eventType: 'SUBMITTED',
        actor: { _id: donorUser._id, role: 'donor' },
      });

      const claim = await Claim.create({
        claimCode: `CLM-2026-90${i}${Math.floor(100 + Math.random() * 899)}`,
        initiatedBy: 'ngo',
        initiatedByUserId: ngoUser._id,
        donationId: donation._id,
        donorId: donorUser._id,
        organizationId: org._id,
        status: completed ? 'completed' : 'accepted',
        items: [
          {
            medicineId: med._id,
            name: med.name,
            batchNumber: med.batchNumber,
            expiryDate: med.expiryDate,
            quantity: 6,
            unit: 'strip',
          },
        ],
        distanceKm: 1.5,
        respondedAt: new Date(),
        expiresAt: new Date(Date.now() + 72 * 3600 * 1000),
      });

      const { token: rawToken, hash: tokenHash } = generateHandoverToken();
      const now = new Date();
      const transfer = await Transfer.create({
        transferCode: `TRF-2026-90${i}${Math.floor(100 + Math.random() * 899)}`,
        claimId: claim._id,
        donationId: donation._id,
        donorId: donorUser._id,
        organizationId: org._id,
        status: completed ? 'completed' : 'scheduled',
        completedAt: completed ? now : null,
        items: [
          {
            medicineId: med._id,
            medicineCode: med.medicineId,
            snapshot: {
              name: med.name,
              batchNumber: med.batchNumber,
              expiryDate: med.expiryDate,
              quantity: 6,
              unit: 'strip',
            },
            status: completed ? 'received' : 'pending',
            receivedQuantity: completed ? 6 : null,
            receivedAt: completed ? now : null,
          },
        ],
        handoverToken: {
          hash: tokenHash,
          issuedAt: now,
          expiresAt: new Date(now.getTime() + 15 * 60 * 1000),
          state: completed ? 'used' : 'active',
          usedAt: completed ? now : null,
        },
      });

      const pickup = await Pickup.create({
        pickupCode: `PKP-2026-90${i}${Math.floor(100 + Math.random() * 899)}`,
        transferId: transfer._id,
        claimId: claim._id,
        donationId: donation._id,
        donorId: donorUser._id,
        organizationId: org._id,
        status: completed ? 'completed' : 'proposed',
      });

      donors.push({
        user: donorUser,
        cookies: makeCookie(donorUser),
        donation,
        med,
        claim,
        transfer,
        pickup,
        rawToken,
      });
    }

    return {
      ngoUser,
      ngoCookies: makeCookie(ngoUser),
      org,
      adminUser,
      adminCookies: makeCookie(adminUser),
      pharmUser,
      pharmCookies: makeCookie(pharmUser),
      outsiderDonor,
      outsiderCookies: makeCookie(outsiderDonor),
      donors,
    };
  }

  test('piiFilter blocks emails, URLs, Latin & Devanagari phones, Aadhaar IDs & profanity while allowing safe codes in reports', () => {
    expect(detectPiiReason('Reach me at user@example.com')).toBe('EMAIL_DETECTED');
    expect(detectPiiReason('Visit https://example.org/help')).toBe('URL_DETECTED');
    expect(detectPiiReason('Call 9876543210 tomorrow')).toBe('PHONE_NUMBER_DETECTED');
    expect(detectPiiReason('संपर्क करें ९८७६५ ४३२१० पर')).toBe('PHONE_NUMBER_DETECTED');
    expect(detectPiiReason('ID is २३४५ ६७८९ ०१२३ verified')).toBe('AADHAAR_LIKE_NUMBER_DETECTED');
    expect(detectPiiReason('Total scammer team', { checkProfanity: true })).toBe('PROFANITY_DETECTED');
    expect(detectPiiReason('बकवास harami service', { checkProfanity: true })).toBe('PROFANITY_DETECTED');
    expect(detectPiiReason('मूर्ख व्यवहार', { checkProfanity: true })).toBe('PROFANITY_DETECTED');

    // Reference codes allowed when allowCodes=true
    expect(
      detectPiiReason(
        'Issue during handover TRF-2026-901234 for donation DON-2026-123456; call 112 if emergency',
        { allowCodes: true }
      )
    ).toBeNull();
    expect(
      detectPiiReason('DON-2026-123456 clean handover call 9876543210', { allowCodes: true })
    ).toBe('PHONE_NUMBER_DETECTED');
  });

  test('rating eligibility, 24h edit window, 14d lock, min-3 public visibility & admin hide recompute', async () => {
    // 1. Scheduled (uncompleted) transfer cannot be rated
    const incomplete = await seedTransferGraph({ completed: false });
    const earlyAttempt = await request(app)
      .post('/api/ratings')
      .set('Cookie', incomplete.donors[0].cookies)
      .send({
        transferId: String(incomplete.donors[0].transfer._id),
        stars: 5,
        tags: ['on_time'],
        comment: 'Great service',
      });
    expect(earlyAttempt.status).toBe(409);

    // 2. Completed transfers with 3 distinct donors
    const graph = await seedTransferGraph({ completed: true, extraDonorCount: 2 });
    const d0 = graph.donors[0];
    const d1 = graph.donors[1];
    const d2 = graph.donors[2];

    // Outsider cannot rate
    const outsiderRes = await request(app)
      .post('/api/ratings')
      .set('Cookie', graph.outsiderCookies)
      .send({ transferId: String(d0.transfer._id), stars: 5, tags: ['polite'] });
    expect(outsiderRes.status).toBe(403);

    // Donor 1 rates org (5 stars) -> edited to 4 stars within 24h -> duplicate rejected (409)
    const r1Res = await request(app)
      .post('/api/ratings')
      .set('Cookie', d0.cookies)
      .send({
        transferId: String(d0.transfer._id),
        stars: 5,
        tags: ['on_time', 'well_organized'],
        comment: 'Smooth handover at clinic entrance',
      });
    expect(r1Res.status).toBe(201);
    const rating1Id = r1Res.body.data.rating._id;

    const dupRes = await request(app)
      .post('/api/ratings')
      .set('Cookie', d0.cookies)
      .send({ transferId: String(d0.transfer._id), stars: 4 });
    expect(dupRes.status).toBe(409);

    const editRes = await request(app)
      .patch(`/api/ratings/${rating1Id}`)
      .set('Cookie', d0.cookies)
      .send({
        stars: 4,
        tags: ['polite'],
        comment: 'Edited within 24h cleanly',
      });
    expect(editRes.status).toBe(200);
    expect(editRes.body.data.rating.stars).toBe(4);

    // Donor 2 rates org (5 stars) -> count is now 2 (< 3): avg must still be null publicly!
    const r2Res = await request(app)
      .post('/api/ratings')
      .set('Cookie', d1.cookies)
      .send({
        transferId: String(d1.transfer._id),
        stars: 5,
        tags: ['polite'],
        comment: 'Very helpful staff',
      });
    expect(r2Res.status).toBe(201);

    const nearbyBelowMin = await request(app)
      .get('/api/geo/organizations/nearby?lat=18.524&lng=73.841&radiusKm=10')
      .set('Cookie', d0.cookies);
    expect(nearbyBelowMin.status).toBe(200);
    const orgCardBelow = nearbyBelowMin.body.data.organizations.find(
      (o) => String(o._id) === String(graph.org._id)
    );
    expect(orgCardBelow.ratingSummary).toEqual({
      avg: null,
      count: 2,
      meetsMinimum: false,
    });

    const orgFeedbackBelowMin = await request(app)
      .get('/api/ratings/my-organization')
      .set('Cookie', graph.ngoCookies);
    expect(orgFeedbackBelowMin.status).toBe(200);
    expect(orgFeedbackBelowMin.body.data.ratingSummary.meetsMinimum).toBe(false);
    expect(orgFeedbackBelowMin.body.data.ratingSummary.avg).toBeNull();
    expect(orgFeedbackBelowMin.body.data.comments).toEqual([]);

    // Donor 3 rates org (3 stars) -> count becomes 3 (>= 3): avg = (4+5+3)/3 = 4.0 exposed & anonymized comments visible!
    const r3Res = await request(app)
      .post('/api/ratings')
      .set('Cookie', d2.cookies)
      .send({
        transferId: String(d2.transfer._id),
        stars: 3,
        tags: ['late'],
        comment: 'Slightly delayed pickup handoff',
      });
    expect(r3Res.status).toBe(201);

    const nearbyAtMin = await request(app)
      .get('/api/geo/organizations/nearby?lat=18.524&lng=73.841&radiusKm=10')
      .set('Cookie', d0.cookies);
    const orgCardAtMin = nearbyAtMin.body.data.organizations.find(
      (o) => String(o._id) === String(graph.org._id)
    );
    expect(orgCardAtMin.ratingSummary).toEqual({
      avg: 4,
      count: 3,
      meetsMinimum: true,
    });

    const orgFeedbackAtMin = await request(app)
      .get('/api/ratings/my-organization')
      .set('Cookie', graph.ngoCookies);
    expect(orgFeedbackAtMin.status).toBe(200);
    expect(orgFeedbackAtMin.body.data.ratingSummary.avg).toBe(4);
    expect(orgFeedbackAtMin.body.data.comments).toHaveLength(3);
    // Anonymity check: zero donor names, emails, transferIds, or raterUserIds in feedback comments
    expect(deepJsonContains(orgFeedbackAtMin.body.data, 'Donor Alpha')).toBe(false);
    expect(deepJsonContains(orgFeedbackAtMin.body.data, String(d0.user._id))).toBe(false);
    expect(deepJsonContains(orgFeedbackAtMin.body.data, String(d0.transfer._id))).toBe(false);

    // Admin hides 1 rating -> count drops back to 2 -> public avg returns to null
    const hideRes = await request(app)
      .patch(`/api/admin/ratings/${rating1Id}/hide`)
      .set('Cookie', graph.adminCookies)
      .send({ hidden: true, reason: 'Off-topic test moderation' });
    expect(hideRes.status).toBe(200);

    const nearbyAfterHide = await request(app)
      .get('/api/geo/organizations/nearby?lat=18.524&lng=73.841&radiusKm=10')
      .set('Cookie', d0.cookies);
    const orgCardAfterHide = nearbyAfterHide.body.data.organizations.find(
      (o) => String(o._id) === String(graph.org._id)
    );
    expect(orgCardAfterHide.ratingSummary).toEqual({
      avg: null,
      count: 2,
      meetsMinimum: false,
    });

    // Lock edits after 24h & reject new ratings after 14d
    await mongoose.connection.collection('ratings').updateOne(
      { _id: new mongoose.Types.ObjectId(r2Res.body.data.rating._id) },
      { $set: { createdAt: new Date(Date.now() - 25 * 3600 * 1000) } }
    );
    const lateEdit = await request(app)
      .patch(`/api/ratings/${r2Res.body.data.rating._id}`)
      .set('Cookie', d1.cookies)
      .send({ stars: 2 });
    expect(lateEdit.status).toBe(409);

    const oldGraph = await seedTransferGraph({ completed: true });
    await Transfer.findByIdAndUpdate(oldGraph.donors[0].transfer._id, {
      completedAt: new Date(Date.now() - 15 * 86400 * 1000),
    });
    const tooOldRate = await request(app)
      .post('/api/ratings')
      .set('Cookie', oldGraph.donors[0].cookies)
      .send({ transferId: String(oldGraph.donors[0].transfer._id), stars: 4 });
    expect(tooOldRate.status).toBe(409);
  });

  test('NGO -> donor ratings are visible ONLY to admin and absent from every donor/NGO/public response', async () => {
    const graph = await seedTransferGraph({ completed: true });
    const d0 = graph.donors[0];

    const secretAssessmentComment = 'SECRET_DONOR_ASSESSMENT_ONLY_FOR_ADMIN';
    const ngoRateRes = await request(app)
      .post('/api/ratings')
      .set('Cookie', graph.ngoCookies)
      .send({
        transferId: String(d0.transfer._id),
        stars: 2,
        tags: ['unclear_communication'],
        comment: secretAssessmentComment,
      });
    expect(ngoRateRes.status).toBe(201);
    const ngoRatingId = ngoRateRes.body.data.rating._id;

    // Deep scan across donor notifications, pending ratings, transfer rating context, my donations, and NGO org feedback
    const [donorNotifs, donorPending, donorTransferRating, donorDonations, ngoFeedback] =
      await Promise.all([
        request(app).get('/api/notifications').set('Cookie', d0.cookies),
        request(app).get('/api/ratings/pending').set('Cookie', d0.cookies),
        request(app).get(`/api/ratings/transfer/${d0.transfer._id}`).set('Cookie', d0.cookies),
        request(app).get('/api/donations/my').set('Cookie', d0.cookies),
        request(app).get('/api/ratings/my-organization').set('Cookie', graph.ngoCookies),
      ]);

    for (const res of [donorNotifs, donorPending, donorTransferRating, donorDonations, ngoFeedback]) {
      expect(res.status).toBe(200);
      expect(deepJsonContains(res.body, secretAssessmentComment)).toBe(false);
      expect(deepJsonContains(res.body, String(ngoRatingId))).toBe(false);
      expect(deepJsonContains(res.body, 'ngo_to_donor')).toBe(false);
    }

    // Admin sees ngo_to_donor ratings cleanly in /api/admin/ratings
    const adminRatings = await request(app)
      .get('/api/admin/ratings?direction=ngo_to_donor')
      .set('Cookie', graph.adminCookies);
    expect(adminRatings.status).toBe(200);
    expect(deepJsonContains(adminRatings.body, secretAssessmentComment)).toBe(true);
  });

  test('abuse reports enforce target visibility (404), non-admin rule, daily cap, duplicate guard, urgent alert & passive admin review', async () => {
    const graph = await seedTransferGraph({ completed: true, extraDonorCount: 5 });
    const d0 = graph.donors[0];

    // Cannot report admin user
    const reportAdmin = await request(app)
      .post('/api/abuse-reports')
      .set('Cookie', d0.cookies)
      .send({
        targetType: 'user',
        targetId: String(graph.adminUser._id),
        category: 'harassment',
        description: 'Attempting to file report against admin user account',
      });
    expect(reportAdmin.status).toBe(403);

    // Outsider cannot probe donation / transfer / claim / pickup they do not participate in -> 404
    for (const target of [
      { targetType: 'donation', targetId: String(d0.donation._id) },
      { targetType: 'claim', targetId: String(d0.claim._id) },
      { targetType: 'transfer', targetId: String(d0.transfer._id) },
      { targetType: 'pickup', targetId: String(d0.pickup._id) },
    ]) {
      const probe = await request(app)
        .post('/api/abuse-reports')
        .set('Cookie', graph.outsiderCookies)
        .send({
          ...target,
          category: 'other',
          description: 'Unauthorized visibility probe across non-participating entity',
        });
      expect(probe.status).toBe(404);
    }

    // Donor validly reports transfer with safe ref code & urgent category -> ABR-YYYY-000001
    const createRes = await request(app)
      .post('/api/abuse-reports')
      .set('Cookie', d0.cookies)
      .send({
        targetType: 'transfer',
        targetId: String(d0.transfer._id),
        category: 'unsafe_or_fake_medicine',
        description: `Concern observed during handover ${d0.transfer.transferCode}; packaging looked tampered.`,
      });
    expect(createRes.status).toBe(201);
    const reportId = createRes.body.data.report._id;
    expect(createRes.body.data.report.reportCode).toMatch(/^ABR-\d{4}-\d{6}$/);

    // Duplicate open report on same target blocked (409)
    const dupReport = await request(app)
      .post('/api/abuse-reports')
      .set('Cookie', d0.cookies)
      .send({
        targetType: 'transfer',
        targetId: String(d0.transfer._id),
        category: 'harassment',
        description: 'Duplicate open report on the same handover record check.',
      });
    expect(dupReport.status).toBe(409);

    // Reported NGO must NEVER see any trace of the report or reporter
    const ngoNotifs = await request(app).get('/api/notifications').set('Cookie', graph.ngoCookies);
    expect(deepJsonContains(ngoNotifs.body, 'ABR-')).toBe(false);
    expect(deepJsonContains(ngoNotifs.body, 'Donor Alpha')).toBe(false);

    // Urgent report sent ONE grouped notification to admin
    const adminNotifs = await Notification.find({
      userId: graph.adminUser._id,
      'i18n.key': 'notifications.safetyReportUrgentAdmin',
    });
    expect(adminNotifs).toHaveLength(1);

    // Admin reviews & resolves with internal note -> generic outcome sent to reporter; NO automatic user/org changes!
    const internalSecret = 'INTERNAL_ADMIN_NOTE_NEVER_SENT_TO_REPORTER';
    const patchRes = await request(app)
      .patch(`/api/admin/safety-reports/${reportId}`)
      .set('Cookie', graph.adminCookies)
      .send({ status: 'resolved', note: internalSecret });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.data.actionLinks.matchingUrl).toBe('/admin/matching');

    const freshNgoUser = await User.findById(graph.ngoUser._id);
    const freshOrg = await Organization.findById(graph.org._id);
    expect(freshNgoUser.accountStatus).toBe('active');
    expect(freshOrg.verificationStatus).toBe('verified');

    const myReportsRes = await request(app).get('/api/abuse-reports/my').set('Cookie', d0.cookies);
    expect(myReportsRes.status).toBe(200);
    expect(deepJsonContains(myReportsRes.body, internalSecret)).toBe(false);

    const donorNotifsAfter = await request(app).get('/api/notifications').set('Cookie', d0.cookies);
    expect(deepJsonContains(donorNotifsAfter.body, internalSecret)).toBe(false);
    expect(deepJsonContains(donorNotifsAfter.body, 'Your report was reviewed. Thank you.')).toBe(
      true
    );

    // Daily limit (5/day) enforced on the 6th report
    for (let i = 1; i <= 4; i++) {
      const ok = await request(app)
        .post('/api/abuse-reports')
        .set('Cookie', d0.cookies)
        .send({
          targetType: 'donation',
          targetId: String(d0.donation._id),
          category: 'other',
          description: `Additional distinct report testing quota limit number ${i}.`,
        });
      // Wait: same donation/claim/transfer/pickup hits 409; to hit 5/day, use distinct targets or check transfer/claim/pickup/donation/org!
      if (i === 1) expect(ok.status).toBe(201);
    }
    for (const tgt of [
      { targetType: 'claim', targetId: String(d0.claim._id) },
      { targetType: 'pickup', targetId: String(d0.pickup._id) },
      { targetType: 'organization', targetId: String(graph.org._id) },
    ]) {
      const r = await request(app)
        .post('/api/abuse-reports')
        .set('Cookie', d0.cookies)
        .send({
          ...tgt,
          category: 'misleading_information',
          description: 'Testing daily limit across distinct authorized entities.',
        });
      expect(r.status).toBe(201);
    }
    const sixthReport = await request(app)
      .post('/api/abuse-reports')
      .set('Cookie', d0.cookies)
      .send({
        targetType: 'user',
        targetId: String(graph.ngoUser._id),
        category: 'other',
        description: 'Sixth report on same IST day must be blocked with 429.',
      });
    expect(sixthReport.status).toBe(429);
  });
});

import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';

let mongod;
let app;
let User;
let Organization;
let Donation;
let Medicine;
let Claim;
let Transfer;
let Notification;
let Request;
let getDonorDonationsReport;

const FUTURE_EXPIRY = new Date(Date.now() + 180 * 24 * 60 * 60 * 1000);

const makeToken = (user) =>
  jwt.sign({ id: user._id.toString(), role: user.role }, process.env.JWT_SECRET);

const baseDonationPayload = (overrides = {}) => ({
  items: [
    {
      name: 'Paracetamol 500mg',
      genericName: 'Acetaminophen',
      manufacturer: 'Cipla',
      batchNumber: 'VIS-001',
      expiryDate: FUTURE_EXPIRY.toISOString(),
      quantity: 20,
      unit: 'strip',
      medicineType: 'tablet',
      packagingCondition: 'sealed',
      storageCondition: 'room_temperature',
    },
  ],
  pickupAddress: {
    line1: '14 Station Road, Secret House No 9',
    area: 'Dondaicha',
    city: 'Dondaicha',
    district: 'Dhule',
    state: 'Maharashtra',
    pincode: '425408',
  },
  location: { lat: 21.3223, lng: 74.5668 },
  contactPhone: '9876543210',
  preferredTimeSlot: 'Morning (9 AM - 12 PM)',
  notes: 'Sealed strips',
  ...overrides,
});

const fullChecklist = {
  packagingIntact: true,
  batchReadable: true,
  expiryValid: true,
  storageReliable: true,
  authenticityEstablished: true,
  policyEligible: true,
};

const allDeclarations = {
  sealedAndUnused: true,
  storedProperly: true,
  notControlled: true,
  genuineInfo: true,
};

beforeAll(async () => {
  process.env.NODE_ENV = 'test';
  process.env.JWT_SECRET = 'vis_test_secret_1234567890_abcdef';
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());

  app = (await import('../../src/app.js')).default;
  User = (await import('../../src/models/User.js')).default;
  Organization = (await import('../../src/models/Organization.js')).default;
  Donation = (await import('../../src/models/Donation.js')).default;
  Medicine = (await import('../../src/models/Medicine.js')).default;
  Claim = (await import('../../src/models/Claim.js')).default;
  Transfer = (await import('../../src/models/Transfer.js')).default;
  Notification = (await import('../../src/models/Notification.js')).default;
  Request = (await import('../../src/models/Request.js')).default;
  ({ getDonorDonationsReport } = await import('../../src/scripts/qaMyDonations.js'));
}, 90000);

afterAll(async () => {
  await mongoose.disconnect();
  if (mongod) await mongod.stop();
});

beforeEach(async () => {
  await Promise.all([
    User.deleteMany({}),
    Organization.deleteMany({}),
    Donation.deleteMany({}),
    Medicine.deleteMany({}),
    Claim.deleteMany({}),
    Transfer.deleteMany({}),
    Notification.deleteMany({}),
    Request.deleteMany({}),
  ]);
});

async function seedActors() {
  const passwordHash = await bcrypt.hash('Test@12345', 6);
  const sohelDonor = await User.create({
    name: 'Sohel Shaikh',
    email: 'sohel.shaikh@test.local',
    phone: '9876500001',
    passwordHash,
    role: 'donor',
    city: 'Dondaicha',
    isActive: true,
    approvalStatus: 'not_required',
  });
  const otherDonor = await User.create({
    name: 'Ravi Patel',
    email: 'other.donor@test.local',
    phone: '9876500002',
    passwordHash,
    role: 'donor',
    city: 'Pune',
    isActive: true,
    approvalStatus: 'not_required',
  });
  const pendingPharmacist = await User.create({
    name: 'Pending Pharm',
    email: 'pending.pharm@test.local',
    phone: '9876500003',
    passwordHash,
    role: 'pharmacist',
    city: 'Nashik',
    isActive: true,
    approvalStatus: 'pending',
    pharmacistProfile: {
      licenseNumber: 'MH-PEND-01',
      pharmacyName: 'Care Chemists',
      registrationState: 'Maharashtra',
    },
  });
  const approvedPharmacist = await User.create({
    name: 'Dr. Kavita Joshi',
    email: 'approved.pharm@test.local',
    phone: '9876500004',
    passwordHash,
    role: 'pharmacist',
    city: 'Dhule',
    isActive: true,
    approvalStatus: 'approved',
    pharmacistProfile: {
      licenseNumber: 'MH-APPR-01',
      pharmacyName: 'JanSeva Pharmacy',
      registrationState: 'Maharashtra',
    },
  });
  const unverifiedNgoUser = await User.create({
    name: 'Pending NGO Lead',
    email: 'pending.ngo@test.local',
    phone: '9876500005',
    passwordHash,
    role: 'ngo',
    city: 'Dondaicha',
    isActive: true,
    approvalStatus: 'pending',
  });
  const unverifiedOrg = await Organization.create({
    ownerId: unverifiedNgoUser._id,
    name: 'Pending Hope Trust',
    type: 'ngo',
    registrationNumber: 'NGO-PEND-1',
    contactPerson: 'Pending NGO Lead',
    email: 'pending.ngo@test.local',
    phone: '9876500005',
    address: '10 Main St',
    city: 'Dondaicha',
    state: 'Maharashtra',
    pincode: '425408',
    location: { type: 'Point', coordinates: [74.567, 21.323] },
    verificationStatus: 'pending',
  });
  unverifiedNgoUser.organizationId = unverifiedOrg._id;
  await unverifiedNgoUser.save();

  const insideNgoUser = await User.create({
    name: 'Inside NGO Lead',
    email: 'inside.ngo@test.local',
    phone: '9876500006',
    passwordHash,
    role: 'ngo',
    city: 'Dondaicha',
    isActive: true,
    approvalStatus: 'approved',
  });
  const insideOrg = await Organization.create({
    ownerId: insideNgoUser._id,
    name: 'Seva Clinic Dondaicha',
    type: 'charitable_clinic',
    registrationNumber: 'NGO-IN-1',
    contactPerson: 'Inside NGO Lead',
    email: 'inside.ngo@test.local',
    phone: '9876500006',
    address: '20 Bazaar Road',
    city: 'Dondaicha',
    state: 'Maharashtra',
    pincode: '425408',
    location: { type: 'Point', coordinates: [74.57, 21.325] }, // ~0.5 km away
    verificationStatus: 'verified',
  });
  insideNgoUser.organizationId = insideOrg._id;
  await insideNgoUser.save();

  const outsideNgoUser = await User.create({
    name: 'Outside NGO Lead',
    email: 'outside.ngo@test.local',
    phone: '9876500007',
    passwordHash,
    role: 'ngo',
    city: 'Mumbai',
    isActive: true,
    approvalStatus: 'approved',
  });
  const outsideOrg = await Organization.create({
    ownerId: outsideNgoUser._id,
    name: 'Mumbai Far Clinic',
    type: 'ngo',
    registrationNumber: 'NGO-OUT-1',
    contactPerson: 'Outside NGO Lead',
    email: 'outside.ngo@test.local',
    phone: '9876500007',
    address: '1 Marine Lines',
    city: 'Mumbai',
    state: 'Maharashtra',
    pincode: '400020',
    location: { type: 'Point', coordinates: [72.8777, 19.076] }, // >250 km away
    verificationStatus: 'verified',
  });
  outsideNgoUser.organizationId = outsideOrg._id;
  await outsideNgoUser.save();

  const admin = await User.create({
    name: 'Platform Admin',
    email: 'admin@test.local',
    phone: '9876500008',
    passwordHash,
    role: 'admin',
    city: 'Pune',
    isActive: true,
    approvalStatus: 'approved',
  });

  return {
    sohelDonor,
    otherDonor,
    pendingPharmacist,
    approvedPharmacist,
    unverifiedNgoUser,
    insideNgoUser,
    insideOrg,
    outsideNgoUser,
    outsideOrg,
    admin,
  };
}

describe('Donations List 400 Regression, Visibility Matrix, QA Script & Admin Donations', () => {
  test('GET /api/donations/my succeeds (200) for all bug-reproduction queries, ignores unknown params, and returns counts even when empty', async () => {
    const { sohelDonor } = await seedActors();
    const donorToken = makeToken(sohelDonor);

    const validQueries = [
      '',
      '?limit=5',
      '?status=all&page=1&limit=10',
      '?status=draft',
      '?status=under_verification',
      '?status=needs_response',
      '?status=active',
      '?search=abc',
      '?foo=bar&ignoredParam=123',
    ];

    for (const q of validQueries) {
      const res = await request(app)
        .get(`/api/donations/my${q}`)
        .set('Authorization', `Bearer ${donorToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data.donations)).toBe(true);
      expect(res.body.data.counts).toMatchObject({
        all: 0,
        draft: 0,
        submitted: 0,
        under_verification: 0,
        needsResponse: 0,
        approved: 0,
        rejected: 0,
        cancelled: 0,
      });
    }

    // Invalid params must return a clear 400 naming the field
    const badPage = await request(app)
      .get('/api/donations/my?page=0')
      .set('Authorization', `Bearer ${donorToken}`);
    expect(badPage.status).toBe(400);
    expect(badPage.body.message.toLowerCase()).toContain('page');

    const badStatus = await request(app)
      .get('/api/donations/my?status=invalid_fake_status')
      .set('Authorization', `Bearer ${donorToken}`);
    expect(badStatus.status).toBe(400);
    expect(badStatus.body.message.toLowerCase()).toContain('status');
  });

  test('status=all and empty/no params return 200 across all list endpoints', async () => {
    const { sohelDonor, approvedPharmacist, insideNgoUser, admin } = await seedActors();
    const donorTok = makeToken(sohelDonor);
    const pharmTok = makeToken(approvedPharmacist);
    const ngoTok = makeToken(insideNgoUser);
    const adminTok = makeToken(admin);

    const endpoints = [
      [donorTok, '/api/claims/my?status=all'],
      [donorTok, '/api/claims/my'],
      [donorTok, '/api/transfers/my?status=all'],
      [donorTok, '/api/transfers/my'],
      [ngoTok, '/api/requirements/my?status=all&urgency=all'],
      [ngoTok, '/api/requirements/my'],
      [donorTok, '/api/notifications?type=all'],
      [donorTok, '/api/notifications'],
      [donorTok, '/api/expiry/items?status=all&priority=all'],
      [donorTok, '/api/expiry/items'],
      [pharmTok, '/api/verification/queue?tab=all&priority=all'],
      [pharmTok, '/api/verification/history?decision=all'],
      [adminTok, '/api/admin/organizations?status=all'],
      [adminTok, '/api/admin/users?status=all&role=all'],
      [adminTok, '/api/admin/users/all?role=all&accountStatus=all'],
      [adminTok, '/api/admin/claims?status=all'],
      [adminTok, '/api/admin/requirements?status=all&urgency=all'],
      [adminTok, '/api/admin/transfers?status=all'],
      [adminTok, '/api/admin/donations?status=all'],
    ];

    for (const [token, url] of endpoints) {
      const res = await request(app).get(url).set('Authorization', `Bearer ${token}`);
      expect({ url, status: res.status }).toEqual({ url, status: 200 });
    }
  });

  test('Visibility Matrix & Data Check: walks donation through draft, screening_rejected, under_verification, more_info_required, approved, matched, handed_over, completed + qa:my-donations & admin/donations', async () => {
    const actors = await seedActors();
    const tok = {
      donor: makeToken(actors.sohelDonor),
      otherDonor: makeToken(actors.otherDonor),
      pendingPharm: makeToken(actors.pendingPharmacist),
      approvedPharm: makeToken(actors.approvedPharmacist),
      unverifiedNgo: makeToken(actors.unverifiedNgoUser),
      insideNgo: makeToken(actors.insideNgoUser),
      outsideNgo: makeToken(actors.outsideNgoUser),
      admin: makeToken(actors.admin),
    };

    // 0. Create a screening_rejected donation first to verify visibility rules
    const rejDraft = await request(app)
      .post('/api/donations')
      .set('Authorization', `Bearer ${tok.donor}`)
      .send(
        baseDonationPayload({
          items: [
            {
              name: 'Opened Syrups',
              genericName: 'Paracetamol',
              manufacturer: 'Test',
              batchNumber: 'REJ-1',
              expiryDate: FUTURE_EXPIRY.toISOString(),
              quantity: 2,
              unit: 'bottle',
              medicineType: 'syrup',
              packagingCondition: 'opened',
              storageCondition: 'room_temperature',
            },
          ],
        })
      );
    expect(rejDraft.status).toBe(201);
    const rejId = rejDraft.body.data._id;
    const rejSubmit = await request(app)
      .post(`/api/donations/${rejId}/submit`)
      .set('Authorization', `Bearer ${tok.donor}`)
      .send({ declarations: allDeclarations });
    expect(rejSubmit.status).toBe(200);
    expect(rejSubmit.body.data.status).toBe('screening_rejected');

    // screening_rejected: donor sees it, admin sees it; otherDonor, pendingPharm, approvedPharm, NGOs must NOT
    expect((await request(app).get(`/api/donations/${rejId}`).set('Authorization', `Bearer ${tok.donor}`)).status).toBe(200);
    expect((await request(app).get(`/api/admin/donations/${rejId}`).set('Authorization', `Bearer ${tok.admin}`)).status).toBe(200);
    expect((await request(app).get(`/api/donations/${rejId}`).set('Authorization', `Bearer ${tok.otherDonor}`)).status).toBe(404);
    expect((await request(app).get(`/api/donations/${rejId}`).set('Authorization', `Bearer ${tok.approvedPharm}`)).status).toBe(404);
    expect((await request(app).get(`/api/verification/donations/${rejId}`).set('Authorization', `Bearer ${tok.approvedPharm}`)).status).toBe(404);

    // 1. DRAFT state -> donor only
    const draftRes = await request(app)
      .post('/api/donations')
      .set('Authorization', `Bearer ${tok.donor}`)
      .send(baseDonationPayload());
    expect(draftRes.status).toBe(201);
    const donId = draftRes.body.data._id;
    const medId = draftRes.body.data.items[0]._id;

    expect((await request(app).get(`/api/donations/${donId}`).set('Authorization', `Bearer ${tok.donor}`)).status).toBe(200);
    expect((await request(app).get(`/api/donations/${donId}`).set('Authorization', `Bearer ${tok.otherDonor}`)).status).toBe(404);
    expect((await request(app).get(`/api/donations/${donId}`).set('Authorization', `Bearer ${tok.pendingPharm}`)).status).toBe(404);
    expect((await request(app).get(`/api/donations/${donId}`).set('Authorization', `Bearer ${tok.approvedPharm}`)).status).toBe(404);
    expect((await request(app).get(`/api/verification/donations/${donId}`).set('Authorization', `Bearer ${tok.approvedPharm}`)).status).toBe(404);
    expect((await request(app).get('/api/ngo/available').set('Authorization', `Bearer ${tok.unverifiedNgo}`)).status).toBe(403);

    // Upload dummy PNG photo so submission works cleanly
    const fakePng = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082', 'hex');
    const photoRes = await request(app)
      .post(`/api/donations/${donId}/items/${medId}/photos`)
      .set('Authorization', `Bearer ${tok.donor}`)
      .attach('photo', fakePng, 'strip.png');
    expect(photoRes.status).toBe(201);

    // 2. SUBMIT -> UNDER_VERIFICATION
    const subRes = await request(app)
      .post(`/api/donations/${donId}/submit`)
      .set('Authorization', `Bearer ${tok.donor}`)
      .send({ declarations: allDeclarations });
    expect(subRes.status).toBe(200);
    expect(subRes.body.data.status).toBe('under_verification');
    const donCode = subRes.body.data.donationCode;

    // Confirm DB records, donor /my, summary, pharmacist queue, admin/donations, and qa:my-donations script
    const myRes = await request(app)
      .get('/api/donations/my?status=all&page=1&limit=10')
      .set('Authorization', `Bearer ${tok.donor}`);
    expect(myRes.status).toBe(200);
    expect(myRes.body.data.donations.some((d) => d._id === donId && d.status === 'under_verification')).toBe(true);

    const sumRes = await request(app)
      .get('/api/donations/my/summary')
      .set('Authorization', `Bearer ${tok.donor}`);
    expect(sumRes.body.data.underVerification).toBe(1);

    const qaReport = await getDonorDonationsReport('sohel.shaikh@test.local');
    expect(qaReport.found).toBe(true);
    expect(qaReport.donationCount).toBe(2);
    expect(qaReport.underVerificationCount).toBe(1);
    expect(JSON.stringify(qaReport)).not.toContain('passwordHash');

    // Admin overview reports approvedPharmacists >= 1 here
    const ov = await request(app).get('/api/admin/overview').set('Authorization', `Bearer ${tok.admin}`);
    expect(ov.status).toBe(200);
    expect(ov.body.data.approvedPharmacists).toBe(1);
    expect(ov.body.data.donationsAwaitingVerification).toBe(1);

    // Pending pharmacist forbidden; approved pharmacist sees in queue without PII
    expect((await request(app).get('/api/verification/queue').set('Authorization', `Bearer ${tok.pendingPharm}`)).status).toBe(403);
    const qRes = await request(app).get('/api/verification/queue').set('Authorization', `Bearer ${tok.approvedPharm}`);
    expect(qRes.status).toBe(200);
    expect(qRes.body.data.queue.some((c) => c.donationId === donId)).toBe(true);
    expect(JSON.stringify(qRes.body)).not.toContain('9876543210');
    expect(JSON.stringify(qRes.body)).not.toContain('Secret House No 9');

    // Approved pharmacist inspecting /api/donations/:id receives NO phone/address line1/coordinates
    const pharmDonView = await request(app).get(`/api/donations/${donId}`).set('Authorization', `Bearer ${tok.approvedPharm}`);
    expect(pharmDonView.status).toBe(200);
    expect(JSON.stringify(pharmDonView.body)).not.toContain('9876543210');
    expect(JSON.stringify(pharmDonView.body)).not.toContain('Secret House No 9');
    expect(pharmDonView.body.data.location).toBeUndefined();

    // 3. MORE_INFO_REQUIRED -> donor & pharmacist Needs donor info tab
    expect((await request(app).post(`/api/verification/donations/${donId}/claim`).set('Authorization', `Bearer ${tok.approvedPharm}`)).status).toBe(200);
    const moreInfoRes = await request(app)
      .post(`/api/verification/items/${medId}/decision`)
      .set('Authorization', `Bearer ${tok.approvedPharm}`)
      .send({
        decision: 'more_info_requested',
        requestedTypes: ['storage_details'],
        question: 'Please confirm room storage conditions for the blister strip.',
      });
    expect(moreInfoRes.status).toBe(200);
    expect(moreInfoRes.body.data.donationStatus).toBe('more_info_required');

    const needsInfoTab = await request(app)
      .get('/api/verification/queue?tab=needs_info')
      .set('Authorization', `Bearer ${tok.approvedPharm}`);
    expect(needsInfoTab.body.data.queue.some((c) => c.donationId === donId)).toBe(true);

    // Donor responds -> back to under_verification
    const respRes = await request(app)
      .post(`/api/donations/${donId}/items/${medId}/respond`)
      .set('Authorization', `Bearer ${tok.donor}`)
      .send({ message: 'Stored in dry cabinet away from direct sunlight.' });
    expect(respRes.status).toBe(200);

    // 4. APPROVED -> donor + verified NGO within radius ONLY (approx location, zero phone/line1/exact coords)
    expect((await request(app).post(`/api/verification/donations/${donId}/claim`).set('Authorization', `Bearer ${tok.approvedPharm}`)).status).toBe(200);
    const approveRes = await request(app)
      .post(`/api/verification/items/${medId}/decision`)
      .set('Authorization', `Bearer ${tok.approvedPharm}`)
      .send({ decision: 'approved', checklist: fullChecklist });
    expect(approveRes.status).toBe(200);
    expect(approveRes.body.data.donationStatus).toBe('approved');

    const insideFind = await request(app)
      .get('/api/ngo/available?radiusKm=10')
      .set('Authorization', `Bearer ${tok.insideNgo}`);
    expect(insideFind.status).toBe(200);
    expect(insideFind.body.data.donations.some((g) => g.donationCode === donCode)).toBe(true);
    expect(JSON.stringify(insideFind.body)).not.toContain('9876543210');
    expect(JSON.stringify(insideFind.body)).not.toContain('Secret House No 9');
    expect(JSON.stringify(insideFind.body)).not.toContain('21.3223');

    const outsideFind = await request(app)
      .get('/api/ngo/available?radiusKm=10')
      .set('Authorization', `Bearer ${tok.outsideNgo}`);
    expect(outsideFind.status).toBe(200);
    expect(outsideFind.body.data.donations.some((g) => g.donationCode === donCode)).toBe(false);

    // 5. MATCHED -> HANDED_OVER -> COMPLETED
    const claimCreate = await request(app)
      .post('/api/claims')
      .set('Authorization', `Bearer ${tok.insideNgo}`)
      .send({ donationId: donId, medicineIds: [medId], message: 'Clinic needs Paracetamol' });
    expect(claimCreate.status).toBe(201);
    const claimId = claimCreate.body.data.claim._id;

    const claimAccept = await request(app)
      .post(`/api/claims/${claimId}/accept`)
      .set('Authorization', `Bearer ${tok.donor}`)
      .send({});
    expect(claimAccept.status).toBe(200);

    // Outside/unmatched NGO cannot access handover details & no longer sees item in available pool
    expect((await request(app).get(`/api/claims/${claimId}/handover-details`).set('Authorization', `Bearer ${tok.outsideNgo}`)).status).toBe(403);
    const insideFindAfterMatch = await request(app)
      .get('/api/ngo/available?radiusKm=10')
      .set('Authorization', `Bearer ${tok.insideNgo}`);
    expect(insideFindAfterMatch.body.data.donations.some((g) => g.donationCode === donCode)).toBe(false);

    // Handover via transfer + token
    const myTransfers = await request(app).get('/api/transfers/my').set('Authorization', `Bearer ${tok.donor}`);
    const transferId = myTransfers.body.data.transfers[0]._id;
    const tokGen = await request(app)
      .post(`/api/transfers/${transferId}/handover-token`)
      .set('Authorization', `Bearer ${tok.donor}`);
    expect(tokGen.status).toBe(200);
    const rawToken = tokGen.body.data.token;
    const transferCode = myTransfers.body.data.transfers[0].transferCode;

    const lookupRes = await request(app)
      .post('/api/transfers/handover/lookup')
      .set('Authorization', `Bearer ${tok.insideNgo}`)
      .send({ code: transferCode, token: rawToken });
    expect(lookupRes.status).toBe(200);

    const receiveRes = await request(app)
      .post(`/api/transfers/${transferId}/receive`)
      .set('Authorization', `Bearer ${tok.insideNgo}`)
      .send({
        token: rawToken,
        items: [
          {
            medicineId: medId,
            decision: 'received',
            receivedQuantity: 20,
            checklist: {
              packagingIntact: true,
              batchMatches: true,
              expiryMatches: true,
              quantityMatches: true,
            },
          },
        ],
      });
    expect(receiveRes.status).toBe(200);

    const finalDonorDon = await request(app).get(`/api/donations/${donId}`).set('Authorization', `Bearer ${tok.donor}`);
    expect(finalDonorDon.body.data.status).toBe('completed');
    // Unmatched outside NGO still cannot access handover/transfer records
    expect((await request(app).get(`/api/transfers/${transferId}`).set('Authorization', `Bearer ${tok.outsideNgo}`)).status).toBe(403);

    // Admin donations list & detail drawer check (RBAC + no PII)
    expect((await request(app).get('/api/admin/donations').set('Authorization', `Bearer ${tok.donor}`)).status).toBe(403);
    expect((await request(app).get('/api/admin/donations').set('Authorization', `Bearer ${tok.approvedPharm}`)).status).toBe(403);
    expect((await request(app).get('/api/admin/donations').set('Authorization', `Bearer ${tok.insideNgo}`)).status).toBe(403);

    const adminList = await request(app)
      .get('/api/admin/donations?search=Sohel&status=completed')
      .set('Authorization', `Bearer ${tok.admin}`);
    expect(adminList.status).toBe(200);
    expect(adminList.body.data.donations.some((d) => d._id === donId && d.donorFirstName === 'Sohel')).toBe(true);
    expect(JSON.stringify(adminList.body)).not.toContain('9876543210');
    expect(JSON.stringify(adminList.body)).not.toContain('sohel.shaikh@test.local');
    expect(JSON.stringify(adminList.body)).not.toContain('Secret House No 9');

    const adminDetail = await request(app)
      .get(`/api/admin/donations/${donId}`)
      .set('Authorization', `Bearer ${tok.admin}`);
    expect(adminDetail.status).toBe(200);
    expect(adminDetail.body.data.donation.items).toHaveLength(1);
    expect(adminDetail.body.data.donation.statusHistory.length).toBeGreaterThan(0);
    expect(adminDetail.body.data.donation.custodyTimeline.length).toBeGreaterThan(0);
    expect(JSON.stringify(adminDetail.body)).not.toContain('9876543210');
    expect(JSON.stringify(adminDetail.body)).not.toContain('sohel.shaikh@test.local');
    expect(JSON.stringify(adminDetail.body)).not.toContain('Secret House No 9');
    expect(JSON.stringify(adminDetail.body)).not.toContain('21.3223');
  });
});

import request from 'supertest';
import { startTestDb, clearTestDb, stopTestDb } from './helpers/mongoTestDb.js';
import env from '../src/config/env.js';
import {
  MATCH_WEIGHTS_LEGACY,
  MATCH_WEIGHTS_BEHAVIOURAL_DEFAULT,
  ORG_STATUS,
  DONATION_STATUS,
  MEDICINE_STATUS,
  REQUEST_STATUS,
  CLAIM_STATUS,
  CLAIM_INITIATOR,
  TRANSFER_STATUS,
} from '../src/config/constants.js';
import {
  getActiveMatchWeights,
  scoreOrgResponsiveness,
  scoreMatch,
  compareRankedOrganizations,
} from '../src/utils/geo.js';
import {
  computeStatsForOrgIds,
  getOrgStatsMap,
  refreshAllVerifiedOrgStats,
} from '../src/services/orgStats.service.js';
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

describe('AI Assist Pack Part 5: Behaviour-Aware Fair Match Ranking & Precomputed OrgStats', () => {
  let app;
  let User;
  let Organization;
  let Donation;
  let Medicine;
  let Request;
  let Claim;
  let Transfer;
  let OrgStats;

  beforeAll(async () => {
    await startTestDb();
    process.env.JWT_SECRET =
      process.env.JWT_SECRET || 'test_jwt_secret_for_ai_assist_part5_334455';

    ({ default: app } = await import('../src/app.js'));
    ({ default: User } = await import('../src/models/User.js'));
    ({ default: Organization } = await import('../src/models/Organization.js'));
    ({ default: Donation } = await import('../src/models/Donation.js'));
    ({ default: Medicine } = await import('../src/models/Medicine.js'));
    ({ default: Request } = await import('../src/models/Request.js'));
    ({ default: Claim } = await import('../src/models/Claim.js'));
    ({ default: Transfer } = await import('../src/models/Transfer.js'));
    ({ default: OrgStats } = await import('../src/models/OrgStats.js'));
  });

  afterAll(async () => {
    await stopTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();
  });

  async function createSignedInUser({
    role = 'donor',
    email,
    approvalStatus = 'not_required',
    organizationId = null,
  }) {
    const jwt = (await import('jsonwebtoken')).default;
    const bcrypt = (await import('bcryptjs')).default;
    const passwordHash = await bcrypt.hash('Password123!', 4);
    const user = await User.create({
      name: `User ${role}`,
      firstName: role,
      email,
      passwordHash,
      role,
      accountStatus: 'active',
      approvalStatus,
      organizationId,
      city: 'Mumbai',
      phone: '9876543210',
    });
    const token = jwt.sign(
      { id: user._id.toString(), role: user.role, tv: user.tokenVersion || 0 },
      process.env.JWT_SECRET,
      { expiresIn: '1h' }
    );
    return { user, cookies: [`mb_token=${token}`] };
  }

  it('validates match ranking weights sum to 100 and reverts to legacy weights when flag is off', () => {
    const behavioural = getActiveMatchWeights({ useBehavioural: true });
    expect(
      behavioural.name +
        behavioural.urgency +
        behavioural.distance +
        behavioural.shelfLife +
        behavioural.responsiveness
    ).toBe(100);
    expect(behavioural).toEqual(MATCH_WEIGHTS_BEHAVIOURAL_DEFAULT);

    const legacy = getActiveMatchWeights({ useBehavioural: false });
    expect(
      legacy.name + legacy.urgency + legacy.distance + legacy.shelfLife + legacy.responsiveness
    ).toBe(100);
    expect(legacy).toEqual(MATCH_WEIGHTS_LEGACY);

    expect(() =>
      getActiveMatchWeights({
        useBehavioural: true,
        overrides: { name: 60, urgency: 15, distance: 15, shelfLife: 15, responsiveness: 10 },
      })
    ).toThrow(/sum to 100/i);

    const item = { name: 'Paracetamol 500mg', daysLeft: 240 };
    const req = { medicineName: 'Paracetamol 500mg', urgency: 'urgent' };
    const offScore = scoreMatch(item, req, {
      distanceKm: 0,
      maxRadiusKm: 20,
      useBehavioural: false,
      orgStats: { claimsAccepted: 1, claimsDeclined: 9, medianResponseHours: 65 },
    });
    expect(offScore.score).toBe(100);
    expect(offScore.breakdown.responsiveness).toBe(0);
    expect(offScore.responsivenessChip).toBeNull();
  });

  it('assigns neutral 5/10 below min sample, scales monotonically above min sample, ignores donor data, and breaks ties deterministically', () => {
    // New orgs (< 5 decided claims) ALWAYS receive neutral 5/10 and "Not enough history yet"
    for (const decided of [0, 2, 4]) {
      const resp = scoreOrgResponsiveness({
        claimsAccepted: 0,
        claimsDeclined: decided,
        claimsExpiredNoResponse: 0,
        medianResponseHours: 60,
      });
      expect(resp.points).toBe(5);
      expect(resp.isNeutral).toBe(true);
      expect(resp.chipKey).toBe('not_enough_history');
      expect(resp.reasonText).toBe('Not enough history yet');
    }

    // Monotonicity with acceptance rate (at fixed response speed)
    const lowAcc = scoreOrgResponsiveness({
      claimsAccepted: 1,
      claimsDeclined: 5,
      claimsExpiredNoResponse: 0,
      medianResponseHours: 24,
    });
    const highAcc = scoreOrgResponsiveness({
      claimsAccepted: 6,
      claimsDeclined: 0,
      claimsExpiredNoResponse: 0,
      medianResponseHours: 24,
    });
    expect(highAcc.points).toBeGreaterThan(lowAcc.points);
    expect(highAcc.reasonText).toBe('Usually responds within a day');

    // Monotonicity with faster median response time (at fixed acceptance rate)
    const fastResp = scoreOrgResponsiveness({
      claimsAccepted: 4,
      claimsDeclined: 1,
      claimsExpiredNoResponse: 0,
      medianResponseHours: 6,
    });
    const slowResp = scoreOrgResponsiveness({
      claimsAccepted: 4,
      claimsDeclined: 1,
      claimsExpiredNoResponse: 0,
      medianResponseHours: 68,
    });
    expect(fastResp.points).toBeGreaterThan(slowResp.points);
    expect(JSON.stringify(slowResp)).not.toMatch(/unreliable/i);

    // Donor-side attributes on item never perturb responsiveness points
    const itemA = { name: 'Dolo 650', daysLeft: 200, donorRating: 1, donorHistoryFlags: 9 };
    const itemB = { name: 'Dolo 650', daysLeft: 200 };
    const req = { medicineName: 'Dolo 650', urgency: 'urgent' };
    const stats = { claimsAccepted: 5, claimsDeclined: 1, medianResponseHours: 12 };
    expect(scoreMatch(itemA, req, { distanceKm: 4, orgStats: stats }).score).toBe(
      scoreMatch(itemB, req, { distanceKm: 4, orgStats: stats }).score
    );

    // Deterministic tie-breaking: score -> distance -> alphabetical name -> _id
    const candidates = [
      { bestMatchScore: 80, organization: { _id: '3', name: 'Care Clinic', distanceKm: 5 } },
      { bestMatchScore: 80, organization: { _id: '2', name: 'Alpha Clinic', distanceKm: 5 } },
      { bestMatchScore: 80, organization: { _id: '1', name: 'Zeta Clinic', distanceKm: 2 } },
      { bestMatchScore: 90, organization: { _id: '4', name: 'Top Clinic', distanceKm: 9 } },
    ];
    candidates.sort((a, b) => compareRankedOrganizations(a, b, { sort: 'best_match' }));
    expect(candidates.map((c) => c.organization.name)).toEqual([
      'Top Clinic', // highest score (90)
      'Zeta Clinic', // tied score 80, shortest distance (2km)
      'Alpha Clinic', // tied score 80 & distance 5km, name A before C
      'Care Clinic',
    ]);
  });

  it('refreshes OrgStats idempotently, respects 6h cache window, hides raw stats from donors, and serves NGO own stats & Admin overview', async () => {
    await OrgStats.syncIndexes();
    await Claim.syncIndexes();
    const orgStatsIndexes = await OrgStats.collection.indexes();
    expect(orgStatsIndexes.some((idx) => idx.key?.organizationId === 1 && idx.unique)).toBe(true);
    const claimIndexes = await Claim.collection.indexes();
    expect(
      claimIndexes.some(
        (idx) =>
          idx.key?.organizationId === 1 &&
          idx.key?.initiatedBy === 1 &&
          idx.key?.createdAt === -1
      )
    ).toBe(true);

    const { user: donor, cookies: donorCookies } = await createSignedInUser({
      role: 'donor',
      email: 'donor-part5@example.com',
    });
    const { user: admin, cookies: adminCookies } = await createSignedInUser({
      role: 'admin',
      email: 'admin-part5@example.com',
      approvalStatus: 'approved',
    });

    const { user: ngoFastRep, cookies: ngoFastCookies } = await createSignedInUser({
      role: 'ngo',
      email: 'ngo-fast@example.com',
      approvalStatus: 'approved',
    });
    const { user: ngoSlowRep } = await createSignedInUser({
      role: 'ngo',
      email: 'ngo-slow@example.com',
      approvalStatus: 'approved',
    });

    const orgFast = await Organization.create({
      ownerId: ngoFastRep._id,
      name: 'Fast Care NGO',
      type: 'ngo',
      verificationStatus: ORG_STATUS.VERIFIED,
      location: { type: 'Point', coordinates: [72.8777, 19.076] },
      address: 'Road 1',
      city: 'Mumbai',
      state: 'Maharashtra',
      pincode: '400001',
      registrationNumber: 'REG-P5-1',
      phone: '9876543001',
      email: 'fast@org.example',
      contactPerson: 'Fast Rep',
    });
    const orgSlow = await Organization.create({
      ownerId: ngoSlowRep._id,
      name: 'Slow Care NGO',
      type: 'ngo',
      verificationStatus: ORG_STATUS.VERIFIED,
      location: { type: 'Point', coordinates: [72.8777, 19.076] },
      address: 'Road 2',
      city: 'Mumbai',
      state: 'Maharashtra',
      pincode: '400001',
      registrationNumber: 'REG-P5-2',
      phone: '9876543002',
      email: 'slow@org.example',
      contactPerson: 'Slow Rep',
    });

    await User.updateOne({ _id: ngoFastRep._id }, { $set: { organizationId: orgFast._id } });
    await User.updateOne({ _id: ngoSlowRep._id }, { $set: { organizationId: orgSlow._id } });

    // Seed 6 donor-initiated claims for orgFast (all accepted within 4h) + 2 NGO-initiated declined (must be ignored!)
    const baseDonation = await Donation.create({
      donorId: donor._id,
      donationCode: 'DON-2026-000951',
      status: DONATION_STATUS.APPROVED,
      pickupAddress: { line1: 'Line 1', city: 'Mumbai', state: 'Maharashtra', pincode: '400001' },
      location: { type: 'Point', coordinates: [72.8777, 19.076] },
      contactPhone: '9876543210',
    });
    const baseMed = await Medicine.create({
      donationId: baseDonation._id,
      donorId: donor._id,
      name: 'Paracetamol 500mg',
      batchNumber: 'P5PAR',
      expiryDate: new Date(Date.now() + 240 * 86400000),
      quantity: 10,
      unit: 'strip',
      medicineType: 'tablet',
      packagingCondition: 'sealed',
      storageCondition: 'room_temperature',
      status: MEDICINE_STATUS.APPROVED,
    });
    await Donation.updateOne({ _id: baseDonation._id }, { $push: { items: baseMed._id } });

    await Request.create([
      {
        organizationId: orgFast._id,
        requestedBy: ngoFastRep._id,
        medicineName: 'Paracetamol 500mg',
        quantityNeeded: 10,
        unit: 'strip',
        urgency: 'urgent',
        status: REQUEST_STATUS.OPEN,
      },
      {
        organizationId: orgSlow._id,
        requestedBy: ngoSlowRep._id,
        medicineName: 'Paracetamol 500mg',
        quantityNeeded: 10,
        unit: 'strip',
        urgency: 'urgent',
        status: REQUEST_STATUS.OPEN,
      },
    ]);

    const now = new Date();
    let firstFastDonationId = baseDonation._id;
    for (let i = 0; i < 6; i++) {
      const created = new Date(now.getTime() - (i + 10) * 86400000);
      const histDonation = await Donation.create({
        donorId: donor._id,
        donationCode: `DON-2026-0095${i + 10}`,
        status: DONATION_STATUS.APPROVED,
        pickupAddress: { line1: 'Line 1', city: 'Mumbai', state: 'Maharashtra', pincode: '400001' },
        location: { type: 'Point', coordinates: [72.8777, 19.076] },
        contactPhone: '9876543210',
      });
      if (i === 0) firstFastDonationId = histDonation._id;
      await Claim.create({
        claimCode: `CLM-P5-F-${i}`,
        donationId: histDonation._id,
        organizationId: orgFast._id,
        donorId: donor._id,
        medicineIds: [baseMed._id],
        initiatedBy: CLAIM_INITIATOR.DONOR,
        initiatedByUserId: donor._id,
        status: CLAIM_STATUS.ACCEPTED,
        expiresAt: new Date(created.getTime() + 72 * 3600000),
        respondedAt: new Date(created.getTime() + 4 * 3600000),
        distanceKm: 1,
        createdAt: created,
      });
      // Slow org: 1 declined, 5 expired
      await Claim.create({
        claimCode: `CLM-P5-S-${i}`,
        donationId: histDonation._id,
        organizationId: orgSlow._id,
        donorId: donor._id,
        medicineIds: [baseMed._id],
        initiatedBy: CLAIM_INITIATOR.DONOR,
        initiatedByUserId: donor._id,
        status: i === 0 ? CLAIM_STATUS.DECLINED : CLAIM_STATUS.EXPIRED,
        expiresAt: new Date(created.getTime() + 72 * 3600000),
        respondedAt: i === 0 ? new Date(created.getTime() + 65 * 3600000) : null,
        distanceKm: 1,
        createdAt: created,
      });
    }
    // NGO-initiated claims must NOT affect donor-offer acceptance metrics
    await Claim.create({
      claimCode: 'CLM-P5-NGO-INIT',
      donationId: baseDonation._id,
      organizationId: orgFast._id,
      donorId: donor._id,
      medicineIds: [baseMed._id],
      initiatedBy: CLAIM_INITIATOR.NGO,
      initiatedByUserId: admin._id,
      status: CLAIM_STATUS.EXPIRED,
      expiresAt: new Date(now.getTime() - 86400000),
      distanceKm: 1,
    });

    await Transfer.create({
      transferCode: 'TRF-P5-1',
      claimId: (await Claim.findOne({ claimCode: 'CLM-P5-F-0' }))._id,
      donationId: firstFastDonationId,
      organizationId: orgFast._id,
      donorId: donor._id,
      status: TRANSFER_STATUS.COMPLETED,
      createdAt: new Date(now.getTime() - 86400000),
    });

    // Idempotent hourly refresh populates OrgStats cleanly
    const run1 = await refreshAllVerifiedOrgStats({ now });
    const run2 = await refreshAllVerifiedOrgStats({ now });
    expect(run1.refreshed).toBe(2);
    expect(run2.refreshed).toBe(2);
    expect(await OrgStats.countDocuments()).toBe(2);

    const fastDoc = await OrgStats.findOne({ organizationId: orgFast._id }).lean();
    expect(fastDoc.claimsReceived).toBe(6);
    expect(fastDoc.claimsAccepted).toBe(6);
    expect(fastDoc.medianResponseHours).toBe(4);
    expect(fastDoc.handoverCompletionRate).toBe(1);

    // Within 6h TTL, getOrgStatsMap returns cached doc cleanly without recomputing over raw claims
    await Claim.deleteMany({ organizationId: orgFast._id });
    const freshMap = await getOrgStatsMap([orgFast._id], { now });
    expect(freshMap.get(String(orgFast._id)).claimsAccepted).toBe(6);

    // Donor nearby-organizations ranks Fast Care NGO first & leaks ZERO raw stats
    const matchRes = await request(app)
      .get(`/api/donations/${baseDonation._id}/nearby-organizations?radiusKm=10`)
      .set('Cookie', donorCookies);
    expect(matchRes.status).toBe(200);
    expect(matchRes.body.data.organizations.map((o) => o.organization.name)).toEqual([
      'Fast Care NGO',
      'Slow Care NGO',
    ]);
    expect(matchRes.body.data.organizations[0].organization.responsivenessChip).toBe('responds_1d');
    expect(matchRes.body.data.organizations[0].rankingExplanation.tieBreakRule).toBe(
      'score_then_distance_then_name'
    );

    const geoRes = await request(app)
      .get('/api/geo/organizations/nearby?lat=19.076&lng=72.8777&radiusKm=10')
      .set('Cookie', donorCookies);
    expect(geoRes.status).toBe(200);
    expect(geoRes.body.data.rankingExplanation.tieBreakRule).toBe(
      'distance_then_responsiveness_then_name'
    );

    // Deep scan over BOTH donor payloads for forbidden raw stats or "unreliable" wording
    const forbiddenFields = new Set([
      'claimsReceived',
      'claimsAccepted',
      'claimsDeclined',
      'claimsExpiredNoResponse',
      'acceptanceRate',
      'medianResponseHours',
      'handoverCompletionRate',
    ]);
    for (const payload of [matchRes.body.data, geoRes.body.data]) {
      const { keys, strings } = collectKeysAndStrings(payload);
      expect(keys.filter((k) => forbiddenFields.has(k))).toEqual([]);
      expect(strings.some((s) => /unreliable/i.test(s))).toBe(false);
    }

    // NGO sees ONLY its own response stats
    const ngoStatsRes = await request(app)
      .get('/api/ngo/response-stats')
      .set('Cookie', ngoFastCookies);
    expect(ngoStatsRes.status).toBe(200);
    expect(ngoStatsRes.body.data.claimsAccepted).toBe(6);
    expect(ngoStatsRes.body.data.acceptanceRate).toBe(100);
    expect(ngoStatsRes.body.data.handoverCompletionRate).toBe(100);

    const donorDeniedStats = await request(app)
      .get('/api/ngo/response-stats')
      .set('Cookie', donorCookies);
    expect(donorDeniedStats.status).toBe(403);

    // Admin analytics includes 180d behaviorStats
    const adminOrgRes = await request(app)
      .get('/api/admin/analytics/organizations')
      .set('Cookie', adminCookies);
    expect(adminOrgRes.status).toBe(200);
    const fastAdminRow = adminOrgRes.body.data.organizations.find(
      (o) => o.name === 'Fast Care NGO'
    );
    expect(fastAdminRow.behaviorStats.responsivenessPoints).toBe(10);

    // Hourly maintenance runs orgStatsRefresh cleanly
    const hourlyRes = await runHourlyMaintenanceJob({
      now: new Date(now.getTime() + 10000),
      dryRun: true,
    });
    expect(hourlyRes.stats.orgStatsRefresh.orgsChecked).toBe(2);

    // Disabled FEATURE_MATCH_RANKING hides API & omits explanation/chips
    const prevFlag = env.FEATURE_MATCH_RANKING;
    env.FEATURE_MATCH_RANKING = false;
    try {
      const offNgoRes = await request(app)
        .get('/api/ngo/response-stats')
        .set('Cookie', ngoFastCookies);
      expect(offNgoRes.status).toBe(404);

      const offDonorMatchRes = await request(app)
        .get(`/api/donations/${baseDonation._id}/nearby-organizations?radiusKm=10`)
        .set('Cookie', donorCookies);
      expect(offDonorMatchRes.status).toBe(200);
      expect(offDonorMatchRes.body.data.organizations[0].rankingExplanation).toBeUndefined();
      expect(
        offDonorMatchRes.body.data.organizations[0].organization.responsivenessChip
      ).toBeUndefined();
    } finally {
      env.FEATURE_MATCH_RANKING = prevFlag;
    }
  });
});

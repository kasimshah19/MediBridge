import fs from 'node:fs';
import path from 'node:path';
import request from 'supertest';
import { startTestDb, clearTestDb, stopTestDb } from './helpers/mongoTestDb.js';
import {
  normalizeName,
  extractStrength,
  similarity,
  resolveName,
} from '../src/utils/medicineNames.js';
import { scoreMatch } from '../src/utils/geo.js';
import { runMedicineKeyBackfill } from '../src/scripts/backfillMedicineKeys.js';
import { invalidateAliasCache, getMergedAliasMap } from '../src/services/nameAlias.service.js';
import { suggestMatchingRequirementForClaim } from '../src/services/claim.service.js';
import medicineRoutes from '../src/routes/medicine.routes.js';
import requirementRoutes from '../src/routes/requirement.routes.js';
import { medicineSuggestLimiter } from '../src/config/rateLimits.js';
import { getAdminForecastMedicines, clearForecastCache } from '../src/services/forecast.service.js';
import env from '../src/config/env.js';

describe('AI Assist Pack Part 1: Medicine Name Normalization, Matching, Forecast, Smart Search & Admin Aliases', () => {
  let app;
  let User;
  let Organization;
  let Donation;
  let Medicine;
  let Request;
  let NameAlias;
  let AuditLog;

  beforeAll(async () => {
    await startTestDb();
    process.env.JWT_SECRET =
      process.env.JWT_SECRET || 'test_jwt_secret_for_ai_assist_part1_998877';

    ({ default: app } = await import('../src/app.js'));
    ({ default: User } = await import('../src/models/User.js'));
    ({ default: Organization } = await import('../src/models/Organization.js'));
    ({ default: Donation } = await import('../src/models/Donation.js'));
    ({ default: Medicine } = await import('../src/models/Medicine.js'));
    ({ default: Request } = await import('../src/models/Request.js'));
    ({ default: NameAlias } = await import('../src/models/NameAlias.js'));
    ({ default: AuditLog } = await import('../src/models/AuditLog.js'));
  });

  afterAll(async () => {
    await stopTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();
    invalidateAliasCache();
    clearForecastCache();
  });

  async function createSignedInUser({
    role = 'donor',
    name = 'Asha Donor',
    email,
    approvalStatus = 'not_required',
    organizationId = null,
    city = 'Pune',
  }) {
    const jwt = (await import('jsonwebtoken')).default;
    const bcrypt = (await import('bcryptjs')).default;
    const passwordHash = await bcrypt.hash('Password123!', 4);
    const user = await User.create({
      name,
      email,
      passwordHash,
      role,
      accountStatus: 'active',
      approvalStatus,
      organizationId,
      city,
      phone: '9876543210',
    });
    const token = jwt.sign(
      { id: user._id.toString(), role: user.role, tv: user.tokenVersion || 0 },
      process.env.JWT_SECRET,
      { expiresIn: '1h' }
    );
    return { user, token, cookies: [`mb_token=${token}`] };
  }

  describe('Pure Shared Library & Parity', () => {
    it('keeps frontend/src/utils/medicineNames.js mirrored cleanly from backend single source of truth', () => {
      const backendCode = fs.readFileSync(
        path.resolve(process.cwd(), 'src/utils/medicineNames.js'),
        'utf8'
      );
      const frontendCode = fs.readFileSync(
        path.resolve(process.cwd(), '../frontend/src/utils/medicineNames.js'),
        'utf8'
      );
      const strippedFrontend = frontendCode.replace(/^\/\/ AUTO-GENERATED MIRROR[^\n]*\n/, '');
      expect(strippedFrontend).toBe(backendCode);
    });

    it('normalizes strengths, dosage-form words, diacritics, and optional forte consistently', () => {
      expect(normalizeName('Paracetamol 500mg Tablets IP')).toBe('paracetamol');
      expect(normalizeName('Amoxycillin 650 mg Cap.')).toBe('amoxycillin');
      expect(normalizeName('Cough Relief 5ml Syrup')).toBe('cough relief');
      expect(normalizeName('Povidone-Iodine 10% Ointment')).toBe('povidone iodine');
      expect(normalizeName('Caféine Forte Tab', { stripForte: false })).toBe('cafeine forte');
      expect(normalizeName('Caféine Forte Tab', { stripForte: true })).toBe('cafeine');
    });

    it('extracts strength safely across units and ratios', () => {
      expect(extractStrength('Dolo 650 mg Tablet')).toBe('650mg');
      expect(extractStrength('Syrup 5 ml')).toBe('5ml');
      expect(extractStrength('Betadine 10%')).toBe('10%');
      expect(extractStrength('Augmentin 500mg/125mg Tab')).toBe('500mg/125mg');
      expect(extractStrength('Plain Tablet')).toBeNull();
    });

    it('handles Devanagari text, emojis, control characters, and very long strings safely without crashing', () => {
      const startedAt = Date.now();
      expect(normalizeName('पैरासिटामोल 500mg 💊✨')).toBe('पैरासिटामोल');
      expect(normalizeName('💊🧪🔥')).toBe('');
      expect(normalizeName(`${'Paracetamol '.repeat(500)} 500mg`)).toContain('paracetamol');
      expect(extractStrength('डोलो ६५०mg')).toBe('650mg');
      expect(Date.now() - startedAt).toBeLessThan(150);
    });

    it('enforces conservative fuzzy thresholds: >=0.88 resolves fuzzy, [0.80,0.88) offers didYouMean only, <0.80 stays unmerged', () => {
      const aliasMap = {
        paracetamol: {
          aliasKey: 'paracetamol',
          canonicalKey: 'paracetamol',
          genericKey: 'paracetamol',
          displayName: 'Paracetamol',
          source: 'curated_file',
          status: 'active',
        },
        dolo: {
          aliasKey: 'dolo',
          canonicalKey: 'dolo',
          genericKey: 'paracetamol',
          displayName: 'Paracetamol (Dolo)',
          source: 'curated_file',
          status: 'active',
        },
        azithromycin: {
          aliasKey: 'azithromycin',
          canonicalKey: 'azithromycin',
          genericKey: 'azithromycin',
          displayName: 'Azithromycin',
          source: 'curated_file',
          status: 'active',
        },
      };

      // Exact brand_map hit
      const exactBrand = resolveName('Dolo 650mg Tablet', aliasMap);
      expect(exactBrand.matchedBy).toBe('brand_map');
      expect(exactBrand.genericKey).toBe('paracetamol');
      expect(exactBrand.confidence).toBe(1);

      // Strong typo >= 0.88
      const highFuzzy = resolveName('Paracetmol 500mg', aliasMap);
      expect(highFuzzy.matchedBy).toBe('fuzzy');
      expect(highFuzzy.canonicalKey).toBe('paracetamol');
      expect(highFuzzy.confidence).toBeGreaterThanOrEqual(0.88);

      // Moderate typo in [0.80, 0.88) -> NOT merged, offered only as didYouMean
      const midScore = similarity('percetamol', 'paracetamol');
      expect(midScore).toBeGreaterThanOrEqual(0.80);
      expect(midScore).toBeLessThan(0.88);
      const didYouMeanRes = resolveName('Percetamol 500mg', aliasMap);
      expect(didYouMeanRes.canonicalKey).toBe('percetamol');
      expect(didYouMeanRes.matchedBy).toBe('exact');
      expect(didYouMeanRes.didYouMean).toBeTruthy();
      expect(didYouMeanRes.didYouMean.canonicalKey).toBe('paracetamol');

      // Weak similarity < 0.80 -> never merged and no didYouMean
      const unrelated = resolveName('Insulin Aspart', aliasMap);
      expect(unrelated.canonicalKey).toBe('insulin aspart');
      expect(unrelated.didYouMean).toBeNull();
    });
  });

  describe('Curated Matching, Forecast Grouping, Idempotent Backfill & Indexed Prefix Lookup', () => {
    it('backfills medicineKey and genericKey idempotently and groups Dolo + Crocin cleanly', async () => {
      const { user: donor } = await createSignedInUser({
        role: 'donor',
        email: 'donor-backfill@example.com',
      });
      const donation = await Donation.create({
        donorId: donor._id,
        donationCode: 'DON-2026-000101',
        status: 'approved',
        pickupAddress: { line1: '10 MG Road', city: 'Pune', state: 'Maharashtra', pincode: '411001' },
        location: { type: 'Point', coordinates: [73.8567, 18.5204] },
        contactPhone: '9876543210',
      });

      const med = await Medicine.create({
        donationId: donation._id,
        donorId: donor._id,
        name: 'Dolo 650mg Tablet',
        batchNumber: 'BATCH-D650',
        expiryDate: new Date(Date.now() + 200 * 86400000),
        quantity: 5,
        unit: 'strip',
        medicineType: 'tablet',
        packagingCondition: 'sealed',
        storageCondition: 'room_temperature',
        status: 'approved',
      });
      // Simulate pre-Part-1 legacy doc lacking genericKey
      await Medicine.collection.updateOne({ _id: med._id }, { $unset: { medicineKey: '', genericKey: '' } });

      const firstRun = await runMedicineKeyBackfill();
      expect(firstRun.medicinesUpdated).toBe(1);

      const updatedDoc = await Medicine.findById(med._id).lean();
      expect(updatedDoc.medicineKey).toBe('dolo');
      expect(updatedDoc.genericKey).toBe('paracetamol');

      // Second run must be a no-op (idempotent)
      const secondRun = await runMedicineKeyBackfill();
      expect(secondRun.medicinesUpdated).toBe(0);
      expect(secondRun.medicinesSkipped).toBe(1);

      // Verify MongoDB prefix lookup on medicineKey uses IXSCAN (not COLLSCAN)
      const explainResult = await Medicine.collection
        .find({ medicineKey: /^dolo/ })
        .explain('executionStats');
      const stageJson = JSON.stringify(explainResult.queryPlanner?.winningPlan || {});
      expect(stageJson).toContain('IXSCAN');
    });

    it('matches brand-to-generic in scoreMatch and Forecast ONLY via curated/admin map, with honest explanation', async () => {
      const aliasMap = await getMergedAliasMap({ forceReload: true });

      const doloMatch = scoreMatch(
        { name: 'Dolo 650mg', expiryDate: new Date(Date.now() + 200 * 86400000) },
        { medicineName: 'Crocin 500mg', urgency: 'routine' },
        { distanceKm: 1, maxRadiusKm: 20, aliasMap }
      );
      expect(doloMatch.score).toBeGreaterThanOrEqual(70);
      expect(doloMatch.reasons.join(' ')).toMatch(/Same active ingredient:\s*Paracetamol/i);

      // Forecast groups Dolo + Crocin into one "paracetamol" series without inventing data
      const { user: ngoUser } = await createSignedInUser({
        role: 'ngo',
        email: 'ngo-forecast-p1@example.com',
      });
      const org = await Organization.create({
        name: 'Seva Clinic',
        type: 'ngo',
        registrationNumber: 'REG-P1-101',
        contactPerson: 'Dr Seva',
        email: 'seva-p1@example.com',
        phone: '9876543210',
        address: 'Main St, Pune',
        city: 'Pune',
        state: 'Maharashtra',
        pincode: '411001',
        location: { type: 'Point', coordinates: [73.8567, 18.5204] },
        verificationStatus: 'verified',
        ownerId: ngoUser._id,
      });

      await Request.create([
        {
          organizationId: org._id,
          requestedBy: ngoUser._id,
          medicineName: 'Dolo 650mg Tablet',
          quantityNeeded: 40,
          unit: 'strip',
          urgency: 'routine',
        },
        {
          organizationId: org._id,
          requestedBy: ngoUser._id,
          medicineName: 'Crocin 500mg',
          quantityNeeded: 60,
          unit: 'strip',
          urgency: 'routine',
        },
      ]);

      const forecastRes = await getAdminForecastMedicines({ granularity: 'month', limit: 20 });
      const paraGroup = forecastRes.medicines.find((m) => m.nameKey === 'paracetamol');
      expect(paraGroup).toBeTruthy();
      expect(paraGroup.totalDemand).toBe(100);
    });
  });

  describe('Suggest Endpoints, Smart Search & Admin Alias CRUD + RBAC + Feature Toggle', () => {
    it('enforces RBAC on /api/medicines/suggest and /api/requirements/suggest, returns suggestions with zero PII, and returns 404 when disabled', async () => {
      const { user: ngoUser, cookies: ngoCookies } = await createSignedInUser({
        role: 'ngo',
        email: 'ngo-suggest@example.com',
      });
      const org = await Organization.create({
        name: 'Hope Care',
        type: 'ngo',
        registrationNumber: 'REG-P1-202',
        contactPerson: 'Coordinator',
        email: 'hopecare-p1@example.com',
        phone: '9876543211',
        address: 'Road 2, Pune',
        city: 'Pune',
        state: 'Maharashtra',
        pincode: '411002',
        location: { type: 'Point', coordinates: [73.8567, 18.5204] },
        verificationStatus: 'verified',
        ownerId: ngoUser._id,
      });
      await User.findByIdAndUpdate(ngoUser._id, { organizationId: org._id });

      const { user: donor, cookies: donorCookies } = await createSignedInUser({
        role: 'donor',
        email: 'donor-suggest@example.com',
      });

      const donation = await Donation.create({
        donorId: donor._id,
        donationCode: 'DON-2026-000202',
        status: 'approved',
        pickupAddress: { line1: 'Secret Donor St 99', city: 'Pune', state: 'Maharashtra', pincode: '411001' },
        location: { type: 'Point', coordinates: [73.8567, 18.5204] },
        contactPhone: '9999988888',
      });
      await Medicine.create({
        donationId: donation._id,
        donorId: donor._id,
        name: 'Paracetamol 500mg Tablet',
        genericName: 'Paracetamol',
        manufacturer: 'Cipla',
        batchNumber: 'BATCH-PARA-1',
        expiryDate: new Date(Date.now() + 200 * 86400000),
        quantity: 10,
        unit: 'strip',
        medicineType: 'tablet',
        packagingCondition: 'sealed',
        storageCondition: 'room_temperature',
        status: 'approved',
      });

      // RBAC check
      const donorToReqSuggest = await request(app)
        .get('/api/requirements/suggest?q=para')
        .set('Cookie', donorCookies);
      expect(donorToReqSuggest.status).toBe(403);

      const ngoToMedSuggest = await request(app)
        .get('/api/medicines/suggest?q=para')
        .set('Cookie', ngoCookies);
      expect(ngoToMedSuggest.status).toBe(403);

      // Valid donor suggest + no PII + didYouMean check
      const donorRes = await request(app)
        .get('/api/medicines/suggest?q=percetamol')
        .set('Cookie', donorCookies);
      expect(donorRes.status).toBe(200);
      // Verify rate limiter middleware is attached on both /suggest routes
      const medSuggestLayer = medicineRoutes.stack.find((l) => l.route?.path === '/suggest');
      const reqSuggestLayer = requirementRoutes.stack.find((l) => l.route?.path === '/suggest');
      expect(medSuggestLayer?.route?.stack?.some((s) => s.handle === medicineSuggestLimiter)).toBe(true);
      expect(reqSuggestLayer?.route?.stack?.some((s) => s.handle === medicineSuggestLimiter)).toBe(true);
      expect(donorRes.body.data.didYouMean?.canonicalKey).toBe('paracetamol');
      expect(JSON.stringify(donorRes.body)).not.toContain('9999988888');
      expect(JSON.stringify(donorRes.body)).not.toContain('Secret Donor St');

      // Valid NGO requirement suggest
      const ngoRes = await request(app)
        .get('/api/requirements/suggest?q=dolo')
        .set('Cookie', ngoCookies);
      expect(ngoRes.status).toBe(200);
      expect(ngoRes.body.data.canonicalSuggestion?.genericKey).toBe('paracetamol');
      expect(JSON.stringify(ngoRes.body)).not.toContain('donor-suggest@example.com');

      // Smart search across Donor My Donations & NGO Find Medicines (searching Crocin finds Dolo via paracetamol generic)
      const doloDonation = await Donation.create({
        donorId: donor._id,
        donationCode: 'DON-2026-000203',
        status: 'approved',
        pickupAddress: { line1: 'Line 2', city: 'Pune', state: 'Maharashtra', pincode: '411001' },
        location: { type: 'Point', coordinates: [73.8567, 18.5204] },
        contactPhone: '9876543210',
      });
      await Medicine.create({
        donationId: doloDonation._id,
        donorId: donor._id,
        name: 'Dolo 650mg Tablet',
        genericName: '',
        batchNumber: 'BATCH-D650-2',
        medicineKey: 'dolo',
        genericKey: 'paracetamol',
        expiryDate: new Date(Date.now() + 180 * 86400000),
        quantity: 6,
        unit: 'strip',
        medicineType: 'tablet',
        packagingCondition: 'sealed',
        storageCondition: 'room_temperature',
        status: 'approved',
      });

      const donorSearchRes = await request(app)
        .get('/api/donations/my?search=crocin')
        .set('Cookie', donorCookies);
      expect(donorSearchRes.status).toBe(200);
      expect(donorSearchRes.body.data.searchAssist?.includingSimilarNames).toBe(true);
      expect(donorSearchRes.body.data.searchAssist?.matchedTerms?.length).toBeGreaterThan(0);
      expect(donorSearchRes.body.data.donations.some((d) => d.donationCode === 'DON-2026-000203')).toBe(true);

      const ngoFindRes = await request(app)
        .get('/api/ngo/available?radiusKm=20&search=crocin')
        .set('Cookie', ngoCookies);
      expect(ngoFindRes.status).toBe(200);
      expect(ngoFindRes.body.data.searchAssist?.includingSimilarNames).toBe(true);
      expect(ngoFindRes.body.data.searchAssist?.matchedTerms?.length).toBeGreaterThan(0);
      expect(ngoFindRes.body.data.donations.some((d) => d.donationCode === 'DON-2026-000203')).toBe(true);

      // Feature flag OFF -> 404 on /api/requirements/suggest & /api/admin/name-aliases
      const prevFlag = env.FEATURE_NAME_NORMALIZATION;
      env.FEATURE_NAME_NORMALIZATION = false;
      try {
        const disabledReq = await request(app)
          .get('/api/requirements/suggest?q=dolo')
          .set('Cookie', ngoCookies);
        expect(disabledReq.status).toBe(404);
      } finally {
        env.FEATURE_NAME_NORMALIZATION = prevFlag;
      }
    });

    it('supports Admin alias CRUD with required notes, cache invalidation, unmapped counts, audit logs & safe CSV export', async () => {
      const { cookies: adminCookies } = await createSignedInUser({
        role: 'admin',
        email: 'admin-aliases@example.com',
      });
      const { user: donor } = await createSignedInUser({
        role: 'donor',
        email: 'donor-unmapped@example.com',
      });

      const donation = await Donation.create({
        donorId: donor._id,
        donationCode: 'DON-2026-000303',
        status: 'under_verification',
        pickupAddress: { line1: 'Line', city: 'Pune', state: 'Maharashtra', pincode: '411001' },
        location: { type: 'Point', coordinates: [73.8567, 18.5204] },
        contactPhone: '9876543210',
      });
      await Medicine.create({
        donationId: donation._id,
        donorId: donor._id,
        name: 'CalpolPlus Custom Syrup',
        batchNumber: 'BATCH-CP1',
        expiryDate: new Date(Date.now() + 180 * 86400000),
        quantity: 2,
        unit: 'bottle',
        medicineType: 'syrup',
        packagingCondition: 'sealed',
        storageCondition: 'room_temperature',
        status: 'pending',
      });

      // Unmapped names list returns counts only (no donor email/phone/id)
      const unmappedRes = await request(app)
        .get('/api/admin/name-aliases/unmapped')
        .set('Cookie', adminCookies);
      expect(unmappedRes.status).toBe(200);
      expect(unmappedRes.body.data.unmapped.some((u) => u.nameKey === 'calpolplus custom')).toBe(true);
      expect(JSON.stringify(unmappedRes.body)).not.toContain('donor-unmapped@example.com');

      // Reject creation without a note
      const missingNoteRes = await request(app)
        .post('/api/admin/name-aliases')
        .set('Cookie', adminCookies)
        .send({
          aliasKey: '=cmdBrand',
          canonicalKey: 'cmdbrand',
          genericKey: 'paracetamol',
          displayName: 'Paracetamol Brand',
          note: '',
        });
      expect(missingNoteRes.status).toBe(400);

      // Create valid admin alias (including CSV-formula char test in displayName)
      const createRes = await request(app)
        .post('/api/admin/name-aliases')
        .set('Cookie', adminCookies)
        .send({
          aliasKey: 'febrexplus',
          canonicalKey: 'febrexplus',
          genericKey: 'paracetamol',
          displayName: '=Paracetamol Test',
          note: 'Curated by pharmacist team for fever syrup lookup',
        });
      expect(createRes.status).toBe(201);
      const createdId = createRes.body.data.alias._id;

      // Immediately visible in merged cached map
      const activeMap = await getMergedAliasMap();
      expect(activeMap.get('febrexplus')?.genericKey).toBe('paracetamol');

      // Toggle inactive reloads cache immediately
      const disableRes = await request(app)
        .patch(`/api/admin/name-aliases/${createdId}/status`)
        .set('Cookie', adminCookies)
        .send({ status: 'inactive', note: 'Temporarily disabled after review' });
      expect(disableRes.status).toBe(200);

      const reloadedMap = await getMergedAliasMap();
      expect(reloadedMap.has('febrexplus')).toBe(false);

      // Alias precedence: active admin override takes precedence over curated_file
      await NameAlias.create({
        aliasKey: 'dolo',
        canonicalKey: 'dolo',
        genericKey: 'acetaminophenoverride',
        displayName: 'Acetaminophen (Admin Override)',
        source: 'admin',
        status: 'active',
        note: 'Verify admin precedence over curated starter map',
      });
      invalidateAliasCache();
      const overrideMap = await getMergedAliasMap({ forceReload: true });
      expect(overrideMap.get('dolo')?.genericKey).toBe('acetaminophenoverride');
      expect(overrideMap.get('dolo')?.source).toBe('admin');

      // Disabling admin override suppresses curated entry cleanly
      await NameAlias.findOneAndUpdate({ aliasKey: 'dolo' }, { status: 'inactive' });
      invalidateAliasCache();
      const suppressedMap = await getMergedAliasMap({ forceReload: true });
      expect(suppressedMap.has('dolo')).toBe(false);
      await NameAlias.deleteOne({ aliasKey: 'dolo' });
      invalidateAliasCache();

      // Claim requirement linking helper uses canonical/curated genericKey
      const claimSuggestion = suggestMatchingRequirementForClaim({
        meds: [{ _id: 'm1', name: 'Dolo 650mg Tablet' }],
        openRequirements: [{ _id: 'r1', medicineName: 'Crocin 500mg', urgency: 'urgent' }],
        aliasMap: await getMergedAliasMap({ forceReload: true }),
      });
      expect(claimSuggestion?.requirementId).toBe('r1');
      expect(claimSuggestion?.reason).toMatch(/Same active ingredient:\s*Paracetamol/i);

      // CSV export sanitizes formula injection prefixes
      const csvRes = await request(app)
        .get('/api/admin/name-aliases/export.csv')
        .set('Cookie', adminCookies);
      expect(csvRes.status).toBe(200);
      expect(csvRes.text).toContain("'=Paracetamol Test");

      // Audit logs captured
      const auditRes = await request(app)
        .get('/api/admin/name-aliases/audit')
        .set('Cookie', adminCookies);
      expect(auditRes.status).toBe(200);
      expect(auditRes.body.data.logs.length).toBeGreaterThanOrEqual(2);

      // Direct DB check that audit entries exist
      const count = await AuditLog.countDocuments({ action: 'NAME_ALIAS_CREATED' });
      expect(count).toBeGreaterThanOrEqual(1);

      // Feature OFF -> 404 on admin name-aliases
      const prevFlag = env.FEATURE_NAME_NORMALIZATION;
      env.FEATURE_NAME_NORMALIZATION = false;
      try {
        const blocked = await request(app)
          .get('/api/admin/name-aliases')
          .set('Cookie', adminCookies);
        expect(blocked.status).toBe(404);
      } finally {
        env.FEATURE_NAME_NORMALIZATION = prevFlag;
      }
    });
  });
});

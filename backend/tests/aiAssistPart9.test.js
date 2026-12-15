import request from 'supertest';
import { startTestDb, clearTestDb, stopTestDb } from './helpers/mongoTestDb.js';
import env from '../src/config/env.js';
import {
  ROLES,
  ORG_STATUS,
  MEDICINE_STATUS,
  DONATION_STATUS,
  THERAPEUTIC_CATEGORIES,
  CATEGORY_SOURCES,
} from '../src/config/constants.js';
import {
  normalizeTherapeuticCategory,
  suggestCategoryFromMap,
} from '../src/utils/therapeuticCategories.js';
import {
  getStaticTherapeuticClassData,
  getGenericCategoryMap,
  suggestCategoryForItem,
} from '../src/services/therapeuticCategory.service.js';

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

describe('AI Assist Pack Part 9: Auto-Categorization (Therapeutic Class Suggestion)', () => {
  let app;
  let User;
  let Organization;
  let Donation;
  let Medicine;

  beforeAll(async () => {
    await startTestDb();
    process.env.JWT_SECRET =
      process.env.JWT_SECRET || 'test_jwt_secret_for_ai_assist_part9_445566';

    ({ default: app } = await import('../src/app.js'));
    ({ default: User } = await import('../src/models/User.js'));
    ({ default: Organization } = await import('../src/models/Organization.js'));
    ({ default: Donation } = await import('../src/models/Donation.js'));
    ({ default: Medicine } = await import('../src/models/Medicine.js'));
  });

  afterAll(async () => {
    await stopTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();
    const { clearAnalyticsCache } = await import('../src/services/analytics.service.js');
    clearAnalyticsCache();
  });

  async function createSignedInUser({
    role = ROLES.DONOR,
    email,
    approvalStatus = 'not_required',
    organizationId = null,
    firstName = 'Test',
  }) {
    const jwt = (await import('jsonwebtoken')).default;
    const bcrypt = (await import('bcryptjs')).default;
    const passwordHash = await bcrypt.hash('Password@123', 4);
    const user = await User.create({
      name: `${firstName} ${role}`,
      firstName,
      email,
      passwordHash,
      role,
      approvalStatus,
      organizationId,
      accountStatus: 'active',
      isEmailVerified: true,
      phone: '9876543210',
      city: 'Mumbai',
      state: 'Maharashtra',
    });

    const token = jwt.sign(
      { id: user._id.toString(), role: user.role, tv: user.tokenVersion || 0 },
      process.env.JWT_SECRET,
      { expiresIn: '1h' }
    );
    return { user, token };
  }

  it('static data & pure lookup resolve known generics/brands without indications/doses and return null for unknown/fuzzy', async () => {
    const data = getStaticTherapeuticClassData();
    expect(data.categories).toContain(THERAPEUTIC_CATEGORIES.ANALGESIC_ANTIPYRETIC);
    expect(data.categories).toContain(THERAPEUTIC_CATEGORIES.ANTIBIOTIC);
    expect(data.categories).toContain(THERAPEUTIC_CATEGORIES.ANTACID_GASTRO);
    expect(data.categories).toContain(THERAPEUTIC_CATEGORIES.ANTIHISTAMINE_ALLERGY);
    expect(data.categories).toContain(THERAPEUTIC_CATEGORIES.ANTIDIABETIC);
    expect(data.categories).toContain(THERAPEUTIC_CATEGORIES.ANTIHYPERTENSIVE);
    expect(data.categories).toContain(THERAPEUTIC_CATEGORIES.VITAMIN_SUPPLEMENT);
    expect(data.categories).toContain(THERAPEUTIC_CATEGORIES.OTHER);

    const gMap = getGenericCategoryMap();
    expect(gMap.get('paracetamol')).toBe('analgesic_antipyretic');
    expect(gMap.get('azithromycin')).toBe('antibiotic');
    expect(gMap.get('pantoprazole')).toBe('antacid_gastro');
    expect(gMap.get('cetirizine')).toBe('antihistamine_allergy');
    expect(gMap.get('metformin')).toBe('antidiabetic');
    expect(gMap.get('amlodipine')).toBe('antihypertensive');
    expect(gMap.get('cholecalciferol')).toBe('vitamin_supplement');

    // Brand resolution via brandGenericMap -> category
    const doloHit = await suggestCategoryForItem({ name: 'Dolo 650 Tablet' });
    expect(doloHit).toEqual({
      category: 'analgesic_antipyretic',
      sourceGenericKey: 'paracetamol',
      matchedBy: 'brand_map',
    });

    const omezHit = await suggestCategoryForItem({ name: 'Omez 20mg' });
    expect(omezHit.category).toBe('antacid_gastro');

    const telmaHit = await suggestCategoryForItem({ name: 'Telma 40' });
    expect(telmaHit.category).toBe('antihypertensive');

    // Unknown or near-typo never guesses "other" or fuzzy-guesses clinical class
    expect(await suggestCategoryForItem({ name: 'UnknownCompoundXYZ' })).toBeNull();
    expect(await suggestCategoryForItem({ name: 'Paracetamoll' })).toBeNull();
    expect(suggestCategoryFromMap({ name: 'Anything' }, { genericCategoryMap: gMap })).toBeNull();
    expect(normalizeTherapeuticCategory('invalid_class')).toBeNull();
    expect(normalizeTherapeuticCategory(' Antibiotic ')).toBe('antibiotic');
  });

  it('exposes /api/medicines/category-suggest & /suggest hints with RBAC and FEATURE_CATEGORIES=false 404 gating', async () => {
    const donor = await createSignedInUser({ role: ROLES.DONOR, email: 'donor-cat@test.org' });
    const ngo = await createSignedInUser({ role: ROLES.NGO, email: 'ngo-cat@test.org' });

    const hitRes = await request(app)
      .get('/api/medicines/category-suggest')
      .query({ name: 'Glycomet 500mg' })
      .set('Authorization', `Bearer ${donor.token}`);
    expect(hitRes.status).toBe(200);
    expect(hitRes.body.data.suggestion).toEqual({
      category: 'antidiabetic',
      sourceGenericKey: 'metformin',
      matchedBy: 'brand_map',
    });

    const missRes = await request(app)
      .get('/api/medicines/category-suggest')
      .query({ name: 'MysteryHerbalFormula' })
      .set('Authorization', `Bearer ${donor.token}`);
    expect(missRes.status).toBe(200);
    expect(missRes.body.data.suggestion).toBeNull();

    const suggestRes = await request(app)
      .get('/api/medicines/suggest')
      .query({ q: 'Dolo' })
      .set('Authorization', `Bearer ${donor.token}`);
    expect(suggestRes.status).toBe(200);
    expect(suggestRes.body.data.suggestedCategory?.category).toBe('analgesic_antipyretic');

    const ngoForbidden = await request(app)
      .get('/api/medicines/category-suggest')
      .query({ name: 'Dolo' })
      .set('Authorization', `Bearer ${ngo.token}`);
    expect(ngoForbidden.status).toBe(403);

    const prevFlag = env.FEATURE_CATEGORIES;
    env.FEATURE_CATEGORIES = false;
    try {
      const gatedRes = await request(app)
        .get('/api/medicines/category-suggest')
        .query({ name: 'Dolo' })
        .set('Authorization', `Bearer ${donor.token}`);
      expect(gatedRes.status).toBe(404);

      const suggestOff = await request(app)
        .get('/api/medicines/suggest')
        .query({ q: 'Dolo' })
        .set('Authorization', `Bearer ${donor.token}`);
      expect(suggestOff.status).toBe(200);
      expect(suggestOff.body.data.suggestedCategory).toBeUndefined();
    } finally {
      env.FEATURE_CATEGORIES = prevFlag;
    }
  });

  it('persists optional category + source without ever altering auto-screening decisions', async () => {
    const donor = await createSignedInUser({ role: ROLES.DONOR, email: 'donor-scr@test.org' });
    const futureExpiry = new Date(Date.now() + 240 * 86400000).toISOString().slice(0, 7);
    const shortExpiry = new Date(Date.now() + 15 * 86400000).toISOString().slice(0, 7);

    const draftRes = await request(app)
      .post('/api/donations')
      .set('Authorization', `Bearer ${donor.token}`)
      .send({
        items: [
          {
            name: 'Dolo 650',
            genericName: 'Paracetamol',
            batchNumber: 'CAT001',
            expiryDate: futureExpiry,
            quantity: 2,
            unit: 'strip',
            medicineType: 'tablet',
            packagingCondition: 'sealed',
            storageCondition: 'room_temperature',
            category: THERAPEUTIC_CATEGORIES.ANALGESIC_ANTIPYRETIC,
            categorySource: CATEGORY_SOURCES.SUGGESTED,
          },
          {
            name: 'Azithral 500',
            genericName: 'Azithromycin',
            batchNumber: 'CAT002',
            expiryDate: shortExpiry,
            quantity: 1,
            unit: 'strip',
            medicineType: 'tablet',
            packagingCondition: 'sealed',
            storageCondition: 'room_temperature',
            category: THERAPEUTIC_CATEGORIES.ANTIBIOTIC,
            categorySource: CATEGORY_SOURCES.MANUAL,
          },
        ],
        pickupAddress: {
          line1: '12 MG Road',
          city: 'Mumbai',
          state: 'Maharashtra',
          pincode: '400001',
        },
        location: { lat: 19.076, lng: 72.8777 },
        contactPhone: '9876543210',
      });

    expect(draftRes.status).toBe(201);
    const items = draftRes.body.data.items;
    expect(items[0].category).toBe('analgesic_antipyretic');
    expect(items[0].categorySource).toBe('suggested');
    expect(items[1].category).toBe('antibiotic');
    expect(items[1].categorySource).toBe('manual');

    // Attach required photo metadata before submit so screening evaluates expiry/rules honestly
    await Medicine.updateMany(
      { _id: { $in: items.map((i) => i._id) } },
      {
        $set: {
          photos: [
            {
              originalName: 'strip.jpg',
              storedName: 'stored_strip.jpg',
              mimeType: 'image/jpeg',
              size: 20480,
            },
          ],
        },
      }
    );

    // Submit donation: short-expiry item MUST still fail screening regardless of valid category
    const submitRes = await request(app)
      .post(`/api/donations/${draftRes.body.data._id}/submit`)
      .set('Authorization', `Bearer ${donor.token}`)
      .send({
        declarations: {
          sealedAndUnused: true,
          storedProperly: true,
          notControlled: true,
          genuineInfo: true,
        },
      });

    expect(submitRes.status).toBe(200);
    const med0 = await Medicine.findById(items[0]._id);
    const med1 = await Medicine.findById(items[1]._id);
    expect(med0.screening.status).toBe('passed');
    expect(med1.screening.status).toBe('rejected');
    expect(med1.category).toBe('antibiotic');
  });

  it('filters GET /api/ngo/available by category, exposes pharmacist item category, and enforces FEATURE_CATEGORIES flag', async () => {
    const donor = await createSignedInUser({ role: ROLES.DONOR, email: 'donor-f@test.org' });
    const pharmacist = await createSignedInUser({
      role: ROLES.PHARMACIST,
      email: 'pharma-f@test.org',
      approvalStatus: 'approved',
    });
    const { Types } = await import('mongoose');
    const org = await Organization.create({
      ownerId: new Types.ObjectId(),
      contactPerson: 'Clinic Head',
      name: 'Category Filter Clinic',
      type: 'ngo',
      registrationNumber: 'NGO-CAT-01',
      address: 'Bandra',
      city: 'Mumbai',
      state: 'Maharashtra',
      pincode: '400050',
      email: 'clinic@test.org',
      phone: '9876543211',
      location: { type: 'Point', coordinates: [72.8777, 19.076] },
      verificationStatus: ORG_STATUS.VERIFIED,
    });
    const ngo = await createSignedInUser({
      role: ROLES.NGO,
      email: 'ngo-f@test.org',
      approvalStatus: 'approved',
      organizationId: org._id,
    });

    const don = await Donation.create({
      donationCode: 'DON-2026-CAT01',
      donorId: donor.user._id,
      status: DONATION_STATUS.APPROVED,
      pickupAddress: { line1: 'Bandra', city: 'Mumbai', state: 'Maharashtra', pincode: '400050' },
      location: { type: 'Point', coordinates: [72.8777, 19.076] },
      contactPhone: '9876543210',
    });

    const m1 = await Medicine.create({
      donationId: don._id,
      donorId: donor.user._id,
      name: 'Dolo 650',
      genericName: 'Paracetamol',
      batchNumber: 'B1',
      expiryDate: new Date(Date.now() + 200 * 86400000),
      quantity: 3,
      unit: 'strip',
      medicineType: 'tablet',
      category: 'analgesic_antipyretic',
      categorySource: 'suggested',
      status: MEDICINE_STATUS.APPROVED,
    });
    const m2 = await Medicine.create({
      donationId: don._id,
      donorId: donor.user._id,
      name: 'Azithral 500',
      genericName: 'Azithromycin',
      batchNumber: 'B2',
      expiryDate: new Date(Date.now() + 200 * 86400000),
      quantity: 2,
      unit: 'strip',
      medicineType: 'tablet',
      category: 'antibiotic',
      categorySource: 'manual',
      status: MEDICINE_STATUS.APPROVED,
    });
    don.items = [m1._id, m2._id];
    await don.save();

    // Pharmacist verification detail includes category & categorySource
    const pharmRes = await request(app)
      .get(`/api/verification/donations/${don._id}`)
      .set('Authorization', `Bearer ${pharmacist.token}`);
    expect(pharmRes.status).toBe(200);
    expect(pharmRes.body.data.items[0].category).toBe('analgesic_antipyretic');
    expect(pharmRes.body.data.items[1].categorySource).toBe('manual');

    // NGO filter by antibiotic returns ONLY m2
    const ngoFiltered = await request(app)
      .get('/api/ngo/available')
      .query({ radiusKm: 20, category: 'antibiotic' })
      .set('Authorization', `Bearer ${ngo.token}`);
    expect(ngoFiltered.status).toBe(200);
    expect(ngoFiltered.body.data.donations).toHaveLength(1);
    expect(ngoFiltered.body.data.donations[0].items).toHaveLength(1);
    expect(ngoFiltered.body.data.donations[0].items[0].name).toBe('Azithral 500');
    expect(ngoFiltered.body.data.donations[0].items[0].category).toBe('antibiotic');

    // NGO filter with vitamin_supplement matches none
    const ngoEmpty = await request(app)
      .get('/api/ngo/available')
      .query({ radiusKm: 20, category: 'vitamin_supplement' })
      .set('Authorization', `Bearer ${ngo.token}`);
    expect(ngoEmpty.status).toBe(200);
    expect(ngoEmpty.body.data.donations).toHaveLength(0);

    // Flag off disables category filter and omits category metadata
    const prevFlag = env.FEATURE_CATEGORIES;
    env.FEATURE_CATEGORIES = false;
    try {
      const ngoOff = await request(app)
        .get('/api/ngo/available')
        .query({ radiusKm: 20, category: 'antibiotic' })
        .set('Authorization', `Bearer ${ngo.token}`);
      expect(ngoOff.status).toBe(200);
      expect(ngoOff.body.data.donations[0].items).toHaveLength(2);
      expect(ngoOff.body.data.donations[0].items[0].category).toBeUndefined();
    } finally {
      env.FEATURE_CATEGORIES = prevFlag;
    }
  });

  it('aggregates admin /api/admin/analytics/categories with < 3 small-cell suppression, zero PII, and RBAC/flag checks', async () => {
    const donor = await createSignedInUser({ role: ROLES.DONOR, email: 'donor-an@test.org' });
    const admin = await createSignedInUser({ role: ROLES.ADMIN, email: 'admin-an@test.org' });
    const don = await Donation.create({
      donationCode: 'DON-2026-CATAN',
      donorId: donor.user._id,
      status: DONATION_STATUS.APPROVED,
      pickupAddress: { line1: 'Road', city: 'Pune', state: 'Maharashtra', pincode: '411001' },
      location: { type: 'Point', coordinates: [73.8567, 18.5204] },
      contactPhone: '9876543210',
    });

    const exp = new Date(Date.now() + 200 * 86400000);
    const docs = [
      // 3 analgesics -> visible (>= 3)
      { name: 'Paracetamol A', batchNumber: 'A1', category: 'analgesic_antipyretic', quantity: 2 },
      { name: 'Paracetamol B', batchNumber: 'A2', category: 'analgesic_antipyretic', quantity: 4 },
      { name: 'Ibuprofen C', batchNumber: 'A3', category: 'analgesic_antipyretic', quantity: 1 },
      // 2 antibiotics -> suppressed (< 3)
      { name: 'Azithral D', batchNumber: 'B1', category: 'antibiotic', quantity: 5 },
      { name: 'Cefixime E', batchNumber: 'B2', category: 'antibiotic', quantity: 3 },
      // 1 antidiabetic -> suppressed (< 3)
      { name: 'Metformin F', batchNumber: 'C1', category: 'antidiabetic', quantity: 2 },
      // 1 uncategorized -> suppressed (< 3)
      { name: 'SecretDonorName', batchNumber: 'U1', category: null, quantity: 1 },
    ];

    for (const d of docs) {
      await Medicine.create({
        donationId: don._id,
        donorId: donor.user._id,
        name: d.name,
        batchNumber: d.batchNumber,
        expiryDate: exp,
        quantity: d.quantity,
        unit: 'strip',
        medicineType: 'tablet',
        category: d.category,
        status: MEDICINE_STATUS.APPROVED,
      });
    }

    // Non-admin blocked
    const donorDenied = await request(app)
      .get('/api/admin/analytics/categories')
      .set('Authorization', `Bearer ${donor.token}`);
    expect(donorDenied.status).toBe(403);

    const res = await request(app)
      .get('/api/admin/analytics/categories')
      .set('Authorization', `Bearer ${admin.token}`);
    expect(res.status).toBe(200);
    const data = res.body.data;
    expect(data.minCellThreshold).toBe(3);
    expect(data.categories).toEqual([
      { category: 'analgesic_antipyretic', count: 3, totalQuantity: 7 },
    ]);
    expect(data.suppressedCategoriesCount).toBe(2);
    expect(data.suppressedItemsCount).toBe(3);
    expect(data.uncategorizedCount).toBeNull();
    expect(data.uncategorizedSuppressed).toBe(true);
    expect(data.totalCategorized).toBe(6);

    // Zero PII or small-cell medicine names in response
    const { keys, strings } = collectKeysAndStrings(res.body);
    const joined = `${keys.join(' ')} ${strings.join(' ')}`;
    expect(joined).not.toContain('SecretDonorName');
    expect(joined).not.toContain('antibiotic');
    expect(joined).not.toContain('antidiabetic');
    expect(joined).not.toContain('donor-an@test.org');

    const prevFlag = env.FEATURE_CATEGORIES;
    env.FEATURE_CATEGORIES = false;
    try {
      const offRes = await request(app)
        .get('/api/admin/analytics/categories')
        .set('Authorization', `Bearer ${admin.token}`);
      expect(offRes.status).toBe(404);
    } finally {
      env.FEATURE_CATEGORIES = prevFlag;
    }
  });
});

import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import request from 'supertest';
import { startTestDb, clearTestDb, stopTestDb } from './helpers/mongoTestDb.js';
import env from '../src/config/env.js';
import { QUALITY_ISSUE_CODES } from '../src/utils/imageQualityCore.js';
import { analyzeImageBufferQuality } from '../src/services/imageQuality.service.js';

async function buildCrispTextPng(width = 800, height = 600, { bg = 240, fg = 20 } = {}) {
  const rects = [];
  for (let row = 0; row < 6; row++) {
    const y = 70 + row * 78;
    for (let col = 0; col < 10; col++) {
      const x = 60 + col * 68;
      const w = col % 2 === 0 ? 44 : 28;
      const h = col % 3 === 0 ? 18 : 12;
      rects.push(
        `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="rgb(${fg},${fg},${fg})" />`
      );
    }
  }
  const svg = `<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">
    <rect width="100%" height="100%" fill="rgb(${bg},${bg},${bg})" />
    ${rects.join('\n')}
  </svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}

async function buildSolidPng(width = 800, height = 600, level = 184) {
  return sharp({
    create: {
      width,
      height,
      channels: 3,
      background: { r: level, g: level, b: level },
    },
  })
    .png()
    .toBuffer();
}

async function buildFlashGlarePng(width = 800, height = 600) {
  // Crisp text strips in lower half + bright white flash glare patch covering ~35%
  const rects = [];
  for (let row = 3; row < 6; row++) {
    const y = 70 + row * 78;
    for (let col = 0; col < 10; col++) {
      const x = 60 + col * 68;
      rects.push(`<rect x="${x}" y="${y}" width="40" height="16" fill="rgb(25,25,25)" />`);
    }
  }
  const svg = `<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">
    <rect width="100%" height="100%" fill="rgb(225,225,225)" />
    ${rects.join('\n')}
    <rect x="0" y="0" width="${width}" height="240" fill="rgb(254,254,254)" />
  </svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}

describe('AI Assist Pack Part 3: Image Quality Check', () => {
  let app;
  let User;
  let Donation;
  let Medicine;
  const createdDonationIds = [];

  beforeAll(async () => {
    await startTestDb();
    process.env.JWT_SECRET =
      process.env.JWT_SECRET || 'test_jwt_secret_for_ai_assist_part3_112233';

    ({ default: app } = await import('../src/app.js'));
    ({ default: User } = await import('../src/models/User.js'));
    ({ default: Donation } = await import('../src/models/Donation.js'));
    ({ default: Medicine } = await import('../src/models/Medicine.js'));
  });

  afterEach(async () => {
    while (createdDonationIds.length > 0) {
      const id = createdDonationIds.pop();
      const dir = path.resolve('uploads', 'medicine-photos', String(id));
      await fs.promises.rm(dir, { recursive: true, force: true }).catch(() => {});
    }
  });

  afterAll(async () => {
    await stopTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();
  });

  async function createSignedInUser({ role = 'donor', email, approvalStatus = 'not_required' }) {
    const jwt = (await import('jsonwebtoken')).default;
    const bcrypt = (await import('bcryptjs')).default;
    const passwordHash = await bcrypt.hash('Password123!', 4);
    const user = await User.create({
      name: `Test ${role}`,
      firstName: role === 'pharmacist' ? 'Riya' : 'Asha',
      email,
      passwordHash,
      role,
      accountStatus: 'active',
      approvalStatus,
      city: 'Pune',
      phone: '9876543210',
    });
    const token = jwt.sign(
      { id: user._id.toString(), role: user.role, tv: user.tokenVersion || 0 },
      process.env.JWT_SECRET,
      { expiresIn: '1h' }
    );
    return { user, cookies: [`mb_token=${token}`] };
  }

  it('keeps backend/src/utils/imageQualityCore.js and frontend/src/utils/imageQualityCore.js in sync', () => {
    const backendPath = path.resolve('src', 'utils', 'imageQualityCore.js');
    const frontendPath = path.resolve('..', 'frontend', 'src', 'utils', 'imageQualityCore.js');
    const backendSrc = fs.readFileSync(backendPath, 'utf8').replace(/\r\n/g, '\n');
    const frontendSrc = fs
      .readFileSync(frontendPath, 'utf8')
      .replace(/\r\n/g, '\n')
      .replace(/^\/\/ AUTO-GENERATED MIRROR[^\n]*\n/, '');
    expect(frontendSrc).toBe(backendSrc);
  });

  it('correctly classifies sharp, gaussian-blurred, dark, overexposed, glare, low-contrast, tiny, and blank synthetic sharp images', async () => {
    const sharpTextPng = await buildCrispTextPng(800, 600);
    const blurred25Png = await sharp(sharpTextPng).blur(2.5).png().toBuffer();
    const blurred50Png = await sharp(sharpTextPng).blur(5.0).png().toBuffer();
    const darkPng = await buildCrispTextPng(800, 600, { bg: 28, fg: 12 });
    const brightPng = await buildSolidPng(800, 600, 253);
    const glarePng = await buildFlashGlarePng(800, 600);
    const lowContrastPng = await buildCrispTextPng(800, 600, { bg: 132, fg: 125 });
    const tinyPng = await buildCrispTextPng(240, 180);
    const blankPng = await buildSolidPng(800, 600, 184);

    const sharpRes = await analyzeImageBufferQuality(sharpTextPng);
    const blur25Res = await analyzeImageBufferQuality(blurred25Png);
    const blur50Res = await analyzeImageBufferQuality(blurred50Png);
    const darkRes = await analyzeImageBufferQuality(darkPng);
    const brightRes = await analyzeImageBufferQuality(brightPng);
    const glareRes = await analyzeImageBufferQuality(glarePng);
    const lowContrastRes = await analyzeImageBufferQuality(lowContrastPng);
    const tinyRes = await analyzeImageBufferQuality(tinyPng);
    const blankRes = await analyzeImageBufferQuality(blankPng);

    expect(sharpRes.ok).toBe(true);
    expect(sharpRes.qualityFlags).toEqual([]);
    expect(sharpRes.metrics.laplacianVariance).toBeGreaterThan(200);

    expect(blur25Res.ok).toBe(false);
    expect(blur25Res.qualityFlags).toContain(QUALITY_ISSUE_CODES.BLURRY);
    expect(blur25Res.metrics.laplacianVariance).toBeLessThan(75);

    expect(blur50Res.ok).toBe(false);
    expect(blur50Res.qualityFlags).toContain(QUALITY_ISSUE_CODES.BLURRY);
    expect(blur50Res.metrics.laplacianVariance).toBeLessThan(blur25Res.metrics.laplacianVariance);

    expect(darkRes.ok).toBe(false);
    expect(darkRes.qualityFlags).toContain(QUALITY_ISSUE_CODES.TOO_DARK);

    expect(brightRes.ok).toBe(false);
    expect(brightRes.qualityFlags).toContain(QUALITY_ISSUE_CODES.TOO_BRIGHT);

    expect(glareRes.ok).toBe(false);
    expect(glareRes.qualityFlags).toContain(QUALITY_ISSUE_CODES.GLARE);

    expect(lowContrastRes.ok).toBe(false);
    expect(lowContrastRes.qualityFlags).toContain(QUALITY_ISSUE_CODES.LOW_CONTRAST);

    expect(tinyRes.ok).toBe(false);
    expect(tinyRes.qualityFlags).toContain(QUALITY_ISSUE_CODES.LOW_RESOLUTION);

    expect(blankRes.ok).toBe(false);
    expect(blankRes.qualityFlags).toContain(QUALITY_ISSUE_CODES.NO_TEXT_DETECTED);
  });

  it('never blocks blurry photo uploads, stores qualityFlags on the photo, and exposes them to pharmacist review', async () => {
    const { user: donor, cookies: donorCookies } = await createSignedInUser({
      role: 'donor',
      email: 'donor-iq@example.com',
    });
    const { cookies: pharmCookies } = await createSignedInUser({
      role: 'pharmacist',
      email: 'pharm-iq@example.com',
      approvalStatus: 'approved',
    });

    const donation = await Donation.create({
      donorId: donor._id,
      donationCode: 'DON-2026-000801',
      status: 'draft',
      pickupAddress: { line1: 'Line 1', city: 'Pune', state: 'Maharashtra', pincode: '411001' },
      location: { type: 'Point', coordinates: [73.8567, 18.5204] },
      contactPhone: '9876543210',
    });
    createdDonationIds.push(donation._id);

    const med = await Medicine.create({
      donationId: donation._id,
      donorId: donor._id,
      name: 'Paracetamol 500mg',
      batchNumber: 'IQ2026',
      expiryDate: new Date('2027-10-31T00:00:00Z'),
      quantity: 2,
      unit: 'strip',
      medicineType: 'tablet',
      packagingCondition: 'sealed',
      storageCondition: 'room_temperature',
      status: 'pending',
    });

    const sharpPng = await buildCrispTextPng(800, 600);
    const blurryPng = await sharp(sharpPng).blur(3.2).png().toBuffer();

    const uploadRes = await request(app)
      .post(`/api/donations/${donation._id}/items/${med._id}/photos`)
      .set('Cookie', donorCookies)
      .attach('photo', blurryPng, 'blurry-strip.png');

    expect(uploadRes.status).toBe(201);
    expect(uploadRes.body.data.qualityFlags).toContain(QUALITY_ISSUE_CODES.BLURRY);

    const persistedMed = await Medicine.findById(med._id);
    expect(persistedMed.photos).toHaveLength(1);
    expect(persistedMed.photos[0].qualityFlags).toContain(QUALITY_ISSUE_CODES.BLURRY);

    await Donation.updateOne(
      { _id: donation._id },
      { $push: { items: med._id }, $set: { status: 'under_verification' } }
    );

    const pharmRes = await request(app)
      .get(`/api/verification/donations/${donation._id}`)
      .set('Cookie', pharmCookies);

    expect(pharmRes.status).toBe(200);
    expect(pharmRes.body.data.items[0].photos[0].qualityFlags).toContain(
      QUALITY_ISSUE_CODES.BLURRY
    );
  });

  it('skips server quality flagging cleanly when FEATURE_IMAGE_QUALITY is false', async () => {
    const prevFlag = env.FEATURE_IMAGE_QUALITY;
    env.FEATURE_IMAGE_QUALITY = false;

    try {
      const { user: donor, cookies: donorCookies } = await createSignedInUser({
        role: 'donor',
        email: 'donor-iq-off@example.com',
      });

      const donation = await Donation.create({
        donorId: donor._id,
        donationCode: 'DON-2026-000802',
        status: 'draft',
        pickupAddress: { line1: 'Line 1', city: 'Pune', state: 'Maharashtra', pincode: '411001' },
        location: { type: 'Point', coordinates: [73.8567, 18.5204] },
        contactPhone: '9876543210',
      });
      createdDonationIds.push(donation._id);

      const med = await Medicine.create({
        donationId: donation._id,
        donorId: donor._id,
        name: 'Amoxicillin 500mg',
        batchNumber: 'IQOFF01',
        expiryDate: new Date('2027-10-31T00:00:00Z'),
        quantity: 2,
        unit: 'strip',
        medicineType: 'capsule',
        packagingCondition: 'sealed',
        storageCondition: 'room_temperature',
        status: 'pending',
      });

      const sharpPng = await buildCrispTextPng(800, 600);
      const blurryPng = await sharp(sharpPng).blur(3.2).png().toBuffer();

      const direct = await analyzeImageBufferQuality(blurryPng);
      expect(direct.qualityFlags).toEqual([]);

      const uploadRes = await request(app)
        .post(`/api/donations/${donation._id}/items/${med._id}/photos`)
        .set('Cookie', donorCookies)
        .attach('photo', blurryPng, 'blurry-off.png');

      expect(uploadRes.status).toBe(201);
      expect(uploadRes.body.data.qualityFlags).toEqual([]);
    } finally {
      env.FEATURE_IMAGE_QUALITY = prevFlag;
    }
  });
});

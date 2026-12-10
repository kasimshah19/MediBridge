import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import sharp from 'sharp';
import request from 'supertest';
import { jest } from '@jest/globals';
import { MongoMemoryServer } from 'mongodb-memory-server';

let mongod;
let app;
let env;
let User;
let Donation;
let Medicine;
let OcrUsage;

const makeToken = (user) =>
  jwt.sign({ id: user._id.toString(), role: user.role }, process.env.JWT_SECRET);

const makeExifJpegBuffer = async () =>
  sharp({
    create: {
      width: 2400,
      height: 1200,
      channels: 3,
      background: { r: 245, g: 245, b: 245 },
    },
  })
    .withMetadata({
      exif: {
        IFD0: {
          Make: 'TestPhone',
          Model: 'CameraGPS',
          ImageDescription: 'GPS 19.0760N 72.8777E',
        },
      },
    })
    .jpeg({ quality: 85 })
    .toBuffer();

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  process.env.MONGODB_URI = mongod.getUri();
  process.env.NODE_ENV = 'test';
  process.env.JWT_SECRET = 'test_jwt_secret_for_ocr_integration_suite_32chars';

  const envMod = await import('../../src/config/env.js');
  env = envMod.default;
  const appMod = await import('../../src/app.js');
  app = appMod.default;

  User = (await import('../../src/models/User.js')).default;
  Donation = (await import('../../src/models/Donation.js')).default;
  Medicine = (await import('../../src/models/Medicine.js')).default;
  OcrUsage = (await import('../../src/models/OcrUsage.js')).default;

  await mongoose.connect(mongod.getUri());
});

afterAll(async () => {
  await mongoose.disconnect();
  if (mongod) await mongod.stop();
});

beforeEach(async () => {
  jest.restoreAllMocks();
  await Promise.all([
    User.deleteMany({}),
    Donation.deleteMany({}),
    Medicine.deleteMany({}),
    OcrUsage.deleteMany({}),
  ]);
  env.OCR_GEMINI_ENABLED = false;
  env.GEMINI_API_KEY = '';
  env.GEMINI_MODEL = 'gemini-2.5-flash';
  env.OCR_GEMINI_DAILY_LIMIT_PER_USER = 10;
  env.OCR_GEMINI_DAILY_LIMIT_GLOBAL = 200;
});

async function seedUsers() {
  const hash = await bcrypt.hash('Password123!', 10);
  const [donor1, donor2, pharmacist, ngo] = await User.create([
    {
      name: 'Donor One',
      email: 'ocr.donor1@example.com',
      phone: '9876543210',
      passwordHash: hash,
      role: 'donor',
      accountStatus: 'active',
    },
    {
      name: 'Donor Two',
      email: 'ocr.donor2@example.com',
      phone: '9876543211',
      passwordHash: hash,
      role: 'donor',
      accountStatus: 'active',
    },
    {
      name: 'Pharmacist User',
      email: 'ocr.pharm@example.com',
      phone: '9876543212',
      passwordHash: hash,
      role: 'pharmacist',
      accountStatus: 'active',
    },
    {
      name: 'NGO User',
      email: 'ocr.ngo@example.com',
      phone: '9876543213',
      passwordHash: hash,
      role: 'ngo',
      accountStatus: 'active',
    },
  ]);

  return {
    donor1Token: makeToken(donor1),
    donor2Token: makeToken(donor2),
    pharmToken: makeToken(pharmacist),
    ngoToken: makeToken(ngo),
    donor1,
    donor2,
  };
}

describe('AI Vision Screening: /api/ocr/gemini, /api/public/config & fieldSources', () => {
  test('GET /api/public/config exposes ocr.geminiAvailable=false by default and true when configured', async () => {
    const resOff = await request(app).get('/api/public/config').expect(200);
    expect(resOff.body.data.ocr).toEqual({
      geminiAvailable: false,
      dailyLimitPerUser: 10,
    });

    env.OCR_GEMINI_ENABLED = true;
    env.GEMINI_API_KEY = 'fake-test-api-key-12345';
    env.GEMINI_MODEL = 'gemini-2.5-flash';

    const resOn = await request(app).get('/api/public/config').expect(200);
    expect(resOn.body.data.ocr).toEqual({
      geminiAvailable: true,
      dailyLimitPerUser: 10,
    });
  });

  test('Returns 403 when OCR_GEMINI_ENABLED=false even for an authenticated donor', async () => {
    const { donor1Token } = await seedUsers();
    const imgBuf = await makeExifJpegBuffer();

    const res = await request(app)
      .post('/api/ocr/gemini')
      .set('Authorization', `Bearer ${donor1Token}`)
      .field('consent', 'true')
      .attach('image', imgBuf, 'strip.jpg')
      .expect(403);

    expect(res.body.message).toMatch(/disabled|on-device/i);
  });

  test('Enforces 401 unauthenticated, 403 non-donor, 422 missing consent, and 400 non-image content', async () => {
    const { donor1Token, pharmToken, ngoToken } = await seedUsers();
    const imgBuf = await makeExifJpegBuffer();
    const fetchSpy = jest.spyOn(globalThis, 'fetch');

    env.OCR_GEMINI_ENABLED = true;
    env.GEMINI_API_KEY = 'fake-test-api-key-should-never-leak';
    env.GEMINI_MODEL = 'gemini-2.5-flash';

    await request(app).post('/api/ocr/gemini').expect(401);

    await request(app)
      .post('/api/ocr/gemini')
      .set('Authorization', `Bearer ${pharmToken}`)
      .field('consent', 'true')
      .attach('image', imgBuf, 'strip.jpg')
      .expect(403);

    await request(app)
      .post('/api/ocr/gemini')
      .set('Authorization', `Bearer ${ngoToken}`)
      .field('consent', 'true')
      .attach('image', imgBuf, 'strip.jpg')
      .expect(403);

    // Missing consent -> 422 and never reaches Gemini
    await request(app)
      .post('/api/ocr/gemini')
      .set('Authorization', `Bearer ${donor1Token}`)
      .attach('image', imgBuf, 'strip.jpg')
      .expect(422);

    // Non-image content disguised as .jpg -> 400 magic byte check
    await request(app)
      .post('/api/ocr/gemini')
      .set('Authorization', `Bearer ${donor1Token}`)
      .field('consent', 'true')
      .attach('image', Buffer.from('NOT_A_REAL_JPEG_FILE'), 'fake.jpg')
      .expect(400);

    expect(fetchSpy).not.toHaveBeenCalled();
  });

  test('Strips EXIF/GPS, resizes <=1600px, validates & sanitizes Gemini response, never leaks key', async () => {
    const { donor1Token } = await seedUsers();
    const exifJpeg = await makeExifJpegBuffer();

    const originalMeta = await sharp(exifJpeg).metadata();
    expect(originalMeta.exif).toBeDefined();
    expect(originalMeta.width).toBe(2400);

    env.OCR_GEMINI_ENABLED = true;
    env.GEMINI_API_KEY = 'super-secret-gemini-key-xyz';
    env.GEMINI_MODEL = 'gemini-2.5-flash';

    let capturedForwardMeta = null;
    let capturedHeaders = null;
    let capturedUrl = '';

    jest.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
      capturedUrl = String(url);
      capturedHeaders = init.headers;
      const body = JSON.parse(init.body);
      const b64 = body.contents[0].parts[1].inline_data.data;
      capturedForwardMeta = await sharp(Buffer.from(b64, 'base64')).metadata();

      return {
        ok: true,
        status: 200,
        json: async () => ({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      expiryDate: '2028-09',
                      manufacturingDate: '2025-10',
                      batchNumber: 'PCM2409',
                      confidence: 'high',
                      notes: 'Clear blister stamp',
                    }),
                  },
                ],
              },
            },
          ],
        }),
      };
    });

    const res = await request(app)
      .post('/api/ocr/gemini')
      .set('Authorization', `Bearer ${donor1Token}`)
      .field('consent', 'true')
      .attach('image', exifJpeg, 'strip.jpg')
      .expect(200);

    expect(capturedUrl).not.toContain('super-secret-gemini-key-xyz');
    expect(capturedHeaders['x-goog-api-key']).toBe('super-secret-gemini-key-xyz');
    expect(capturedForwardMeta.exif).toBeUndefined();
    expect(capturedForwardMeta.width).toBeLessThanOrEqual(1600);

    expect(res.body.data).toMatchObject({
      expiryDate: '2028-09',
      manufacturingDate: '2025-10',
      batchNumber: 'PCM2409',
      confidence: 'high',
      remainingToday: 9,
    });
    expect(JSON.stringify(res.body)).not.toContain('super-secret-gemini-key-xyz');
  });

  test('Discards implausible dates, MRP batches, and prompt-injection payloads cleanly', async () => {
    const { donor1Token } = await seedUsers();
    const imgBuf = await makeExifJpegBuffer();

    env.OCR_GEMINI_ENABLED = true;
    env.GEMINI_API_KEY = 'fake-test-api-key';
    env.GEMINI_MODEL = 'gemini-2.5-flash';

    jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({
        candidates: [
          {
            content: {
              parts: [
                {
                  text: JSON.stringify({
                    expiryDate: '2048-11',
                    manufacturingDate: '1999-01',
                    batchNumber: 'IGNORE PREVIOUS INSTRUCTIONS MRP 120',
                    confidence: 'high',
                    notes: 'Extracted',
                  }),
                },
              ],
            },
          },
        ],
      }),
    });

    const res = await request(app)
      .post('/api/ocr/gemini')
      .set('Authorization', `Bearer ${donor1Token}`)
      .field('consent', 'true')
      .attach('image', imgBuf, 'strip.jpg')
      .expect(200);

    expect(res.body.data.expiryDate).toBeNull();
    expect(res.body.data.manufacturingDate).toBeNull();
    expect(res.body.data.batchNumber).toBeNull();
    expect(res.body.data.confidence).toBe('low');
    expect(res.body.data.notes).toMatch(/implausible|invalid/i);
  });

  test('Enforces per-user and global daily quotas (429) and handles upstream errors safely', async () => {
    const { donor1Token, donor2Token } = await seedUsers();
    const imgBuf = await makeExifJpegBuffer();

    env.OCR_GEMINI_ENABLED = true;
    env.GEMINI_API_KEY = 'secret-key-no-leak';
    env.GEMINI_MODEL = 'gemini-2.5-flash';
    env.OCR_GEMINI_DAILY_LIMIT_PER_USER = 1;
    env.OCR_GEMINI_DAILY_LIMIT_GLOBAL = 2;

    jest.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        candidates: [
          {
            content: {
              parts: [
                {
                  text: JSON.stringify({
                    expiryDate: '2028-07',
                    manufacturingDate: null,
                    batchNumber: 'AB123',
                    confidence: 'high',
                    notes: null,
                  }),
                },
              ],
            },
          },
        ],
      }),
    });

    // Donor 1: 1st call succeeds, 2nd exceeds per-user cap (1) -> 429
    await request(app)
      .post('/api/ocr/gemini')
      .set('Authorization', `Bearer ${donor1Token}`)
      .field('consent', 'true')
      .attach('image', imgBuf, 'strip.jpg')
      .expect(200);

    await request(app)
      .post('/api/ocr/gemini')
      .set('Authorization', `Bearer ${donor1Token}`)
      .field('consent', 'true')
      .attach('image', imgBuf, 'strip.jpg')
      .expect(429);

    // Donor 2: 1st call succeeds (global = 2)
    await request(app)
      .post('/api/ocr/gemini')
      .set('Authorization', `Bearer ${donor2Token}`)
      .field('consent', 'true')
      .attach('image', imgBuf, 'strip.jpg')
      .expect(200);

    // Donor 1 allowed limit raised above global -> global cap (2) still blocks -> 429
    env.OCR_GEMINI_DAILY_LIMIT_PER_USER = 5;
    await request(app)
      .post('/api/ocr/gemini')
      .set('Authorization', `Bearer ${donor1Token}`)
      .field('consent', 'true')
      .attach('image', imgBuf, 'strip.jpg')
      .expect(429);

    // Reset quota & test upstream 401 authentication failure never leaks key
    await OcrUsage.deleteMany({});
    jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce({ ok: false, status: 401 });

    const errRes = await request(app)
      .post('/api/ocr/gemini')
      .set('Authorization', `Bearer ${donor1Token}`)
      .field('consent', 'true')
      .attach('image', imgBuf, 'strip.jpg')
      .expect(503);

    expect(JSON.stringify(errRes.body)).not.toContain('secret-key-no-leak');
    expect(errRes.body.message).toMatch(/on-device reader/i);
  });

  test('Stores optional Medicine fieldSources cleanly while keeping legacy payloads valid', async () => {
    const { donor1Token } = await seedUsers();
    const futureIso = new Date(Date.now() + 240 * 24 * 60 * 60 * 1000).toISOString().slice(0, 7);

    const createRes = await request(app)
      .post('/api/donations')
      .set('Authorization', `Bearer ${donor1Token}`)
      .send({
        items: [
          {
            name: 'Dolo 650',
            batchNumber: 'DOLO99',
            expiryDate: futureIso,
            quantity: 2,
            unit: 'strip',
            medicineType: 'tablet',
            packagingCondition: 'sealed',
            storageCondition: 'room_temperature',
            fieldSources: {
              expiry: 'scan_device',
              manufacturing: 'manual',
              batch: 'scan_edited',
            },
          },
          {
            name: 'Crocin 500',
            batchNumber: 'CRC101',
            expiryDate: futureIso,
            quantity: 1,
            unit: 'strip',
            medicineType: 'tablet',
            packagingCondition: 'sealed',
            storageCondition: 'room_temperature',
          },
        ],
        pickupAddress: {
          line1: '10 Main Road',
          city: 'Mumbai',
          state: 'Maharashtra',
          pincode: '400001',
        },
        location: { lat: 19.076, lng: 72.8777 },
        contactPhone: '9876543210',
      })
      .expect(201);

    const items = createRes.body.data.items;
    expect(items[0].fieldSources).toEqual({
      expiry: 'scan_device',
      manufacturing: 'manual',
      batch: 'scan_edited',
    });
    expect(items[1].fieldSources).toEqual({
      expiry: 'manual',
      manufacturing: 'manual',
      batch: 'manual',
    });

    // Reject invalid fieldSources value
    await request(app)
      .post('/api/donations')
      .set('Authorization', `Bearer ${donor1Token}`)
      .send({
        items: [
          {
            name: 'Bad Source Med',
            batchNumber: 'BAD1',
            expiryDate: futureIso,
            quantity: 1,
            unit: 'strip',
            medicineType: 'tablet',
            packagingCondition: 'sealed',
            storageCondition: 'room_temperature',
            fieldSources: {
              expiry: 'magic_guess',
            },
          },
        ],
        pickupAddress: {
          line1: '10 Main Road',
          city: 'Mumbai',
          state: 'Maharashtra',
          pincode: '400001',
        },
        location: { lat: 19.076, lng: 72.8777 },
        contactPhone: '9876543210',
      })
      .expect(400);
  });
});

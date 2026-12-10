import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';

let mongod;
let app;
let env;
let User;
let Donation;
let Medicine;

const makeToken = (user) =>
  jwt.sign({ id: user._id.toString(), role: user.role }, process.env.JWT_SECRET);

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  process.env.MONGODB_URI = mongod.getUri();
  process.env.NODE_ENV = 'test';
  process.env.JWT_SECRET = 'test_jwt_secret_for_ocr_placeholder_suite_32chars';

  const envMod = await import('../../src/config/env.js');
  env = envMod.default;
  const appMod = await import('../../src/app.js');
  app = appMod.default;

  User = (await import('../../src/models/User.js')).default;
  Donation = (await import('../../src/models/Donation.js')).default;
  Medicine = (await import('../../src/models/Medicine.js')).default;

  await mongoose.connect(mongod.getUri());
});

afterAll(async () => {
  await mongoose.disconnect();
  if (mongod) await mongod.stop();
});

beforeEach(async () => {
  await Promise.all([
    User.deleteMany({}),
    Donation.deleteMany({}),
    Medicine.deleteMany({}),
  ]);
  env.OCR_GEMINI_ENABLED = false;
  env.GEMINI_API_KEY = '';
  env.GEMINI_MODEL = '';
});

async function seedDonor() {
  const hash = await bcrypt.hash('Password123!', 10);
  const donor = await User.create({
    name: 'Donor One',
    email: 'ocr.placeholder.donor@example.com',
    phone: '9876543210',
    passwordHash: hash,
    role: 'donor',
    accountStatus: 'active',
  });
  return { donorToken: makeToken(donor) };
}

describe('AI Vision Screening Extension Point & fieldSources', () => {
  test('GET /api/public/config always returns geminiAvailable: false even if env placeholders are set', async () => {
    const resDefault = await request(app).get('/api/public/config').expect(200);
    expect(resDefault.body.data.ocr).toEqual({
      engines: ['device'],
      geminiAvailable: false,
    });

    env.OCR_GEMINI_ENABLED = true;
    env.GEMINI_API_KEY = 'some-future-key';
    env.GEMINI_MODEL = 'some-model';

    const resForced = await request(app).get('/api/public/config').expect(200);
    expect(resForced.body.data.ocr).toEqual({
      engines: ['device'],
      geminiAvailable: false,
    });
  });

  test('No /api/ocr/* backend route exists (returns 404)', async () => {
    const { donorToken } = await seedDonor();

    await request(app)
      .post('/api/ocr/gemini')
      .set('Authorization', `Bearer ${donorToken}`)
      .expect(404);

    await request(app)
      .get('/api/ocr/status')
      .set('Authorization', `Bearer ${donorToken}`)
      .expect(404);
  });

  test('Stores optional Medicine fieldSources (manual | scan_device | scan_edited) and rejects scan_gemini/unknown', async () => {
    const { donorToken } = await seedDonor();
    const futureIso = new Date(Date.now() + 240 * 24 * 60 * 60 * 1000).toISOString().slice(0, 7);

    const createRes = await request(app)
      .post('/api/donations')
      .set('Authorization', `Bearer ${donorToken}`)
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

    // Reject scan_gemini and arbitrary values in fieldSources
    for (const invalidSource of ['scan_gemini', 'magic_guess']) {
      await request(app)
        .post('/api/donations')
        .set('Authorization', `Bearer ${donorToken}`)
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
                expiry: invalidSource,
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
    }
  });
});

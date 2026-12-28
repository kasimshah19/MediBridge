import request from 'supertest';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { startTestDb, clearTestDb, stopTestDb } from '../helpers/mongoTestDb.js';

let app;
let env;
let User;
let IdempotencyRecord;
let storageService;

async function makeUser(role) {
  const user = await User.create({
    name: `Storage ${role}`,
    email: `storage.${role}.${Math.random().toString(36).slice(2, 7)}@example.com`,
    phone: `98765${Math.floor(10000 + Math.random() * 89999)}`,
    passwordHash: await bcrypt.hash('Password123!', 10),
    role,
    city: 'Mumbai',
    accountStatus: 'active',
    approvalStatus: 'approved',
  });
  const token = jwt.sign({ id: user._id, tokenVersion: 0 }, env.JWT_SECRET, { expiresIn: '1d' });
  return { user, token };
}

beforeAll(async () => {
  await startTestDb();
  app = (await import('../../src/app.js')).default;
  env = (await import('../../src/config/env.js')).default;
  User = (await import('../../src/models/User.js')).default;
  IdempotencyRecord = (await import('../../src/models/IdempotencyRecord.js')).default;
  storageService = await import('../../src/services/storage.service.js');
  await IdempotencyRecord.syncIndexes();
});

afterEach(async () => {
  await clearTestDb();
});

afterAll(async () => {
  await stopTestDb();
});

describe('Phase C Step 5: Atlas M0 (512 MB) Storage Visibility API', () => {
  it('blocks unauthenticated (401) and non-admin callers (403)', async () => {
    const unauth = await request(app).get('/api/admin/system/storage');
    expect(unauth.status).toBe(401);

    const { token: donorToken } = await makeUser('donor');
    const donorRes = await request(app)
      .get('/api/admin/system/storage')
      .set('Authorization', `Bearer ${donorToken}`);
    expect(donorRes.status).toBe(403);

    const { token: ngoToken } = await makeUser('ngo');
    const ngoRes = await request(app)
      .get('/api/admin/system/storage')
      .set('Authorization', `Bearer ${ngoToken}`);
    expect(ngoRes.status).toBe(403);
  });

  it('returns 512 MB quota breakdown, GridFS stats, top collections & TTL indexes for admins', async () => {
    const { token: adminToken } = await makeUser('admin');
    await IdempotencyRecord.syncIndexes();

    // Write a sample GridFS file so gridfs metrics report non-zero counts & bytes
    const sampleBytes = Buffer.alloc(4096, 0x42);
    const bucket = storageService.getGridFSBucket();
    await new Promise((resolve, reject) => {
      const ws = bucket.openUploadStream('medicines/storage-check.bin', {
        contentType: 'application/octet-stream',
      });
      ws.on('finish', resolve);
      ws.on('error', reject);
      ws.end(sampleBytes);
    });

    const res = await request(app)
      .get('/api/admin/system/storage')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    const d = res.body.data;

    expect(d.quotaBytes).toBe(512 * 1024 * 1024);
    expect(d.quotaMb).toBe(512);
    expect(d.usedBytes).toBeGreaterThan(0);
    expect(d.usagePercent).toBeGreaterThanOrEqual(0);
    expect(d.usagePercent).toBeLessThanOrEqual(100);
    expect(['ok', 'warning', 'critical']).toContain(d.tier);
    expect(d.remainingBytes).toBe(Math.max(0, d.quotaBytes - d.usedBytes));

    expect(d.gridfs.filesCount).toBeGreaterThanOrEqual(1);
    expect(d.gridfs.chunksCount).toBeGreaterThanOrEqual(1);
    expect(d.gridfs.dataBytes).toBeGreaterThanOrEqual(4096);

    expect(Array.isArray(d.topCollections)).toBe(true);
    expect(d.topCollections.length).toBeGreaterThan(0);

    expect(Array.isArray(d.ttlIndexes)).toBe(true);
    expect(
      d.ttlIndexes.some(
        (idx) =>
          idx.collection === 'idempotencyrecords' &&
          idx.field === 'expiresAt' &&
          idx.expireAfterSeconds === 0
      )
    ).toBe(true);

    // Must never leak MongoDB URIs or secrets
    const serialized = JSON.stringify(d);
    expect(serialized).not.toContain('mongodb://');
    expect(serialized).not.toContain('mongodb+srv://');
  });
});

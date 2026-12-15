import express from 'express';
import request from 'supertest';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { startTestDb, clearTestDb, stopTestDb } from './helpers/mongoTestDb.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SRC_ROOT = path.resolve(__dirname, '../src');

describe('Part 0: Feature Flags & Central Notification Refactor', () => {
  let app;
  let env;
  let User;
  let Notification;
  let notify;
  let notifyMany;
  let sanitizeNotificationParams;
  let requireFeature;

  beforeAll(async () => {
    await startTestDb();
    process.env.JWT_SECRET =
      process.env.JWT_SECRET || 'test_jwt_secret_key_for_part0_foundation_tests_12345';
    ({ default: app } = await import('../src/app.js'));
    ({ default: env } = await import('../src/config/env.js'));
    ({ default: User } = await import('../src/models/User.js'));
    ({ default: Notification } = await import('../src/models/Notification.js'));
    ({ notify, notifyMany, sanitizeNotificationParams } = await import(
      '../src/services/notification.service.js'
    ));
    ({ requireFeature } = await import('../src/middleware/featureFlag.middleware.js'));
  }, 60000);

  afterAll(async () => {
    await stopTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();
  });

  test('GET /api/public/config exposes all 8 feature flags defaulting to true (push gated by VAPID keys)', async () => {
    const resWithoutVapid = await request(app).get('/api/public/config');
    expect(resWithoutVapid.status).toBe(200);
    expect(typeof resWithoutVapid.body.data.appVersion).toBe('string');
    expect(resWithoutVapid.body.data.appVersion.length).toBeGreaterThan(0);
    expect(resWithoutVapid.body.data.features).toEqual({
      push: false,
      emailDigest: true,
      pickups: true,
      inventory: true,
      ratings: true,
      abuseReports: true,
      disposal: true,
      impactPublic: true,
      nameNormalization: true,
      dupWarning: true,
      pharmacistAssist: true,
      imageQuality: true,
      matchRanking: true,
      routingSuggestions: true,
      anomalyAlerts: true,
      labelLang: true,
      categories: true,
      helpAssistant: true,
      photoCompare: true,
    });

    process.env.VAPID_PUBLIC_KEY = 'BTestPart0VapidKey0123456789ABCDEF';
    process.env.VAPID_PRIVATE_KEY = 'TestPart0VapidPrivateKey0123456';
    try {
      const resWithVapid = await request(app).get('/api/public/config');
      expect(resWithVapid.status).toBe(200);
      expect(resWithVapid.body.data.features.push).toBe(true);
    } finally {
      delete process.env.VAPID_PUBLIC_KEY;
      delete process.env.VAPID_PRIVATE_KEY;
    }
  });

  test('requireFeature returns 404 when disabled and passes when enabled', async () => {
    const miniApp = express();
    miniApp.get('/gated/pickups', requireFeature('pickups'), (_req, res) => {
      res.status(200).json({ ok: true });
    });
    const errMod = await import('../src/middleware/errorHandler.js');
    miniApp.use(errMod.errorHandler || errMod.default);

    const enabledRes = await request(miniApp).get('/gated/pickups');
    expect(enabledRes.status).toBe(200);

    const original = env.FEATURE_PICKUPS;
    try {
      env.FEATURE_PICKUPS = false;
      const disabledRes = await request(miniApp).get('/gated/pickups');
      expect(disabledRes.status).toBe(404);
    } finally {
      env.FEATURE_PICKUPS = original;
    }
  });

  test('notify() persists English fallback + i18n { key, params } and strips all PII params', async () => {
    const u1 = await User.create({
      name: 'Donor One',
      email: 'donor.part0@example.com',
      phone: '9876509999',
      passwordHash: await bcrypt.hash('Pass1234!', 10),
      role: 'donor',
      city: 'Mumbai',
    });

    const dirty = sanitizeNotificationParams({
      donationCode: 'DON-2026-000010',
      passedCount: 3,
      email: 'leak@example.com',
      phone: '9999999999',
      address: '12 Secret Lane',
      lat: 19.07,
      lng: 72.87,
      token: 'SECRET-TOK',
    });
    expect(dirty).toEqual({
      donationCode: 'DON-2026-000010',
      passedCount: 3,
    });

    const created = await notify(u1._id, {
      type: 'donation',
      i18nKey: 'notifications.donationSubmitted',
      params: {
        donationCode: 'DON-2026-000010',
        passedCount: 3,
        email: 'donor.part0@example.com',
        phone: '9876509999',
      },
      link: '/donor/donations/abc',
    });

    expect(created.title).toBe('Donation Submitted for Verification');
    expect(created.message).toContain('DON-2026-000010');
    expect(created.i18n.key).toBe('notifications.donationSubmitted');
    expect(created.i18n.params).toEqual({
      donationCode: 'DON-2026-000010',
      passedCount: 3,
    });

    // Supports Mongoose ObjectId array deduplication via notifyMany
    const u2Id = new mongoose.Types.ObjectId();
    const bulk = await notifyMany([u1._id, u1._id, u2Id], {
      type: 'risk_high',
      i18nKey: 'notifications.riskHigh',
      params: { donationCode: 'DON-2026-000010', score: 75 },
      link: '/admin/risk/123',
    });
    expect(bulk).toHaveLength(2);
    expect(await Notification.countDocuments({})).toBe(3);
  });

  test('no controller or service bypasses notification.service.js via Notification.create/insertMany', () => {
    const offenders = [];
    const walk = (dir) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          walk(full);
        } else if (entry.name.endsWith('.js')) {
          if (full.endsWith(path.join('services', 'notification.service.js'))) continue;
          const content = fs.readFileSync(full, 'utf8');
          if (/\bNotification\.(create|insertMany)\s*\(/.test(content)) {
            offenders.push(path.relative(SRC_ROOT, full));
          }
        }
      }
    };
    walk(SRC_ROOT);
    expect(offenders).toEqual([]);
  });
});

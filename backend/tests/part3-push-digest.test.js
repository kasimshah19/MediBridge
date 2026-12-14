import { jest } from '@jest/globals';
import request from 'supertest';
import { startTestDb, clearTestDb, stopTestDb } from './helpers/mongoTestDb.js';

describe('Part 3 Backend: Web Push, Notification Preferences & Daily Email Digest', () => {
  let app;
  let User;
  let Donation;
  let Claim;
  let PushSubscription;
  let Delivery;
  let DailyEmailQuota;
  let JobRun;
  let pushService;
  let emailService;
  let digestService;
  let notificationService;

  const originalEnv = { ...process.env };

  beforeAll(async () => {
    await startTestDb();
    process.env.JWT_SECRET =
      process.env.JWT_SECRET || 'test_jwt_secret_key_for_part3_push_digest_12345';
    process.env.CRON_SECRET = process.env.CRON_SECRET || 'part3_test_cron_secret_value';
    process.env.VAPID_PUBLIC_KEY = 'BTestPublicKeyForPart3PushUnitTests0123456789ABCDEF';
    process.env.VAPID_PRIVATE_KEY = 'TestPrivateKeyForPart3PushUnitTests01234567';
    process.env.VAPID_SUBJECT = 'mailto:alerts@medibridge.test';
    process.env.PUSH_MAX_DEVICES_PER_USER = '2';

    ({ default: app } = await import('../src/app.js'));
    ({ default: User } = await import('../src/models/User.js'));
    ({ default: Donation } = await import('../src/models/Donation.js'));
    ({ default: Claim } = await import('../src/models/Claim.js'));
    ({ default: PushSubscription } = await import('../src/models/PushSubscription.js'));
    ({ default: Delivery } = await import('../src/models/Delivery.js'));
    ({ default: DailyEmailQuota } = await import('../src/models/DailyEmailQuota.js'));
    ({ default: JobRun } = await import('../src/models/JobRun.js'));

    pushService = await import('../src/services/push.service.js');
    emailService = await import('../src/services/email.service.js');
    digestService = await import('../src/services/digest.service.js');
    notificationService = await import('../src/services/notification.service.js');
  }, 60000);

  afterAll(async () => {
    pushService?.setWebPushClient?.(null);
    emailService?.setMailSenderForTests?.(null);
    process.env = originalEnv;
    await stopTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();
    process.env.VAPID_PUBLIC_KEY = 'BTestPublicKeyForPart3PushUnitTests0123456789ABCDEF';
    process.env.VAPID_PRIVATE_KEY = 'TestPrivateKeyForPart3PushUnitTests01234567';
    process.env.FEATURE_PUSH = 'true';
    process.env.PUSH_MAX_DEVICES_PER_USER = '2';
    process.env.EMAIL_DAILY_LIMIT = '250';
    pushService.setWebPushClient(null);
    emailService.setMailSenderForTests(null);
  });

  async function registerAndLoginDonor({
    email = 'donor.part3@example.com',
    lang = 'en',
  } = {}) {
    const res = await request(app).post('/api/auth/register').send({
      name: 'Asha Kulkarni',
      email,
      phone: '9876509999',
      password: 'Password123!',
      confirmPassword: 'Password123!',
      role: 'donor',
      city: 'Pune',
      preferredLanguage: lang,
    });
    expect(res.status).toBe(201);
    return {
      user: res.body.data.user,
      token: res.body.data.token,
    };
  }

  test('notification preferences default to opt-out for push & digest and reject disabling transactional emails', async () => {
    const { token } = await registerAndLoginDonor();

    const getRes = await request(app)
      .get('/api/users/me/notification-preferences')
      .set('Authorization', `Bearer ${token}`);
    expect(getRes.status).toBe(200);
    expect(getRes.body.data.notificationPrefs.push.enabled).toBe(false);
    expect(getRes.body.data.notificationPrefs.emailDigest.enabled).toBe(false);
    expect(getRes.body.data.notificationPrefs.transactionalEmail).toBe(true);
    expect(getRes.body.data.notificationPrefs.quietHours.enabled).toBe(true);

    // Reject transactionalEmail: false
    const badPatch = await request(app)
      .patch('/api/users/me/notification-preferences')
      .set('Authorization', `Bearer ${token}`)
      .send({ transactionalEmail: false });
    expect(badPatch.status).toBe(400);
    expect(badPatch.body.code).toBe('VALIDATION_ERROR');

    // Update valid push & digest prefs
    const okPatch = await request(app)
      .patch('/api/users/me/notification-preferences')
      .set('Authorization', `Bearer ${token}`)
      .send({
        push: { enabled: true, categories: ['handover', 'safety'] },
        emailDigest: { enabled: true, frequency: 'daily' },
        quietHours: { enabled: false },
      });
    expect(okPatch.status).toBe(200);
    expect(okPatch.body.data.notificationPrefs.push.enabled).toBe(true);
    expect(okPatch.body.data.notificationPrefs.push.categories).toEqual(['handover', 'safety']);
    expect(okPatch.body.data.notificationPrefs.emailDigest.enabled).toBe(true);
    expect(okPatch.body.data.notificationPrefs.quietHours.enabled).toBe(false);
  });

  test('/api/public/config exposes vapidPublicKey only when VAPID keys exist', async () => {
    const withKeys = await request(app).get('/api/public/config');
    expect(withKeys.status).toBe(200);
    expect(withKeys.body.data.features.push).toBe(true);
    expect(withKeys.body.data.vapidPublicKey).toBe(process.env.VAPID_PUBLIC_KEY);

    process.env.VAPID_PUBLIC_KEY = '';
    process.env.VAPID_PRIVATE_KEY = '';
    const withoutKeys = await request(app).get('/api/public/config');
    expect(withoutKeys.status).toBe(200);
    expect(withoutKeys.body.data.features.push).toBe(false);
    expect(withoutKeys.body.data.vapidPublicKey).toBeNull();
  });

  test('push device subscription enforces per-user limit, flags currentDevice, and logout deletes THIS device only', async () => {
    const { user, token } = await registerAndLoginDonor();
    const ep1 = 'https://fcm.googleapis.com/fcm/send/device-one-111';
    const ep2 = 'https://fcm.googleapis.com/fcm/send/device-two-222';
    const ep3 = 'https://fcm.googleapis.com/fcm/send/device-three-333';

    for (const [idx, ep] of [ep1, ep2, ep3].entries()) {
      const subRes = await request(app)
        .post('/api/push/subscribe')
        .set('Authorization', `Bearer ${token}`)
        .set('User-Agent', `Chrome/125.0 Windows NT 10.${idx}`)
        .send({
          subscription: {
            endpoint: ep,
            keys: { p256dh: `p256dh-key-${idx}`, auth: `auth-key-${idx}` },
          },
          language: 'mr',
        });
      expect(subRes.status).toBe(201);
      await new Promise((r) => setTimeout(r, 15));
    }

    // Limit is 2 in test env, so oldest (ep1) should be pruned
    const allSubs = await PushSubscription.find({ userId: user._id }).select('+endpoint');
    expect(allSubs).toHaveLength(2);
    expect(allSubs.map((s) => s.endpoint)).not.toContain(ep1);

    const hash3 = pushService.hashEndpoint(ep3);
    const listRes = await request(app)
      .get('/api/push/devices')
      .set('Authorization', `Bearer ${token}`)
      .set('x-push-endpoint-hash', hash3);
    expect(listRes.status).toBe(200);
    expect(listRes.body.data.devices).toHaveLength(2);
    const currentRow = listRes.body.data.devices.find((d) => d.currentDevice);
    expect(currentRow).toBeTruthy();

    // Logout passing ep3 should delete ONLY ep3 (ep2 stays)
    const logoutRes = await request(app)
      .post('/api/auth/logout')
      .set('Authorization', `Bearer ${token}`)
      .send({ pushEndpoint: ep3 });
    expect(logoutRes.status).toBe(200);

    const remaining = await PushSubscription.find({ userId: user._id }).select('+endpoint');
    expect(remaining).toHaveLength(1);
    expect(remaining[0].endpoint).toBe(ep2);
  });

  test('notify() dispatches privacy-safe localized push payloads, respects quiet hours, handles 410 pruning & retry backoff', async () => {
    const { user } = await registerAndLoginDonor({ lang: 'hi' });
    await User.updateOne(
      { _id: user._id },
      {
        $set: {
          'notificationPrefs.push.enabled': true,
          'notificationPrefs.push.categories': ['handover', 'safety', 'verification'],
          'notificationPrefs.quietHours.enabled': false,
        },
      }
    );

    const epActive = 'https://push.example.test/sub-active';
    const epGone = 'https://push.example.test/sub-410-gone';
    await pushService.subscribeUserDevice({
      userId: user._id,
      subscription: { endpoint: epActive, keys: { p256dh: 'p1', auth: 'a1' } },
      userAgentRaw: 'Mozilla/5.0 Chrome/125 Android',
      language: 'hi',
    });
    await pushService.subscribeUserDevice({
      userId: user._id,
      subscription: { endpoint: epGone, keys: { p256dh: 'p2', auth: 'a2' } },
      userAgentRaw: 'Mozilla/5.0 Firefox/126 Linux',
      language: 'hi',
    });

    const sentPayloads = [];
    const mockClient = {
      setVapidDetails: jest.fn(),
      sendNotification: jest.fn(async (sub, payloadStr) => {
        if (sub.endpoint === epGone) {
          const err = new Error('Gone');
          err.statusCode = 410;
          throw err;
        }
        sentPayloads.push({ endpoint: sub.endpoint, payload: JSON.parse(payloadStr) });
      }),
    };
    pushService.setWebPushClient(mockClient);

    // Send notification containing sensitive PII in body - push MUST sanitize and NOT leak it
    await notificationService.notify(user._id, {
      type: 'verification_approved',
      title: 'Paracetamol 500mg by Asha approved!',
      message: 'Batch B991 approved for Secret NGO Pune +91 9876509999',
      link: 'https://evil.example.com/phish',
    });

    // Allow background promise to settle
    await new Promise((r) => setTimeout(r, 80));

    expect(mockClient.setVapidDetails).toHaveBeenCalled();
    expect(sentPayloads).toHaveLength(1);
    const { payload } = sentPayloads[0];
    // Must be Hindi copy, generic & safe, internal URL fallback
    expect(payload.title).not.toContain('Paracetamol');
    expect(payload.body).not.toContain('Asha');
    expect(payload.body).not.toContain('9876509999');
    expect(payload.body).not.toContain('B991');
    expect(payload.url).toBe('/notifications');

    // 410 endpoint was deleted from DB automatically
    const remainingSubs = await PushSubscription.find({ userId: user._id }).select('+endpoint');
    expect(remainingSubs).toHaveLength(1);
    expect(remainingSubs[0].endpoint).toBe(epActive);

    // Non-410 failure increments failureCount & backs off up to max 3 attempts
    const failingClient = {
      setVapidDetails: jest.fn(),
      sendNotification: jest.fn(async () => {
        const err = new Error('Temporary 503');
        err.statusCode = 503;
        throw err;
      }),
    };
    pushService.setWebPushClient(failingClient);

    const retryDelivery = await Delivery.create({
      userId: user._id,
      channel: 'push',
      category: 'verification',
      status: 'pending',
      attempts: 0,
      nextAttemptAt: new Date(Date.now() - 1000),
      tag: 'mb-verification',
      url: '/donor/donations',
      urgent: false,
    });
    const res1 = await pushService.dispatchDelivery(retryDelivery._id, {
      now: new Date('2026-06-01T10:00:00Z'), // 15:30 IST (non-quiet)
    });
    expect(res1.status).toBe('pending');
    expect(res1.attempts).toBe(1);
    const updatedSub = await PushSubscription.findOne({ userId: user._id });
    expect(updatedSub.failureCount).toBe(1);

    // Quiet hours: 23:30 IST (= 18:00 UTC) defers non-urgent and sends urgent immediately
    await User.updateOne({ _id: user._id }, { $set: { 'notificationPrefs.quietHours.enabled': true } });
    const quietNow = new Date('2026-06-01T18:00:00Z'); // 23:30 IST
    pushService.setWebPushClient(mockClient);
    mockClient.sendNotification.mockClear();

    const nonUrgent = await Delivery.create({
      userId: user._id,
      channel: 'push',
      category: 'verification',
      status: 'pending',
      attempts: 0,
      nextAttemptAt: new Date(quietNow.getTime() - 1000),
      url: '/donor/donations',
      urgent: false,
    });
    const quietRes = await pushService.dispatchDelivery(nonUrgent._id, { now: quietNow });
    expect(quietRes.deferred).toBe('quiet_hours');
    expect(mockClient.sendNotification).not.toHaveBeenCalled();

    const urgentDelivery = await Delivery.create({
      userId: user._id,
      channel: 'push',
      category: 'safety',
      status: 'pending',
      attempts: 0,
      nextAttemptAt: new Date(quietNow.getTime() - 1000),
      url: '/donor/donations',
      urgent: true,
    });
    const urgentRes = await pushService.dispatchDelivery(urgentDelivery._id, { now: quietNow });
    expect(urgentRes.status).toBe('sent');
    expect(mockClient.sendNotification).toHaveBeenCalledTimes(1);
  });

  test('daily digest sends actionable localized emails sequentially, enforces idempotency & quota, and unsubscribes via HMAC link', async () => {
    const donorUser = await User.create({
      name: 'Sneha Joshi',
      email: 'sneha.digest@example.com',
      phone: '9876511111',
      passwordHash: 'Password123!',
      role: 'donor',
      city: 'Pune',
      preferredLanguage: 'mr',
      notificationPrefs: {
        emailDigest: { enabled: true, frequency: 'daily' },
      },
    });
    await User.create({
      name: 'Idle Donor',
      email: 'idle.digest@example.com',
      phone: '9876522222',
      passwordHash: 'Password123!',
      role: 'donor',
      city: 'Pune',
      preferredLanguage: 'en',
      notificationPrefs: {
        emailDigest: { enabled: true, frequency: 'daily' },
      },
    });

    // Give Sneha a pending donation needing clarification so she has an actionable digest item
    const donation = await Donation.create({
      donorId: donorUser._id,
      donationCode: 'MB-DON-D1',
      status: 'more_info_required',
      pickupAddress: { city: 'Pune', state: 'Maharashtra', pincode: '411001' },
      location: { type: 'Point', coordinates: [73.8567, 18.5204] },
    });
    expect(donation).toBeTruthy();

    const sentEmails = [];
    emailService.setMailSenderForTests(async ({ to, subject, text, html }) => {
      sentEmails.push({ to, subject, text, html });
      return { sent: true, messageId: `msg-${sentEmails.length}` };
    });

    // Unauthorized internal cron rejected
    const noSecretRes = await request(app).post('/api/internal/jobs/daily-digest').send({});
    expect(noSecretRes.status).toBe(401);

    // Authorized digest trigger sends ONLY to Sneha (not Idle Donor with 0 actionable items)
    const digestRes = await request(app)
      .post('/api/internal/jobs/daily-digest')
      .set('x-cron-secret', process.env.CRON_SECRET)
      .send({});
    expect(digestRes.status).toBe(200);
    expect(digestRes.body.data.stats.sent).toBe(1);
    expect(digestRes.body.data.stats.skippedEmpty).toBeGreaterThanOrEqual(1);
    expect(sentEmails).toHaveLength(1);
    expect(sentEmails[0].to).toBe('sneha.digest@example.com');
    expect(sentEmails[0].subject).toContain('MediBridge');

    // Second run same IST day skips Sneha via lastDigestDate idempotency
    const secondRun = await request(app)
      .post('/api/internal/jobs/daily-digest')
      .set('x-cron-secret', process.env.CRON_SECRET)
      .send({});
    expect(secondRun.status).toBe(200);
    expect(secondRun.body.data.stats.sent).toBe(0);
    expect(secondRun.body.data.stats.skippedAlreadySent).toBeGreaterThanOrEqual(1);

    // Hourly maintenance endpoint also protected and succeeds
    const hourlyRes = await request(app)
      .post('/api/internal/jobs/hourly')
      .set('x-cron-secret', process.env.CRON_SECRET)
      .send({ dryRun: true });
    expect(hourlyRes.status).toBe(200);
    expect(hourlyRes.body.data.dryRun).toBe(true);

    // Active JobRun lock prevents concurrent execution (409)
    await JobRun.create({
      name: 'daily_digest',
      trigger: 'cron',
      status: 'running',
      startedAt: new Date(),
    });
    const lockRes = await request(app)
      .post('/api/internal/jobs/daily-digest')
      .set('x-cron-secret', process.env.CRON_SECRET)
      .send({});
    expect(lockRes.status).toBe(409);

    // Quota limit enforced accurately across users
    await JobRun.deleteMany({ name: 'daily_digest', status: 'running' });
    await DailyEmailQuota.deleteMany({});
    process.env.EMAIL_DAILY_LIMIT = '1';
    const nextDay = new Date(Date.now() + 24 * 60 * 60 * 1000);
    const secondActionable = await User.create({
      name: 'Rohan Mehta',
      email: 'rohan.quota@example.com',
      phone: '9876533333',
      passwordHash: 'Password123!',
      role: 'donor',
      city: 'Mumbai',
      preferredLanguage: 'en',
      notificationPrefs: { emailDigest: { enabled: true, frequency: 'daily' } },
    });
    await Donation.create({
      donorId: secondActionable._id,
      donationCode: 'MB-DON-D2',
      status: 'more_info_required',
      pickupAddress: { city: 'Mumbai', state: 'Maharashtra', pincode: '400001' },
      location: { type: 'Point', coordinates: [72.8777, 19.076] },
    });
    const quotaRun = await digestService.runDailyDigestJob({ now: nextDay });
    expect(quotaRun.stats.sent).toBe(1);
    expect(quotaRun.stats.skippedQuota).toBe(1);

    // 1-click HMAC unsubscribe link
    const validToken = digestService.signDigestUnsubscribeToken(donorUser._id);
    const badToken = `${validToken.slice(0, -4)}XXXX`;

    const badUnsub = await request(app)
      .get(`/api/public/digest/unsubscribe?token=${encodeURIComponent(badToken)}`)
      .set('Accept', 'application/json');
    expect(badUnsub.status).toBe(400);

    const okUnsub = await request(app)
      .get(`/api/public/digest/unsubscribe?token=${encodeURIComponent(validToken)}`)
      .set('Accept', 'application/json');
    expect(okUnsub.status).toBe(200);
    expect(okUnsub.body.data.emailDigestEnabled).toBe(false);

    const reloadedDonor = await User.findById(donorUser._id);
    expect(reloadedDonor.notificationPrefs.emailDigest.enabled).toBe(false);
    expect(Claim).toBeDefined();
  });
});

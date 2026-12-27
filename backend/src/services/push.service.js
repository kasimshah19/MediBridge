import crypto from 'crypto';
import * as webpushNamespace from 'web-push';
const webpush = webpushNamespace.default || webpushNamespace;
import env from '../config/env.js';
import logger from '../utils/logger.js';
import PushSubscription from '../models/PushSubscription.js';
import Delivery from '../models/Delivery.js';
import User from '../models/User.js';
import {
  NOTIFICATION_CATEGORIES,
  NOTIFICATION_TYPE_TO_CATEGORY,
  NOTIFICATION_TYPES,
  SUPPORTED_LANGUAGES,
  DEFAULT_LANGUAGE,
} from '../config/constants.js';
import { getPrivacySafePushCopy } from '../i18n/pushDictionaries.js';

const MAX_DELIVERY_ATTEMPTS = 3;
const RETRY_DELAY_MINUTES = [5, 30, 120];
const MAX_SUBSCRIPTION_FAILURES = 5;
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

let webPushClient = webpush;

/**
 * Allows Jest unit tests to inject a mock web-push client cleanly.
 */
export function setWebPushClient(client) {
  webPushClient = client || webpush;
}

export function getVapidConfig() {
  const publicKey = (
    process.env.VAPID_PUBLIC_KEY !== undefined
      ? process.env.VAPID_PUBLIC_KEY
      : env.VAPID_PUBLIC_KEY
  )
    .trim();
  const privateKey = (
    process.env.VAPID_PRIVATE_KEY !== undefined
      ? process.env.VAPID_PRIVATE_KEY
      : env.VAPID_PRIVATE_KEY
  )
    .trim();
  const subject =
    (process.env.VAPID_SUBJECT !== undefined
      ? process.env.VAPID_SUBJECT
      : env.VAPID_SUBJECT
    ).trim() || 'mailto:support@medibridge.org';
  return { publicKey, privateKey, subject };
}

export function isPushConfigured() {
  const { publicKey, privateKey } = getVapidConfig();
  return Boolean(publicKey && privateKey);
}

export function isPushEffectivelyEnabled() {
  const flag =
    process.env.FEATURE_PUSH !== undefined
      ? process.env.FEATURE_PUSH !== 'false'
      : env.FEATURE_PUSH;
  return Boolean(flag && isPushConfigured());
}

export function hashEndpoint(endpoint) {
  return crypto.createHash('sha256').update(String(endpoint || '')).digest('hex');
}

export function summarizeUserAgent(ua = '') {
  const s = String(ua || '').trim();
  if (!s) return 'Browser device';
  let browser = 'Browser';
  if (/Edg\//i.test(s)) browser = 'Edge';
  else if (/Chrome\//i.test(s) && !/Chromium/i.test(s)) browser = 'Chrome';
  else if (/Firefox\//i.test(s)) browser = 'Firefox';
  else if (/Safari\//i.test(s) && !/Chrome|CriOS/i.test(s)) browser = 'Safari';

  let os = '';
  if (/Android/i.test(s)) os = 'Android';
  else if (/iPhone|iPad|iPod/i.test(s)) os = 'iOS';
  else if (/Windows/i.test(s)) os = 'Windows';
  else if (/Mac OS/i.test(s)) os = 'macOS';
  else if (/Linux/i.test(s)) os = 'Linux';

  return os ? `${browser} on ${os}` : browser;
}

export function sanitizeInternalUrl(url) {
  if (typeof url !== 'string') return '/notifications';
  const trimmed = url.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) {
    return '/notifications';
  }
  return trimmed.slice(0, 200);
}

/**
 * Validates that a Web Push subscription endpoint is HTTPS and does not target
 * loopback, private LAN, link-local, or cloud metadata hosts (SSRF guard).
 */
export function isSafePublicPushEndpoint(urlStr) {
  if (typeof urlStr !== 'string') return false;
  let parsed;
  try {
    parsed = new URL(urlStr.trim());
  } catch {
    return false;
  }
  if (parsed.protocol !== 'https:') return false;
  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) return false;
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === '0.0.0.0' ||
    host === '::' ||
    host === '::1'
  ) {
    return false;
  }
  if (
    host.includes(':') &&
    (host.startsWith('::ffff:') || /^(fe80|fc[0-9a-f]{2}|fd[0-9a-f]{2}):/i.test(host))
  ) {
    return false;
  }
  const ipv4Match = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    const [, a, b] = ipv4Match.map(Number);
    if (a === 10 || a === 127 || a === 0) return false;
    if (a === 169 && b === 254) return false;
    if (a === 192 && b === 168) return false;
    if (a === 172 && b >= 16 && b <= 31) return false;
  }
  return true;
}

export function getCategoryForNotificationType(type) {
  return NOTIFICATION_TYPE_TO_CATEGORY[type] || NOTIFICATION_CATEGORIES.SYSTEM;
}

export function isUrgentNotification({ type, category }) {
  return (
    category === NOTIFICATION_CATEGORIES.SAFETY ||
    type === NOTIFICATION_TYPES.HANDOVER_QR_SCANNED ||
    type === NOTIFICATION_TYPES.ALERT ||
    type === NOTIFICATION_TYPES.RISK_HIGH
  );
}

export function getIstHour(date = new Date()) {
  const shifted = new Date(date.getTime() + IST_OFFSET_MS);
  return shifted.getUTCHours();
}

export function isWithinQuietHoursIST(quietHours, now = new Date()) {
  if (!quietHours || quietHours.enabled === false) return false;
  const start = Number.isInteger(quietHours.startHour) ? quietHours.startHour : 22;
  const end = Number.isInteger(quietHours.endHour) ? quietHours.endHour : 7;
  if (start === end) return false;
  const hour = getIstHour(now);
  if (start > end) {
    // Overnight window e.g. 22 -> 07
    return hour >= start || hour < end;
  }
  // Daytime window e.g. 13 -> 15
  return hour >= start && hour < end;
}

export function getNextQuietHoursEndIST(quietHours, now = new Date()) {
  const end = Number.isInteger(quietHours?.endHour) ? quietHours.endHour : 7;
  const shifted = new Date(now.getTime() + IST_OFFSET_MS);
  const targetShifted = new Date(
    Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth(), shifted.getUTCDate(), end, 2, 0, 0)
  );
  if (targetShifted.getTime() <= shifted.getTime()) {
    targetShifted.setUTCDate(targetShifted.getUTCDate() + 1);
  }
  return new Date(targetShifted.getTime() - IST_OFFSET_MS);
}

/**
 * Registers or refreshes a Web Push subscription for the authenticated user,
 * enforcing `PUSH_MAX_DEVICES_PER_USER` by pruning oldest devices when full.
 */
export async function subscribeUserDevice({ userId, subscription, userAgentRaw = '', language }) {
  const endpoint = subscription?.endpoint;
  const keys = subscription?.keys;
  if (!endpoint || !keys?.p256dh || !keys?.auth || !isSafePublicPushEndpoint(endpoint)) {
    throw new Error('Invalid push subscription payload');
  }

  const endpointHash = hashEndpoint(endpoint);
  const safeLang = SUPPORTED_LANGUAGES.includes(language) ? language : DEFAULT_LANGUAGE;
  const label = summarizeUserAgent(userAgentRaw);
  const maxDevices = Math.max(
    1,
    Number(process.env.PUSH_MAX_DEVICES_PER_USER || env.PUSH_MAX_DEVICES_PER_USER || 5)
  );

  // If this endpoint already existed under another user on a shared browser, reassign cleanly
  const existingSameEndpoint = await PushSubscription.findOne({ endpointHash }).select('_id userId');
  if (existingSameEndpoint) {
    const updated = await PushSubscription.findOneAndUpdate(
      { _id: existingSameEndpoint._id },
      {
        $set: {
          userId,
          endpoint,
          keys: { p256dh: keys.p256dh, auth: keys.auth },
          userAgent: label,
          language: safeLang,
          failureCount: 0,
        },
      },
      { returnDocument: 'after' }
    );
    return updated;
  }

  // Enforce per-user device limit by evicting oldest device(s)
  const existingUserDevices = await PushSubscription.find({ userId })
    .sort({ lastSuccessAt: 1, createdAt: 1 })
    .select('_id')
    .lean();

  if (existingUserDevices.length >= maxDevices) {
    const excessCount = existingUserDevices.length - maxDevices + 1;
    const idsToDelete = existingUserDevices.slice(0, excessCount).map((d) => d._id);
    if (idsToDelete.length > 0) {
      await PushSubscription.deleteMany({ _id: { $in: idsToDelete } });
    }
  }

  const created = await PushSubscription.create({
    userId,
    endpointHash,
    endpoint,
    keys: { p256dh: keys.p256dh, auth: keys.auth },
    userAgent: label,
    language: safeLang,
    failureCount: 0,
  });

  return created;
}

export async function unsubscribeDevice({ userId = null, endpoint = '', endpointHash = '' }) {
  const hash = endpointHash || (endpoint ? hashEndpoint(endpoint) : '');
  if (!hash) return { deletedCount: 0 };

  const query = userId ? { endpointHash: hash, userId } : { endpointHash: hash };
  const result = await PushSubscription.deleteMany(query);
  return { deletedCount: result.deletedCount || 0 };
}

export async function listUserDevices({ userId, currentEndpointHash = '' }) {
  const rows = await PushSubscription.find({ userId })
    .sort({ createdAt: -1 })
    .select('_id userAgent language createdAt lastSuccessAt failureCount endpointHash')
    .lean();

  return rows.map((row) => ({
    id: String(row._id),
    browserLabel: row.userAgent || 'Browser device',
    language: row.language || 'en',
    createdAt: row.createdAt,
    lastSuccessAt: row.lastSuccessAt || null,
    currentDevice: Boolean(currentEndpointHash && row.endpointHash === currentEndpointHash),
  }));
}

export async function removeUserDeviceById({ userId, deviceId }) {
  return PushSubscription.findOneAndDelete({ _id: deviceId, userId });
}

export function buildPrivacySafePushPayload({ lang, category, url, tag }) {
  const copy = getPrivacySafePushCopy(lang, category);
  return JSON.stringify({
    title: copy.title,
    body: copy.body,
    category,
    url: sanitizeInternalUrl(url),
    tag: String(tag || `mb-${category}`).slice(0, 64),
  });
}

/**
 * Attempts sending one outbox Delivery row across the user's registered devices.
 * Never throws outward when called fire-and-forget from `notify()`.
 */
export async function dispatchDelivery(deliveryId, { now = new Date() } = {}) {
  if (!isPushEffectivelyEnabled()) return { skipped: 'push_disabled' };

  const delivery = await Delivery.findById(deliveryId);
  if (!delivery || delivery.status === 'sent' || delivery.attempts >= MAX_DELIVERY_ATTEMPTS) {
    return { skipped: 'not_eligible' };
  }

  const user = await User.findById(delivery.userId)
    .select('preferredLanguage notificationPrefs')
    .lean();
  if (!user || !user.notificationPrefs?.push?.enabled) {
    delivery.status = 'failed';
    delivery.lastError = 'Push disabled by user';
    await delivery.save();
    return { skipped: 'user_disabled' };
  }

  // Respect quiet hours for non-urgent notifications
  if (!delivery.urgent && isWithinQuietHoursIST(user.notificationPrefs?.quietHours, now)) {
    delivery.nextAttemptAt = getNextQuietHoursEndIST(user.notificationPrefs?.quietHours, now);
    await delivery.save();
    return { deferred: 'quiet_hours', nextAttemptAt: delivery.nextAttemptAt };
  }

  const subs = await PushSubscription.find({ userId: delivery.userId }).select('+endpoint +keys');
  if (!subs || subs.length === 0) {
    delivery.status = 'failed';
    delivery.lastError = 'No subscribed devices';
    await delivery.save();
    return { skipped: 'no_devices' };
  }

  const { publicKey, privateKey, subject } = getVapidConfig();
  webPushClient.setVapidDetails(subject, publicKey, privateKey);

  let anySuccess = false;
  let lastErrMsg = null;

  for (const sub of subs) {
    const payload = buildPrivacySafePushPayload({
      lang: sub.language || user.preferredLanguage || DEFAULT_LANGUAGE,
      category: delivery.category,
      url: delivery.url,
      tag: delivery.tag,
    });

    try {
      await webPushClient.sendNotification(
        {
          endpoint: sub.endpoint,
          keys: {
            p256dh: sub.keys.p256dh,
            auth: sub.keys.auth,
          },
        },
        payload,
        { TTL: 43200 }
      );
      anySuccess = true;
      sub.lastSuccessAt = new Date();
      sub.failureCount = 0;
      await sub.save().catch(() => {});
    } catch (err) {
      const statusCode = err?.statusCode || err?.status || 0;
      lastErrMsg = (err?.message || `Push HTTP ${statusCode || 'error'}`).slice(0, 240);
      if (statusCode === 404 || statusCode === 410) {
        await PushSubscription.deleteOne({ _id: sub._id }).catch(() => {});
      } else {
        const nextCount = (sub.failureCount || 0) + 1;
        if (nextCount >= MAX_SUBSCRIPTION_FAILURES) {
          await PushSubscription.deleteOne({ _id: sub._id }).catch(() => {});
        } else {
          sub.failureCount = nextCount;
          await sub.save().catch(() => {});
        }
      }
    }
  }

  delivery.attempts += 1;
  if (anySuccess) {
    delivery.status = 'sent';
    delivery.sentAt = new Date();
    delivery.lastError = null;
  } else {
    delivery.lastError = lastErrMsg || 'Delivery failed';
    if (delivery.attempts >= MAX_DELIVERY_ATTEMPTS) {
      delivery.status = 'failed';
    } else {
      const delayMin = RETRY_DELAY_MINUTES[Math.min(delivery.attempts - 1, RETRY_DELAY_MINUTES.length - 1)];
      delivery.nextAttemptAt = new Date(now.getTime() + delayMin * 60 * 1000);
      delivery.status = 'pending';
    }
  }

  await delivery.save();
  return { status: delivery.status, attempts: delivery.attempts };
}

/**
 * Enqueues a push delivery outbox record after DB notification creation,
 * firing delivery non-blocking unless suppressed by quiet hours.
 */
export async function enqueuePushDelivery({
  userId,
  notificationId = null,
  type = NOTIFICATION_TYPES.SYSTEM,
  link = '/notifications',
}) {
  if (!isPushEffectivelyEnabled()) return null;

  const user = await User.findById(userId)
    .select('notificationPrefs preferredLanguage')
    .lean();

  if (!user || !user.notificationPrefs?.push?.enabled) return null;

  const category = getCategoryForNotificationType(type);
  const enabledCategories = user.notificationPrefs.push.categories || [];
  if (!enabledCategories.includes(category)) return null;

  const urgent = isUrgentNotification({ type, category });
  const now = new Date();
  const inQuiet = !urgent && isWithinQuietHoursIST(user.notificationPrefs.quietHours, now);

  const delivery = await Delivery.create({
    userId,
    channel: 'push',
    notificationId,
    category,
    status: 'pending',
    attempts: 0,
    nextAttemptAt: inQuiet
      ? getNextQuietHoursEndIST(user.notificationPrefs.quietHours, now)
      : now,
    tag: `mb-${category}`,
    url: sanitizeInternalUrl(link),
    urgent,
  });

  if (!inQuiet) {
    // Non-blocking background dispatch; errors never propagate to main request
    void dispatchDelivery(delivery._id, { now }).catch((err) => {
      logger.warn({ err: err?.message, deliveryId: String(delivery._id) }, 'Background push dispatch failed');
    });
  }

  return delivery;
}

/**
 * Retries due pending push deliveries (called by hourly cron job).
 */
export async function processDuePushDeliveries({ now = new Date(), dryRun = false } = {}) {
  if (!isPushEffectivelyEnabled()) {
    return { due: 0, sent: 0, deferred: 0, failed: 0 };
  }

  const dueDeliveries = await Delivery.find({
    status: 'pending',
    attempts: { $lt: MAX_DELIVERY_ATTEMPTS },
    nextAttemptAt: { $lte: now },
  })
    .sort({ nextAttemptAt: 1 })
    .limit(200);

  const stats = { due: dueDeliveries.length, sent: 0, deferred: 0, failed: 0 };
  if (dryRun) return stats;

  for (const row of dueDeliveries) {
    try {
      const outcome = await dispatchDelivery(row._id, { now });
      if (outcome?.status === 'sent') stats.sent += 1;
      else if (outcome?.deferred) stats.deferred += 1;
      else stats.failed += 1;
    } catch {
      stats.failed += 1;
    }
  }

  return stats;
}

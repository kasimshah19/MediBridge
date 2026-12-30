import crypto from 'crypto';
import mongoose from 'mongoose';
import OutboxEvent from '../models/OutboxEvent.js';
import User from '../models/User.js';
import { captureOutboxFailureSafe } from '../config/monitoring.js';
import { notify } from './notification.service.js';
import {
  sendOrgVerifiedEmail,
  sendOrgRejectedEmail,
  sendAccountStatusChangedEmail,
} from './email.service.js';

const EMAIL_HANDLERS = {
  org_verified: sendOrgVerifiedEmail,
  org_rejected: sendOrgRejectedEmail,
  account_status_changed: sendAccountStatusChangedEmail,
};

function sanitizeNoPiiPayload(input) {
  if (!input || typeof input !== 'object') return input;
  const copy = Array.isArray(input) ? [...input] : { ...input };
  if (!Array.isArray(copy)) {
    delete copy.to;
    delete copy.email;
    delete copy.phone;
    delete copy.contactPhone;
    delete copy.address;
    delete copy.pickupAddress;
    delete copy.password;
  }
  return copy;
}

/**
 * Enqueues a zero-PII side-effect delivery inside an active transaction session
 * with a unique dedupKey for idempotency.
 */
export async function enqueueOutboxEvent({
  type,
  eventType, // backward-compatible alias for type
  template = null,
  payload,
  dedupKey = null,
  maxAttempts = 5,
  session = null,
} = {}) {
  if (mongoose.connection?.readyState !== 1) {
    return null;
  }

  const resolvedType = type || eventType;
  const cleanPayload = sanitizeNoPiiPayload(payload || {});
  const resolvedDedupKey =
    dedupKey ||
    `${resolvedType}:${template || 'none'}:${crypto
      .createHash('sha256')
      .update(JSON.stringify(cleanPayload))
      .digest('hex')
      .slice(0, 24)}:${Date.now()}:${crypto.randomBytes(4).toString('hex')}`;

  const doc = {
    type: resolvedType,
    template,
    payload: cleanPayload,
    dedupKey: resolvedDedupKey,
    status: 'pending',
    attempts: 0,
    maxAttempts,
    nextAttemptAt: new Date(),
  };

  try {
    if (session) {
      const arr = await OutboxEvent.create([doc], { session });
      return arr[0];
    }
    return await OutboxEvent.create(doc);
  } catch (err) {
    if (err?.code === 11000) {
      const existingQuery = OutboxEvent.findOne({ dedupKey: resolvedDedupKey });
      if (session) existingQuery.session(session);
      return await existingQuery;
    }
    throw err;
  }
}

async function dispatchSingleOutboxEvent(evt) {
  if (!evt) return;

  if (evt.type === 'notify') {
    const { recipientId, options } = evt.payload || {};
    if (!recipientId || !options) {
      throw new Error('Invalid notify outbox payload: recipientId and options are required.');
    }
    await notify(recipientId, options);
    return;
  }

  if (evt.type === 'email') {
    const handler = EMAIL_HANDLERS[evt.template];
    if (!handler) {
      throw new Error(`Unknown email outbox template: ${evt.template}`);
    }
    const payload = evt.payload || {};
    // Resolve user email/name dynamically at dispatch time so zero PII sits in outbox
    if (payload.userId) {
      const recipient = await User.findById(payload.userId)
        .select('email name preferredLanguage')
        .lean();
      if (!recipient?.email) return;
      await handler({
        ...payload,
        to: recipient.email,
        name: recipient.name,
        lang: recipient.preferredLanguage || payload.lang || 'en',
      });
      return;
    }
    await handler(payload);
    return;
  }

  throw new Error(`Unsupported outbox type: ${evt.type}`);
}

async function claimAndDispatchEvent(eventDoc, now = new Date()) {
  const claimed = await OutboxEvent.findOneAndUpdate(
    {
      _id: eventDoc._id,
      status: { $in: ['pending', 'failed'] },
      nextAttemptAt: { $lte: now },
      $expr: { $lt: ['$attempts', '$maxAttempts'] },
    },
    {
      $set: { status: 'processing' },
      $inc: { attempts: 1 },
    },
    { returnDocument: 'after' }
  );

  if (!claimed) return { skipped: true };

  try {
    await dispatchSingleOutboxEvent(claimed);
    const doneAt = new Date();
    await OutboxEvent.updateOne(
      { _id: claimed._id },
      {
        $set: {
          status: 'done',
          completedAt: doneAt,
          lastError: null,
        },
      }
    );
    return { sent: true, done: true };
  } catch (err) {
    const exhausted = claimed.attempts >= (claimed.maxAttempts || 5);
    const delayMs = Math.min(6 * 60 * 60 * 1000, 30 * 1000 * 2 ** Math.max(0, claimed.attempts - 1));
    await OutboxEvent.updateOne(
      { _id: claimed._id },
      {
        $set: {
          status: exhausted ? 'failed' : 'pending',
          nextAttemptAt: new Date(Date.now() + delayMs),
          lastError: String(err?.message || 'Outbox delivery error').slice(0, 500),
        },
      }
    ).catch(() => {});
    if (exhausted) {
      captureOutboxFailureSafe(
        {
          eventType: claimed.type,
          template: claimed.template || 'none',
          errorCode: 'OUTBOX_DELIVERY_EXHAUSTED',
        },
        err
      );
    }
    return { failed: true, error: err?.message };
  }
}

/**
 * Best-effort immediate flush for specific OutboxEvent IDs after transaction commit.
 * Never throws; any failure remains queued in MongoDB for hourly maintenance retry.
 */
export async function flushOutboxBestEffort(events = []) {
  const ids = (Array.isArray(events) ? events : [events])
    .filter(Boolean)
    .map((e) => e._id || e);

  if (ids.length === 0 || mongoose.connection?.readyState !== 1) {
    return { sent: 0, failed: 0 };
  }

  let sent = 0;
  let failed = 0;
  const now = new Date();
  const docs = await OutboxEvent.find({
    _id: { $in: ids },
    status: 'pending',
  }).lean();

  for (const doc of docs) {
    const res = await claimAndDispatchEvent(doc, now);
    if (res.sent) sent += 1;
    else if (res.failed) failed += 1;
  }

  return { sent, failed };
}

/**
 * Processes due OutboxEvent deliveries inside hourly maintenance (or standalone sweep).
 */
export async function processPendingOutboxEvents({
  now = new Date(),
  limit = 50,
  dryRun = false,
} = {}) {
  if (mongoose.connection?.readyState !== 1) {
    return { scanned: 0, sent: 0, failed: 0 };
  }

  const due = await OutboxEvent.find({
    status: { $in: ['pending', 'failed'] },
    nextAttemptAt: { $lte: now },
    $expr: { $lt: ['$attempts', '$maxAttempts'] },
  })
    .sort({ nextAttemptAt: 1 })
    .limit(limit)
    .lean();

  if (dryRun) {
    return { scanned: due.length, sent: 0, failed: 0, dryRun: true };
  }

  let sent = 0;
  let failed = 0;
  for (const doc of due) {
    const res = await claimAndDispatchEvent(doc, now);
    if (res.sent) sent += 1;
    else if (res.failed) failed += 1;
  }

  return { scanned: due.length, sent, failed };
}

export default {
  enqueueOutboxEvent,
  flushOutboxBestEffort,
  processPendingOutboxEvents,
};

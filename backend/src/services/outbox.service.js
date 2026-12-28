import mongoose from 'mongoose';
import OutboxEvent from '../models/OutboxEvent.js';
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

/**
 * Enqueues a side-effect delivery inside an active transaction session (or standalone fallback).
 * Returns the created OutboxEvent document (or null if DB is disconnected in unit tests).
 */
export async function enqueueOutboxEvent({
  eventType,
  template = null,
  payload,
  maxAttempts = 5,
  session = null,
} = {}) {
  if (mongoose.connection?.readyState !== 1) {
    return null;
  }

  const doc = {
    eventType,
    template,
    payload,
    status: 'pending',
    attempts: 0,
    maxAttempts,
    nextAttemptAt: new Date(),
  };

  if (session) {
    const arr = await OutboxEvent.create([doc], { session });
    return arr[0];
  }
  return OutboxEvent.create(doc);
}

async function dispatchSingleOutboxEvent(evt) {
  if (!evt) return;

  if (evt.eventType === 'notify') {
    const { recipientId, options } = evt.payload || {};
    if (!recipientId || !options) {
      throw new Error('Invalid notify outbox payload: recipientId and options are required.');
    }
    await notify(recipientId, options);
    return;
  }

  if (evt.eventType === 'email') {
    const handler = EMAIL_HANDLERS[evt.template];
    if (!handler) {
      throw new Error(`Unknown email outbox template: ${evt.template}`);
    }
    await handler(evt.payload || {});
    return;
  }

  throw new Error(`Unsupported outbox eventType: ${evt.eventType}`);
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
    await OutboxEvent.updateOne(
      { _id: claimed._id },
      {
        $set: {
          status: 'sent',
          processedAt: new Date(),
          lastError: null,
        },
      }
    );
    return { sent: true };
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

import Notification from '../models/Notification.js';
import { NOTIFICATION_TYPES } from '../config/constants.js';
import env from '../config/env.js';
import logger from '../utils/logger.js';
import { enqueuePushDelivery } from './push.service.js';

const PII_PARAM_KEY_PATTERN =
  /email|phone|mobile|address|line1|line2|password|token|secret|hash|ip|lat|lng|coord|coordinates/i;

/**
 * Removes potentially sensitive PII/credential fields from i18n params so
 * only non-PII values (codes, counts, dates, organization/medicine names, statuses) remain.
 *
 * @param {object|null|undefined} rawParams
 * @returns {object|null}
 */
export function sanitizeNotificationParams(rawParams) {
  if (!rawParams || typeof rawParams !== 'object' || Array.isArray(rawParams)) {
    return null;
  }

  const clean = {};
  for (const [k, v] of Object.entries(rawParams)) {
    if (PII_PARAM_KEY_PATTERN.test(k)) continue;
    if (v === undefined || v === null) continue;
    if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') {
      clean[k] = typeof v === 'string' ? v.slice(0, 200) : v;
    } else if (v instanceof Date) {
      clean[k] = v.toISOString();
    }
  }

  return Object.keys(clean).length > 0 ? clean : null;
}

const FALLBACK_TEMPLATES = {
  'notifications.orgVerified': ({ orgName }) => ({
    title: 'Organization Verified',
    message: `Your organization "${orgName || 'Organization'}" has been verified. Welcome to MediBridge!`,
  }),
  'notifications.orgSubmitted': ({ orgName, city }) => ({
    title: 'New Organization Verification Request',
    message: `${orgName || 'Organization'}${city ? ` (${city})` : ''} has submitted verification documents for review.`,
  }),
  'notifications.orgRejected': ({ orgName }) => ({
    title: 'Organization Verification Update',
    message: `Your organization "${orgName || 'Organization'}" was not approved.`,
  }),
  'notifications.pharmacistApproved': () => ({
    title: 'Pharmacist Account Approved',
    message: 'Your pharmacist registration has been verified and approved.',
  }),
  'notifications.pharmacistRejected': () => ({
    title: 'Pharmacist Verification Update',
    message: 'Your pharmacist verification was not approved.',
  }),
  'notifications.accountStatusChanged': ({ action }) => {
    const verb = action ? `${action.charAt(0).toUpperCase()}${action.slice(1)}ed` : 'Updated';
    return {
      title: `Account ${verb}`,
      message: `Your account has been ${action ? `${action}ed` : 'updated'} by an administrator.`,
    };
  },
  'notifications.donationScreeningRejected': ({ donationCode }) => ({
    title: 'Donation Screening Notice',
    message: `Donation ${donationCode || ''} could not be accepted because none of the items met regulatory acceptance policies. Click to review item details.`,
  }),
  'notifications.donationSubmitted': ({ donationCode, passedCount }) => ({
    title: 'Donation Submitted for Verification',
    message: `Donation ${donationCode || ''} (${passedCount ?? 0} items) passed automated screening and is now awaiting licensed pharmacist inspection.`,
  }),
  'notifications.matchRequestReceived': ({ orgName, donationCode }) => ({
    title: 'New Medicine Request Received',
    message: `${orgName || 'An organization'} has requested medicines from your donation ${donationCode || ''}.`,
  }),
  'notifications.matchOfferReceived': ({ donationCode }) => ({
    title: 'New Medicine Offer Received',
    message: `A donor has offered medicines for your organization (Donation ${donationCode || ''}).`,
  }),
  'notifications.requirementFulfilled': ({ medicineName, claimCode }) => ({
    title: 'Requirement Fulfilled! 🎯',
    message: `Your requirement for ${medicineName || 'medicines'} has been fulfilled by accepted claim ${claimCode || ''}.`,
  }),
  'notifications.claimSuperseded': ({ claimCode }) => ({
    title: 'Claim Superseded',
    message: `Your claim ${claimCode || ''} has been superseded because one or more requested items were accepted by another match.`,
  }),
  'notifications.matchAccepted': ({ claimCode }) => ({
    title: 'Match Accepted! 🎉',
    message: `Claim ${claimCode || ''} has been accepted. Handover details and contact coordinates are now unlocked.`,
  }),
  'notifications.matchDeclined': ({ claimCode }) => ({
    title: 'Claim Declined',
    message: `Claim ${claimCode || ''} was declined.`,
  }),
  'notifications.matchCancelled': ({ claimCode }) => ({
    title: 'Claim Cancelled',
    message: `Claim ${claimCode || ''} was cancelled.`,
  }),
  'notifications.expiryExpired': ({ count }) => ({
    title: 'Medicines Expired',
    message: `${count ?? 0} of your medicine${count === 1 ? '' : 's'} have expired and been marked inactive.`,
  }),
  'notifications.expiry7Days': ({ count }) => ({
    title: 'Urgent Expiry Alert',
    message: `${count ?? 0} of your medicine${count === 1 ? '' : 's'} expire within 7 days.`,
  }),
  'notifications.expiry30Days': ({ count }) => ({
    title: 'Medicines Expiring Soon',
    message: `${count ?? 0} of your medicine${count === 1 ? '' : 's'} expire within 30 days.`,
  }),
  'notifications.expiry90Days': ({ count }) => ({
    title: 'Shelf-Life Update',
    message: `${count ?? 0} of your medicine${count === 1 ? '' : 's'} expire within 90 days.`,
  }),
  'notifications.adminExpiryCompleted': ({ count }) => ({
    title: 'Expiry Check Completed',
    message: `Automated expiry check identified ${count ?? 0} newly expired medicine${count === 1 ? '' : 's'}.`,
  }),
  'notifications.claimAutoCancelledExpiry': ({ claimCode }) => ({
    title: 'Claim Auto-Cancelled',
    message: `Claim ${claimCode || ''} was auto-cancelled because one or more requested medicines expired.`,
  }),
  'notifications.claimExpired': ({ claimCode }) => ({
    title: 'Claim Expired',
    message: `Claim ${claimCode || ''} has expired as the response window closed.`,
  }),
  'notifications.handoverReminder': ({ transferCode }) => ({
    title: 'Handover Reminder ⏰',
    message: `Transfer ${transferCode || ''} is awaiting handover. Please coordinate with the NGO or present your handover pass.`,
  }),
  'notifications.handoverAutoCancelled': ({ transferCode }) => ({
    title: 'Handover Auto-Cancelled',
    message: `Transfer ${transferCode || ''} was auto-cancelled because the 14-day handover window elapsed.`,
  }),
  'notifications.riskHigh': ({ donationCode, score }) => ({
    title: 'High-risk donation flagged for review',
    message: `Donation ${donationCode || ''} received automated risk score ${score ?? ''}/100. Review when convenient; no automatic action was taken.`,
  }),
  'notifications.handoverScheduledDonor': ({ transferCode, claimCode }) => ({
    title: 'Handover Scheduled 📦',
    message: `Transfer ${transferCode || ''} has been scheduled for claim ${claimCode || ''}. View your handover pass.`,
  }),
  'notifications.handoverScheduledNgo': ({ transferCode }) => ({
    title: 'Handover Scheduled 📦',
    message: `Transfer ${transferCode || ''} ready for physical receipt.`,
  }),
  'notifications.handoverQrScanned': ({ orgName }) => ({
    title: 'Handover QR Scanned',
    message: `Your QR was scanned by ${orgName || 'Receiving Organization'}. Verification in progress.`,
  }),
  'notifications.handoverQrCancelled': ({ orgName, transferCode }) => ({
    title: 'Handover Scan Cancelled',
    message: `${orgName || 'Receiving Organization'} cancelled the verification scan for transfer ${transferCode || ''}. You can generate a new handover QR pass.`,
  }),
  'notifications.handoverCompleted': ({ transferCode, orgName }) => ({
    title: 'Handover Completed 🎉',
    message: `Transfer ${transferCode || ''} has been finalized by ${orgName || 'Receiving Organization'}. Your receipt is ready.`,
  }),
  'notifications.verificationMoreInfo': ({ medicineName }) => ({
    title: 'Clarification Needed',
    message: `Pharmacist requested more information for ${medicineName || 'medicine'}.`,
  }),
  'notifications.verificationComplete': ({ donationCode, approvedCount, rejectedCount }) => ({
    title: 'Donation Review Complete',
    message: `Donation ${donationCode || ''}: ${approvedCount ?? 0} approved, ${rejectedCount ?? 0} rejected.`,
  }),
  'notifications.verificationClarificationReceived': ({ medicineName, donationCode }) => ({
    title: 'Clarification Received',
    message: `Donor responded for ${medicineName || 'medicine'} (${donationCode || ''}).`,
  }),
  'notifications.inventoryExpiring30': ({ count, orgName }) => ({
    title: 'Inventory Expiring Within 30 Days',
    message: `${orgName ? `${orgName}: ` : ''}${count ?? 0} stock lot${count === 1 ? '' : 's'} in your inventory will expire within 30 days.`,
  }),
  'notifications.inventoryExpiring7': ({ count, orgName }) => ({
    title: 'Urgent Inventory Expiry (7 Days)',
    message: `${orgName ? `${orgName}: ` : ''}${count ?? 0} stock lot${count === 1 ? '' : 's'} in your inventory will expire within 7 days.`,
  }),
  'notifications.inventoryExpired': ({ count, orgName }) => ({
    title: 'Inventory Stock Expired',
    message: `${orgName ? `${orgName}: ` : ''}${count ?? 0} stock lot${count === 1 ? '' : 's'} in your inventory ${count === 1 ? 'has' : 'have'} expired and can no longer be dispensed.`,
  }),
  'notifications.ratingRequested': ({ transferCode }) => ({
    title: 'Rate this handover',
    message: `Handover ${transferCode || ''} is complete. You can optionally rate your experience within 14 days.`,
  }),
  'notifications.ratingReceived': () => ({
    title: 'New feedback received',
    message: 'Your organization received new handover feedback.',
  }),
  'notifications.safetyReportNew': ({ reportCode }) => ({
    title: 'Safety report received',
    message: `Thank you. Your report${reportCode ? ` (${reportCode})` : ''} has been logged for review.`,
  }),
  'notifications.safetyReportUrgentAdmin': ({ reportCode }) => ({
    title: 'Urgent safety report submitted',
    message: `Urgent safety report ${reportCode || ''} requires review in the safety queue.`,
  }),
  'notifications.safetyReportUpdate': () => ({
    title: 'Safety report update',
    message: 'Your report was reviewed. Thank you.',
  }),
  'notifications.disposalRecorded': ({ recordCode }) => ({
    title: 'Self-declared disposal recorded',
    message: `Disposal declaration ${recordCode || ''} has been logged.`,
  }),
  'notifications.disposalReminder': ({ count, days }) => ({
    title: 'Safe medicine disposal reminder',
    message: `You have ${count || 1} expired or rejected item(s) eligible for safe disposal (${days || 14}+ days). See local guidance and take-back points.`,
  }),
  'notifications.pharmacistClaimForceReleased': ({ donationCode }) => ({
    title: 'Verification Claim Released',
    message: `An administrator released your active review claim on donation ${donationCode || ''} back to the queue.`,
  }),
  'notifications.storageWarning': ({ percent, usedMb, quotaMb }) => ({
    title: 'Database storage approaching free-tier limit',
    message: `Atlas M0 storage utilization reached ${percent ?? 0}% (${usedMb ?? 0} MB of ${quotaMb ?? 512} MB). Review top collections and photo usage.`,
  }),
  'notifications.storageCritical': ({ percent, usedMb, quotaMb }) => ({
    title: 'Critical: Database storage near quota limit',
    message: `Atlas M0 storage utilization reached ${percent ?? 0}% (${usedMb ?? 0} MB of ${quotaMb ?? 512} MB). Review retention and cleanup options on the Admin Dashboard.`,
  }),
};

function resolveEnglishFallback({ i18nKey, params, title, message }) {
  const tmplFn = i18nKey ? FALLBACK_TEMPLATES[i18nKey] : null;
  const generated = tmplFn ? tmplFn(params || {}) : { title: 'Notification', message: 'You have a new update on MediBridge.' };
  return {
    title: title || generated.title,
    message: message || generated.message,
  };
}

/**
 * Central notification helper used across all MediBridge services and controllers.
 * Persists an in-app notification with English fallback title/message + structured `i18n`
 * metadata (`key` and non-PII `params`), and prepares the `push` dispatch hook for Part 2.
 *
 * @param {string|import('mongoose').Types.ObjectId} userId
 * @param {object} options
 * @param {string} [options.type]
 * @param {string|null} [options.i18nKey]
 * @param {object|null} [options.params]
 * @param {string} [options.title]
 * @param {string} [options.message]
 * @param {string|null} [options.link]
 * @param {boolean} [options.push]
 * @param {import('mongoose').ClientSession|null} [options.session]
 */
export const notify = async (
  userId,
  {
    type = NOTIFICATION_TYPES.SYSTEM,
    i18nKey = null,
    params = null,
    title = '',
    message = '',
    link = null,
    dedupKey = null,
    push = false,
    session = null,
  } = {}
) => {
  if (!userId) return null;

  const cleanParams = sanitizeNotificationParams(params);
  const resolved = resolveEnglishFallback({ i18nKey, params: cleanParams || params, title, message });

  const doc = {
    userId,
    type,
    title: resolved.title,
    message: resolved.message,
    link: link || null,
    dedupKey: dedupKey ? String(dedupKey).trim() : null,
    i18n: {
      key: i18nKey || null,
      params: cleanParams,
    },
  };

  let created;
  try {
    created = session
      ? (await Notification.create([doc], { session }))[0]
      : await Notification.create(doc);
  } catch (err) {
    if (err?.code === 11000 && doc.dedupKey) {
      return { skipped: true, duplicate: true, dedupKey: doc.dedupKey };
    }
    throw err;
  }

  if (env.NODE_ENV !== 'test' || process.env.VAPID_PUBLIC_KEY) {
    enqueuePushDelivery({
      userId,
      notificationId: created?._id || null,
      type,
      link,
    }).catch((err) => {
      logger.warn({ err: err?.message, userId: String(userId) }, 'Push enqueue failed safely');
    });
  }

  return created;
};

/**
 * Bulk-notify multiple users using the same notification payload structure.
 */
export const notifyMany = async (userIds = [], options = {}) => {
  const uniqueIds = Array.from(new Set((userIds || []).filter(Boolean).map((id) => String(id))));
  if (uniqueIds.length === 0) return [];

  const {
    type = NOTIFICATION_TYPES.SYSTEM,
    i18nKey = null,
    params = null,
    title = '',
    message = '',
    link = null,
    push = false,
    session = null,
  } = options;

  const cleanParams = sanitizeNotificationParams(params);
  const resolved = resolveEnglishFallback({ i18nKey, params: cleanParams || params, title, message });

  const docs = uniqueIds.map((userId) => ({
    userId,
    type,
    title: resolved.title,
    message: resolved.message,
    link: link || null,
    i18n: {
      key: i18nKey || null,
      params: cleanParams,
    },
  }));

  const inserted = await Notification.insertMany(docs, session ? { session } : undefined);

  if (env.NODE_ENV !== 'test' || process.env.VAPID_PUBLIC_KEY) {
    inserted.forEach((doc) => {
      enqueuePushDelivery({
        userId: doc.userId,
        notificationId: doc._id,
        type,
        link,
      }).catch((err) => {
        logger.warn({ err: err?.message, userId: String(doc.userId) }, 'Bulk push enqueue failed safely');
      });
    });
  }

  return inserted;
};

export default {
  notify,
  notifyMany,
  sanitizeNotificationParams,
};

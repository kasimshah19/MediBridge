import crypto from 'crypto';
import env from '../config/env.js';
import logger from '../utils/logger.js';
import User from '../models/User.js';
import Donation from '../models/Donation.js';
import Medicine from '../models/Medicine.js';
import Claim from '../models/Claim.js';
import Transfer from '../models/Transfer.js';
import Organization from '../models/Organization.js';
import Verification from '../models/Verification.js';
import { captureJobFailureSafe } from '../config/monitoring.js';
import JobRun from '../models/JobRun.js';
import {
  ROLES,
  ACCOUNT_STATUS,
  APPROVAL_STATUS,
  DONATION_STATUS,
  CLAIM_STATUS,
  CLAIM_INITIATOR,
  MEDICINE_STATUS,
  TRANSFER_STATUS,
  ORG_STATUS,
  RISK_LEVELS,
  RISK_REVIEW_DECISIONS,
} from '../config/constants.js';
import { getDigestDictionary } from '../i18n/digestDictionaries.js';
import {
  getRemainingDigestEmailQuota,
  getTodayIstKey,
  sendDailyDigestEmail,
} from './email.service.js';

const UNSUBSCRIBE_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const LOCK_WINDOW_MS = 15 * 60 * 1000;

function getUnsubscribeSecret() {
  return env.JWT_SECRET || 'medibridge_dev_unsubscribe_secret';
}

export function signDigestUnsubscribeToken(userId, nowMs = Date.now()) {
  const payload = Buffer.from(
    JSON.stringify({
      uid: String(userId),
      exp: nowMs + UNSUBSCRIBE_TTL_MS,
    }),
    'utf8'
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', getUnsubscribeSecret())
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

export function verifyDigestUnsubscribeToken(token, nowMs = Date.now()) {
  if (!token || typeof token !== 'string' || !token.includes('.')) {
    return { valid: false, reason: 'malformed' };
  }
  const parts = token.split('.');
  if (parts.length !== 2) return { valid: false, reason: 'malformed' };

  const [payload, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', getUnsubscribeSecret())
    .update(payload)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return { valid: false, reason: 'invalid_signature' };
  }

  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!parsed?.uid || typeof parsed?.exp !== 'number') {
      return { valid: false, reason: 'malformed_payload' };
    }
    if (nowMs > parsed.exp) {
      return { valid: false, reason: 'expired' };
    }
    return { valid: true, userId: parsed.uid };
  } catch {
    return { valid: false, reason: 'parse_error' };
  }
}

/**
 * Computes generic, privacy-safe actionable item counts per user role.
 * Never returns donor PII, medicine brand names, or sensitive codes.
 */
export async function computeActionableDigestItems(user, now = new Date()) {
  const lang = user.preferredLanguage || 'en';
  const dict = getDigestDictionary(lang);
  const in30Days = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
  const in20Mins = new Date(now.getTime() + 20 * 60 * 1000);
  const items = [];

  if (user.role === ROLES.DONOR) {
    const [pendingOffers, moreInfoCount, scheduledHandovers, expiringSoon] = await Promise.all([
      Claim.countDocuments({
        donorId: user._id,
        initiatedBy: CLAIM_INITIATOR.NGO,
        status: CLAIM_STATUS.PENDING,
      }),
      Donation.countDocuments({
        donorId: user._id,
        status: DONATION_STATUS.MORE_INFO_REQUIRED,
      }),
      Transfer.countDocuments({
        donorId: user._id,
        status: TRANSFER_STATUS.SCHEDULED,
      }),
      Medicine.countDocuments({
        donorId: user._id,
        status: MEDICINE_STATUS.APPROVED,
        expiryDate: { $gt: now, $lte: in30Days },
      }),
    ]);

    if (pendingOffers > 0) {
      items.push({ text: dict.labels.donor_offers(pendingOffers), path: '/donor/matches' });
    }
    if (moreInfoCount > 0) {
      items.push({ text: dict.labels.donor_more_info(moreInfoCount), path: '/donor/donations' });
    }
    if (scheduledHandovers > 0) {
      items.push({ text: dict.labels.donor_handovers(scheduledHandovers), path: '/donor/handovers' });
    }
    if (expiringSoon > 0) {
      items.push({ text: dict.labels.donor_expiring(expiringSoon), path: '/donor/expiry' });
    }
  } else if (user.role === ROLES.PHARMACIST) {
    const [queueCount, expiringClaims] = await Promise.all([
      Donation.countDocuments({
        status: DONATION_STATUS.UNDER_VERIFICATION,
        $or: [
          { 'review.claimedBy': null },
          { 'review.claimExpiresAt': { $lte: now } },
        ],
      }),
      Donation.countDocuments({
        status: DONATION_STATUS.UNDER_VERIFICATION,
        'review.claimedBy': user._id,
        'review.claimExpiresAt': { $gt: now, $lte: in20Mins },
      }).catch(() => 0),
    ]);

    if (queueCount > 0) {
      items.push({ text: dict.labels.pharm_queue(queueCount), path: '/pharmacist/verification' });
    }
    if (expiringClaims > 0) {
      items.push({ text: dict.labels.pharm_claims(expiringClaims), path: '/pharmacist/verification' });
    }
  } else if (user.role === ROLES.NGO && user.organizationId) {
    const [incomingOffers, scheduledHandovers, expiringReserved] = await Promise.all([
      Claim.countDocuments({
        organizationId: user.organizationId,
        initiatedBy: CLAIM_INITIATOR.DONOR,
        status: CLAIM_STATUS.PENDING,
      }),
      Transfer.countDocuments({
        organizationId: user.organizationId,
        status: TRANSFER_STATUS.SCHEDULED,
      }),
      Medicine.countDocuments({
        'reservation.organizationId': user.organizationId,
        status: MEDICINE_STATUS.RESERVED,
        expiryDate: { $gt: now, $lte: in30Days },
      }),
    ]);

    if (incomingOffers > 0) {
      items.push({ text: dict.labels.ngo_offers(incomingOffers), path: '/ngo/matches' });
    }
    if (scheduledHandovers > 0) {
      items.push({ text: dict.labels.ngo_handovers(scheduledHandovers), path: '/ngo/handovers' });
    }
    if (expiringReserved > 0) {
      items.push({ text: dict.labels.ngo_expiring(expiringReserved), path: '/ngo/handovers' });
    }
  } else if (user.role === ROLES.ADMIN) {
    const [pendingOrgs, pendingPharms, flaggedDonations] = await Promise.all([
      Organization.countDocuments({ verificationStatus: ORG_STATUS.PENDING }),
      User.countDocuments({
        role: ROLES.PHARMACIST,
        approvalStatus: APPROVAL_STATUS.PENDING,
      }),
      Donation.countDocuments({
        'riskAssessment.level': RISK_LEVELS.HIGH,
        'riskAssessment.reviewDecision': { $nin: [RISK_REVIEW_DECISIONS.CLEARED] },
      }),
    ]);

    if (pendingOrgs > 0) {
      items.push({ text: dict.labels.admin_orgs(pendingOrgs), path: '/admin/organizations' });
    }
    if (pendingPharms > 0) {
      items.push({ text: dict.labels.admin_pharmacists(pendingPharms), path: '/admin/pharmacists' });
    }
    if (flaggedDonations > 0) {
      items.push({ text: dict.labels.admin_risk(flaggedDonations), path: '/admin/risk' });
    }
  }

  return items;
}

const ROLE_DASHBOARD_PATH = {
  [ROLES.DONOR]: '/donor/dashboard',
  [ROLES.PHARMACIST]: '/pharmacist/dashboard',
  [ROLES.NGO]: '/ngo/dashboard',
  [ROLES.ADMIN]: '/admin/dashboard',
};

/**
 * Runs the idempotent daily digest job with atomic JobRun lock and daily SMTP cap.
 */
export async function runDailyDigestJob({
  now = new Date(),
  dryRun = false,
  trigger = 'cron',
  triggeredBy = null,
  sequentialDelayMs = env.NODE_ENV === 'test' ? 0 : 120,
} = {}) {
  const featureOn =
    process.env.FEATURE_EMAIL_DIGEST !== undefined
      ? process.env.FEATURE_EMAIL_DIGEST !== 'false'
      : env.FEATURE_EMAIL_DIGEST;

  if (!featureOn) {
    return {
      skipped: false,
      dryRun,
      stats: { scanned: 0, sent: 0, skippedEmpty: 0, skippedAlreadySent: 0, skippedQuota: 0 },
    };
  }

  const asOfMs = now instanceof Date && !Number.isNaN(now.getTime()) ? now.getTime() : Date.now();
  const staleCutoff = new Date(Math.min(Date.now(), asOfMs) - LOCK_WINDOW_MS);
  const existingRunning = await JobRun.findOne({
    name: 'daily_digest',
    status: 'running',
    startedAt: { $gte: staleCutoff },
  });
  if (existingRunning) {
    return { skipped: true, reason: 'Daily digest job is already running.' };
  }

  await JobRun.updateMany(
    { name: 'daily_digest', status: 'running', startedAt: { $lt: staleCutoff } },
    { $set: { status: 'failed', finishedAt: new Date(), error: 'Timed out stale lock' } }
  );

  const startTime = Date.now();
  let jobRun;
  try {
    jobRun = await JobRun.create({
      name: 'daily_digest',
      trigger,
      triggeredBy,
      dryRun: Boolean(dryRun),
      asOf: now,
      status: 'running',
      startedAt: new Date(),
    });
  } catch (err) {
    if (err?.code === 11000) {
      return { skipped: true, reason: 'Daily digest job is already running.' };
    }
    throw err;
  }

  const stats = {
    scanned: 0,
    sent: 0,
    skippedEmpty: 0,
    skippedAlreadySent: 0,
    skippedQuota: 0,
  };

  try {
    const todayIst = getTodayIstKey(now);
    const clientBase = (env.CLIENT_URL || 'https://medi-bridge-taupe.vercel.app').replace(/\/+$/, '');

    const subscribedUsers = await User.find({
      accountStatus: ACCOUNT_STATUS.ACTIVE,
      approvalStatus: { $in: [APPROVAL_STATUS.APPROVED, APPROVAL_STATUS.NOT_REQUIRED] },
      'notificationPrefs.emailDigest.enabled': true,
    })
      .select('name email role organizationId preferredLanguage notificationPrefs lastDigestDate')
      .lean();

    stats.scanned = subscribedUsers.length;

    for (const user of subscribedUsers) {
      if (user.lastDigestDate === todayIst) {
        stats.skippedAlreadySent += 1;
        continue;
      }

      const items = await computeActionableDigestItems(user, now);
      if (!items || items.length === 0) {
        stats.skippedEmpty += 1;
        continue;
      }

      const quota = await getRemainingDigestEmailQuota(now);
      if (quota.remaining <= 0) {
        stats.skippedQuota += 1;
        logger.warn(
          { dateIst: quota.dateIst, limit: quota.limit },
          'EMAIL_DAILY_LIMIT reached; halting further daily digest sends today'
        );
        break;
      }

      if (!dryRun) {
        const token = signDigestUnsubscribeToken(user._id, now.getTime());
        const unsubscribeUrl = `${clientBase}/api/public/digest/unsubscribe?token=${encodeURIComponent(token)}`;
        const preferencesUrl = `${clientBase}/profile?tab=notifications`;
        const dashboardUrl = `${clientBase}${ROLE_DASHBOARD_PATH[user.role] || '/'}`;

        const ok = await sendDailyDigestEmail({
          to: user.email,
          name: user.name,
          lang: user.preferredLanguage || 'en',
          items,
          dashboardUrl,
          unsubscribeUrl,
          preferencesUrl,
          now,
        });

        if (ok) {
          await User.updateOne({ _id: user._id }, { $set: { lastDigestDate: todayIst } });
          stats.sent += 1;
          if (sequentialDelayMs > 0) {
            await new Promise((r) => setTimeout(r, sequentialDelayMs));
          }
        }
      } else {
        stats.sent += 1;
      }
    }

    const durationMs = Date.now() - startTime;
    jobRun.status = 'success';
    jobRun.finishedAt = new Date();
    jobRun.durationMs = durationMs;
    jobRun.stats = {
      scanned: stats.scanned,
      notificationsCreated: stats.sent,
    };
    await jobRun.save();

    return {
      skipped: false,
      dryRun,
      jobRunId: String(jobRun._id),
      stats,
      durationMs,
    };
  } catch (err) {
    jobRun.status = 'failed';
    jobRun.finishedAt = new Date();
    jobRun.durationMs = Date.now() - startTime;
    jobRun.error = err.message;
    await jobRun.save().catch(() => {});
    captureJobFailureSafe('daily_digest', err, {
      trigger,
      runId: jobRun?._id,
      durationMs: jobRun.durationMs,
    });
    throw err;
  }
}

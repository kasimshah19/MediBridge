import JobRun from '../models/JobRun.js';
import Donation from '../models/Donation.js';
import User from '../models/User.js';
import {
  DONATION_STATUS,
  ROLES,
  NOTIFICATION_TYPES,
  AUDIT_ACTIONS,
  VERIFICATION_SLA_STATES,
} from '../config/constants.js';
import { notify } from '../services/notification.service.js';
import recordAuditLog from '../services/audit.service.js';
import { getVerificationSla } from '../services/verificationSla.service.js';

const SLA_JOB_NAME = 'verification_sla_escalation';
const SLA_LOCK_WINDOW_MS = 10 * 60 * 1000;

/**
 * Escalates active UNDER_VERIFICATION donations that hit due_soon or overdue thresholds.
 * - Visibility and notifications only: NEVER approves, rejects, or mutates donation/medicine status.
 * - Skips MORE_INFO_REQUIRED (clock paused while awaiting donor).
 * - Atomic escalation stamps prevent duplicate notifications across concurrent/repeated runs.
 * - Zero donor PII in notifications or AuditLog entries.
 */
export async function processVerificationSlaEscalations({
  now = new Date(),
  dryRun = false,
} = {}) {
  const candidates = await Donation.find({
    status: DONATION_STATUS.UNDER_VERIFICATION,
  }).select('_id donationCode status submittedAt createdAt slaDeadline slaPausedMs slaPauseLog slaEscalations review');

  const newlyDueSoon = [];
  const newlyOverdue = [];
  const claimHolderTargets = new Map();
  let notificationsCreated = 0;

  for (const don of candidates) {
    const sla = getVerificationSla(don, now);
    const escalations = don.slaEscalations || {};

    if (sla.state === VERIFICATION_SLA_STATES.OVERDUE && !escalations.overdueNotifiedAt) {
      let claimedEscalation = don;
      if (!dryRun) {
        claimedEscalation = await Donation.findOneAndUpdate(
          {
            _id: don._id,
            status: DONATION_STATUS.UNDER_VERIFICATION,
            'slaEscalations.overdueNotifiedAt': null,
          },
          {
            $set: {
              'slaEscalations.overdueNotifiedAt': now,
              'slaEscalations.dueSoonNotifiedAt': escalations.dueSoonNotifiedAt || now,
              slaState: VERIFICATION_SLA_STATES.OVERDUE,
            },
          },
          { new: true }
        );
      }

      if (!claimedEscalation) continue;

      newlyOverdue.push({
        donationId: don._id,
        donationCode: don.donationCode,
        sla,
        review: don.review,
      });

      if (!dryRun) {
        await recordAuditLog({
          action: AUDIT_ACTIONS.VERIFICATION_SLA_OVERDUE,
          actorType: 'system',
          meta: {
            donationId: don._id,
            donationCode: don.donationCode,
            slaState: sla.state,
            activeWaitingHours: sla.activeWaitingHours,
            overdueByHours: sla.overdueByHours,
            targetHours: sla.targetHours,
          },
        });
      }
    } else if (sla.state === VERIFICATION_SLA_STATES.DUE_SOON && !escalations.dueSoonNotifiedAt) {
      let claimedEscalation = don;
      if (!dryRun) {
        claimedEscalation = await Donation.findOneAndUpdate(
          {
            _id: don._id,
            status: DONATION_STATUS.UNDER_VERIFICATION,
            'slaEscalations.dueSoonNotifiedAt': null,
          },
          {
            $set: {
              'slaEscalations.dueSoonNotifiedAt': now,
              slaState: VERIFICATION_SLA_STATES.DUE_SOON,
            },
          },
          { new: true }
        );
      }

      if (!claimedEscalation) continue;

      newlyDueSoon.push({
        donationId: don._id,
        donationCode: don.donationCode,
        sla,
        review: don.review,
      });

      if (!dryRun) {
        await recordAuditLog({
          action: AUDIT_ACTIONS.VERIFICATION_SLA_DUE_SOON,
          actorType: 'system',
          meta: {
            donationId: don._id,
            donationCode: don.donationCode,
            slaState: sla.state,
            activeWaitingHours: sla.activeWaitingHours,
            hoursRemaining: sla.hoursRemaining,
            targetHours: sla.targetHours,
          },
        });
      }
    }
  }

  if (!dryRun && (newlyOverdue.length > 0 || newlyDueSoon.length > 0)) {
    // 1. One grouped notification per active admin (no per-item spam, zero donor PII)
    const admins = await User.find({ role: ROLES.ADMIN, accountStatus: 'active' })
      .select('_id')
      .lean();

    const overdueCodes = newlyOverdue.map((d) => d.donationCode).filter(Boolean);
    const dueSoonCodes = newlyDueSoon.map((d) => d.donationCode).filter(Boolean);
    const previewCodes = [...overdueCodes, ...dueSoonCodes].slice(0, 6).join(', ');
    const adminDedupKey = `sla:admin:${[
      ...overdueCodes.map((c) => `o:${c}`),
      ...dueSoonCodes.map((c) => `d:${c}`),
    ]
      .sort()
      .join('|')
      .slice(0, 140)}`;

    for (const admin of admins) {
      const notifRes = await notify(admin._id, {
        type: NOTIFICATION_TYPES.VERIFICATION_SLA_ESCALATION,
        i18nKey: 'notifications.adminVerificationSlaEscalation',
        params: {
          overdueCount: newlyOverdue.length,
          dueSoonCount: newlyDueSoon.length,
          codes: previewCodes,
        },
        title: 'Verification SLA Attention Needed',
        message: `${newlyOverdue.length} overdue and ${newlyDueSoon.length} due-soon donation(s) require pharmacist review visibility (${previewCodes}).`,
        link: '/admin/verification',
        dedupKey: adminDedupKey,
      });
      if (!notifRes?.skipped) notificationsCreated++;
    }

    // 2. Notify active claim holder if any newly escalated donation has an unexpired claim
    const combined = [
      ...newlyOverdue.map((d) => ({ ...d, escalatedState: VERIFICATION_SLA_STATES.OVERDUE })),
      ...newlyDueSoon.map((d) => ({ ...d, escalatedState: VERIFICATION_SLA_STATES.DUE_SOON })),
    ];

    for (const entry of combined) {
      const claimHolderId = entry.review?.claimedBy;
      const claimExpiresAt = entry.review?.claimExpiresAt;
      if (claimHolderId && claimExpiresAt && new Date(claimExpiresAt) > now) {
        const key = `${String(claimHolderId)}:${String(entry.donationId)}`;
        if (!claimHolderTargets.has(key)) {
          claimHolderTargets.set(key, entry);
        }
      }
    }

    for (const entry of claimHolderTargets.values()) {
      const claimNotifRes = await notify(entry.review.claimedBy, {
        type: NOTIFICATION_TYPES.VERIFICATION_SLA_ESCALATION,
        i18nKey: 'notifications.pharmacistSlaReminder',
        params: {
          donationCode: entry.donationCode,
          state: entry.escalatedState,
        },
        title:
          entry.escalatedState === VERIFICATION_SLA_STATES.OVERDUE
            ? 'Claimed Review Overdue'
            : 'Claimed Review Due Soon',
        message:
          entry.escalatedState === VERIFICATION_SLA_STATES.OVERDUE
            ? `Donation ${entry.donationCode} you claimed has passed the target review window. Please complete inspection or release the claim.`
            : `Donation ${entry.donationCode} you claimed is nearing the target review window.`,
        link: `/pharmacist/verification/${entry.donationId}`,
        dedupKey: `sla:claim:${String(entry.donationId)}:${entry.escalatedState}`,
      });
      if (!claimNotifRes?.skipped) notificationsCreated++;
    }
  }

  return {
    scanned: candidates.length,
    newlyDueSoon: newlyDueSoon.length,
    newlyOverdue: newlyOverdue.length,
    notificationsCreated,
  };
}

/**
 * Runs the verification SLA escalation job with an atomic JobRun lock.
 */
export async function runVerificationSlaJob({
  now = new Date(),
  dryRun = false,
  trigger = 'cron',
  triggeredBy = null,
} = {}) {
  const staleCutoff = new Date(Date.now() - SLA_LOCK_WINDOW_MS);
  await JobRun.updateMany(
    { name: SLA_JOB_NAME, status: 'running', startedAt: { $lt: staleCutoff } },
    { $set: { status: 'failed', finishedAt: new Date(), error: 'Timed out stale lock' } }
  );

  let jobRun;
  try {
    jobRun = await JobRun.create({
      name: SLA_JOB_NAME,
      trigger,
      triggeredBy,
      dryRun: Boolean(dryRun),
      asOf: now,
      status: 'running',
      startedAt: new Date(),
    });
  } catch (err) {
    if (err?.code === 11000) {
      return { skipped: true, reason: 'Verification SLA escalation job is already running.' };
    }
    throw err;
  }

  const startTime = Date.now();
  try {
    const stats = await processVerificationSlaEscalations({
      now,
      dryRun: Boolean(dryRun),
    });
    const durationMs = Date.now() - startTime;

    jobRun.status = 'success';
    jobRun.finishedAt = new Date();
    jobRun.durationMs = durationMs;
    jobRun.stats = {
      scanned: stats.scanned,
      donationsAffected: stats.newlyDueSoon + stats.newlyOverdue,
      notificationsCreated: stats.notificationsCreated,
    };
    await jobRun.save();

    return {
      skipped: false,
      dryRun: Boolean(dryRun),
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
    throw err;
  }
}

export default {
  processVerificationSlaEscalations,
  runVerificationSlaJob,
};

import env from '../config/env.js';
import ApiError from '../utils/ApiError.js';
import Donation from '../models/Donation.js';
import Medicine from '../models/Medicine.js';
import Verification from '../models/Verification.js';
import VerificationAppeal from '../models/VerificationAppeal.js';
import User from '../models/User.js';
import {
  APPEAL_STATUSES,
  AUDIT_ACTIONS,
  MEDICINE_STATUS,
  NOTIFICATION_TYPES,
  REJECTION_REASON_CODES,
  REJECTION_SOURCES,
  ROLES,
  SCREENING_CODES,
  STORAGE_CONDITION,
  VERIFICATION_DECISION,
} from '../config/constants.js';
import { calendarDaysBetweenIST } from '../utils/dates.js';
import { getDaysLeft } from './expiry.service.js';
import { notify } from './notification.service.js';
import recordAuditLog from './audit.service.js';
import { assertNoPiiInText } from '../utils/piiFilter.js';

const HARD_EXCLUDED_SCREENING_CODES = new Set([
  SCREENING_CODES.EXPIRED,
  SCREENING_CODES.SHELF_LIFE_TOO_SHORT,
  SCREENING_CODES.PACKAGING_NOT_SEALED,
  SCREENING_CODES.LOOSE_TABLETS,
  SCREENING_CODES.INJECTION_NOT_ACCEPTED,
  SCREENING_CODES.COLD_CHAIN_NOT_ACCEPTED,
  SCREENING_CODES.CONTROLLED_SUBSTANCE,
  SCREENING_CODES.BAD_STORAGE,
]);

const HARD_EXCLUDED_REJECTION_CODES = new Set([
  REJECTION_REASON_CODES.PACKAGING_COMPROMISED,
  REJECTION_REASON_CODES.SUSPECTED_COUNTERFEIT_OR_TAMPERED,
  REJECTION_REASON_CODES.STORAGE_UNRELIABLE,
]);

/**
 * Pure server-side eligibility evaluation for appealing a rejected medicine item.
 * Admin/system cannot use appeals to approve medicines or bypass safety exclusions.
 */
export const evaluateAppealEligibility = ({
  medicine,
  latestVerification = null,
  existingAppeal = null,
  now = new Date(),
}) => {
  if (!medicine) {
    return { eligible: false, code: 'ITEM_NOT_FOUND', reason: 'Medicine item not found.' };
  }

  if (existingAppeal) {
    return {
      eligible: false,
      code: 'ALREADY_APPEALED',
      reason: 'An appeal has already been submitted for this medicine item.',
    };
  }

  if (medicine.status !== MEDICINE_STATUS.REJECTED) {
    return {
      eligible: false,
      code: 'NOT_REJECTED',
      reason: 'Only rejected medicine items can be appealed.',
    };
  }

  if (medicine.rejectionSource !== REJECTION_SOURCES.PHARMACIST) {
    return {
      eligible: false,
      code: 'AUTO_SCREENING_INELIGIBLE',
      reason: 'Items rejected by automated safety screening are not eligible for appeal.',
    };
  }

  // Hard exclusions: expired / <90d shelf life / unsealed / controlled / tampered
  const daysLeft = getDaysLeft(medicine.expiryDate, now);
  if (daysLeft < env.MIN_REMAINING_SHELF_LIFE_DAYS) {
    return {
      eligible: false,
      code: 'HARD_EXCLUSION_EXPIRY',
      reason: `Expired items or items with under ${env.MIN_REMAINING_SHELF_LIFE_DAYS} days shelf life cannot be appealed.`,
    };
  }

  if (medicine.packagingCondition && medicine.packagingCondition !== 'sealed') {
    return {
      eligible: false,
      code: 'HARD_EXCLUSION_PACKAGING',
      reason: 'Unsealed or damaged packaging cannot be appealed.',
    };
  }

  if (
    medicine.storageCondition &&
    [STORAGE_CONDITION.REFRIGERATED, STORAGE_CONDITION.EXPOSED_HEAT_OR_MOISTURE].includes(
      medicine.storageCondition
    )
  ) {
    return {
      eligible: false,
      code: 'HARD_EXCLUSION_STORAGE_COLD_CHAIN',
      reason: 'Cold-chain or heat/moisture-exposed items are permanently excluded from appeals.',
    };
  }

  const screeningReasons = medicine.screening?.reasons || [];
  if (screeningReasons.some((r) => HARD_EXCLUDED_SCREENING_CODES.has(r.code))) {
    return {
      eligible: false,
      code: 'HARD_EXCLUSION_SCREENING',
      reason: 'Controlled, unsealed, or short-shelf-life items are permanently excluded from appeals.',
    };
  }

  const rejectionCode = latestVerification?.reasonCode || null;
  if (rejectionCode && HARD_EXCLUDED_REJECTION_CODES.has(rejectionCode)) {
    return {
      eligible: false,
      code: 'HARD_EXCLUSION_CLINICAL_SAFETY',
      reason: 'Items rejected for compromised packaging or suspected tampering cannot be appealed.',
    };
  }

  const decidedAt =
    latestVerification?.verifiedAt ||
    medicine.verificationState?.lastDecisionAt ||
    medicine.updatedAt;
  const appealWindowDays = Number(env.APPEAL_WINDOW_DAYS || 14);

  if (decidedAt) {
    const daysSinceDecision = calendarDaysBetweenIST(decidedAt, now);
    if (daysSinceDecision > appealWindowDays) {
      return {
        eligible: false,
        code: 'APPEAL_WINDOW_EXPIRED',
        reason: `Appeals must be submitted within ${appealWindowDays} days of the rejection decision.`,
      };
    }
  }

  return {
    eligible: true,
    code: 'ELIGIBLE',
    reason: null,
  };
};

/**
 * Submit a donor appeal request on an eligible pharmacist-rejected medicine item.
 * Never mutates Medicine.status or Donation.status.
 */
export const submitAppeal = async ({
  donationId,
  itemId,
  donorId,
  reason,
  req = null,
}) => {
  assertNoPiiInText(reason, 'Appeal reason', { allowCodes: true, checkProfanity: true });

  const donation = await Donation.findById(donationId).select('_id donorId donationCode status');
  if (!donation) {
    throw new ApiError(404, 'Donation record not found.');
  }

  if (!donation.donorId.equals(donorId)) {
    throw new ApiError(403, 'You are not authorized to appeal items on this donation.');
  }

  const medicine = await Medicine.findOne({ _id: itemId, donationId: donation._id });
  if (!medicine) {
    throw new ApiError(404, 'Medicine item not found in this donation.');
  }

  const existingAppeal = await VerificationAppeal.findOne({ itemId: medicine._id });
  if (existingAppeal) {
    throw new ApiError(409, 'An appeal has already been submitted for this medicine item.');
  }

  let latestVerification = null;
  if (medicine.verificationState?.latestVerificationId) {
    latestVerification = await Verification.findById(
      medicine.verificationState.latestVerificationId
    ).lean();
  } else {
    latestVerification = await Verification.findOne({
      medicineId: medicine._id,
      decision: VERIFICATION_DECISION.REJECTED,
    })
      .sort({ verifiedAt: -1 })
      .lean();
  }

  const now = new Date();
  const check = evaluateAppealEligibility({
    medicine,
    latestVerification,
    existingAppeal: null,
    now,
  });

  if (!check.eligible) {
    throw new ApiError(409, check.reason);
  }

  const appeal = await VerificationAppeal.create({
    donationId: donation._id,
    itemId: medicine._id,
    donorId,
    reason: reason.trim(),
    status: APPEAL_STATUSES.REQUESTED,
    rejectionCodeSnapshot: latestVerification?.reasonCode || null,
    decidedAtSnapshot:
      latestVerification?.verifiedAt || medicine.verificationState?.lastDecisionAt || now,
    history: [
      {
        status: APPEAL_STATUSES.REQUESTED,
        note: 'Donor requested eligibility review appeal.',
        by: donorId,
        at: now,
      },
    ],
  });

  await recordAuditLog({
    userId: donorId,
    action: AUDIT_ACTIONS.VERIFICATION_APPEAL_SUBMITTED,
    req,
    meta: {
      appealId: appeal._id,
      donationId: donation._id,
      donationCode: donation.donationCode,
      medicineId: medicine._id,
      rejectionCodeSnapshot: appeal.rejectionCodeSnapshot,
    },
  });

  const admins = await User.find({ role: ROLES.ADMIN, accountStatus: 'active' })
    .select('_id')
    .lean();
  for (const admin of admins) {
    await notify(admin._id, {
      type: NOTIFICATION_TYPES.VERIFICATION_APPEAL,
      i18nKey: 'notifications.adminAppealRequested',
      params: {
        donationCode: donation.donationCode,
        medicineName: medicine.name,
      },
      title: 'Verification Appeal Submitted',
      message: `A donor submitted a verification appeal for ${medicine.name} (${donation.donationCode}).`,
      link: '/admin/verification',
    });
  }

  return appeal;
};

export const getAppealsByItemIds = async (itemIds = []) => {
  if (!itemIds || itemIds.length === 0) return new Map();
  const appeals = await VerificationAppeal.find({ itemId: { $in: itemIds } }).lean();
  const map = new Map();
  for (const a of appeals) {
    map.set(String(a.itemId), a);
  }
  return map;
};

/**
 * List donor appeals for Admin Verification Oversight (sanitized: zero donor email/phone/address).
 */
export const listAppealsForAdmin = async ({ status = 'all', page = 1, limit = 15 } = {}) => {
  const pageNum = Math.max(1, parseInt(page, 10) || 1);
  const limitNum = Math.max(1, Math.min(50, parseInt(limit, 10) || 15));
  const skip = (pageNum - 1) * limitNum;

  const query = {};
  if (status && status !== 'all') {
    query.status = status;
  }

  const [rows, total] = await Promise.all([
    VerificationAppeal.find(query)
      .populate('donationId', 'donationCode pickupAddress.city')
      .populate('itemId', 'medicineId name batchNumber expiryDate status rejectionSource')
      .populate('donorId', 'firstName name city')
      .populate('reviewedBy', 'firstName name')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limitNum)
      .lean(),
    VerificationAppeal.countDocuments(query),
  ]);

  const now = new Date();
  const appeals = rows.map((row) => {
    const donorUser = row.donorId || {};
    const donorFirstName =
      donorUser.firstName || (donorUser.name ? donorUser.name.split(' ')[0] : 'Donor');
    const med = row.itemId || {};
    const reviewer = row.reviewedBy || null;

    return {
      _id: row._id,
      status: row.status,
      reason: row.reason,
      rejectionCodeSnapshot: row.rejectionCodeSnapshot,
      decidedAtSnapshot: row.decidedAtSnapshot,
      adminNote: row.adminNote,
      reviewedAt: row.reviewedAt,
      reviewedByName: reviewer
        ? reviewer.firstName || (reviewer.name ? reviewer.name.split(' ')[0] : 'Admin')
        : null,
      createdAt: row.createdAt,
      donation: row.donationId
        ? {
            _id: row.donationId._id,
            donationCode: row.donationId.donationCode,
            city: row.donationId.pickupAddress?.city || donorUser.city || 'India',
          }
        : null,
      item: med._id
        ? {
            _id: med._id,
            medicineId: med.medicineId,
            name: med.name,
            batchNumber: med.batchNumber,
            expiryDate: med.expiryDate,
            status: med.status,
            daysLeft: med.expiryDate ? getDaysLeft(med.expiryDate, now) : null,
          }
        : null,
      donor: {
        firstName: donorFirstName,
        city: row.donationId?.pickupAddress?.city || donorUser.city || 'India',
      },
      history: row.history || [],
    };
  });

  return {
    appeals,
    pagination: {
      page: pageNum,
      limit: limitNum,
      total,
      totalPages: Math.ceil(total / limitNum) || 1,
    },
  };
};

/**
 * Admin marks an appeal as strictly 'reapproval_eligible' or 'closed_ineligible'.
 * NEVER approves a medicine or changes medicine/donation statuses.
 */
export const updateAppealEligibility = async ({
  appealId,
  adminId,
  outcome,
  note,
  req = null,
}) => {
  if (
    ![
      APPEAL_STATUSES.UNDER_REVIEW,
      APPEAL_STATUSES.REAPPROVAL_ELIGIBLE,
      APPEAL_STATUSES.CLOSED_INELIGIBLE,
    ].includes(outcome)
  ) {
    throw new ApiError(
      400,
      'Outcome must strictly be under_review, reapproval_eligible, or closed_ineligible.'
    );
  }

  assertNoPiiInText(note, 'Administrator review note', { allowCodes: true, checkProfanity: true });

  const appeal = await VerificationAppeal.findById(appealId);
  if (!appeal) {
    throw new ApiError(404, 'Verification appeal not found.');
  }

  if (
    ![APPEAL_STATUSES.REQUESTED, APPEAL_STATUSES.UNDER_REVIEW].includes(appeal.status)
  ) {
    throw new ApiError(
      409,
      `Appeal has already been decided (${appeal.status}). History is append-only.`
    );
  }

  const now = new Date();
  appeal.status = outcome;
  appeal.reviewedBy = adminId;
  appeal.reviewedAt = now;
  appeal.adminNote = note.trim();
  appeal.history.push({
    status: outcome,
    note: note.trim(),
    by: adminId,
    at: now,
  });

  await appeal.save();

  const [donation, medicine] = await Promise.all([
    Donation.findById(appeal.donationId).select('donationCode').lean(),
    Medicine.findById(appeal.itemId).select('name').lean(),
  ]);

  await recordAuditLog({
    userId: adminId,
    action: AUDIT_ACTIONS.VERIFICATION_APPEAL_ELIGIBILITY_UPDATED,
    req,
    meta: {
      appealId: appeal._id,
      donationId: appeal.donationId,
      donationCode: donation?.donationCode || null,
      medicineId: appeal.itemId,
      outcome,
    },
  });

  if (outcome !== APPEAL_STATUSES.UNDER_REVIEW) {
    await notify(appeal.donorId, {
      type: NOTIFICATION_TYPES.VERIFICATION_APPEAL,
      i18nKey: 'notifications.donorAppealReviewed',
      params: {
        donationCode: donation?.donationCode || '',
        medicineName: medicine?.name || 'Medicine',
        outcome,
      },
      title:
        outcome === APPEAL_STATUSES.REAPPROVAL_ELIGIBLE
          ? 'Appeal Marked Eligible for Resubmission'
          : 'Verification Appeal Closed',
      message:
        outcome === APPEAL_STATUSES.REAPPROVAL_ELIGIBLE
          ? `Your appeal for ${medicine?.name || 'your item'} (${donation?.donationCode || ''}) was marked eligible for a fresh pharmacist review upon resubmission.`
          : `Your appeal for ${medicine?.name || 'your item'} (${donation?.donationCode || ''}) was reviewed and closed as ineligible.`,
      link: `/donor/donations/${appeal.donationId}`,
    });
  }

  return appeal;
};

export default {
  evaluateAppealEligibility,
  submitAppeal,
  getAppealsByItemIds,
  listAppealsForAdmin,
  updateAppealEligibility,
};

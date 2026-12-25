import mongoose from 'mongoose';
import {
  DONATION_STATUS,
  MEDICINE_STATUS,
  VERIFICATION_DECISION,
  REJECTION_REASON_CODES,
  REJECTION_REASON_CODES_ARRAY,
  REJECTION_REASON_LABELS,
  MORE_INFO_REQUEST_TYPES_ARRAY,
  CHECKLIST_KEYS,
  REJECTION_SOURCES,
  AUDIT_ACTIONS,
  NOTIFICATION_TYPES,
  ROLES,
  CUSTODY_EVENT_TYPES,
  RISK_LEVELS,
  VERIFICATION_SLA_STATES,
} from '../config/constants.js';
import env from '../config/env.js';
import ApiError from '../utils/ApiError.js';
import Donation from '../models/Donation.js';
import Medicine from '../models/Medicine.js';
import Verification from '../models/Verification.js';
import User from '../models/User.js';
import { notify } from './notification.service.js';
import recordAuditLog from './audit.service.js';
import { recordEvent } from './custody.service.js';
import { assessAndSaveDonationRisk } from './risk.service.js';
import { stripRiskAndHashFields } from '../utils/phash.js';
import {
  sendVerificationDecisionEmail,
  sendVerificationMoreInfoEmail,
} from './email.service.js';
import {
  decorateMedicine,
  calculatePriority,
  assertNotExpired,
  getDaysLeft,
} from './expiry.service.js';
import { nowIST, startOfDayIST } from '../utils/dates.js';
import { screenMedicine } from './screening.service.js';
import {
  initSlaForDonation,
  pauseSlaForDonation,
  resumeSlaForDonation,
  getVerificationSla,
  isWithinSla,
  resolveSlaConfig,
} from './verificationSla.service.js';
import {
  buildSmartMedicineQuery,
  getCappedMedicineCandidatePool,
  buildIndexedMedicineMatchOr,
} from './nameAlias.service.js';

/**
 * ════════════════════════════════════════════════════════════════════
 * PURE RULE FUNCTIONS (Unit-testable, independent of DB state)
 * ════════════════════════════════════════════════════════════════════
 */

/**
 * Pure status derivation for a donation based on the status of its medicine items:
 * - Any item pending -> stays 'under_verification'
 * - Else any item more_info_required -> becomes 'more_info_required'
 * - Else any item approved -> becomes 'approved'
 * - Else (all rejected / expired) -> becomes 'rejected'
 *
 * @param {Array<{ status: string }>} items
 * @returns {string} One of DONATION_STATUS
 */
export const deriveDonationStatus = (items = []) => {
  if (!Array.isArray(items) || items.length === 0) {
    return DONATION_STATUS.REJECTED;
  }

  const statuses = items.map((item) => (typeof item === 'string' ? item : item?.status));

  // 1. Any item pending -> stays under_verification
  if (statuses.includes(MEDICINE_STATUS.PENDING)) {
    return DONATION_STATUS.UNDER_VERIFICATION;
  }

  // 2. Any more_info_required -> more_info_required
  if (statuses.includes(MEDICINE_STATUS.MORE_INFO_REQUIRED)) {
    return DONATION_STATUS.MORE_INFO_REQUIRED;
  }

  // 3. Any item transferred AND any item approved or reserved -> handed_over (partial handover)
  const hasTransferred = statuses.includes(MEDICINE_STATUS.TRANSFERRED);
  const hasApprovedOrReserved =
    statuses.includes(MEDICINE_STATUS.APPROVED) || statuses.includes(MEDICINE_STATUS.RESERVED);

  if (hasTransferred && hasApprovedOrReserved) {
    return DONATION_STATUS.HANDED_OVER;
  }

  // 4. Any item transferred (and no remaining approved/reserved) -> completed
  if (hasTransferred) {
    return DONATION_STATUS.COMPLETED;
  }

  // 5. Any item approved (not yet reserved) -> approved
  if (statuses.includes(MEDICINE_STATUS.APPROVED)) {
    return DONATION_STATUS.APPROVED;
  }

  // 6. Any item reserved -> matched
  if (statuses.includes(MEDICINE_STATUS.RESERVED)) {
    return DONATION_STATUS.MATCHED;
  }

  // 7. Else all rejected / expired / cancelled -> rejected
  return DONATION_STATUS.REJECTED;
};

/**
 * Pure validator for the 6-point verification checklist.
 * Returns true ONLY if all 6 criteria are boolean true.
 *
 * @param {Record<string, boolean>} checklist
 * @returns {boolean}
 */
export const validateChecklist = (checklist = {}) => {
  if (!checklist || typeof checklist !== 'object') return false;
  return CHECKLIST_KEYS.every((key) => checklist[key] === true);
};

/**
 * Pure decision rules validator.
 * Throws ApiError (422) if required fields or business rules are violated.
 */
export const validateDecisionInput = ({
  decision,
  checklist,
  reasonCode,
  reason,
  requestedTypes,
  question,
  currentRound = 0,
}) => {
  if (!decision || !Object.values(VERIFICATION_DECISION).includes(decision)) {
    throw new ApiError(422, 'Invalid decision value.');
  }

  if (decision === VERIFICATION_DECISION.APPROVED) {
    if (!validateChecklist(checklist)) {
      throw new ApiError(
        422,
        'All six verification checklist criteria must be verified as true before approving medicine.'
      );
    }
  } else if (decision === VERIFICATION_DECISION.REJECTED) {
    if (!reasonCode || !REJECTION_REASON_CODES_ARRAY.includes(reasonCode)) {
      throw new ApiError(422, 'A valid rejection reason code is required when rejecting medicine.');
    }
    const note = (reason || '').trim();
    if (note.length < 10 || note.length > 500) {
      throw new ApiError(
        422,
        'Rejection note must be between 10 and 500 characters explaining the clinical or quality concern.'
      );
    }
  } else if (decision === VERIFICATION_DECISION.MORE_INFO_REQUESTED) {
    if (currentRound >= 3) {
      throw new ApiError(
        422,
        'Maximum 3 clarification rounds reached for this medicine. Please approve or reject.'
      );
    }
    if (!Array.isArray(requestedTypes) || requestedTypes.length === 0) {
      throw new ApiError(422, 'At least one information request type must be selected.');
    }
    const invalidType = requestedTypes.find((t) => !MORE_INFO_REQUEST_TYPES_ARRAY.includes(t));
    if (invalidType) {
      throw new ApiError(422, `Invalid request type: ${invalidType}`);
    }
    const q = (question || '').trim();
    if (q.length < 10 || q.length > 500) {
      throw new ApiError(
        422,
        'A specific clarification question between 10 and 500 characters is required.'
      );
    }
  }
  return true;
};

/**
 * ════════════════════════════════════════════════════════════════════
 * CLAIM MANAGEMENT SERVICE METHODS (Lazy Expiry, Concurrency Safe)
 * ════════════════════════════════════════════════════════════════════
 */

/**
 * Atomically claims a donation for review or extends an active claim.
 * Lazy expiry: If a previous claim expired, the new pharmacist takes it over.
 */
export const claimDonation = async ({
  donationId,
  pharmacistId,
  ttlMinutes = env.VERIFICATION_CLAIM_TTL_MINUTES || 60,
  req = null,
}) => {
  const donation = await Donation.findById(donationId);
  if (!donation) {
    throw new ApiError(404, 'Donation not found.');
  }

  if (donation.donorId && donation.donorId.equals(pharmacistId)) {
    recordAuditLog({
      userId: pharmacistId,
      action: AUDIT_ACTIONS.VERIFICATION_CLAIMED,
      req,
      meta: {
        donationId: donation._id,
        donationCode: donation.donationCode,
        denied: true,
        deniedReason: 'conflict_of_interest',
      },
    }).catch(() => {});
    throw new ApiError(403, 'Conflict of interest: you cannot review your own donation.');
  }

  // Must be in reviewable state
  if (
    ![DONATION_STATUS.UNDER_VERIFICATION, DONATION_STATUS.MORE_INFO_REQUIRED].includes(
      donation.status
    )
  ) {
    throw new ApiError(409, `Donation is not currently in verification (status: ${donation.status}).`);
  }

  const now = new Date();
  const expiresAt = new Date(now.getTime() + ttlMinutes * 60 * 1000);
  const currentClaim = donation.review || {};

  const hasActiveClaim =
    Boolean(currentClaim.claimedBy) &&
    Boolean(currentClaim.claimExpiresAt) &&
    new Date(currentClaim.claimExpiresAt) > now;

  // Active claim held by another pharmacist -> Conflict (409)
  if (hasActiveClaim && !currentClaim.claimedBy.equals(pharmacistId)) {
    const holdingPharmacist = await User.findById(currentClaim.claimedBy).select('name firstName');
    const reviewerName =
      holdingPharmacist?.firstName || holdingPharmacist?.name?.split(' ')[0] || 'Another pharmacist';
    const minutesLeft = Math.max(
      1,
      Math.ceil((new Date(currentClaim.claimExpiresAt).getTime() - now.getTime()) / 60000)
    );

    throw new ApiError(409, `Another pharmacist (${reviewerName}) is actively reviewing this donation.`, {
      claimedByName: reviewerName,
      minutesLeft,
      claimExpiresAt: currentClaim.claimExpiresAt,
    });
  }

  const isExpiredTakeover =
    Boolean(currentClaim.claimedBy) &&
    !currentClaim.claimedBy.equals(pharmacistId) &&
    !hasActiveClaim;

  // Atomic conditional update
  const updatedDonation = await Donation.findOneAndUpdate(
    {
      _id: donationId,
      $or: [
        { 'review.claimedBy': null },
        { 'review.claimedBy': pharmacistId },
        { 'review.claimExpiresAt': { $lte: now } },
        { 'review.claimExpiresAt': null },
      ],
    },
    {
      $set: {
        'review.claimedBy': pharmacistId,
        'review.claimedAt': now,
        'review.claimExpiresAt': expiresAt,
      },
    },
    { new: true }
  ).populate('review.claimedBy', 'firstName name');

  if (!updatedDonation) {
    throw new ApiError(409, 'Another pharmacist claimed this donation just now.');
  }

  // Audit logging
  await recordAuditLog({
    userId: pharmacistId,
    action: isExpiredTakeover
      ? AUDIT_ACTIONS.VERIFICATION_CLAIM_EXPIRED_TAKEOVER
      : AUDIT_ACTIONS.VERIFICATION_CLAIMED,
    req,
    meta: {
      donationId: donation._id,
      donationCode: donation.donationCode,
      claimExpiresAt: expiresAt,
      previousClaimedBy: isExpiredTakeover ? currentClaim.claimedBy : null,
    },
  });

  return {
    donationId: updatedDonation._id,
    claimedBy: pharmacistId,
    claimedAt: now,
    claimExpiresAt: expiresAt,
    isTakeover: isExpiredTakeover,
  };
};

/**
 * Releases a verification claim. Only the holding pharmacist or an admin can release.
 */
export const releaseDonation = async ({
  donationId,
  userId,
  isAdmin = false,
  reason = '',
  req = null,
}) => {
  const donation = await Donation.findById(donationId);
  if (!donation) {
    throw new ApiError(404, 'Donation not found.');
  }

  const currentClaim = donation.review || {};
  if (!currentClaim.claimedBy) {
    return { released: true, message: 'Donation was not claimed.' };
  }

  if (!isAdmin && !currentClaim.claimedBy.equals(userId)) {
    throw new ApiError(403, 'You can only release donations that you have claimed.');
  }

  const displacedPharmacistId = currentClaim.claimedBy;
  const cleanReason = typeof reason === 'string' ? reason.trim() : '';

  donation.review = {
    claimedBy: null,
    claimedAt: null,
    claimExpiresAt: null,
  };
  await donation.save();

  await recordAuditLog({
    userId,
    action: isAdmin
      ? AUDIT_ACTIONS.VERIFICATION_ADMIN_FORCE_RELEASE
      : AUDIT_ACTIONS.VERIFICATION_RELEASED,
    req,
    meta: {
      donationId: donation._id,
      donationCode: donation.donationCode,
      releasedClaimOf: displacedPharmacistId,
      ...(cleanReason ? { reason: cleanReason } : {}),
    },
  });

  if (isAdmin && displacedPharmacistId && !displacedPharmacistId.equals(userId)) {
    await notify(displacedPharmacistId, {
      type: NOTIFICATION_TYPES.VERIFICATION_SLA_ESCALATION,
      i18nKey: 'notifications.pharmacistClaimForceReleased',
      params: { donationCode: donation.donationCode },
      title: 'Verification Claim Released',
      message: `An administrator released your active review claim on donation ${donation.donationCode} back to the queue.`,
      link: '/pharmacist/verification',
    }).catch(() => {});
  }

  return { released: true, message: 'Claim released successfully.' };
};

/**
 * ════════════════════════════════════════════════════════════════════
 * MEDICINE VERIFICATION DECISION (Atomic Conditional Update & Append-Only)
 * ════════════════════════════════════════════════════════════════════
 */

export const verifyMedicine = async ({
  medicineId,
  pharmacistId,
  decision,
  checklist = {},
  reasonCode = null,
  reason = null,
  requestedTypes = [],
  question = null,
  req = null,
}) => {
  const medicine = await Medicine.findById(medicineId);
  if (!medicine) {
    throw new ApiError(404, 'Medicine record not found.');
  }

  const donation = await Donation.findById(medicine.donationId);
  if (!donation) {
    throw new ApiError(404, 'Associated donation not found.');
  }

  if (donation.donorId && donation.donorId.equals(pharmacistId)) {
    recordAuditLog({
      userId: pharmacistId,
      action: AUDIT_ACTIONS.VERIFICATION_CLAIMED,
      req,
      meta: {
        donationId: donation._id,
        donationCode: donation.donationCode,
        denied: true,
        deniedReason: 'conflict_of_interest',
      },
    }).catch(() => {});
    throw new ApiError(403, 'Conflict of interest: you cannot review your own donation.');
  }

  const now = new Date();

  // 1. Check Active Claim
  const claim = donation.review || {};
  const isClaimActive =
    Boolean(claim.claimedBy) &&
    claim.claimedBy.equals(pharmacistId) &&
    Boolean(claim.claimExpiresAt) &&
    new Date(claim.claimExpiresAt) > now;

  if (!isClaimActive) {
    throw new ApiError(
      409,
      'You must hold an active claim on this donation before submitting a verification decision.'
    );
  }

  // 2. Check Item Status
  if (medicine.status !== MEDICINE_STATUS.PENDING) {
    throw new ApiError(
      409,
      `Only pending medicine items can be reviewed (current status: ${medicine.status}).`
    );
  }

  const currentRound = medicine.verificationState?.round || 0;

  // 3. Validate Inputs
  validateDecisionInput({
    decision,
    checklist,
    reasonCode,
    reason,
    requestedTypes,
    question,
    currentRound,
  });

  // 4. If approving, verify shelf life & assert not expired
  if (decision === VERIFICATION_DECISION.APPROVED) {
    assertNotExpired(medicine, now);

    // Re-run Phase 3 auto-screening rules
    const screenResult = screenMedicine(medicine, {
      now,
      minShelfLifeDays: env.MIN_REMAINING_SHELF_LIFE_DAYS || 90,
    });

    if (screenResult.status === 'rejected') {
      const messages = screenResult.reasons.map((r) => r.message).join(' ');
      throw new ApiError(
        409,
        `Cannot approve medicine: Acceptance screening rules failed. ${messages}. Please reject with an appropriate reason.`,
        { screeningReasons: screenResult.reasons }
      );
    }
  }

  const nextRound = currentRound + 1;
  const verificationId = new mongoose.Types.ObjectId();

  // 5. Create immutable snapshot for Verification record
  const snapshot = {
    name: medicine.name,
    batchNumber: medicine.batchNumber,
    expiryDate: medicine.expiryDate,
    quantity: medicine.quantity,
    packagingCondition: medicine.packagingCondition,
  };

  const verificationPayload = {
    _id: verificationId,
    medicineId: medicine._id,
    donationId: donation._id,
    pharmacistId,
    decision,
    reasonCode: decision === VERIFICATION_DECISION.REJECTED ? reasonCode : null,
    reason:
      decision === VERIFICATION_DECISION.REJECTED
        ? reason.trim()
        : reason
        ? reason.trim()
        : null,
    requestedTypes: decision === VERIFICATION_DECISION.MORE_INFO_REQUESTED ? requestedTypes : [],
    question: decision === VERIFICATION_DECISION.MORE_INFO_REQUESTED ? question.trim() : null,
    checklist: {
      packagingIntact: Boolean(checklist.packagingIntact),
      batchReadable: Boolean(checklist.batchReadable),
      expiryValid: Boolean(checklist.expiryValid),
      storageReliable: Boolean(checklist.storageReliable),
      authenticityEstablished: Boolean(checklist.authenticityEstablished),
      policyEligible: Boolean(checklist.policyEligible),
    },
    snapshot,
    round: nextRound,
    verifiedAt: now,
  };

  // 6. Prepare atomic conditional update on Medicine (optimistic lock matching version and pending status)
  const medUpdate = {
    $set: {
      'verificationState.latestVerificationId': verificationId,
      'verificationState.round': nextRound,
      version: (medicine.version || 0) + 1,
    },
    $push: {
      statusHistory: {
        status:
          decision === VERIFICATION_DECISION.APPROVED
            ? MEDICINE_STATUS.APPROVED
            : decision === VERIFICATION_DECISION.REJECTED
            ? MEDICINE_STATUS.REJECTED
            : MEDICINE_STATUS.MORE_INFO_REQUIRED,
        note:
          decision === VERIFICATION_DECISION.APPROVED
            ? 'Approved by pharmacist'
            : decision === VERIFICATION_DECISION.REJECTED
            ? `Rejected: ${REJECTION_REASON_CODES_ARRAY.includes(reasonCode) ? REJECTION_REASON_LABELS[reasonCode] || reasonCode : reasonCode} - ${reason.trim()}`
            : `More information requested: ${question.trim()}`,
        at: now,
        by: pharmacistId,
      },
    },
  };

  if (decision === VERIFICATION_DECISION.APPROVED) {
    medUpdate.$set.status = MEDICINE_STATUS.APPROVED;
    medUpdate.$set.priority = calculatePriority(medicine.expiryDate, now);
    medUpdate.$set.rejectionReasonText = null;
    medUpdate.$set.rejectionSource = null;
    medUpdate.$set.qr = {
      identifier: medicine.medicineId,
      issuedAt: now,
    };
  } else if (decision === VERIFICATION_DECISION.REJECTED) {
    medUpdate.$set.status = MEDICINE_STATUS.REJECTED;
    medUpdate.$set.rejectionSource = REJECTION_SOURCES.PHARMACIST;
    medUpdate.$set.rejectionReasonText = `${REJECTION_REASON_LABELS[reasonCode] || reasonCode}: ${reason.trim()}`;
  } else if (decision === VERIFICATION_DECISION.MORE_INFO_REQUESTED) {
    medUpdate.$set.status = MEDICINE_STATUS.MORE_INFO_REQUIRED;
    medUpdate.$set['verificationState.moreInfo'] = {
      question: question.trim(),
      requestedTypes,
      requestedAt: now,
      requestedBy: pharmacistId,
      donorResponse: null,
    };
  }

  // 7. Execute optimistic Medicine lock, append-only Verification, CustodyEvent, and Donation rollup
  // inside one MongoDB transaction when supported. Verification records are strictly append-only
  // and never deleted on conflict.
  const descType = mongoose.connection?.client?.topology?.description?.type;
  const supportsTxn =
    mongoose.connection?.readyState === 1 &&
    (descType === 'ReplicaSetWithPrimary' || descType === 'ReplicaSetNoPrimary' || descType === 'Sharded');

  let updatedMedicine = null;
  let verification = null;
  let allItems = [];
  let derivedStatus = donation.status;
  let previousDonationStatus = donation.status;
  let hasRemainingPending = true;

  const executeLockAndRecord = async (session = null) => {
    const findOpts = session ? { new: true, session } : { new: true };
    const medRes = await Medicine.findOneAndUpdate(
      {
        _id: medicine._id,
        status: MEDICINE_STATUS.PENDING,
        version: medicine.version || 0,
      },
      medUpdate,
      findOpts
    );

    if (!medRes) {
      throw new ApiError(
        409,
        'Conflict: This medicine item was already verified or modified by a concurrent request.'
      );
    }

    let verDoc;
    if (session) {
      const createdArr = await Verification.create([verificationPayload], { session });
      verDoc = createdArr[0];
    } else {
      verDoc = await Verification.create(verificationPayload);
    }

    // 7b. Record Custody Events atomically with the verification decision
    if (decision === VERIFICATION_DECISION.APPROVED) {
      await recordEvent({
        medicineId: medicine._id,
        eventType: CUSTODY_EVENT_TYPES.PHARMACIST_APPROVED,
        actorId: pharmacistId,
        actorRole: ROLES.PHARMACIST,
        data: {
          notes: (reason || '').trim(),
          checklist,
        },
        session,
      });

      await recordEvent({
        medicineId: medicine._id,
        eventType: CUSTODY_EVENT_TYPES.QR_ISSUED,
        actorId: pharmacistId,
        actorRole: ROLES.PHARMACIST,
        data: {
          qrIdentifier: medicine.medicineId,
        },
        session,
      });
    } else if (decision === VERIFICATION_DECISION.REJECTED) {
      await recordEvent({
        medicineId: medicine._id,
        eventType: CUSTODY_EVENT_TYPES.PHARMACIST_REJECTED,
        actorId: pharmacistId,
        actorRole: ROLES.PHARMACIST,
        data: {
          reasonCode,
          reason: (reason || '').trim(),
        },
        session,
      });
    }

    // 8. Recompute Donation Status inside the same atomic unit
    const itemsList = session
      ? await Medicine.find({ donationId: donation._id }).session(session)
      : await Medicine.find({ donationId: donation._id });

    const donDoc = session
      ? await Donation.findById(donation._id).session(session)
      : donation;

    const nextDerivedStatus = deriveDonationStatus(itemsList);
    const prevDonStatus = donDoc.status;
    donDoc.status = nextDerivedStatus;

    if (nextDerivedStatus === DONATION_STATUS.REJECTED) {
      donDoc.rejectionReason = 'All medicines were rejected during pharmacist verification';
    }

    if (nextDerivedStatus === DONATION_STATUS.MORE_INFO_REQUESTED) {
      pauseSlaForDonation(donDoc, now, 'more_info_requested');
    } else if (nextDerivedStatus === DONATION_STATUS.UNDER_VERIFICATION) {
      if (!donDoc.slaDeadline) {
        initSlaForDonation(donDoc, donDoc.submittedAt || donDoc.createdAt || now);
      } else {
        donDoc.slaState = getVerificationSla(donDoc, now).state;
      }
    } else {
      donDoc.slaState = VERIFICATION_SLA_STATES.RESOLVED;
    }

    donDoc.statusHistory.push({
      status: nextDerivedStatus,
      note: `${medicine.name} ${decision.replace(/_/g, ' ')} by pharmacist`,
      at: now,
      by: pharmacistId,
    });

    const pendingLeft = itemsList.some((i) => i.status === MEDICINE_STATUS.PENDING);
    if (!pendingLeft) {
      donDoc.review = {
        claimedBy: null,
        claimedAt: null,
        claimExpiresAt: null,
      };
    }

    if (session) {
      await donDoc.save({ session });
    } else {
      await donDoc.save();
    }

    return {
      medRes,
      verDoc,
      itemsList,
      nextDerivedStatus,
      prevDonStatus,
      pendingLeft,
    };
  };

  if (supportsTxn) {
    const session = await mongoose.startSession();
    try {
      let txnResult = null;
      await session.withTransaction(async () => {
        txnResult = await executeLockAndRecord(session);
      });
      updatedMedicine = txnResult.medRes;
      verification = txnResult.verDoc;
      allItems = txnResult.itemsList;
      derivedStatus = txnResult.nextDerivedStatus;
      previousDonationStatus = txnResult.prevDonStatus;
      hasRemainingPending = txnResult.pendingLeft;
    } catch (err) {
      if (err instanceof ApiError) throw err;
      const isWriteConflict =
        err?.code === 112 ||
        (Array.isArray(err?.errorLabels) && err.errorLabels.includes('TransientTransactionError')) ||
        /WriteConflict|conflict/i.test(err?.message || '');
      if (isWriteConflict) {
        throw new ApiError(
          409,
          'Conflict: This medicine item was already verified or modified by a concurrent request.'
        );
      }
      throw err;
    } finally {
      await session.endSession();
    }
  } else {
    const seqResult = await executeLockAndRecord(null);
    updatedMedicine = seqResult.medRes;
    verification = seqResult.verDoc;
    allItems = seqResult.itemsList;
    derivedStatus = seqResult.nextDerivedStatus;
    previousDonationStatus = seqResult.prevDonStatus;
    hasRemainingPending = seqResult.pendingLeft;
  }

  // 9. Audit Logging
  let auditAction = AUDIT_ACTIONS.VERIFICATION_APPROVED;
  if (decision === VERIFICATION_DECISION.REJECTED) {
    auditAction = AUDIT_ACTIONS.VERIFICATION_REJECTED;
  } else if (decision === VERIFICATION_DECISION.MORE_INFO_REQUESTED) {
    auditAction = AUDIT_ACTIONS.VERIFICATION_MORE_INFO_REQUESTED;
  }

  await recordAuditLog({
    userId: pharmacistId,
    action: auditAction,
    req,
    meta: {
      medicineId: medicine._id,
      medicineName: medicine.name,
      donationId: donation._id,
      donationCode: donation.donationCode,
      round: nextRound,
      decision,
    },
  });

  // 10. Donor Notification & Email
  const donor = await User.findById(donation.donorId);

  if (decision === VERIFICATION_DECISION.MORE_INFO_REQUESTED) {
    await notify(donation.donorId, {
      type: NOTIFICATION_TYPES.VERIFICATION_MORE_INFO,
      i18nKey: 'notifications.verificationMoreInfo',
      params: { medicineName: medicine.name, donationCode: donation.donationCode },
      title: 'Clarification Needed',
      message: `Pharmacist requested more information for ${medicine.name}: "${question.trim().slice(0, 80)}..."`,
      link: `/donor/donations/${donation._id}`,
      push: true,
    });

    if (donor && donor.email) {
      sendVerificationMoreInfoEmail({
        to: donor.email,
        name: donor.name || donor.firstName,
        donationCode: donation.donationCode,
        donationId: donation._id,
        medicineName: medicine.name,
        question: question.trim(),
        lang: donor.preferredLanguage || 'en',
      }).catch(() => {});
    }
  } else if (!hasRemainingPending || previousDonationStatus !== derivedStatus) {
    const approvedCount = allItems.filter((i) => i.status === MEDICINE_STATUS.APPROVED).length;
    const rejectedCount = allItems.filter((i) => i.status === MEDICINE_STATUS.REJECTED).length;

    await notify(donation.donorId, {
      type:
        derivedStatus === DONATION_STATUS.APPROVED
          ? NOTIFICATION_TYPES.VERIFICATION_APPROVED
          : NOTIFICATION_TYPES.VERIFICATION_REJECTED,
      i18nKey: 'notifications.verificationComplete',
      params: { donationCode: donation.donationCode, approvedCount, rejectedCount },
      title: 'Donation Review Complete',
      message: `Donation ${donation.donationCode}: ${approvedCount} approved, ${rejectedCount} rejected.`,
      link: `/donor/donations/${donation._id}`,
      push: true,
    });

    if (donor && donor.email) {
      sendVerificationDecisionEmail({
        to: donor.email,
        name: donor.name || donor.firstName,
        donationCode: donation.donationCode,
        donationId: donation._id,
        approvedCount,
        rejectedCount,
        lang: donor.preferredLanguage || 'en',
      }).catch(() => {});
    }
  }

  return {
    medicine: updatedMedicine,
    verification,
    donationStatus: derivedStatus,
    hasRemainingPending,
  };
};

/**
 * ════════════════════════════════════════════════════════════════════
 * DONOR MORE-INFO RESPONSE FLOW
 * ════════════════════════════════════════════════════════════════════
 */

export const respondToMoreInfo = async ({
  donationId,
  itemId,
  donorId,
  message,
  storageHistory = null,
  batchNumber = null,
  req = null,
}) => {
  const donation = await Donation.findOne({ _id: donationId, donorId });
  if (!donation) {
    throw new ApiError(404, 'Donation not found.');
  }

  const medicine = await Medicine.findOne({ _id: itemId, donationId: donation._id });
  if (!medicine) {
    throw new ApiError(404, 'Medicine item not found.');
  }

  if (medicine.status !== MEDICINE_STATUS.MORE_INFO_REQUIRED) {
    throw new ApiError(
      409,
      `Item is not awaiting clarification (current status: ${medicine.status}).`
    );
  }

  const cleanMessage = (message || '').trim();
  if (cleanMessage.length < 5 || cleanMessage.length > 500) {
    throw new ApiError(422, 'Response message must be between 5 and 500 characters.');
  }

  const now = new Date();

  const applyClarificationUpdate = async (session = null) => {
    const donDoc = session
      ? await Donation.findOne({ _id: donationId, donorId }).session(session)
      : donation;
    const medDoc = session
      ? await Medicine.findOne({ _id: itemId, donationId: donDoc._id }).session(session)
      : medicine;

    // Update item
    medDoc.status = MEDICINE_STATUS.PENDING;
    medDoc.rejectionReasonText = null;
    medDoc.rejectionSource = null;

    medDoc.verificationState = medDoc.verificationState || {};
    medDoc.verificationState.moreInfo = medDoc.verificationState.moreInfo || {};
    medDoc.verificationState.moreInfo.donorResponse = {
      message: cleanMessage,
      respondedAt: now,
    };

    if (batchNumber && batchNumber.trim().length >= 3) {
      medDoc.batchNumber = batchNumber.toUpperCase().trim();
    }

    if (storageHistory && storageHistory.trim().length > 0) {
      medDoc.storageHistory = storageHistory.trim();
    }

    medDoc.statusHistory.push({
      status: MEDICINE_STATUS.PENDING,
      note: `Donor clarified: ${cleanMessage.slice(0, 100)}`,
      at: now,
      by: donorId,
    });

    medDoc.version = (medDoc.version || 0) + 1;
    if (session) {
      await medDoc.save({ session });
    } else {
      await medDoc.save();
    }

    // Recompute donation status (becomes under_verification because this item is now pending)
    const allItems = session
      ? await Medicine.find({ donationId: donDoc._id }).session(session)
      : await Medicine.find({ donationId: donDoc._id });
    const nextDerivedStatus = deriveDonationStatus(allItems);
    donDoc.status = nextDerivedStatus;

    if (nextDerivedStatus === DONATION_STATUS.UNDER_VERIFICATION) {
      resumeSlaForDonation(donDoc, now);
    }

    donDoc.statusHistory.push({
      status: nextDerivedStatus,
      note: `Donor submitted clarification for ${medDoc.name}`,
      at: now,
      by: donorId,
    });

    if (session) {
      await donDoc.save({ session });
    } else {
      await donDoc.save();
    }
    return { updatedMed: medDoc, updatedDon: donDoc };
  };

  const descType = mongoose.connection?.client?.topology?.description?.type;
  const supportsTxn =
    mongoose.connection?.readyState === 1 &&
    (descType === 'ReplicaSetWithPrimary' || descType === 'ReplicaSetNoPrimary' || descType === 'Sharded');

  let finalMed = medicine;
  let finalDon = donation;
  if (supportsTxn) {
    const session = await mongoose.startSession();
    try {
      await session.withTransaction(async () => {
        const res = await applyClarificationUpdate(session);
        finalMed = res.updatedMed;
        finalDon = res.updatedDon;
      });
    } finally {
      await session.endSession();
    }
  } else {
    const res = await applyClarificationUpdate(null);
    finalMed = res.updatedMed;
    finalDon = res.updatedDon;
  }

  // Fail-safe risk recomputation after donor clarification
  await assessAndSaveDonationRisk({
    donationId: finalDon._id,
    trigger: 'submit',
    actorId: donorId,
  });

  // Audit
  await recordAuditLog({
    userId: donorId,
    action: AUDIT_ACTIONS.DONOR_MORE_INFO_RESPONDED,
    req,
    meta: {
      donationId: finalDon._id,
      donationCode: finalDon.donationCode,
      medicineId: finalMed._id,
      medicineName: finalMed.name,
      round: finalMed.verificationState?.round,
    },
  });

  // Notify the pharmacist who requested the information
  const requestedBy = finalMed.verificationState?.moreInfo?.requestedBy;
  if (requestedBy) {
    await notify(requestedBy, {
      type: NOTIFICATION_TYPES.VERIFICATION_NEW_REQUEST,
      i18nKey: 'notifications.verificationClarificationReceived',
      params: { medicineName: finalMed.name, donationCode: finalDon.donationCode },
      title: 'Clarification Received',
      message: `Donor responded for ${finalMed.name} (${finalDon.donationCode}): "${cleanMessage.slice(0, 60)}..."`,
      link: `/pharmacist/verification/${finalDon._id}`,
      push: true,
    });
  }

  return {
    donation: stripRiskAndHashFields(finalDon),
    medicine: stripRiskAndHashFields(finalMed),
  };
};

/**
 * ════════════════════════════════════════════════════════════════════
 * PHARMACIST WORKSPACE & QUEUE QUERIES
 * ════════════════════════════════════════════════════════════════════
 */

/**
 * Real dashboard summary for the logged-in pharmacist.
 */
export const getPharmacistSummary = async (pharmacistId) => {
  const now = new Date();
  const startOfToday = startOfDayIST(now);

  // 1. Awaiting Review (donations in queue unclaimed or with expired claims)
  const awaitingReviewCount = await Donation.countDocuments({
    status: DONATION_STATUS.UNDER_VERIFICATION,
    $or: [
      { 'review.claimedBy': null },
      { 'review.claimExpiresAt': { $lt: now } },
      { 'review.claimExpiresAt': null },
    ],
  });

  // 2. In Review by Me (active claim by logged-in pharmacist)
  const inReviewByMeCount = await Donation.countDocuments({
    status: DONATION_STATUS.UNDER_VERIFICATION,
    'review.claimedBy': pharmacistId,
    'review.claimExpiresAt': { $gt: now },
  });

  // 3. Awaiting Donor Info
  const awaitingDonorInfoCount = await Donation.countDocuments({
    status: DONATION_STATUS.MORE_INFO_REQUIRED,
  });

  // 4. Decisions Today (mine)
  const decidedTodayCount = await Verification.countDocuments({
    pharmacistId,
    verifiedAt: { $gte: startOfToday },
  });

  // 5. Approved by Me
  const approvedByMeCount = await Verification.countDocuments({
    pharmacistId,
    decision: VERIFICATION_DECISION.APPROVED,
  });

  // 6. Rejected by Me
  const rejectedByMeCount = await Verification.countDocuments({
    pharmacistId,
    decision: VERIFICATION_DECISION.REJECTED,
  });

  // 7. Critical / High Expiry Items in Queue (items with status pending in active donations with daysLeft <= 90)
  const pendingDonations = (await Donation.find({
    status: DONATION_STATUS.UNDER_VERIFICATION,
  }).select('_id submittedAt createdAt slaDeadline slaPausedMs slaPauseLog status')) || [];
  const pendingDonationIds = Array.isArray(pendingDonations) ? pendingDonations.map((d) => d._id) : [];

  let overdueInQueue = 0;
  let dueSoonInQueue = 0;
  if (Array.isArray(pendingDonations)) {
    for (const pendingDon of pendingDonations) {
      const slaInfo = getVerificationSla(pendingDon, now);
      if (slaInfo.state === VERIFICATION_SLA_STATES.OVERDUE) {
        overdueInQueue++;
      } else if (slaInfo.state === VERIFICATION_SLA_STATES.DUE_SOON) {
        dueSoonInQueue++;
      }
    }
  }

  const pendingMedicines = (await Medicine.find({
    donationId: { $in: pendingDonationIds },
    status: MEDICINE_STATUS.PENDING,
  }).select('expiryDate')) || [];

  let criticalExpiryInQueue = 0;
  if (Array.isArray(pendingMedicines)) {
    for (const med of pendingMedicines) {
      const daysLeft = getDaysLeft(med.expiryDate, now);
      if (daysLeft <= 90) {
        criticalExpiryInQueue++;
      }
    }
  }

  // 8. Average review time in hours over the last 30 days
  const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
  const recentVerifications = (await Verification.find({
    pharmacistId,
    verifiedAt: { $gte: thirtyDaysAgo },
  })
    .populate('donationId', 'submittedAt createdAt slaPausedMs slaPauseLog slaDeadline status')
    .select('verifiedAt donationId decision')) || [];

  let avgReviewHoursLast30Days = null;
  let withinSlaPctLast30Days = null;
  const slaComplianceMinSample = 5;
  const validDurations = [];
  let completedDecisionsCount = 0;
  let withinSlaCount = 0;

  if (Array.isArray(recentVerifications)) {
    for (const v of recentVerifications) {
      if (v.donationId && v.donationId.submittedAt && v.verifiedAt) {
        const slaCheck = isWithinSla(v.donationId, v.verifiedAt);
        if (typeof slaCheck.activeHours === 'number' && slaCheck.activeHours >= 0) {
          validDurations.push(slaCheck.activeHours);
          if (
            v.decision === VERIFICATION_DECISION.APPROVED ||
            v.decision === VERIFICATION_DECISION.REJECTED
          ) {
            completedDecisionsCount++;
            if (slaCheck.withinSla === true) {
              withinSlaCount++;
            }
          }
        }
      }
    }
  }

  if (validDurations.length > 0) {
    const sum = validDurations.reduce((acc, h) => acc + h, 0);
    avgReviewHoursLast30Days = Math.round((sum / validDurations.length) * 10) / 10;
  }
  if (completedDecisionsCount >= slaComplianceMinSample) {
    withinSlaPctLast30Days = Math.round((withinSlaCount / completedDecisionsCount) * 100);
  }

  // Active claims held by me
  const activeClaims = await Donation.find({
    status: DONATION_STATUS.UNDER_VERIFICATION,
    'review.claimedBy': pharmacistId,
    'review.claimExpiresAt': { $gt: now },
  })
    .select('donationCode review submittedAt')
    .limit(5);

  const activeClaimsFormatted = activeClaims.map((d) => ({
    donationId: d._id,
    donationCode: d.donationCode,
    claimedAt: d.review.claimedAt,
    claimExpiresAt: d.review.claimExpiresAt,
    minutesLeft: Math.max(
      1,
      Math.ceil((new Date(d.review.claimExpiresAt).getTime() - now.getTime()) / 60000)
    ),
  }));

  // 8. Flagged donations needing extra attention in queue
  const flaggedInQueue = await Donation.countDocuments({
    status: {
      $in: [DONATION_STATUS.UNDER_VERIFICATION, DONATION_STATUS.MORE_INFO_REQUIRED],
    },
    'riskAssessment.level': { $in: [RISK_LEVELS.MEDIUM, RISK_LEVELS.HIGH] },
  });

  return {
    awaitingReview: awaitingReviewCount,
    inReviewByMe: inReviewByMeCount,
    awaitingDonorInfo: awaitingDonorInfoCount,
    decidedToday: decidedTodayCount,
    approvedByMe: approvedByMeCount,
    rejectedByMe: rejectedByMeCount,
    criticalExpiryInQueue,
    overdueInQueue,
    dueSoonInQueue,
    overdueCount: overdueInQueue,
    dueSoonCount: dueSoonInQueue,
    flaggedInQueue,
    avgReviewHoursLast30Days,
    withinSlaPctLast30Days,
    slaComplianceLast30Days: withinSlaPctLast30Days,
    slaComplianceSampleSize: completedDecisionsCount,
    slaComplianceMinSample,
    activeClaims: activeClaimsFormatted,
  };
};

/**
 * Filtered and paginated verification queue cards for pharmacists.
 * Privacy rule: NEVER returns donor phone, email, pickup address, or coordinates!
 */
export const getVerificationQueue = async ({
  tab = 'awaiting',
  priority = null,
  risk = 'all',
  sla = 'all',
  overdue = false,
  due_soon = false,
  search = '',
  sort = 'oldest',
  page = 1,
  limit = 10,
  pharmacistId,
}) => {
  const effectiveSla =
    sla && sla !== 'all'
      ? sla
      : overdue === true || overdue === 'true'
      ? VERIFICATION_SLA_STATES.OVERDUE
      : due_soon === true || due_soon === 'true'
      ? VERIFICATION_SLA_STATES.DUE_SOON
      : 'all';
  const now = new Date();
  const pageNum = Math.max(1, parseInt(page, 10) || 1);
  const limitNum = Math.max(1, Math.min(100, parseInt(limit, 10) || 10));
  const skip = (pageNum - 1) * limitNum;
  const pharmacistObjId =
    pharmacistId && mongoose.Types.ObjectId.isValid(pharmacistId)
      ? new mongoose.Types.ObjectId(pharmacistId)
      : pharmacistId;

  // Build query based on tab
  const baseQuery = {};

  if (tab === 'awaiting') {
    baseQuery.status = DONATION_STATUS.UNDER_VERIFICATION;
    baseQuery.$or = [
      { 'review.claimedBy': null },
      { 'review.claimExpiresAt': { $lt: now } },
      { 'review.claimExpiresAt': null },
    ];
  } else if (tab === 'mine') {
    baseQuery.status = DONATION_STATUS.UNDER_VERIFICATION;
    baseQuery['review.claimedBy'] = pharmacistObjId;
    baseQuery['review.claimExpiresAt'] = { $gt: now };
  } else if (tab === 'needs_info') {
    baseQuery.status = DONATION_STATUS.MORE_INFO_REQUIRED;
  } else if (tab === 'all') {
    baseQuery.status = {
      $in: [DONATION_STATUS.UNDER_VERIFICATION, DONATION_STATUS.MORE_INFO_REQUIRED],
    };
  }

  // Search by donationCode (and smart medicine name match when FEATURE_NAME_NORMALIZATION is active)
  let searchAssist = null;
  if (search && search.trim()) {
    const escaped = search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const searchRegex = new RegExp(escaped, 'i');
    if (env.FEATURE_NAME_NORMALIZATION) {
      const pool = await getCappedMedicineCandidatePool({});
      const smart = await buildSmartMedicineQuery(search, pool);
      const medOr = buildIndexedMedicineMatchOr(smart);
      const matchingMeds = await Medicine.find({ $or: medOr }).select('donationId name genericName').lean();
      const matchedDonationIds = matchingMeds.map((m) => m.donationId);
      const matchedLabels = [];
      const anyNonLiteral = matchingMeds.some((m) => {
        const nonLit = !searchRegex.test(m.name || '') && !searchRegex.test(m.genericName || '');
        if (nonLit && m.name && !matchedLabels.includes(m.name)) {
          matchedLabels.push(m.name);
        }
        return nonLit;
      });
      searchAssist = {
        includingSimilarNames: anyNonLiteral || smart.includingSimilarNames,
        matchedViaGeneric: smart.matchedViaGeneric,
        matchedTerms: Array.from(
          new Set([...(smart.similarTerms || []), ...matchedLabels])
        ).slice(0, 6),
        didYouMean: smart.didYouMean,
      };
      baseQuery.$and = [
        {
          $or: [
            { donationCode: searchRegex },
            ...(matchedDonationIds.length > 0 ? [{ _id: { $in: matchedDonationIds } }] : []),
          ],
        },
      ];
    } else {
      baseQuery.donationCode = searchRegex;
    }
  }

  // Filter for flagged donations needing extra attention (medium/high risk)
  if (risk === 'flagged') {
    baseQuery['riskAssessment.level'] = { $in: [RISK_LEVELS.MEDIUM, RISK_LEVELS.HIGH] };
  }

  const { slaHours, dueSoonHours } = resolveSlaConfig();
  const targetMs = slaHours * 3600000;
  const dueSoonCutoff = new Date(now.getTime() + dueSoonHours * 3600000);
  const legacyOverdueSubmittedCutoff = new Date(now.getTime() - targetMs);

  // Count tabs for badge counts
  const [awaitingCount, mineCount, needsInfoCount, allCount, flaggedCount, overdueCount] = await Promise.all([
    Donation.countDocuments({
      status: DONATION_STATUS.UNDER_VERIFICATION,
      $or: [
        { 'review.claimedBy': null },
        { 'review.claimExpiresAt': { $lt: now } },
        { 'review.claimExpiresAt': null },
      ],
    }),
    Donation.countDocuments({
      status: DONATION_STATUS.UNDER_VERIFICATION,
      'review.claimedBy': pharmacistObjId,
      'review.claimExpiresAt': { $gt: now },
    }),
    Donation.countDocuments({
      status: DONATION_STATUS.MORE_INFO_REQUIRED,
    }),
    Donation.countDocuments({
      status: {
        $in: [DONATION_STATUS.UNDER_VERIFICATION, DONATION_STATUS.MORE_INFO_REQUIRED],
      },
    }),
    Donation.countDocuments({
      status: {
        $in: [DONATION_STATUS.UNDER_VERIFICATION, DONATION_STATUS.MORE_INFO_REQUIRED],
      },
      'riskAssessment.level': { $in: [RISK_LEVELS.MEDIUM, RISK_LEVELS.HIGH] },
    }),
    Donation.countDocuments({
      status: DONATION_STATUS.UNDER_VERIFICATION,
      $or: [
        { slaDeadline: { $lte: now } },
        { slaDeadline: null, submittedAt: { $lte: legacyOverdueSubmittedCutoff } },
      ],
    }),
  ]);

  // Exact Asia/Kolkata calendar-day cutoffs matching calculatePriority() (30/90/180 days)
  const istStartOfToday = nowIST(now).startOf('day');
  const criticalCutoff = istStartOfToday.plus({ days: 31 }).toJSDate();
  const highCutoff = istStartOfToday.plus({ days: 91 }).toJSDate();
  const mediumCutoff = istStartOfToday.plus({ days: 181 }).toJSDate();

  // Global sort criteria (applied BEFORE $skip / $limit)
  let sortCriteria = { sortSubmittedAt: 1, _id: 1 }; // oldest first (FIFO)
  if (sort === 'newest') {
    sortCriteria = { sortSubmittedAt: -1, _id: -1 };
  } else if (sort === 'risk_first') {
    sortCriteria = { riskScore: -1, sortSubmittedAt: 1, _id: 1 };
  } else if (sort === 'expiry_soonest') {
    sortCriteria = { earliestExpiryDate: 1, sortSubmittedAt: 1, _id: 1 };
  } else if (sort === 'sla_first') {
    sortCriteria = { slaSortRank: 1, computedSlaDeadline: 1, sortSubmittedAt: 1, _id: 1 };
  }

  const pipeline = [
    { $match: baseQuery },
    {
      $lookup: {
        from: Medicine.collection.name,
        let: { did: '$_id' },
        pipeline: [
          { $match: { $expr: { $eq: ['$donationId', '$$did'] } } },
          { $project: { _id: 1, name: 1, expiryDate: 1, status: 1, priority: 1 } },
        ],
        as: 'itemDocs',
      },
    },
    {
      $addFields: {
        pendingItemDocs: {
          $filter: {
            input: '$itemDocs',
            as: 'it',
            cond: { $eq: ['$$it.status', MEDICINE_STATUS.PENDING] },
          },
        },
        sortSubmittedAt: { $ifNull: ['$submittedAt', '$createdAt'] },
        riskScore: { $ifNull: ['$riskAssessment.score', 0] },
      },
    },
    {
      $addFields: {
        urgencyPool: {
          $cond: [
            { $gt: [{ $size: '$pendingItemDocs' }, 0] },
            '$pendingItemDocs',
            '$itemDocs',
          ],
        },
      },
    },
    {
      $addFields: {
        earliestExpiryDate: {
          $ifNull: [{ $min: '$urgencyPool.expiryDate' }, new Date('9999-12-31T23:59:59.999Z')],
        },
      },
    },
    {
      $addFields: {
        effectivePriority: {
          $switch: {
            branches: [
              { case: { $lt: ['$earliestExpiryDate', criticalCutoff] }, then: 'critical' },
              { case: { $lt: ['$earliestExpiryDate', highCutoff] }, then: 'high' },
              { case: { $lt: ['$earliestExpiryDate', mediumCutoff] }, then: 'medium' },
            ],
            default: 'normal',
          },
        },
        hasOpenSlaPause: {
          $gt: [
            {
              $size: {
                $filter: {
                  input: { $ifNull: ['$slaPauseLog', []] },
                  as: 'p',
                  cond: { $not: [{ $ifNull: ['$$p.resumedAt', false] }] },
                },
              },
            },
            0,
          ],
        },
        computedSlaDeadline: {
          $ifNull: [
            '$slaDeadline',
            {
              $add: [
                '$sortSubmittedAt',
                { $add: [targetMs, { $ifNull: ['$slaPausedMs', 0] }] },
              ],
            },
          ],
        },
      },
    },
    {
      $addFields: {
        isSlaPaused: {
          $or: [
            { $eq: ['$status', DONATION_STATUS.MORE_INFO_REQUIRED] },
            '$hasOpenSlaPause',
          ],
        },
      },
    },
    {
      $addFields: {
        slaSortRank: { $cond: ['$isSlaPaused', 1, 0] },
        effectiveSlaState: {
          $cond: [
            '$isSlaPaused',
            VERIFICATION_SLA_STATES.PAUSED,
            {
              $cond: [
                { $lte: ['$computedSlaDeadline', now] },
                VERIFICATION_SLA_STATES.OVERDUE,
                {
                  $cond: [
                    { $lte: ['$computedSlaDeadline', dueSoonCutoff] },
                    VERIFICATION_SLA_STATES.DUE_SOON,
                    VERIFICATION_SLA_STATES.ON_TRACK,
                  ],
                },
              ],
            },
          ],
        },
      },
    },
  ];

  if (priority && priority !== 'all') {
    pipeline.push({ $match: { effectivePriority: priority } });
  }
  if (effectiveSla && effectiveSla !== 'all') {
    pipeline.push({ $match: { effectiveSlaState: effectiveSla } });
  }

  pipeline.push({
    $facet: {
      metadata: [{ $count: 'total' }],
      data: [
        { $sort: sortCriteria },
        { $skip: skip },
        { $limit: limitNum },
        {
          $lookup: {
            from: User.collection.name,
            localField: 'donorId',
            foreignField: '_id',
            pipeline: [{ $project: { firstName: 1, name: 1, city: 1 } }],
            as: 'donorDocs',
          },
        },
        {
          $lookup: {
            from: User.collection.name,
            localField: 'review.claimedBy',
            foreignField: '_id',
            pipeline: [{ $project: { firstName: 1, name: 1 } }],
            as: 'claimHolderDocs',
          },
        },
        {
          $project: {
            _id: 1,
            donationCode: 1,
            submittedAt: 1,
            createdAt: 1,
            pickupAddress: { city: '$pickupAddress.city' },
            status: 1,
            review: 1,
            slaPauseLog: 1,
            slaPausedMs: 1,
            slaDeadline: 1,
            slaEscalations: 1,
            riskAssessment: {
              level: '$riskAssessment.level',
            },
            items: '$itemDocs',
            donorUser: { $arrayElemAt: ['$donorDocs', 0] },
            claimUser: { $arrayElemAt: ['$claimHolderDocs', 0] },
          },
        },
      ],
    },
  });

  const aggRes = await Donation.aggregate(pipeline);
  const facet = aggRes?.[0] || { metadata: [], data: [] };
  const total = facet.metadata?.[0]?.total || 0;
  const donations = facet.data || [];

  // Map to privacy-safe queue card format
  const cards = donations.map((donation) => {
    const donorUser = donation.donorUser || {};
    const donorFirstName =
      donorUser.firstName || (donorUser.name ? donorUser.name.split(' ')[0] : 'Donor');
    const donorCity = donation.pickupAddress?.city || donorUser.city || 'India';

    const items = donation.items || [];
    const pendingItems = items.filter((i) => i.status === MEDICINE_STATUS.PENDING);

    // Find most urgent item
    let mostUrgentItem = null;
    let minDaysLeft = Infinity;

    for (const item of pendingItems.length > 0 ? pendingItems : items) {
      const daysLeft = getDaysLeft(item.expiryDate, now);
      if (daysLeft < minDaysLeft) {
        minDaysLeft = daysLeft;
        mostUrgentItem = {
          name: item.name,
          daysLeft,
          effectivePriority: calculatePriority(item.expiryDate, now),
        };
      }
    }

    // Claim state
    const currentClaim = donation.review || {};
    const isClaimActive =
      Boolean(currentClaim.claimedBy) &&
      Boolean(currentClaim.claimExpiresAt) &&
      new Date(currentClaim.claimExpiresAt) > now;

    let claimData = null;
    if (isClaimActive) {
      const claimUser = donation.claimUser || currentClaim.claimedBy;
      const claimHolderId = claimUser?._id || claimUser;
      const isClaimedByMe =
        Boolean(claimHolderId) && String(claimHolderId) === String(pharmacistId);
      const claimedFirstName =
        claimUser?.firstName || (claimUser?.name ? claimUser.name.split(' ')[0] : 'Pharmacist');

      claimData = {
        claimedByMe: Boolean(isClaimedByMe),
        claimedByName: claimedFirstName,
        expiresAt: currentClaim.claimExpiresAt,
      };
    }

    // Waiting time in hours
    const submittedAt = donation.submittedAt || donation.createdAt;
    const waitingHours = submittedAt
      ? Math.max(0, Math.floor((now.getTime() - new Date(submittedAt).getTime()) / 3600000))
      : 0;

    const riskLevel = donation.riskAssessment?.level || RISK_LEVELS.LOW;
    const isRiskFlagged = riskLevel === RISK_LEVELS.MEDIUM || riskLevel === RISK_LEVELS.HIGH;

    return {
      donationId: donation._id,
      donationCode: donation.donationCode,
      submittedAt: donation.submittedAt,
      waitingHours,
      sla: getVerificationSla(donation, now),
      donor: {
        firstName: donorFirstName,
        city: donorCity,
      },
      itemCount: items.length,
      pendingItemCount: pendingItems.length,
      mostUrgentItem,
      claim: claimData,
      status: donation.status,
      // Pharmacists only receive level + boolean flag (no score, no evidence, no donor details)
      risk: {
        level: riskLevel,
        flagged: isRiskFlagged,
      },
    };
  });

  return {
    queue: cards,
    pagination: {
      page: pageNum,
      limit: limitNum,
      total,
      totalPages: Math.ceil(total / limitNum) || 1,
    },
    counts: {
      awaiting: awaitingCount,
      mine: mineCount,
      needs_info: needsInfoCount,
      all: allCount,
      flagged: flaggedCount,
      overdue: overdueCount,
    },
    searchAssist,
  };
};

/**
 * Full review payload for a donation.
 * Privacy rule: NEVER includes pickup address (line1), coordinates, donor email, or donor phone!
 */
export const getVerificationDonationDetail = async ({ donationId, pharmacistId }) => {
  const now = new Date();

  let detailQuery = Donation.findById(donationId);
  if (typeof detailQuery?.select === 'function') {
    detailQuery = detailQuery.select('+riskAssessment');
  }

  const donation = await detailQuery
    .populate('donorId', 'firstName name city')
    .populate('review.claimedBy', 'firstName name')
    .populate({
      path: 'items',
      populate: {
        path: 'verificationState.moreInfo.requestedBy',
        select: 'firstName name pharmacyName',
      },
    });

  if (!donation) {
    throw new ApiError(404, 'Donation record not found.');
  }

  // Pharmacists must never see drafts or auto-screening-rejected donations
  if (
    [DONATION_STATUS.DRAFT, DONATION_STATUS.SCREENING_REJECTED].includes(donation.status)
  ) {
    throw new ApiError(404, 'Donation record not found.');
  }

  const donorUser = donation.donorId || {};
  const donorFirstName =
    donorUser.firstName || (donorUser.name ? donorUser.name.split(' ')[0] : 'Donor');
  const donorCity = donation.pickupAddress?.city || donorUser.city || 'India';

  // Claim State
  const currentClaim = donation.review || {};
  const isClaimActive =
    Boolean(currentClaim.claimedBy) &&
    Boolean(currentClaim.claimExpiresAt) &&
    new Date(currentClaim.claimExpiresAt) > now;

  let claimInfo = null;
  let isClaimedByMe = false;

  if (isClaimActive) {
    const claimUser = currentClaim.claimedBy;
    isClaimedByMe = claimUser && (claimUser._id ? claimUser._id.equals(pharmacistId) : claimUser.equals(pharmacistId));
    const claimedFirstName =
      claimUser?.firstName || (claimUser?.name ? claimUser.name.split(' ')[0] : 'Pharmacist');

    claimInfo = {
      isClaimedByMe,
      claimedByName: claimedFirstName,
      claimedAt: currentClaim.claimedAt,
      claimExpiresAt: currentClaim.claimExpiresAt,
      minutesLeft: Math.max(
        1,
        Math.ceil((new Date(currentClaim.claimExpiresAt).getTime() - now.getTime()) / 60000)
      ),
    };
  }

  // Waiting time
  const submittedAt = donation.submittedAt || donation.createdAt;
  const waitingHours = submittedAt
    ? Math.max(0, Math.floor((now.getTime() - new Date(submittedAt).getTime()) / 3600000))
    : 0;

  // Retrieve past Verification records for all items in this donation
  const itemIds = (donation.items || []).map((i) => i._id);
  const pastVerifications = await Verification.find({
    donationId: donation._id,
  })
    .populate('pharmacistId', 'firstName name pharmacyName')
    .sort({ verifiedAt: 1 });

  const verificationsByMedicine = new Map();
  for (const v of pastVerifications) {
    const medIdStr = v.medicineId.toString();
    if (!verificationsByMedicine.has(medIdStr)) {
      verificationsByMedicine.set(medIdStr, []);
    }
    const pharmUser = v.pharmacistId || {};
    const pharmFirstName =
      pharmUser.firstName || (pharmUser.name ? pharmUser.name.split(' ')[0] : 'Pharmacist');

    verificationsByMedicine.get(medIdStr).push({
      _id: v._id,
      round: v.round,
      decision: v.decision,
      reasonCode: v.reasonCode,
      reasonLabel: v.reasonCode ? REJECTION_REASON_LABELS[v.reasonCode] || v.reasonCode : null,
      reason: v.reason,
      requestedTypes: v.requestedTypes || [],
      question: v.question,
      checklist: v.checklist,
      verifiedAt: v.verifiedAt,
      pharmacist: {
        firstName: pharmFirstName,
        pharmacyName: pharmUser.pharmacyName || null,
      },
    });
  }

  // Format Items (decorate with live expiry and strip storedName from photos)
  const formattedItems = (donation.items || []).map((item) => {
    const decorated = decorateMedicine(item, now);

    // Sanitize photos: originalName, mimeType, size, uploadedAt (NO storedName!)
    const safePhotos = (item.photos || []).map((p) => ({
      _id: p._id,
      originalName: p.originalName,
      mimeType: p.mimeType,
      size: p.size,
      uploadedAt: p.uploadedAt,
      qualityFlags: Array.isArray(p.qualityFlags) ? p.qualityFlags : [],
    }));

    const previousVerifications = verificationsByMedicine.get(item._id.toString()) || [];
    const itemSlaStatus =
      item.status === MEDICINE_STATUS.MORE_INFO_REQUIRED
        ? DONATION_STATUS.MORE_INFO_REQUIRED
        : item.status === MEDICINE_STATUS.PENDING
        ? DONATION_STATUS.UNDER_VERIFICATION
        : DONATION_STATUS.APPROVED;
    const itemSla = getVerificationSla(
      {
        status: itemSlaStatus,
        submittedAt: donation.submittedAt || donation.createdAt,
        slaDeadline: donation.slaDeadline,
        slaPausedMs: donation.slaPausedMs,
        slaPauseLog: donation.slaPauseLog,
      },
      now
    );

    return {
      _id: item._id,
      medicineId: item.medicineId,
      name: item.name,
      genericName: item.genericName,
      manufacturer: item.manufacturer,
      batchNumber: item.batchNumber,
      manufacturingDate: item.manufacturingDate,
      expiryDate: item.expiryDate,
      quantity: item.quantity,
      unit: item.unit,
      unitsPerPack: item.unitsPerPack,
      medicineType: item.medicineType,
      ...(env.FEATURE_CATEGORIES
        ? {
            category: item.category || null,
            categorySource: item.categorySource || null,
          }
        : {}),
      packagingCondition: item.packagingCondition,
      storageCondition: item.storageCondition,
      storageHistory: item.storageHistory,
      isPrescriptionOnly: item.isPrescriptionOnly,
      status: item.status,
      rejectionReasonText: item.rejectionReasonText,
      version: item.version,
      priority: item.priority,
      screening: item.screening,
      photos: safePhotos,
      daysLeft: decorated.daysLeft,
      isExpired: decorated.isExpired,
      effectivePriority: decorated.effectivePriority,
      expiryLabel: decorated.expiryLabel,
      sla: itemSla,
      verificationState: item.verificationState,
      previousVerifications,
    };
  });

  const rawRiskLevel = donation.riskAssessment?.level;
  const pharmacistRisk =
    rawRiskLevel === RISK_LEVELS.MEDIUM || rawRiskLevel === RISK_LEVELS.HIGH
      ? {
          level: rawRiskLevel,
          signals: (donation.riskAssessment.signals || []).map((s) => ({
            code: s.code,
            message: s.message,
          })),
        }
      : null;

  return {
    donation: {
      _id: donation._id,
      donationCode: donation.donationCode,
      status: donation.status,
      submittedAt: donation.submittedAt,
      waitingHours,
      sla: getVerificationSla(donation, now),
      declarations: donation.declarations,
      notes: donation.notes,
      donor: {
        firstName: donorFirstName,
        city: donorCity,
      },
      claim: claimInfo,
      isClaimedByMe,
      isReadOnly: !isClaimedByMe,
      risk: pharmacistRisk,
      items: formattedItems,
    },
  };
};

/**
 * Pharmacist's past decisions history.
 */
export const getPharmacistHistory = async ({
  pharmacistId,
  decision = null,
  search = '',
  from = null,
  to = null,
  page = 1,
  limit = 10,
}) => {
  const pageNum = Math.max(1, parseInt(page, 10) || 1);
  const limitNum = Math.max(1, Math.min(100, parseInt(limit, 10) || 10));
  const skip = (pageNum - 1) * limitNum;

  const query = { pharmacistId };

  if (decision && decision !== 'all') {
    query.decision = decision;
  }

  if (from || to) {
    query.verifiedAt = {};
    if (from) query.verifiedAt.$gte = new Date(from);
    if (to) query.verifiedAt.$lte = new Date(to);
  }

  if (search && search.trim()) {
    query.$or = [
      { 'snapshot.name': new RegExp(search.trim(), 'i') },
      { 'snapshot.batchNumber': new RegExp(search.trim(), 'i') },
    ];
  }

  const [records, total] = await Promise.all([
    Verification.find(query)
      .populate('donationId', 'donationCode')
      .populate('medicineId', 'name batchNumber expiryDate unit quantity')
      .sort({ verifiedAt: -1 })
      .skip(skip)
      .limit(limitNum),
    Verification.countDocuments(query),
  ]);

  const history = records.map((v) => ({
    _id: v._id,
    medicineId: v.medicineId?._id || v.medicineId,
    medicineName: v.snapshot?.name || v.medicineId?.name || 'Medicine',
    batchNumber: v.snapshot?.batchNumber || v.medicineId?.batchNumber || '—',
    donationCode: v.donationId?.donationCode || '—',
    donationId: v.donationId?._id || v.donationId,
    decision: v.decision,
    reasonCode: v.reasonCode,
    reasonLabel: v.reasonCode ? REJECTION_REASON_LABELS[v.reasonCode] || v.reasonCode : null,
    reason: v.reason,
    round: v.round,
    verifiedAt: v.verifiedAt,
  }));

  return {
    history,
    pagination: {
      page: pageNum,
      limit: limitNum,
      total,
      totalPages: Math.ceil(total / limitNum) || 1,
    },
  };
};

/**
 * ════════════════════════════════════════════════════════════════════
 * ADMIN VERIFICATION AUDIT & MANAGEMENT
 * ════════════════════════════════════════════════════════════════════
 */

export const getAdminVerificationLog = async ({
  decision = null,
  pharmacistId = null,
  search = '',
  from = null,
  to = null,
  page = 1,
  limit = 20,
}) => {
  const pageNum = Math.max(1, parseInt(page, 10) || 1);
  const limitNum = Math.max(1, Math.min(100, parseInt(limit, 10) || 20));
  const skip = (pageNum - 1) * limitNum;

  const query = {};

  if (decision && decision !== 'all') query.decision = decision;
  if (pharmacistId) query.pharmacistId = pharmacistId;

  if (from || to) {
    query.verifiedAt = {};
    if (from) query.verifiedAt.$gte = new Date(from);
    if (to) query.verifiedAt.$lte = new Date(to);
  }

  if (search && search.trim()) {
    query.$or = [
      { 'snapshot.name': new RegExp(search.trim(), 'i') },
      { 'snapshot.batchNumber': new RegExp(search.trim(), 'i') },
    ];
  }

  const [records, total] = await Promise.all([
    Verification.find(query)
      .populate('pharmacistId', 'name firstName email pharmacyName licenseNumber')
      .populate('donationId', 'donationCode')
      .sort({ verifiedAt: -1 })
      .skip(skip)
      .limit(limitNum),
    Verification.countDocuments(query),
  ]);

  const log = records.map((v) => ({
    _id: v._id,
    donationId: v.donationId?._id || v.donationId,
    donationCode: v.donationId?.donationCode || '—',
    medicineId: v.medicineId,
    medicineName: v.snapshot?.name || 'Medicine',
    batchNumber: v.snapshot?.batchNumber || '—',
    pharmacist: {
      _id: v.pharmacistId?._id,
      name: v.pharmacistId?.name || 'Pharmacist',
      email: v.pharmacistId?.email,
      pharmacyName: v.pharmacistId?.pharmacyName,
      licenseNumber: v.pharmacistId?.licenseNumber,
    },
    decision: v.decision,
    reasonCode: v.reasonCode,
    reasonLabel: v.reasonCode ? REJECTION_REASON_LABELS[v.reasonCode] || v.reasonCode : null,
    reason: v.reason,
    checklist: v.checklist,
    snapshot: v.snapshot,
    round: v.round,
    verifiedAt: v.verifiedAt,
  }));

  return {
    log,
    pagination: {
      page: pageNum,
      limit: limitNum,
      total,
      totalPages: Math.ceil(total / limitNum) || 1,
    },
  };
};

export const getAdminVerificationSummary = async () => {
  const now = new Date();
  const startOfToday = startOfDayIST(now);
  const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);

  // Pending in queue
  const pendingInQueue = await Donation.countDocuments({
    status: DONATION_STATUS.UNDER_VERIFICATION,
  });

  // Oldest waiting donation (pause-adjusted active hours)
  const oldestDonation = await Donation.findOne({
    status: DONATION_STATUS.UNDER_VERIFICATION,
  })
    .sort({ submittedAt: 1 })
    .select('submittedAt createdAt slaDeadline slaPausedMs slaPauseLog status');

  const oldestWaitingHours =
    oldestDonation && (oldestDonation.submittedAt || oldestDonation.createdAt)
      ? Math.max(0, Math.floor(getVerificationSla(oldestDonation, now).activeWaitingHours))
      : 0;

  // Decisions today
  const decisionsToday = await Verification.countDocuments({
    verifiedAt: { $gte: startOfToday },
  });

  // 30-day approval rate
  const [totalDecisions30Days, approved30Days] = await Promise.all([
    Verification.countDocuments({
      verifiedAt: { $gte: thirtyDaysAgo },
      decision: { $in: [VERIFICATION_DECISION.APPROVED, VERIFICATION_DECISION.REJECTED] },
    }),
    Verification.countDocuments({
      verifiedAt: { $gte: thirtyDaysAgo },
      decision: VERIFICATION_DECISION.APPROVED,
    }),
  ]);

  const approvalRate30Days =
    totalDecisions30Days > 0
      ? Math.round((approved30Days / totalDecisions30Days) * 1000) / 10
      : 100;

  // Currently active claims in progress
  const activeClaimDonations = await Donation.find({
    status: DONATION_STATUS.UNDER_VERIFICATION,
    'review.claimedBy': { $ne: null },
    'review.claimExpiresAt': { $gt: now },
  })
    .populate('review.claimedBy', 'name firstName email pharmacyName phone')
    .select('donationCode review submittedAt');

  const activeClaims = activeClaimDonations.map((d) => ({
    donationId: d._id,
    donationCode: d.donationCode,
    submittedAt: d.submittedAt,
    claimedAt: d.review.claimedAt,
    claimExpiresAt: d.review.claimExpiresAt,
    minutesLeft: Math.max(
      1,
      Math.ceil((new Date(d.review.claimExpiresAt).getTime() - now.getTime()) / 60000)
    ),
    pharmacist: {
      _id: d.review.claimedBy?._id,
      name: d.review.claimedBy?.name || 'Pharmacist',
      email: d.review.claimedBy?.email,
      pharmacyName: d.review.claimedBy?.pharmacyName,
    },
  }));

  // Active verification donations for SLA visibility table (overdue & due_soon only; zero donor PII)
  const queueDonations = await Donation.find({
    status: DONATION_STATUS.UNDER_VERIFICATION,
  })
    .populate('review.claimedBy', 'firstName name')
    .select('_id donationCode status submittedAt createdAt slaDeadline slaPausedMs slaPauseLog review');

  const queueIds = queueDonations.map((d) => d._id);
  const queuePendingMeds = queueIds.length
    ? await Medicine.find({ donationId: { $in: queueIds }, status: MEDICINE_STATUS.PENDING }).select(
        'donationId expiryDate'
      )
    : [];

  const minDaysByDonation = new Map();
  for (const med of queuePendingMeds) {
    const did = String(med.donationId);
    const dl = getDaysLeft(med.expiryDate, now);
    if (!minDaysByDonation.has(did) || dl < minDaysByDonation.get(did)) {
      minDaysByDonation.set(did, dl);
    }
  }

  const urgentExpiryDays = Number(env.ROUTING_URGENT_DAYS || 45);
  let overdueCount = 0;
  let dueSoonCount = 0;
  const overdueAndDueSoon = [];

  for (const don of queueDonations) {
    const sla = getVerificationSla(don, now);
    if (sla.state === VERIFICATION_SLA_STATES.OVERDUE) {
      overdueCount++;
    } else if (sla.state === VERIFICATION_SLA_STATES.DUE_SOON) {
      dueSoonCount++;
    } else {
      continue;
    }

    const rev = don.review || {};
    const claimActive =
      Boolean(rev.claimedBy) && Boolean(rev.claimExpiresAt) && new Date(rev.claimExpiresAt) > now;
    const minDaysLeft = minDaysByDonation.has(String(don._id))
      ? minDaysByDonation.get(String(don._id))
      : null;

    overdueAndDueSoon.push({
      donationId: don._id,
      donationCode: don.donationCode,
      submittedAt: don.submittedAt,
      sla,
      minDaysLeft,
      isExpiringUrgent: minDaysLeft !== null && minDaysLeft <= urgentExpiryDays,
      activeClaim: claimActive
        ? {
            claimedByName:
              rev.claimedBy?.firstName ||
              (rev.claimedBy?.name ? rev.claimedBy.name.split(' ')[0] : 'Pharmacist'),
            claimExpiresAt: rev.claimExpiresAt,
            minutesLeft: Math.max(
              1,
              Math.ceil((new Date(rev.claimExpiresAt).getTime() - now.getTime()) / 60000)
            ),
          }
        : null,
    });
  }

  overdueAndDueSoon.sort((a, b) => {
    const aDead = a.sla?.deadlineAt ? new Date(a.sla.deadlineAt).getTime() : 0;
    const bDead = b.sla?.deadlineAt ? new Date(b.sla.deadlineAt).getTime() : 0;
    return aDead - bDead;
  });

  // 30-day platform SLA compliance (denominator >= 5 completed decisions)
  const platformRecentDecisions = await Verification.find({
    verifiedAt: { $gte: thirtyDaysAgo },
    decision: { $in: [VERIFICATION_DECISION.APPROVED, VERIFICATION_DECISION.REJECTED] },
  })
    .populate('donationId', 'submittedAt createdAt slaPausedMs slaPauseLog slaDeadline status')
    .select('verifiedAt donationId decision');

  const slaComplianceMinSample = 5;
  let slaSampleCount = 0;
  let slaWithinCount = 0;
  if (Array.isArray(platformRecentDecisions)) {
    for (const v of platformRecentDecisions) {
      if (v.donationId && (v.donationId.submittedAt || v.donationId.createdAt) && v.verifiedAt) {
        const slaCheck = isWithinSla(v.donationId, v.verifiedAt);
        if (typeof slaCheck.withinSla === 'boolean') {
          slaSampleCount++;
          if (slaCheck.withinSla) slaWithinCount++;
        }
      }
    }
  }

  const slaComplianceLast30Days =
    slaSampleCount >= slaComplianceMinSample
      ? Math.round((slaWithinCount / slaSampleCount) * 100)
      : null;

  return {
    pendingInQueue,
    oldestWaitingHours,
    decisionsToday,
    approvalRate30Days,
    slaComplianceLast30Days,
    slaComplianceSampleSize: slaSampleCount,
    slaComplianceMinSample,
    activeClaims,
    slaCounts: {
      overdue: overdueCount,
      dueSoon: dueSoonCount,
    },
    overdueAndDueSoon: overdueAndDueSoon.slice(0, 50),
  };
};

export default {
  deriveDonationStatus,
  validateChecklist,
  validateDecisionInput,
  claimDonation,
  releaseDonation,
  verifyMedicine,
  respondToMoreInfo,
  getPharmacistSummary,
  getVerificationQueue,
  getVerificationDonationDetail,
  getPharmacistHistory,
  getAdminVerificationLog,
  getAdminVerificationSummary,
};

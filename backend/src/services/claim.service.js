import mongoose from 'mongoose';
import ApiError from '../utils/ApiError.js';
import Claim from '../models/Claim.js';
import Donation from '../models/Donation.js';
import Medicine from '../models/Medicine.js';
import Organization from '../models/Organization.js';
import Request from '../models/Request.js';
import User from '../models/User.js';
import { notify } from './notification.service.js';
import {
  CLAIM_STATUS,
  CLAIM_INITIATOR,
  MEDICINE_STATUS,
  DONATION_STATUS,
  REQUEST_STATUS,
  ORG_STATUS,
  ROLES,
  AUDIT_ACTIONS,
  NOTIFICATION_TYPES,
  MAX_RADIUS_KM,
  MAX_PENDING_CLAIMS_PER_ORG,
  CLAIM_RESPONSE_TTL_HOURS,
  CUSTODY_EVENT_TYPES,
} from '../config/constants.js';
import env from '../config/env.js';
import { generateClaimCode } from '../utils/generateId.js';
import { haversineKm, scoreMatch } from '../utils/geo.js';
import { getMergedAliasMap } from './nameAlias.service.js';
import { recordAuditLog } from './audit.service.js';
import { deriveDonationStatus } from './verification.service.js';
import { recordEvent } from './custody.service.js';
import { createTransferForClaim, cancelTransferForClaim } from './transfer.service.js';
import { withTransaction } from '../utils/withTransaction.js';
import { enqueueOutboxEvent, flushOutboxBestEffort } from './outbox.service.js';
import { maybeInjectFailure } from '../utils/testFailureHook.js';

/**
 * Finds the best matching OPEN requirement for a set of claimed medicines using
 * canonical `medicineKey` and curated/admin `genericKey` matching (AI assists, never auto-links).
 */
export const suggestMatchingRequirementForClaim = ({
  meds = [],
  openRequirements = [],
  aliasMap = null,
} = {}) => {
  let best = null;
  let bestScore = 0;

  for (const reqDoc of openRequirements) {
    for (const med of meds) {
      const scored = scoreMatch(med, reqDoc, { distanceKm: 0, maxRadiusKm: 20, aliasMap });
      const hasNameReason = scored.reasons.some(
        (r) => r.startsWith('Exact match:') || r.startsWith('Same active ingredient:')
      );
      if (hasNameReason && scored.score > bestScore) {
        bestScore = scored.score;
        best = {
          requirementId: reqDoc._id,
          medicineName: reqDoc.medicineName,
          genericKey: reqDoc.genericKey || null,
          reason:
            scored.reasons.find(
              (r) => r.startsWith('Same active ingredient:') || r.startsWith('Exact match:')
            ) || null,
          score: scored.score,
        };
      }
    }
  }

  return best;
};

/**
 * Creates a new Claim (initiated by either an NGO or a Donor).
 */
export const createClaim = async ({
  user,
  donationId,
  medicineIds,
  organizationId = null,
  requirementId = null,
  message = '',
  req = null,
}) => {
  // 1. Fetch donation and verify existence
  const donation = await Donation.findById(donationId);
  if (!donation) {
    throw new ApiError(404, 'Donation not found.');
  }

  if (
    [DONATION_STATUS.DRAFT, DONATION_STATUS.REJECTED, DONATION_STATUS.CANCELLED].includes(
      donation.status
    )
  ) {
    throw new ApiError(400, `Cannot create a claim on a donation with status '${donation.status}'.`);
  }

  // 2. Identify initiator role and target organization
  let initiatedBy;
  let targetOrgId;

  if (user.role === ROLES.NGO) {
    initiatedBy = CLAIM_INITIATOR.NGO;
    if (!user.organizationId) {
      throw new ApiError(403, 'User is not linked to any organization.');
    }
    targetOrgId = user.organizationId;

    // Check NGO pending claims limit
    const pendingCount = await Claim.countDocuments({
      organizationId: targetOrgId,
      status: CLAIM_STATUS.PENDING,
    });
    if (pendingCount >= MAX_PENDING_CLAIMS_PER_ORG) {
      throw new ApiError(
        400,
        `Your organization already has ${pendingCount} pending claims. Maximum allowed is ${MAX_PENDING_CLAIMS_PER_ORG}.`
      );
    }
  } else if (user.role === ROLES.DONOR) {
    initiatedBy = CLAIM_INITIATOR.DONOR;
    if (!donation.donorId.equals(user._id)) {
      throw new ApiError(403, 'You can only offer your own donations.');
    }
    if (!organizationId) {
      throw new ApiError(400, 'Target organizationId is required when initiating an offer.');
    }
    targetOrgId = organizationId;
  } else {
    throw new ApiError(403, 'Only NGOs and Donors can initiate claims.');
  }

  // 3. Fetch Organization and verify
  const org = await Organization.findById(targetOrgId);
  if (!org) {
    throw new ApiError(404, 'Target organization not found.');
  }
  if (org.verificationStatus !== ORG_STATUS.VERIFIED) {
    throw new ApiError(400, 'Organization must be verified before participating in claims.');
  }

  // 4. Calculate Distance and verify within max radius (default 500 km)
  const maxAllowedRadiusKm =
    (env.GEO_RADII_KM?.length ? Math.max(...env.GEO_RADII_KM) : env.MAX_RADIUS_KM) ||
    MAX_RADIUS_KM;
  const distanceKm = haversineKm(donation.location, org.location);
  if (distanceKm > maxAllowedRadiusKm) {
    throw new ApiError(
      422,
      `Distance between donation and organization is ${distanceKm} km, which exceeds the maximum limit of ${maxAllowedRadiusKm} km.`
    );
  }

  // 5. Check duplicate active claims between org & donation
  const activeClaim = await Claim.findOne({
    organizationId: org._id,
    donationId: donation._id,
    status: { $in: [CLAIM_STATUS.PENDING, CLAIM_STATUS.ACCEPTED] },
  });
  if (activeClaim) {
    throw new ApiError(
      409,
      `An active claim (${activeClaim.claimCode}) already exists between this organization and donation.`
    );
  }

  // 6. Check decline cooldown (24 hours)
  const recentDecline = await Claim.findOne({
    organizationId: org._id,
    donationId: donation._id,
    status: CLAIM_STATUS.DECLINED,
    respondedAt: { $gte: new Date(Date.now() - 24 * 60 * 60 * 1000) },
  });
  if (recentDecline) {
    throw new ApiError(
      400,
      'A previous claim on this donation was declined recently. Please wait 24 hours before submitting a new claim.'
    );
  }

  // 7. Validate medicine items
  const meds = await Medicine.find({
    _id: { $in: medicineIds },
    donationId: donation._id,
  });

  if (meds.length !== medicineIds.length) {
    throw new ApiError(400, 'One or more selected medicines do not belong to this donation.');
  }

  const now = new Date();
  for (const med of meds) {
    if (med.status !== MEDICINE_STATUS.APPROVED) {
      throw new ApiError(
        400,
        `Medicine '${med.name}' is not approved for matching (current status: ${med.status}).`
      );
    }
    if (med.reservation?.claimId) {
      throw new ApiError(400, `Medicine '${med.name}' is already reserved for another claim.`);
    }
    if (new Date(med.expiryDate) <= now) {
      throw new ApiError(400, `Medicine '${med.name}' has expired and cannot be claimed.`);
    }
  }

  // 7b. Compute assistive canonical requirement link suggestion (read-only hint when no requirementId specified)
  let requirementMatchNote = '';
  let suggestedRequirement = null;
  if (env.FEATURE_NAME_NORMALIZATION) {
    try {
      const aliasMap = await getMergedAliasMap();
      if (requirementId) {
        const linkedReq = await Request.findById(requirementId)
          .select('medicineName genericName medicineKey genericKey urgency')
          .lean();
        if (linkedReq) {
          const bestLinked = suggestMatchingRequirementForClaim({
            meds,
            openRequirements: [linkedReq],
            aliasMap,
          });
          if (bestLinked?.reason) {
            requirementMatchNote = ` (${bestLinked.reason})`;
          }
        }
      } else {
        const openReqs = await Request.find({
          organizationId: targetOrgId,
          status: REQUEST_STATUS.OPEN,
        })
          .select('_id medicineName genericName medicineKey genericKey urgency')
          .limit(30)
          .lean();
        suggestedRequirement = suggestMatchingRequirementForClaim({
          meds,
          openRequirements: openReqs,
          aliasMap,
        });
      }
    } catch (_err) {
      suggestedRequirement = null;
    }
  }

  // 8. Snapshot items
  const itemsSnapshot = meds.map((m) => ({
    medicineId: m._id,
    name: m.name,
    batchNumber: m.batchNumber,
    expiryDate: m.expiryDate,
    quantity: m.quantity,
    unit: m.unit,
  }));

  // 9. Generate Claim Code and Expiry Date
  const claimCode = await generateClaimCode();
  const expiresAt = new Date(Date.now() + CLAIM_RESPONSE_TTL_HOURS * 60 * 60 * 1000);

  // 10. Create Claim
  const claim = await Claim.create({
    claimCode,
    donationId: donation._id,
    organizationId: org._id,
    donorId: donation.donorId,
    medicineIds,
    itemsSnapshot,
    initiatedBy,
    initiatedByUserId: user._id,
    requirementId: requirementId || null,
    message,
    status: CLAIM_STATUS.PENDING,
    statusHistory: [
      {
        status: CLAIM_STATUS.PENDING,
        note:
          (initiatedBy === CLAIM_INITIATOR.NGO
            ? `Requested by NGO ${org.name}`
            : 'Offered by donor') + requirementMatchNote,
        at: new Date(),
        by: user._id,
      },
    ],
    expiresAt,
    distanceKm,
  });

  // 11. Send Notifications
  if (initiatedBy === CLAIM_INITIATOR.NGO) {
    // Notify Donor
    await notify(donation.donorId, {
      type: NOTIFICATION_TYPES.MATCH_REQUEST_RECEIVED,
      i18nKey: 'notifications.matchRequestReceived',
      params: { orgName: org.name, donationCode: donation.donationCode },
      title: 'New Medicine Request Received',
      message: `${org.name} has requested medicines from your donation ${donation.donationCode}.`,
      link: '/donor/matches',
      push: true,
    });
  } else {
    // Notify NGO primary user / organization contact
    const orgUser = await User.findOne({ organizationId: org._id, role: ROLES.NGO });
    if (orgUser) {
      await notify(orgUser._id, {
        type: NOTIFICATION_TYPES.MATCH_OFFER_RECEIVED,
        i18nKey: 'notifications.matchOfferReceived',
        params: { donationCode: donation.donationCode },
        title: 'New Medicine Offer Received',
        message: `A donor has offered medicines for your organization (Donation ${donation.donationCode}).`,
        link: '/ngo/matches',
        push: true,
      });
    }
  }

  // 12. Record Audit Log
  await recordAuditLog({
    userId: user._id,
    action: AUDIT_ACTIONS.CLAIM_CREATED,
    req,
    meta: {
      claimId: claim._id,
      claimCode,
      donationId: donation._id,
      organizationId: org._id,
      initiatedBy,
    },
  });

  if (suggestedRequirement) {
    claim.set('suggestedRequirement', suggestedRequirement, { strict: false });
  }

  return claim;
};

/**
 * Accepts a pending claim. Atomically reserves medicine items and supersedes any conflicting claims.
 */
export const acceptClaim = async ({ claimId, user, note = '', req = null }) => {
  const claim = await Claim.findById(claimId);
  if (!claim) {
    throw new ApiError(404, 'Claim not found.');
  }

  if (claim.status !== CLAIM_STATUS.PENDING) {
    throw new ApiError(400, `Cannot accept claim with status '${claim.status}'.`);
  }

  // Check TTL expiry
  if (new Date(claim.expiresAt) <= new Date()) {
    claim.status = CLAIM_STATUS.EXPIRED;
    claim.statusHistory.push({
      status: CLAIM_STATUS.EXPIRED,
      note: 'Response window expired before acceptance',
      at: new Date(),
    });
    await claim.save();
    throw new ApiError(400, 'This claim has expired and can no longer be accepted.');
  }

  // Authorize responder
  const isAdmin = user.role === ROLES.ADMIN;
  if (!isAdmin) {
    if (claim.initiatedBy === CLAIM_INITIATOR.NGO) {
      // Must be donor
      if (!user._id.equals(claim.donorId)) {
        throw new ApiError(403, 'Only the donor can accept this NGO request.');
      }
    } else {
      // Must be NGO
      if (
        user.role !== ROLES.NGO ||
        !user.organizationId ||
        !user.organizationId.equals(claim.organizationId)
      ) {
        throw new ApiError(403, 'Only the targeted NGO organization can accept this donor offer.');
      }
    }
  }

  // Execute multi-collection reservation, claim acceptance, donation rollup,
  // requirement fulfillment, supersession, and transfer creation in one ACID transaction.
  const now = new Date();
  const sortedMedIds = [...claim.medicineIds].sort((a, b) =>
    String(a).localeCompare(String(b))
  );

  const {
    acceptedClaim,
    transfer,
    supersededClaims,
    fulfilledRequirement,
    acceptedOutbox,
  } = await withTransaction(
    async (session) => {
      const findOpts = { new: true };
      if (session) findOpts.session = session;

      const reservedMeds = [];
      for (const medId of sortedMedIds) {
        const updated = await Medicine.findOneAndUpdate(
          {
            _id: medId,
            donationId: claim.donationId,
            status: MEDICINE_STATUS.APPROVED,
            reservation: null,
            expiryDate: { $gt: now },
          },
          {
            $set: {
              status: MEDICINE_STATUS.RESERVED,
              reservation: {
                claimId: claim._id,
                organizationId: claim.organizationId,
                reservedAt: now,
              },
            },
          },
          findOpts
        );

        if (!updated) {
          if (!session && reservedMeds.length > 0) {
            await Medicine.updateMany(
              { _id: { $in: reservedMeds }, 'reservation.claimId': claim._id },
              { $set: { status: MEDICINE_STATUS.APPROVED, reservation: null } }
            );
          }
          throw new ApiError(
            409,
            'One or more medicines are no longer available, already reserved, or expired.'
          );
        }

        reservedMeds.push(medId);
        if (reservedMeds.length === 1) {
          await maybeInjectFailure('claim.accept.after_first_reservation', {
            claimId: claim._id,
            reservedCount: reservedMeds.length,
          });
        }
      }

      const accClaim = await Claim.findOneAndUpdate(
        { _id: claim._id, status: CLAIM_STATUS.PENDING },
        {
          $set: {
            status: CLAIM_STATUS.ACCEPTED,
            respondedAt: now,
            respondedBy: user._id,
            responseNote: note,
          },
          $push: {
            statusHistory: {
              status: CLAIM_STATUS.ACCEPTED,
              note: note || 'Claim accepted',
              at: now,
              by: user._id,
            },
          },
        },
        findOpts
      );

      if (!accClaim) {
        if (!session) {
          await Medicine.updateMany(
            { _id: { $in: reservedMeds }, 'reservation.claimId': claim._id },
            { $set: { status: MEDICINE_STATUS.APPROVED, reservation: null } }
          );
        }
        throw new ApiError(409, 'Claim was already accepted, declined, or cancelled concurrently.');
      }

      for (const medId of reservedMeds) {
        await recordEvent({
          medicineId: medId,
          eventType: CUSTODY_EVENT_TYPES.MATCH_ACCEPTED,
          actorId: user._id,
          actorRole: user.role,
          data: {
            claimCode: accClaim.claimCode,
          },
          session,
        });
      }

      const donation = await Donation.findById(claim.donationId).session(session);
      if (donation) {
        if (!donation.matchedOrganizationIds.some((id) => id.equals(claim.organizationId))) {
          donation.matchedOrganizationIds.push(claim.organizationId);
        }
        const allMeds = await Medicine.find({ donationId: donation._id }).session(session);
        donation.status = deriveDonationStatus(allMeds.map((m) => m.status));
        await donation.save({ session });
      }

      let fulfilledReqSnapshot = null;
      if (claim.requirementId) {
        const reqDoc = await Request.findById(claim.requirementId).session(session);
        if (reqDoc && reqDoc.status === REQUEST_STATUS.OPEN) {
          const claimedQty = claim.itemsSnapshot.reduce((sum, item) => sum + item.quantity, 0);
          reqDoc.fulfilledQuantity = (reqDoc.fulfilledQuantity || 0) + claimedQty;

          for (const medId of claim.medicineIds) {
            if (!reqDoc.matchedMedicineIds.some((id) => id.equals(medId))) {
              reqDoc.matchedMedicineIds.push(medId);
            }
          }

          if (reqDoc.fulfilledQuantity >= reqDoc.quantityNeeded) {
            reqDoc.status = REQUEST_STATUS.FULFILLED;
            reqDoc.statusHistory.push({
              status: REQUEST_STATUS.FULFILLED,
              note: `Fulfilled by claim ${claim.claimCode}`,
              at: now,
              by: user._id,
            });
            fulfilledReqSnapshot = {
              requestedBy: reqDoc.requestedBy,
              medicineName: reqDoc.medicineName,
              claimCode: claim.claimCode,
            };
          }
          await reqDoc.save({ session });
        }
      }

      const conflictingClaims = await Claim.find({
        _id: { $ne: claim._id },
        status: CLAIM_STATUS.PENDING,
        medicineIds: { $in: claim.medicineIds },
      }).session(session);

      const supersededList = [];
      for (const cc of conflictingClaims) {
        cc.status = CLAIM_STATUS.SUPERSEDED;
        cc.statusHistory.push({
          status: CLAIM_STATUS.SUPERSEDED,
          note: `Items were accepted by claim ${claim.claimCode}`,
          at: now,
          by: user._id,
        });
        await cc.save({ session });
        supersededList.push({
          claimCode: cc.claimCode,
          initiatedBy: cc.initiatedBy,
          initiatedByUserId: cc.initiatedByUserId,
          donorId: cc.donorId,
        });
      }

      const createdTransfer = await createTransferForClaim(accClaim, session);
      await maybeInjectFailure('claim.accept.after_transfer_create', {
        claimId: accClaim._id,
        transferId: createdTransfer._id,
      });

      const acceptTargetId = user._id.equals(accClaim.donorId)
        ? accClaim.initiatedByUserId
        : accClaim.donorId;
      const acceptedOutbox = await enqueueOutboxEvent({
        type: 'notify',
        dedupKey: `claim:accepted:notify:${accClaim._id}:${acceptTargetId}`,
        payload: {
          recipientId: acceptTargetId,
          options: {
            type: NOTIFICATION_TYPES.MATCH_ACCEPTED,
            i18nKey: 'notifications.matchAccepted',
            params: { claimCode: accClaim.claimCode },
            title: 'Match Accepted! 🎉',
            message: `Claim ${accClaim.claimCode} has been accepted. Handover details and contact coordinates are now unlocked.`,
            link: user._id.equals(accClaim.donorId) ? '/ngo/matches' : '/donor/matches',
            push: true,
          },
        },
        session,
      });

      return {
        acceptedClaim: accClaim,
        transfer: createdTransfer,
        supersededClaims: supersededList,
        fulfilledRequirement: fulfilledReqSnapshot,
        acceptedOutbox,
      };
    },
    { conflictMessage: 'One or more medicines are no longer available or modified concurrently.' }
  );

  // Post-commit notifications & audit logs (never trigger on aborted transactions)
  if (fulfilledRequirement) {
    await notify(fulfilledRequirement.requestedBy, {
      type: NOTIFICATION_TYPES.REQUIREMENT_FULFILLED,
      i18nKey: 'notifications.requirementFulfilled',
      params: {
        medicineName: fulfilledRequirement.medicineName,
        claimCode: fulfilledRequirement.claimCode,
      },
      title: 'Requirement Fulfilled! 🎯',
      message: `Your requirement for ${fulfilledRequirement.medicineName} has been fulfilled by accepted claim ${fulfilledRequirement.claimCode}.`,
      link: '/ngo/requirements',
    });
  }

  for (const cc of supersededClaims) {
    const recipientUserId =
      cc.initiatedBy === CLAIM_INITIATOR.NGO ? cc.initiatedByUserId : cc.donorId;
    await notify(recipientUserId, {
      type: NOTIFICATION_TYPES.MATCH_CANCELLED,
      i18nKey: 'notifications.claimSuperseded',
      params: { claimCode: cc.claimCode },
      title: 'Claim Superseded',
      message: `Your claim ${cc.claimCode} has been superseded because one or more requested items were accepted by another match.`,
      link: cc.initiatedBy === CLAIM_INITIATOR.NGO ? '/ngo/matches' : '/donor/matches',
    });
  }

  const targetRecipientId = user._id.equals(claim.donorId)
    ? claim.initiatedByUserId
    : claim.donorId;
  if (acceptedOutbox) {
    await flushOutboxBestEffort([acceptedOutbox]);
  } else {
    await notify(targetRecipientId, {
      type: NOTIFICATION_TYPES.MATCH_ACCEPTED,
      i18nKey: 'notifications.matchAccepted',
      params: { claimCode: claim.claimCode },
      title: 'Match Accepted! 🎉',
      message: `Claim ${claim.claimCode} has been accepted. Handover details and contact coordinates are now unlocked.`,
      link: user._id.equals(claim.donorId) ? '/ngo/matches' : '/donor/matches',
      push: true,
    });
  }

  if (transfer) {
    await notify(acceptedClaim.donorId, {
      type: NOTIFICATION_TYPES.HANDOVER_SCHEDULED,
      i18nKey: 'notifications.handoverScheduledDonor',
      params: { transferCode: transfer.transferCode, claimCode: acceptedClaim.claimCode },
      title: 'Handover Scheduled 📦',
      message: `Transfer ${transfer.transferCode} has been scheduled for claim ${acceptedClaim.claimCode}. View your handover pass.`,
      link: `/donor/handovers/${transfer._id}`,
    });
    const ngoUser = await User.findOne({
      organizationId: acceptedClaim.organizationId,
      role: ROLES.NGO,
    });
    if (ngoUser) {
      await notify(ngoUser._id, {
        type: NOTIFICATION_TYPES.HANDOVER_SCHEDULED,
        i18nKey: 'notifications.handoverScheduledNgo',
        params: { transferCode: transfer.transferCode },
        title: 'Handover Scheduled 📦',
        message: `Transfer ${transfer.transferCode} ready for physical receipt.`,
        link: `/ngo/handovers/${transfer._id}`,
      });
    }
    await recordAuditLog({
      userId: acceptedClaim.respondedBy || acceptedClaim.donorId,
      action: AUDIT_ACTIONS.TRANSFER_CREATED,
      meta: {
        transferId: transfer._id,
        transferCode: transfer.transferCode,
        claimId: acceptedClaim._id,
        itemCount: transfer.items?.length || 0,
      },
    });
  }

  await recordAuditLog({
    userId: user._id,
    action: AUDIT_ACTIONS.CLAIM_ACCEPTED,
    req,
    meta: {
      claimId: claim._id,
      claimCode: claim.claimCode,
      donationId: claim.donationId,
      organizationId: claim.organizationId,
    },
  });

  return acceptedClaim;
};

/**
 * Declines a pending claim.
 */
export const declineClaim = async ({ claimId, user, reason, req = null }) => {
  const claim = await Claim.findById(claimId);
  if (!claim) {
    throw new ApiError(404, 'Claim not found.');
  }

  if (claim.status !== CLAIM_STATUS.PENDING) {
    throw new ApiError(400, `Cannot decline claim with status '${claim.status}'.`);
  }

  const isAdmin = user.role === ROLES.ADMIN;
  if (!isAdmin) {
    if (claim.initiatedBy === CLAIM_INITIATOR.NGO) {
      if (!user._id.equals(claim.donorId)) {
        throw new ApiError(403, 'Only the donor can decline this NGO request.');
      }
    } else {
      if (
        user.role !== ROLES.NGO ||
        !user.organizationId ||
        !user.organizationId.equals(claim.organizationId)
      ) {
        throw new ApiError(403, 'Only the target NGO organization can decline this donor offer.');
      }
    }
  }

  const now = new Date();
  claim.status = CLAIM_STATUS.DECLINED;
  claim.respondedAt = now;
  claim.respondedBy = user._id;
  claim.responseNote = reason;
  claim.statusHistory.push({
    status: CLAIM_STATUS.DECLINED,
    note: reason,
    at: now,
    by: user._id,
  });
  await claim.save();

  // Notify initiator
  await notify(claim.initiatedByUserId, {
    type: NOTIFICATION_TYPES.MATCH_DECLINED,
    i18nKey: 'notifications.matchDeclined',
    params: { claimCode: claim.claimCode },
    title: 'Claim Declined',
    message: `Claim ${claim.claimCode} was declined. Reason: "${reason}"`,
    link: claim.initiatedBy === CLAIM_INITIATOR.NGO ? '/ngo/matches' : '/donor/matches',
  });

  // Audit Log
  await recordAuditLog({
    userId: user._id,
    action: AUDIT_ACTIONS.CLAIM_DECLINED,
    req,
    meta: {
      claimId: claim._id,
      claimCode: claim.claimCode,
      reason,
    },
  });

  return claim;
};

/**
 * Withdraws a pending claim by its initiator.
 */
export const withdrawClaim = async ({ claimId, user, req = null }) => {
  const claim = await Claim.findById(claimId);
  if (!claim) {
    throw new ApiError(404, 'Claim not found.');
  }

  if (claim.status !== CLAIM_STATUS.PENDING) {
    throw new ApiError(400, `Cannot withdraw claim with status '${claim.status}'.`);
  }

  const isAdmin = user.role === ROLES.ADMIN;
  if (!isAdmin && !user._id.equals(claim.initiatedByUserId)) {
    throw new ApiError(403, 'Only the user who initiated this claim can withdraw it.');
  }

  const now = new Date();
  claim.status = CLAIM_STATUS.WITHDRAWN;
  claim.statusHistory.push({
    status: CLAIM_STATUS.WITHDRAWN,
    note: 'Withdrawn by initiator',
    at: now,
    by: user._id,
  });
  await claim.save();

  // Audit Log
  await recordAuditLog({
    userId: user._id,
    action: AUDIT_ACTIONS.CLAIM_WITHDRAWN,
    req,
    meta: {
      claimId: claim._id,
      claimCode: claim.claimCode,
    },
  });

  return claim;
};

/**
 * Cancels an active or pending claim.
 * If accepted, frees any reserved medicines back to approved status.
 */
export const cancelClaim = async ({
  claimId,
  user,
  reason,
  req = null,
  isAdmin = false,
}) => {
  const claim = await Claim.findById(claimId);
  if (!claim) {
    throw new ApiError(404, 'Claim not found.');
  }

  if (claim.status === CLAIM_STATUS.COMPLETED) {
    throw new ApiError(
      409,
      'Cannot cancel match: handover has already been completed and items received by the organization.'
    );
  }

  if (![CLAIM_STATUS.PENDING, CLAIM_STATUS.ACCEPTED].includes(claim.status)) {
    throw new ApiError(400, `Cannot cancel claim with status '${claim.status}'.`);
  }

  if (!isAdmin) {
    const isDonor = user._id.equals(claim.donorId);
    const isNgoMember =
      user.role === ROLES.NGO &&
      user.organizationId &&
      user.organizationId.equals(claim.organizationId);

    if (!isDonor && !isNgoMember) {
      throw new ApiError(403, 'You are not authorized to cancel this claim.');
    }
  }

  const now = new Date();
  const wasAccepted = claim.status === CLAIM_STATUS.ACCEPTED;

  const { cancelledClaim, cancelledTransfer } = await withTransaction(
    async (session) => {
      const txClaim = await Claim.findById(claim._id).session(session);
      if (!txClaim) throw new ApiError(404, 'Claim not found.');

      let trf = null;
      if (wasAccepted) {
        trf = await cancelTransferForClaim({
          claimId: txClaim._id,
          user,
          reason,
          req,
          session,
        });

        await Medicine.updateMany(
          {
            _id: { $in: txClaim.medicineIds },
            'reservation.claimId': txClaim._id,
          },
          {
            $set: {
              status: MEDICINE_STATUS.APPROVED,
              reservation: null,
            },
          },
          session ? { session } : {}
        );

        const donation = await Donation.findById(txClaim.donationId).session(session);
        if (donation) {
          const existsQuery = Claim.exists({
            donationId: donation._id,
            organizationId: txClaim.organizationId,
            status: CLAIM_STATUS.ACCEPTED,
            _id: { $ne: txClaim._id },
          });
          if (session) existsQuery.session(session);
          const otherAccepted = await existsQuery;
          if (!otherAccepted) {
            donation.matchedOrganizationIds = donation.matchedOrganizationIds.filter(
              (id) => !id.equals(txClaim.organizationId)
            );
          }
          const allMeds = await Medicine.find({ donationId: donation._id }).session(session);
          donation.status = deriveDonationStatus(allMeds.map((m) => m.status));
          await donation.save({ session });
        }
      }

      txClaim.status = CLAIM_STATUS.CANCELLED;
      txClaim.cancelledBy = user._id;
      txClaim.cancelReason = reason;
      txClaim.statusHistory.push({
        status: CLAIM_STATUS.CANCELLED,
        note: `Cancelled: ${reason}`,
        at: now,
        by: user._id,
      });
      await txClaim.save({ session });

      return { cancelledClaim: txClaim, cancelledTransfer: trf };
    },
    { conflictMessage: 'Concurrent claim cancellation conflict. Please retry.' }
  );

  // Post-commit notifications & audit logs
  if (cancelledTransfer) {
    await recordAuditLog({
      userId: user._id,
      action: AUDIT_ACTIONS.TRANSFER_CANCELLED,
      req,
      meta: {
        transferId: cancelledTransfer._id,
        transferCode: cancelledTransfer.transferCode,
        reason,
      },
    });
  }

  // Notify other party
  const notifyUser = user._id.equals(claim.donorId)
    ? claim.initiatedByUserId
    : claim.donorId;
  await notify(notifyUser, {
    type: NOTIFICATION_TYPES.MATCH_CANCELLED,
    i18nKey: 'notifications.matchCancelled',
    params: { claimCode: claim.claimCode },
    title: 'Claim Cancelled',
    message: `Claim ${claim.claimCode} was cancelled. Reason: "${reason}"`,
    link: user._id.equals(claim.donorId) ? '/ngo/matches' : '/donor/matches',
  });

  // Audit Log
  await recordAuditLog({
    userId: user._id,
    action: isAdmin ? AUDIT_ACTIONS.CLAIM_ADMIN_CANCELLED : AUDIT_ACTIONS.CLAIM_CANCELLED,
    req,
    meta: {
      claimId: claim._id,
      claimCode: claim.claimCode,
      reason,
      wasAccepted,
    },
  });

  return cancelledClaim;
};

/**
 * Retrieves mutual handover details for an accepted claim.
 * Audits contact disclosure to satisfy tamper-evident privacy rules.
 */
export const getHandoverDetails = async ({ claimId, user, req = null }) => {
  const claim = await Claim.findById(claimId)
    .populate('donorId', 'name email phone city state')
    .populate(
      'organizationId',
      'name registrationNumber contactPerson email phone address area city district state pincode'
    )
    .populate('donationId', 'donationCode pickupAddress pickupTimings specialInstructions');

  if (!claim) {
    throw new ApiError(404, 'Claim not found.');
  }

  if (claim.status !== CLAIM_STATUS.ACCEPTED) {
    throw new ApiError(403, 'Handover contact details are only disclosed for accepted claims.');
  }

  const isAdmin = user.role === ROLES.ADMIN;
  const isDonor = user._id.equals(claim.donorId._id);
  const isNgoMember =
    user.role === ROLES.NGO &&
    user.organizationId &&
    user.organizationId.equals(claim.organizationId._id);

  if (!isAdmin && !isDonor && !isNgoMember) {
    throw new ApiError(403, 'You do not have permission to view handover details for this claim.');
  }

  // Record mandatory contact reveal audit log
  await recordAuditLog({
    userId: user._id,
    action: AUDIT_ACTIONS.CLAIM_CONTACT_REVEALED,
    req,
    meta: {
      claimId: claim._id,
      claimCode: claim.claimCode,
      accessedByRole: user.role,
    },
  });

  return {
    claimCode: claim.claimCode,
    status: claim.status,
    acceptedAt: claim.respondedAt,
    distanceKm: claim.distanceKm,
    items: claim.itemsSnapshot,
    donor: {
      name: claim.donorId.name,
      phone: claim.donorId.phone,
      email: claim.donorId.email,
      pickupAddress: claim.donationId?.pickupAddress,
      pickupTimings: claim.donationId?.pickupTimings || 'Flexible',
      specialInstructions: claim.donationId?.specialInstructions || '',
    },
    organization: {
      name: claim.organizationId.name,
      registrationNumber: claim.organizationId.registrationNumber,
      contactPerson: claim.organizationId.contactPerson,
      phone: claim.organizationId.phone,
      email: claim.organizationId.email,
      address: claim.organizationId.address,
      area: claim.organizationId.area || '',
      city: claim.organizationId.city,
      district: claim.organizationId.district || '',
      state: claim.organizationId.state,
      pincode: claim.organizationId.pincode,
    },
  };
};

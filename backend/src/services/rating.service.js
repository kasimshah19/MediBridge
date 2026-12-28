import mongoose from 'mongoose';
import Rating from '../models/Rating.js';
import Organization from '../models/Organization.js';
import Transfer from '../models/Transfer.js';
import ApiError from '../utils/ApiError.js';
import env from '../config/env.js';
import {
  AUDIT_ACTIONS,
  NOTIFICATION_TYPES,
  RATING_DIRECTIONS,
  ROLES,
  TRANSFER_ITEM_STATUS,
  TRANSFER_STATUS,
} from '../config/constants.js';
import { assertNoPiiInText } from '../utils/piiFilter.js';
import { notify } from './notification.service.js';
import recordAuditLog from './audit.service.js';
import { withTransaction, createDoc, withSession } from '../utils/withTransaction.js';
import { enqueueOutboxEvent, flushOutboxBestEffort } from './outbox.service.js';

function roundRatingAvg(val) {
  const num = Number(val || 0);
  return Math.round(num * 10) / 10;
}

function getTransferReferenceCompletionTime(transfer) {
  if (transfer?.completedAt) return new Date(transfer.completedAt);
  const receivedDates = (transfer?.items || [])
    .filter((i) => i.status === TRANSFER_ITEM_STATUS.RECEIVED && i.receivedAt)
    .map((i) => new Date(i.receivedAt).getTime());
  if (receivedDates.length > 0) {
    return new Date(Math.max(...receivedDates));
  }
  return new Date(transfer?.updatedAt || transfer?.createdAt || Date.now());
}

/**
 * Shared privacy-safe public rating summary formatter.
 * Never exposes numeric average below RATING_MIN_PUBLIC (default 3).
 */
export function formatPublicOrgRatingSummary(summary = null, minPublic = env.RATING_MIN_PUBLIC) {
  const threshold = Number.isFinite(Number(minPublic)) ? Number(minPublic) : 3;
  const count = Number(summary?.count || 0);
  const meetsMinimum = count >= threshold;
  return {
    avg: meetsMinimum ? roundRatingAvg(summary?.avg || 0) : null,
    count,
    meetsMinimum,
  };
}

/**
 * Sanitizes an organization object (or plain subdoc) for public/donor responses.
 */
export function sanitizePublicOrganizationSummary(org, minPublic = env.RATING_MIN_PUBLIC) {
  if (!org || typeof org !== 'object') return org;
  const plain = org.toObject ? org.toObject() : { ...org };
  plain.ratingSummary = formatPublicOrgRatingSummary(plain.ratingSummary, minPublic);
  return plain;
}

/**
 * Atomically recomputes and stores Organization.ratingSummary from non-hidden donor_to_org ratings.
 */
export async function recomputeOrganizationRatingSummary(organizationId, { session = null } = {}) {
  if (!organizationId) return { avg: 0, count: 0 };

  const orgObjectId =
    organizationId instanceof mongoose.Types.ObjectId
      ? organizationId
      : new mongoose.Types.ObjectId(organizationId);

  const aggPipeline = Rating.aggregate([
    {
      $match: {
        targetOrganizationId: orgObjectId,
        direction: RATING_DIRECTIONS.DONOR_TO_ORG,
        isHidden: false,
      },
    },
    {
      $group: {
        _id: '$targetOrganizationId',
        avg: { $avg: '$stars' },
        count: { $sum: 1 },
      },
    },
  ]);
  if (session && typeof aggPipeline.session === 'function') {
    aggPipeline.session(session);
  }
  const [agg] = await aggPipeline;

  const summary = {
    avg: agg ? roundRatingAvg(agg.avg) : 0,
    count: agg ? agg.count : 0,
  };

  await Organization.findByIdAndUpdate(
    orgObjectId,
    {
      $set: {
        'ratingSummary.avg': summary.avg,
        'ratingSummary.count': summary.count,
      },
    },
    session ? { session } : {}
  );

  return summary;
}

async function resolveNgoOrgIdForUser(user) {
  if (user?.organizationId) {
    return user.organizationId._id || user.organizationId;
  }
  const org = await Organization.findOne({ ownerId: user._id }).select('_id').lean();
  return org?._id || null;
}

function getTransferEligibility(transfer, now = new Date()) {
  if (!transfer) {
    return { eligible: false, reason: 'Transfer not found.' };
  }
  const hasReceivedItem = (transfer.items || []).some(
    (item) => item.status === TRANSFER_ITEM_STATUS.RECEIVED
  );
  const validStatus =
    transfer.status === TRANSFER_STATUS.COMPLETED ||
    transfer.status === TRANSFER_STATUS.PARTIALLY_COMPLETED;

  if (!validStatus || !hasReceivedItem) {
    return {
      eligible: false,
      reason: 'Ratings can only be submitted after at least one medicine item has been received.',
    };
  }

  const refDate = getTransferReferenceCompletionTime(transfer);
  const windowDays = env.RATING_WINDOW_DAYS || 14;
  const windowEndsAt = new Date(refDate.getTime() + windowDays * 24 * 60 * 60 * 1000);
  if (now.getTime() > windowEndsAt.getTime()) {
    return {
      eligible: false,
      windowEndsAt,
      reason: `The ${windowDays}-day rating window for this handover has closed.`,
    };
  }

  return { eligible: true, windowEndsAt };
}

/**
 * Triggers generic rating_requested notifications upon handover receipt completion.
 * Safe and idempotent on repeated partially_completed -> completed transitions.
 */
export async function requestHandoverRatings({ transfer, orgName = '' } = {}) {
  if (!transfer?._id || env.FEATURE_RATINGS === false) return;
  const org = await Organization.findById(transfer.organizationId).select('ownerId name').lean();
  const resolvedOrgName = orgName || org?.name || 'Verified Organization';

  const targets = [
    {
      userId: transfer.donorId,
      link: `/donor/handovers/${transfer._id}`,
    },
    ...(org?.ownerId
      ? [
          {
            userId: org.ownerId,
            link: `/ngo/handovers/${transfer._id}`,
          },
        ]
      : []),
  ];

  const existingRatings = await Rating.find({ transferId: transfer._id })
    .select('raterUserId')
    .lean();
  const alreadyRated = new Set(existingRatings.map((r) => String(r.raterUserId)));

  for (const t of targets) {
    if (!t.userId || alreadyRated.has(String(t.userId))) continue;
    await notify(t.userId, {
      type: NOTIFICATION_TYPES.RATING_REQUESTED,
      i18nKey: 'notifications.ratingRequested',
      params: {
        transferCode: transfer.transferCode,
        orgName: resolvedOrgName,
      },
      link: t.link,
      push: false,
    });
  }
}

export async function createRating({ user, payload, req = null, now = new Date() }) {
  const transfer = await Transfer.findById(payload.transferId).lean();
  if (!transfer) {
    throw new ApiError(404, 'Transfer record not found.');
  }

  const eligibility = getTransferEligibility(transfer, now);
  if (!eligibility.eligible) {
    throw new ApiError(409, eligibility.reason);
  }

  const isDonor = String(transfer.donorId) === String(user._id);
  let direction;
  let targetOrganizationId = null;
  let targetUserId = null;

  if (isDonor) {
    direction = RATING_DIRECTIONS.DONOR_TO_ORG;
    targetOrganizationId = transfer.organizationId;
    const org = await Organization.findById(transfer.organizationId).select('ownerId').lean();
    targetUserId = org?.ownerId || null;
  } else if (user.role === ROLES.NGO) {
    const userOrgId = await resolveNgoOrgIdForUser(user);
    if (!userOrgId || String(userOrgId) !== String(transfer.organizationId)) {
      throw new ApiError(403, 'You are not a party to this transfer.');
    }
    direction = RATING_DIRECTIONS.NGO_TO_DONOR;
    targetUserId = transfer.donorId;
    targetOrganizationId = null;
  } else {
    throw new ApiError(403, 'Only the donor or receiving NGO can rate this handover.');
  }

  const cleanComment = String(payload.comment || '').trim();
  if (cleanComment) {
    assertNoPiiInText(cleanComment, 'Rating comment', { checkProfanity: true });
  }

  const uniqueTags = Array.from(new Set(payload.tags || []));

  let rating;
  let queuedOutbox = null;
  try {
    rating = await withTransaction(
      async (session) => {
        const created = await createDoc(
          Rating,
          {
            transferId: transfer._id,
            claimId: transfer.claimId || null,
            donationId: transfer.donationId || null,
            direction,
            raterUserId: user._id,
            targetUserId,
            targetOrganizationId,
            stars: Number(payload.stars),
            tags: uniqueTags,
            comment: cleanComment,
          },
          session
        );

        if (direction === RATING_DIRECTIONS.DONOR_TO_ORG && targetOrganizationId) {
          await recomputeOrganizationRatingSummary(targetOrganizationId, { session });
          if (targetUserId) {
            queuedOutbox = await enqueueOutboxEvent({
              type: 'notify',
              dedupKey: `rating:received:${created._id}:${targetUserId}`,
              payload: {
                recipientId: targetUserId,
                options: {
                  type: NOTIFICATION_TYPES.RATING_RECEIVED,
                  i18nKey: 'notifications.ratingReceived',
                  params: null,
                  link: '/ngo/dashboard?tab=feedback',
                  push: true,
                },
              },
              session,
            });
          }
        }

        await recordAuditLog({
          userId: user._id,
          action: AUDIT_ACTIONS.RATING_SUBMITTED,
          req,
          meta: {
            ratingId: String(created._id),
            transferId: String(transfer._id),
            direction,
          },
          session,
        });

        return created;
      },
      { conflictMessage: 'Concurrent rating submission conflict. Please retry.' }
    );
  } catch (err) {
    if (err?.code === 11000) {
      throw new ApiError(409, 'You have already rated this handover.');
    }
    throw err;
  }

  if (queuedOutbox) {
    await flushOutboxBestEffort([queuedOutbox]);
  } else if (direction === RATING_DIRECTIONS.DONOR_TO_ORG && targetUserId) {
    await notify(targetUserId, {
      type: NOTIFICATION_TYPES.RATING_RECEIVED,
      i18nKey: 'notifications.ratingReceived',
      params: null,
      link: '/ngo/dashboard?tab=feedback',
      push: true,
    });
  }

  const editWindowHours = env.RATING_EDIT_WINDOW_HOURS || 24;
  return {
    rating: {
      _id: rating._id,
      transferId: rating.transferId,
      direction: rating.direction,
      stars: rating.stars,
      tags: rating.tags,
      comment: rating.comment,
      createdAt: rating.createdAt,
      editedAt: rating.editedAt,
      canEdit: true,
      editDeadline: new Date(
        new Date(rating.createdAt).getTime() + editWindowHours * 60 * 60 * 1000
      ),
    },
  };
}

export async function updateRating({ ratingId, user, payload, req = null, now = new Date() }) {
  if (!mongoose.Types.ObjectId.isValid(ratingId)) {
    throw new ApiError(404, 'Rating not found.');
  }

  const rating = await Rating.findById(ratingId);
  if (!rating) {
    throw new ApiError(404, 'Rating not found.');
  }
  if (String(rating.raterUserId) !== String(user._id)) {
    throw new ApiError(403, 'You can only edit your own rating.');
  }
  if (rating.isHidden) {
    throw new ApiError(409, 'Moderated ratings cannot be edited.');
  }

  const editWindowHours = env.RATING_EDIT_WINDOW_HOURS || 24;
  const editDeadline = new Date(
    new Date(rating.createdAt).getTime() + editWindowHours * 60 * 60 * 1000
  );
  if (now.getTime() > editDeadline.getTime()) {
    throw new ApiError(
      409,
      `Ratings can only be edited within ${editWindowHours} hours of submission.`
    );
  }

  const cleanComment = String(payload.comment || '').trim();
  if (cleanComment) {
    assertNoPiiInText(cleanComment, 'Rating comment', { checkProfanity: true });
  }

  await withTransaction(
    async (session) => {
      const rDoc = session ? await withSession(Rating.findById(ratingId), session) : rating;
      rDoc.stars = Number(payload.stars);
      rDoc.tags = Array.from(new Set(payload.tags || []));
      rDoc.comment = cleanComment;
      rDoc.editedAt = now;
      await rDoc.save(session ? { session } : undefined);

      if (rDoc.direction === RATING_DIRECTIONS.DONOR_TO_ORG && rDoc.targetOrganizationId) {
        await recomputeOrganizationRatingSummary(rDoc.targetOrganizationId, { session });
      }

      await recordAuditLog({
        userId: user._id,
        action: AUDIT_ACTIONS.RATING_EDITED,
        req,
        meta: {
          ratingId: String(rDoc._id),
          transferId: String(rDoc.transferId),
          direction: rDoc.direction,
        },
        session,
      });
      Object.assign(rating, {
        stars: rDoc.stars,
        tags: rDoc.tags,
        comment: rDoc.comment,
        editedAt: rDoc.editedAt,
      });
    },
    { conflictMessage: 'Rating update collided with another request. Please retry.' }
  );

  return {
    rating: {
      _id: rating._id,
      transferId: rating.transferId,
      direction: rating.direction,
      stars: rating.stars,
      tags: rating.tags,
      comment: rating.comment,
      createdAt: rating.createdAt,
      editedAt: rating.editedAt,
      canEdit: now.getTime() <= editDeadline.getTime(),
      editDeadline,
    },
  };
}

export async function getMyTransferRatingContext({ transferId, user, now = new Date() }) {
  if (!mongoose.Types.ObjectId.isValid(transferId)) {
    throw new ApiError(404, 'Transfer not found.');
  }

  const transfer = await Transfer.findById(transferId)
    .populate('organizationId', 'name')
    .lean();
  if (!transfer) {
    throw new ApiError(404, 'Transfer not found.');
  }

  const isDonor = String(transfer.donorId) === String(user._id);
  const userOrgId = user.role === ROLES.NGO ? await resolveNgoOrgIdForUser(user) : null;
  const isNgoOwner =
    Boolean(userOrgId) &&
    String(userOrgId) === String(transfer.organizationId?._id || transfer.organizationId);

  if (!isDonor && !isNgoOwner && user.role !== ROLES.ADMIN) {
    throw new ApiError(403, 'You are not authorized to access this transfer.');
  }

  const myRating = await Rating.findOne({
    transferId: transfer._id,
    raterUserId: user._id,
  }).lean();

  const eligibility = getTransferEligibility(transfer, now);
  const editWindowHours = env.RATING_EDIT_WINDOW_HOURS || 24;

  let ownRatingOut = null;
  if (myRating) {
    const editDeadline = new Date(
      new Date(myRating.createdAt).getTime() + editWindowHours * 60 * 60 * 1000
    );
    ownRatingOut = {
      _id: myRating._id,
      transferId: myRating.transferId,
      direction: myRating.direction,
      stars: myRating.stars,
      tags: myRating.tags,
      comment: myRating.comment,
      createdAt: myRating.createdAt,
      editedAt: myRating.editedAt,
      canEdit: !myRating.isHidden && now.getTime() <= editDeadline.getTime(),
      editDeadline,
    };
  }

  return {
    transferCode: transfer.transferCode,
    canRate: Boolean((isDonor || isNgoOwner) && eligibility.eligible && !myRating),
    reasonIfLocked: !myRating && !eligibility.eligible ? eligibility.reason : null,
    windowEndsAt: eligibility.windowEndsAt || null,
    myRating: ownRatingOut,
    direction: isDonor ? RATING_DIRECTIONS.DONOR_TO_ORG : RATING_DIRECTIONS.NGO_TO_DONOR,
    counterpartyName: isDonor ? transfer.organizationId?.name || 'Organization' : 'Donor',
    isPrivateDonorAssessment: isNgoOwner,
  };
}

export async function getPendingRatingsForUser({ user, now = new Date() }) {
  const windowDays = env.RATING_WINDOW_DAYS || 14;
  const cutoff = new Date(now.getTime() - windowDays * 24 * 60 * 60 * 1000);
  const editWindowHours = env.RATING_EDIT_WINDOW_HOURS || 24;

  const filter = {
    status: { $in: [TRANSFER_STATUS.COMPLETED, TRANSFER_STATUS.PARTIALLY_COMPLETED] },
    updatedAt: { $gte: cutoff },
    'items.status': TRANSFER_ITEM_STATUS.RECEIVED,
  };

  if (user.role === ROLES.DONOR) {
    filter.donorId = user._id;
  } else if (user.role === ROLES.NGO) {
    const orgId = await resolveNgoOrgIdForUser(user);
    if (!orgId) {
      return { pending: [], editable: [] };
    }
    filter.organizationId = orgId;
  } else {
    return { pending: [], editable: [] };
  }

  const transfers = await Transfer.find(filter)
    .sort({ completedAt: -1, updatedAt: -1 })
    .limit(25)
    .populate('organizationId', 'name type city')
    .lean();

  if (transfers.length === 0) {
    return { pending: [], editable: [] };
  }

  const transferIds = transfers.map((t) => t._id);
  const myRatings = await Rating.find({
    raterUserId: user._id,
    transferId: { $in: transferIds },
  }).lean();
  const ratedByTransfer = new Map(myRatings.map((r) => [String(r.transferId), r]));

  const pending = [];
  const editable = [];

  for (const transfer of transfers) {
    const eligibility = getTransferEligibility(transfer, now);
    const existing = ratedByTransfer.get(String(transfer._id));
    if (!existing) {
      if (!eligibility.eligible) continue;
      pending.push({
        transferId: transfer._id,
        transferCode: transfer.transferCode,
        completedAt: getTransferReferenceCompletionTime(transfer),
        windowEndsAt: eligibility.windowEndsAt,
        direction:
          user.role === ROLES.DONOR
            ? RATING_DIRECTIONS.DONOR_TO_ORG
            : RATING_DIRECTIONS.NGO_TO_DONOR,
        counterpartyLabel:
          user.role === ROLES.DONOR
            ? transfer.organizationId?.name || 'Organization'
            : 'Donor',
        itemCount: (transfer.items || []).filter(
          (i) => i.status === TRANSFER_ITEM_STATUS.RECEIVED
        ).length,
      });
    } else {
      const editDeadline = new Date(
        new Date(existing.createdAt).getTime() + editWindowHours * 60 * 60 * 1000
      );
      if (!existing.isHidden && now.getTime() <= editDeadline.getTime()) {
        editable.push({
          _id: existing._id,
          transferId: existing.transferId,
          transferCode: transfer.transferCode,
          stars: existing.stars,
          tags: existing.tags,
          comment: existing.comment,
          editDeadline,
        });
      }
    }
  }

  return { pending, editable };
}

/**
 * Returns anonymized donor feedback for the authenticated NGO owner.
 * Comments and avg are strictly hidden until count >= RATING_MIN_PUBLIC (default 3).
 */
export async function getMyOrganizationFeedback({ user }) {
  const orgId = await resolveNgoOrgIdForUser(user);
  if (!orgId) {
    throw new ApiError(404, 'Organization profile not found for your account.');
  }

  const org = await Organization.findById(orgId).select('name ratingSummary').lean();
  if (!org) {
    throw new ApiError(404, 'Organization not found.');
  }

  const visibleRatings = await Rating.find({
    targetOrganizationId: org._id,
    direction: RATING_DIRECTIONS.DONOR_TO_ORG,
    isHidden: false,
  })
    .sort({ createdAt: -1 })
    .select('_id stars tags comment createdAt')
    .lean();

  const count = visibleRatings.length;
  const minPublic = env.RATING_MIN_PUBLIC ?? 3;
  const avg =
    count > 0
      ? roundRatingAvg(visibleRatings.reduce((acc, r) => acc + r.stars, 0) / count)
      : 0;

  // Keep Organization.ratingSummary synchronized on read
  const ratingSummary = formatPublicOrgRatingSummary({ avg, count }, minPublic);

  const tagCounts = {};
  for (const r of visibleRatings) {
    for (const tag of r.tags || []) {
      tagCounts[tag] = (tagCounts[tag] || 0) + 1;
    }
  }

  const comments =
    count >= minPublic
      ? visibleRatings
          .filter((r) => Boolean(r.comment))
          .map((r) => ({
            _id: r._id,
            stars: r.stars,
            tags: r.tags || [],
            comment: r.comment,
            createdAt: r.createdAt,
          }))
      : [];

  return {
    organizationName: org.name,
    ratingSummary,
    minPublic,
    tagCounts: count >= minPublic ? tagCounts : {},
    comments,
  };
}

/**
 * Admin full ratings list & moderation.
 */
export async function listAdminRatings({ query = {} }) {
  const { status = 'all', direction = null, page = 1, limit = 20 } = query;
  const filter = {};
  if (status === 'visible') filter.isHidden = false;
  if (status === 'hidden') filter.isHidden = true;
  if (direction) filter.direction = direction;

  const [total, hiddenCount, donorToOrgCount, ngoToDonorCount, rows] = await Promise.all([
    Rating.countDocuments(filter),
    Rating.countDocuments({ isHidden: true }),
    Rating.countDocuments({ direction: RATING_DIRECTIONS.DONOR_TO_ORG }),
    Rating.countDocuments({ direction: RATING_DIRECTIONS.NGO_TO_DONOR }),
    Rating.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .populate('transferId', 'transferCode status completedAt')
      .populate('raterUserId', 'name role')
      .populate('targetUserId', 'name role')
      .populate('targetOrganizationId', 'name city')
      .lean(),
  ]);

  return {
    stats: {
      totalAll: donorToOrgCount + ngoToDonorCount,
      hiddenCount,
      donorToOrgCount,
      ngoToDonorCount,
    },
    ratings: rows.map((r) => ({
      _id: r._id,
      transferCode: r.transferId?.transferCode || '',
      transferId: r.transferId?._id || r.transferId,
      direction: r.direction,
      stars: r.stars,
      tags: r.tags || [],
      comment: r.comment || '',
      rater: r.raterUserId
        ? { _id: r.raterUserId._id, name: r.raterUserId.name, role: r.raterUserId.role }
        : null,
      targetOrganization: r.targetOrganizationId
        ? {
            _id: r.targetOrganizationId._id,
            name: r.targetOrganizationId.name,
            city: r.targetOrganizationId.city,
          }
        : null,
      targetUser: r.targetUserId
        ? {
            _id: r.targetUserId._id,
            name: r.targetUserId.name,
            role: r.targetUserId.role,
          }
        : null,
      isHidden: Boolean(r.isHidden),
      hiddenReason: r.hiddenReason || null,
      hiddenAt: r.hiddenAt || null,
      createdAt: r.createdAt,
      editedAt: r.editedAt || null,
    })),
    pagination: {
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}

export async function moderateRatingVisibility({
  ratingId,
  adminUser,
  payload,
  req = null,
  now = new Date(),
}) {
  if (!mongoose.Types.ObjectId.isValid(ratingId)) {
    throw new ApiError(404, 'Rating not found.');
  }

  const rating = await Rating.findById(ratingId);
  if (!rating) {
    throw new ApiError(404, 'Rating not found.');
  }

  const hide = payload.hidden !== false;
  const reason = String(payload.reason || '').trim();
  if (hide && reason.length < 5) {
    throw new ApiError(422, 'Please provide a moderation reason (minimum 5 characters).');
  }

  await withTransaction(
    async (session) => {
      const rDoc = session ? await withSession(Rating.findById(ratingId), session) : rating;
      rDoc.isHidden = hide;
      rDoc.hiddenReason = hide ? reason : null;
      rDoc.hiddenBy = hide ? adminUser._id : null;
      rDoc.hiddenAt = hide ? now : null;
      await rDoc.save(session ? { session } : undefined);

      if (rDoc.direction === RATING_DIRECTIONS.DONOR_TO_ORG && rDoc.targetOrganizationId) {
        await recomputeOrganizationRatingSummary(rDoc.targetOrganizationId, { session });
      }

      await recordAuditLog({
        userId: adminUser._id,
        action: hide ? AUDIT_ACTIONS.RATING_HIDDEN : AUDIT_ACTIONS.RATING_UNHIDDEN,
        req,
        meta: {
          ratingId: String(rDoc._id),
          direction: rDoc.direction,
          hidden: hide,
          reason: reason || null,
        },
        session,
      });
      Object.assign(rating, {
        isHidden: rDoc.isHidden,
        hiddenReason: rDoc.hiddenReason,
        hiddenBy: rDoc.hiddenBy,
        hiddenAt: rDoc.hiddenAt,
      });
    },
    { conflictMessage: 'Concurrent moderation conflict. Please retry.' }
  );

  return { rating };
}

import mongoose from 'mongoose';
import AbuseReport from '../models/AbuseReport.js';
import User from '../models/User.js';
import Organization from '../models/Organization.js';
import Donation from '../models/Donation.js';
import Claim from '../models/Claim.js';
import Transfer from '../models/Transfer.js';
import Pickup from '../models/Pickup.js';
import Rating from '../models/Rating.js';
import Verification from '../models/Verification.js';
import DisposalPoint from '../models/DisposalPoint.js';
import ApiError from '../utils/ApiError.js';
import env from '../config/env.js';
import {
  ABUSE_REPORT_STATUSES,
  ABUSE_REPORT_TARGET_TYPES,
  ABUSE_REPORT_URGENT_CATEGORIES,
  APPROVAL_STATUS,
  AUDIT_ACTIONS,
  DONATION_STATUS,
  MAX_RADIUS_KM,
  NOTIFICATION_TYPES,
  ORG_STATUS,
  RATING_DIRECTIONS,
  ROLES,
} from '../config/constants.js';
import { assertNoPiiInText } from '../utils/piiFilter.js';
import { generateAbuseReportCode } from '../utils/generateId.js';
import { startOfDayIST } from '../utils/dates.js';
import { haversineKm } from '../utils/geo.js';
import { notify, notifyMany } from './notification.service.js';
import recordAuditLog from './audit.service.js';

async function resolveNgoOrg(user) {
  if (user.role !== ROLES.NGO) return null;
  if (user.organizationId) {
    return Organization.findById(user.organizationId._id || user.organizationId).lean();
  }
  return Organization.findOne({ ownerId: user._id }).lean();
}

/**
 * Verifies the reporting user can legitimately see or participate in the target.
 * Returns sanitized summary + deep-link metadata for admins, or throws 404 to avoid leaking existence.
 */
async function resolveVisibleReportTarget({ user, targetType, targetId }) {
  if (!mongoose.Types.ObjectId.isValid(targetId)) {
    throw new ApiError(404, 'Target record not found.');
  }

  const isAdmin = user.role === ROLES.ADMIN;
  const userOrg = await resolveNgoOrg(user);
  const userOrgId = userOrg?._id || null;

  if (targetType === ABUSE_REPORT_TARGET_TYPES.USER) {
    const targetUser = await User.findById(targetId).select('_id name role organizationId').lean();
    if (!targetUser) {
      throw new ApiError(404, 'Target record not found.');
    }
    if (targetUser.role === ROLES.ADMIN) {
      throw new ApiError(403, 'Administrators cannot be reported via safety reports.');
    }
    if (String(targetUser._id) === String(user._id)) {
      throw new ApiError(422, 'You cannot report your own account.');
    }

    let hasSharedInteraction = isAdmin;
    if (!hasSharedInteraction) {
      const targetUserOrg =
        targetUser.role === ROLES.NGO
          ? await Organization.findOne({ ownerId: targetUser._id }).select('_id').lean()
          : null;
      const targetOrgId = targetUser.organizationId || targetUserOrg?._id || null;

      const sharedFilters = [];
      if (user.role === ROLES.DONOR && targetOrgId) {
        sharedFilters.push(
          Claim.exists({ donorId: user._id, organizationId: targetOrgId }),
          Transfer.exists({ donorId: user._id, organizationId: targetOrgId })
        );
      }
      if (user.role === ROLES.NGO && userOrgId) {
        sharedFilters.push(
          Claim.exists({ donorId: targetUser._id, organizationId: userOrgId }),
          Transfer.exists({ donorId: targetUser._id, organizationId: userOrgId })
        );
      }
      if (user.role === ROLES.DONOR && targetUser.role === ROLES.PHARMACIST) {
        const donorDonations = await Donation.find({ donorId: user._id }).distinct('_id');
        sharedFilters.push(
          Verification.exists({ pharmacistId: targetUser._id, donationId: { $in: donorDonations } }),
          Donation.exists({ donorId: user._id, 'review.claimedBy': targetUser._id })
        );
      }
      if (user.role === ROLES.PHARMACIST && targetUser.role === ROLES.DONOR) {
        const targetDonorDonations = await Donation.find({ donorId: targetUser._id }).distinct('_id');
        sharedFilters.push(
          Verification.exists({ pharmacistId: user._id, donationId: { $in: targetDonorDonations } }),
          Donation.exists({ donorId: targetUser._id, 'review.claimedBy': user._id })
        );
      }

      if (sharedFilters.length > 0) {
        const matches = await Promise.all(sharedFilters);
        hasSharedInteraction = matches.some(Boolean);
      }
    }

    if (!hasSharedInteraction) {
      throw new ApiError(404, 'Target record not found.');
    }

    return {
      targetSummary: `User account (${targetUser.role})`,
      targetOwnerUserId: targetUser._id,
      targetOrganizationId: targetUser.organizationId || null,
    };
  }

  if (targetType === ABUSE_REPORT_TARGET_TYPES.ORGANIZATION) {
    const org = await Organization.findById(targetId)
      .select('_id name type city verificationStatus ownerId')
      .lean();
    if (!org) {
      throw new ApiError(404, 'Target record not found.');
    }
    if (String(org.ownerId) === String(user._id)) {
      throw new ApiError(422, 'You cannot submit a safety report against your own organization.');
    }
    if (!isAdmin && org.verificationStatus !== ORG_STATUS.VERIFIED) {
      throw new ApiError(404, 'Target record not found.');
    }
    return {
      targetSummary: `Organization: ${org.name}${org.city ? ` (${org.city})` : ''}`,
      targetOwnerUserId: org.ownerId || null,
      targetOrganizationId: org._id,
    };
  }

  if (targetType === ABUSE_REPORT_TARGET_TYPES.DONATION) {
    const donation = await Donation.findById(targetId)
      .select('_id donationCode donorId status location')
      .lean();
    if (!donation) {
      throw new ApiError(404, 'Target record not found.');
    }

    const isOwner = String(donation.donorId) === String(user._id);
    const isApprovedPharmacist =
      user.role === ROLES.PHARMACIST &&
      user.approvalStatus === APPROVAL_STATUS.APPROVED &&
      ![DONATION_STATUS.DRAFT, DONATION_STATUS.SCREENING_REJECTED].includes(donation.status);

    let isAllowedNgo = false;
    if (user.role === ROLES.NGO && userOrg && userOrg.verificationStatus === ORG_STATUS.VERIFIED) {
      const hasClaimOrTransfer =
        (await Claim.exists({ donationId: donation._id, organizationId: userOrg._id })) ||
        (await Transfer.exists({ donationId: donation._id, organizationId: userOrg._id }));
      if (hasClaimOrTransfer) {
        isAllowedNgo = true;
      } else if (
        donation.status === DONATION_STATUS.APPROVED &&
        donation.location?.coordinates?.length === 2 &&
        userOrg.location?.coordinates?.length === 2
      ) {
        const dist = haversineKm(donation.location, userOrg.location);
        if (dist <= (env.MAX_RADIUS_KM || MAX_RADIUS_KM)) {
          isAllowedNgo = true;
        }
      }
    }

    if (!isAdmin && !isOwner && !isApprovedPharmacist && !isAllowedNgo) {
      throw new ApiError(404, 'Target record not found.');
    }

    return {
      targetSummary: `Donation ${donation.donationCode || String(donation._id)} (${donation.status})`,
      targetOwnerUserId: donation.donorId || null,
      targetOrganizationId: null,
    };
  }

  if (targetType === ABUSE_REPORT_TARGET_TYPES.CLAIM) {
    const claim = await Claim.findById(targetId)
      .select('_id claimCode donorId organizationId status')
      .lean();
    if (!claim) {
      throw new ApiError(404, 'Target record not found.');
    }
    const isDonor = String(claim.donorId) === String(user._id);
    const isClaimNgo = userOrgId && String(claim.organizationId) === String(userOrgId);
    if (!isAdmin && !isDonor && !isClaimNgo) {
      throw new ApiError(404, 'Target record not found.');
    }
    return {
      targetSummary: `Claim ${claim.claimCode} (${claim.status})`,
      targetOwnerUserId: claim.donorId || null,
      targetOrganizationId: claim.organizationId || null,
    };
  }

  if (targetType === ABUSE_REPORT_TARGET_TYPES.TRANSFER) {
    const transfer = await Transfer.findById(targetId)
      .select('_id transferCode donorId organizationId status')
      .lean();
    if (!transfer) {
      throw new ApiError(404, 'Target record not found.');
    }
    const isDonor = String(transfer.donorId) === String(user._id);
    const isTransferNgo = userOrgId && String(transfer.organizationId) === String(userOrgId);
    if (!isAdmin && !isDonor && !isTransferNgo) {
      throw new ApiError(404, 'Target record not found.');
    }
    return {
      targetSummary: `Handover ${transfer.transferCode} (${transfer.status})`,
      targetOwnerUserId: transfer.donorId || null,
      targetOrganizationId: transfer.organizationId || null,
    };
  }

  if (targetType === ABUSE_REPORT_TARGET_TYPES.PICKUP) {
    const pickup = await Pickup.findById(targetId)
      .select('_id pickupCode donorId organizationId status')
      .lean();
    if (!pickup) {
      throw new ApiError(404, 'Target record not found.');
    }
    const isDonor = String(pickup.donorId) === String(user._id);
    const isPickupNgo = userOrgId && String(pickup.organizationId) === String(userOrgId);
    if (!isAdmin && !isDonor && !isPickupNgo) {
      throw new ApiError(404, 'Target record not found.');
    }
    return {
      targetSummary: `Pickup ${pickup.pickupCode} (${pickup.status})`,
      targetOwnerUserId: pickup.donorId || null,
      targetOrganizationId: pickup.organizationId || null,
    };
  }

  if (targetType === ABUSE_REPORT_TARGET_TYPES.RATING) {
    const rating = await Rating.findById(targetId)
      .select('_id direction targetOrganizationId stars isHidden')
      .lean();
    if (!rating) {
      throw new ApiError(404, 'Target record not found.');
    }
    // NGO owners can report anonymized donor_to_org feedback on their org once public threshold is met;
    // NGO->donor ratings remain strictly admin-only and invisible elsewhere.
    let canSeeRating = isAdmin;
    if (
      !canSeeRating &&
      userOrgId &&
      rating.direction === RATING_DIRECTIONS.DONOR_TO_ORG &&
      !rating.isHidden &&
      String(rating.targetOrganizationId) === String(userOrgId)
    ) {
      const visibleCount = await Rating.countDocuments({
        targetOrganizationId: userOrgId,
        direction: RATING_DIRECTIONS.DONOR_TO_ORG,
        isHidden: false,
      });
      if (visibleCount >= (env.RATING_MIN_PUBLIC ?? 3)) {
        canSeeRating = true;
      }
    }

    if (!canSeeRating) {
      throw new ApiError(404, 'Target record not found.');
    }

    return {
      targetSummary: `Feedback rating (${rating.stars}/5 stars)`,
      targetOwnerUserId: null,
      targetOrganizationId: rating.targetOrganizationId || null,
    };
  }

  if (targetType === ABUSE_REPORT_TARGET_TYPES.DISPOSALPOINT) {
    const point = await DisposalPoint.findById(targetId)
      .select('_id name city status optedInOrganizationId')
      .lean();
    if (!point) {
      throw new ApiError(404, 'Target record not found.');
    }
    if (!isAdmin && point.status !== 'active') {
      throw new ApiError(404, 'Target record not found.');
    }
    return {
      targetSummary: `Disposal point: ${point.name}${point.city ? ` (${point.city})` : ''}`,
      targetOwnerUserId: null,
      targetOrganizationId: point.optedInOrganizationId || null,
    };
  }

  throw new ApiError(404, 'Target record not found.');
}

export async function createAbuseReport({ user, payload, req = null, now = new Date() }) {
  const { targetType, targetId, category, description } = payload;

  assertNoPiiInText(description, 'Report description', {
    allowCodes: true,
    checkProfanity: false,
  });

  const targetMeta = await resolveVisibleReportTarget({ user, targetType, targetId });

  const todayStart = startOfDayIST(now);
  const dailyLimit = env.ABUSE_REPORT_DAILY_LIMIT || 5;
  const todaysCount = await AbuseReport.countDocuments({
    reporterId: user._id,
    createdAt: { $gte: todayStart },
  });
  if (todaysCount >= dailyLimit) {
    throw new ApiError(
      429,
      `You have reached the maximum of ${dailyLimit} safety reports per day.`
    );
  }

  const existingOpen = await AbuseReport.exists({
    reporterId: user._id,
    targetType,
    targetId,
    status: { $in: [ABUSE_REPORT_STATUSES.OPEN, ABUSE_REPORT_STATUSES.IN_REVIEW] },
  });
  if (existingOpen) {
    throw new ApiError(409, 'You already have an open safety report for this item.');
  }

  const reportCode = await generateAbuseReportCode();
  const report = await AbuseReport.create({
    reportCode,
    reporterId: user._id,
    targetType,
    targetId,
    targetSummary: targetMeta.targetSummary,
    targetOwnerUserId: targetMeta.targetOwnerUserId,
    targetOrganizationId: targetMeta.targetOrganizationId,
    category,
    description: description.trim(),
    status: ABUSE_REPORT_STATUSES.OPEN,
    history: [
      {
        status: ABUSE_REPORT_STATUSES.OPEN,
        by: user._id,
        note: 'Safety report submitted',
        at: now,
      },
    ],
  });

  // Generic acknowledgement to reporter only (never exposes target/reported party)
  await notify(user._id, {
    type: NOTIFICATION_TYPES.SAFETY_REPORT_NEW,
    i18nKey: 'notifications.safetyReportNew',
    params: { reportCode },
    link: '/notifications',
    push: false,
  });

  // Urgent categories alert active administrators with one grouped broadcast
  if (ABUSE_REPORT_URGENT_CATEGORIES.includes(category)) {
    const admins = await User.find({ role: ROLES.ADMIN, accountStatus: 'active' })
      .select('_id')
      .lean();
    if (admins.length > 0) {
      await notifyMany(
        admins.map((a) => a._id),
        {
          type: NOTIFICATION_TYPES.SAFETY_REPORT_NEW,
          i18nKey: 'notifications.safetyReportUrgentAdmin',
          params: { reportCode },
          link: '/admin/safety',
          push: true,
        }
      );
    }
  }

  await recordAuditLog({
    userId: user._id,
    action: AUDIT_ACTIONS.SAFETY_REPORT_CREATED,
    req,
    meta: {
      reportId: String(report._id),
      reportCode,
      targetType,
      category,
    },
  });

  return {
    report: {
      _id: report._id,
      reportCode: report.reportCode,
      targetType: report.targetType,
      category: report.category,
      status: report.status,
      createdAt: report.createdAt,
    },
  };
}

export async function getMyAbuseReports({ user, page = 1, limit = 20 }) {
  const filter = { reporterId: user._id };
  const [total, rows] = await Promise.all([
    AbuseReport.countDocuments(filter),
    AbuseReport.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .select('reportCode targetType category status targetSummary createdAt resolvedAt')
      .lean(),
  ]);

  return {
    reports: rows,
    pagination: {
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}

export async function listAdminAbuseReports({ query = {} }) {
  const { status = null, category = null, targetType = null, page = 1, limit = 20 } = query;
  const filter = {};
  if (status) filter.status = status;
  if (category) filter.category = category;
  if (targetType) filter.targetType = targetType;

  const [total, openCount, inReviewCount, resolvedCount, urgentOpenCount, rows] =
    await Promise.all([
      AbuseReport.countDocuments(filter),
      AbuseReport.countDocuments({ status: ABUSE_REPORT_STATUSES.OPEN }),
      AbuseReport.countDocuments({ status: ABUSE_REPORT_STATUSES.IN_REVIEW }),
      AbuseReport.countDocuments({
        status: { $in: [ABUSE_REPORT_STATUSES.RESOLVED, ABUSE_REPORT_STATUSES.DISMISSED] },
      }),
      AbuseReport.countDocuments({
        status: { $in: [ABUSE_REPORT_STATUSES.OPEN, ABUSE_REPORT_STATUSES.IN_REVIEW] },
        category: { $in: ABUSE_REPORT_URGENT_CATEGORIES },
      }),
      AbuseReport.find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .populate('reporterId', 'name role')
        .lean(),
    ]);

  return {
    summary: {
      open: openCount,
      inReview: inReviewCount,
      resolvedOrDismissed: resolvedCount,
      urgentOpen: urgentOpenCount,
    },
    reports: rows.map((r) => ({
      _id: r._id,
      reportCode: r.reportCode,
      targetType: r.targetType,
      targetId: r.targetId,
      targetSummary: r.targetSummary,
      category: r.category,
      isUrgent: ABUSE_REPORT_URGENT_CATEGORIES.includes(r.category),
      status: r.status,
      reporter: r.reporterId
        ? { _id: r.reporterId._id, name: r.reporterId.name, role: r.reporterId.role }
        : null,
      notesCount: (r.internalNotes || []).length,
      createdAt: r.createdAt,
      resolvedAt: r.resolvedAt || null,
    })),
    pagination: {
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}

export async function getAdminAbuseReportDetail({ reportId }) {
  if (!mongoose.Types.ObjectId.isValid(reportId)) {
    throw new ApiError(404, 'Safety report not found.');
  }

  const report = await AbuseReport.findById(reportId)
    .populate('reporterId', 'name role email city')
    .populate('targetOwnerUserId', 'name role accountStatus')
    .populate('targetOrganizationId', 'name city verificationStatus')
    .populate('internalNotes.authorId', 'name role')
    .populate('history.by', 'name role')
    .lean();

  if (!report) {
    throw new ApiError(404, 'Safety report not found.');
  }

  return {
    report,
    actionLinks: {
      usersUrl: report.targetOwnerUserId
        ? `/admin/users?search=${encodeURIComponent(report.targetOwnerUserId.name || '')}`
        : '/admin/users',
      organizationsUrl: report.targetOrganizationId ? '/admin/organizations' : null,
      matchingUrl: ['claim', 'transfer', 'pickup', 'organization'].includes(report.targetType)
        ? '/admin/matching'
        : null,
      donationsUrl: report.targetType === 'donation' ? '/admin/donations' : null,
    },
  };
}

export async function updateAdminAbuseReport({
  reportId,
  adminUser,
  payload,
  req = null,
  now = new Date(),
}) {
  if (!mongoose.Types.ObjectId.isValid(reportId)) {
    throw new ApiError(404, 'Safety report not found.');
  }

  const report = await AbuseReport.findById(reportId);
  if (!report) {
    throw new ApiError(404, 'Safety report not found.');
  }

  const prevStatus = report.status;
  const nextStatus = payload.status || prevStatus;
  const note = String(payload.note || '').trim();

  if (!payload.status && !note) {
    throw new ApiError(422, 'Provide a new status or an internal note.');
  }

  if (note) {
    report.internalNotes.push({
      authorId: adminUser._id,
      note,
      createdAt: now,
    });
  }

  if (payload.status && payload.status !== prevStatus) {
    report.status = payload.status;
    if (
      payload.status === ABUSE_REPORT_STATUSES.RESOLVED ||
      payload.status === ABUSE_REPORT_STATUSES.DISMISSED
    ) {
      report.resolvedAt = now;
      report.resolvedBy = adminUser._id;
    } else {
      report.resolvedAt = null;
      report.resolvedBy = null;
    }
    report.history.push({
      status: payload.status,
      by: adminUser._id,
      note: note ? 'Status updated with internal note' : `Status set to ${payload.status}`,
      at: now,
    });
  }

  await report.save();

  // Send generic outcome notification ONLY to the reporter when resolved or dismissed (never expose details)
  if (
    prevStatus !== nextStatus &&
    (nextStatus === ABUSE_REPORT_STATUSES.RESOLVED ||
      nextStatus === ABUSE_REPORT_STATUSES.DISMISSED)
  ) {
    await notify(report.reporterId, {
      type: NOTIFICATION_TYPES.SAFETY_REPORT_UPDATE,
      i18nKey: 'notifications.safetyReportUpdate',
      params: { reportCode: report.reportCode },
      link: '/notifications',
      push: false,
    });
  }

  await recordAuditLog({
    userId: adminUser._id,
    action: AUDIT_ACTIONS.SAFETY_REPORT_UPDATED,
    req,
    meta: {
      reportId: String(report._id),
      reportCode: report.reportCode,
      prevStatus,
      nextStatus,
      noteAdded: Boolean(note),
    },
  });

  return getAdminAbuseReportDetail({ reportId: report._id });
}

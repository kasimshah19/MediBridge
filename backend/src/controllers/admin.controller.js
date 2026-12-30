import mongoose from 'mongoose';
import { DateTime } from 'luxon';
import asyncHandler from '../middleware/asyncHandler.js';
import Organization from '../models/Organization.js';
import User from '../models/User.js';
import Donation from '../models/Donation.js';
import { notify } from '../services/notification.service.js';
import AuditLog from '../models/AuditLog.js';
import Claim from '../models/Claim.js';
import Request from '../models/Request.js';
import Transfer from '../models/Transfer.js';
import Medicine from '../models/Medicine.js';
import CustodyEvent from '../models/CustodyEvent.js';
import Verification from '../models/Verification.js';
import ApiError from '../utils/ApiError.js';
import ApiResponse from '../utils/ApiResponse.js';
import verificationService from '../services/verification.service.js';
import {
  listAppealsForAdmin,
  updateAppealEligibility as updateAppealEligibilityService,
} from '../services/appeal.service.js';
import { cancelClaim as cancelClaimService } from '../services/claim.service.js';
import { buildTrace, verifyChain } from '../services/custody.service.js';
import {
  sendOrgVerifiedEmail,
  sendOrgRejectedEmail,
  sendUserApprovedEmail,
  sendUserRejectedEmail,
  sendAccountStatusChangedEmail,
} from '../services/email.service.js';
import { sanitizeCsvCell } from '../services/report.service.js';
import { getAtlasStorageUsage } from '../services/systemStorage.service.js';
import recordAuditLog from '../services/audit.service.js';
import { withTransaction, withSession } from '../utils/withTransaction.js';
import { enqueueOutboxEvent, flushOutboxBestEffort } from '../services/outbox.service.js';
import env from '../config/env.js';
import {
  buildSmartMedicineQuery,
  getCappedMedicineCandidatePool,
  buildIndexedMedicineMatchOr,
} from '../services/nameAlias.service.js';
import {
  ORG_STATUS,
  ROLES,
  APPROVAL_STATUS,
  AUDIT_ACTIONS,
  DONATION_STATUS,
  CLAIM_STATUS,
  REQUEST_STATUS,
  TRANSFER_STATUS,
  MEDICINE_STATUS,
  RISK_LEVELS,
  NOTIFICATION_TYPES,
} from '../config/constants.js';

/**
 * Get paginated list of organizations with status counts and search filter.
 * @route GET /api/admin/organizations
 */
export const getOrganizations = asyncHandler(async (req, res) => {
  const page = parseInt(req.query.page, 10) || 1;
  const limit = parseInt(req.query.limit, 10) || 10;
  const skip = (page - 1) * limit;

  const { status, type, search } = req.query;

  const query = {};

  // Status filter (exclude drafts by default from general view)
  if (status && status !== 'all') {
    query.verificationStatus = status;
  } else if (!status || status === 'all') {
    query.verificationStatus = { $ne: ORG_STATUS.DRAFT };
  }

  if (type && type !== 'all') {
    query.type = type;
  }

  if (search) {
    const searchRegex = new RegExp(search.trim(), 'i');
    query.$or = [
      { name: searchRegex },
      { registrationNumber: searchRegex },
      { city: searchRegex },
      { contactPerson: searchRegex },
    ];
  }

  const [organizations, total, counts] = await Promise.all([
    Organization.find(query)
      .populate('ownerId', 'name email phone avatarUrl')
      .populate('verifiedBy', 'name email')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit),
    Organization.countDocuments(query),
    (async () => {
      const [pending, verified, rejected, draft, nonDraft] = await Promise.all([
        Organization.countDocuments({ verificationStatus: ORG_STATUS.PENDING }),
        Organization.countDocuments({ verificationStatus: ORG_STATUS.VERIFIED }),
        Organization.countDocuments({ verificationStatus: ORG_STATUS.REJECTED }),
        Organization.countDocuments({ verificationStatus: ORG_STATUS.DRAFT }),
        Organization.countDocuments({ verificationStatus: { $ne: ORG_STATUS.DRAFT } }),
      ]);
      return {
        pending,
        verified,
        rejected,
        draft,
        all: nonDraft,
      };
    })(),
  ]);

  res.status(200).json(
    new ApiResponse(
      200,
      {
        organizations,
        total,
        page,
        totalPages: Math.ceil(total / limit) || 1,
        counts,
      },
      'Organizations retrieved successfully.'
    )
  );
});

/**
 * Get full organization details by ID.
 * @route GET /api/admin/organizations/:id
 */
export const getOrganizationById = asyncHandler(async (req, res, next) => {
  const organization = await Organization.findById(req.params.id)
    .populate('ownerId', 'name email phone avatarUrl createdAt')
    .populate('verifiedBy', 'name email')
    .populate('reviewHistory.reviewerId', 'name email');

  if (!organization) {
    return next(new ApiError(404, 'Organization not found.'));
  }

  res.status(200).json(
    new ApiResponse(200, { organization }, 'Organization retrieved successfully.')
  );
});

/**
 * Review organization verification (approve or reject with mandatory note).
 * @route PATCH /api/admin/organizations/:id/review
 */
export const reviewOrganization = asyncHandler(async (req, res, next) => {
  const { decision, note } = req.body;

  const organization = await Organization.findById(req.params.id);
  if (!organization) {
    return next(new ApiError(404, 'Organization not found.'));
  }

  if (organization.verificationStatus !== ORG_STATUS.PENDING) {
    return next(
      new ApiError(
        409,
        `Only organizations in "pending" status can be reviewed. Current status is "${organization.verificationStatus}".`
      )
    );
  }

  const owner = await User.findById(organization.ownerId);
  if (!owner) {
    return next(new ApiError(404, 'Organization owner account not found.'));
  }

  const outboxEvents = [];
  const reviewedAt = new Date();
  const reviewEntry = {
    decision,
    note: note || '',
    reviewerId: req.user._id,
    at: reviewedAt,
  };

  const savedOrg = await withTransaction(
    async (session) => {
      const orgDoc = session
        ? await withSession(Organization.findById(req.params.id), session)
        : organization;
      const ownerDoc = session
        ? await withSession(User.findById(organization.ownerId), session)
        : owner;

      if (!orgDoc || orgDoc.verificationStatus !== ORG_STATUS.PENDING) {
        throw new ApiError(
          409,
          `Only organizations in "pending" status can be reviewed. Current status is "${orgDoc?.verificationStatus}".`
        );
      }
      if (!ownerDoc) {
        throw new ApiError(404, 'Organization owner account not found.');
      }

      orgDoc.reviewHistory.push(reviewEntry);

      if (decision === 'verified') {
        orgDoc.verificationStatus = ORG_STATUS.VERIFIED;
        orgDoc.verificationNote = note || null;
        orgDoc.verifiedBy = req.user._id;
        orgDoc.verifiedAt = reviewedAt;

        ownerDoc.approvalStatus = APPROVAL_STATUS.APPROVED;
        ownerDoc.approvalNote = null;
        ownerDoc.approvedBy = req.user._id;
        ownerDoc.approvedAt = reviewedAt;

        await orgDoc.save(session ? { session } : undefined);
        await ownerDoc.save(session ? { session } : undefined);

        await recordAuditLog({
          userId: req.user._id,
          action: AUDIT_ACTIONS.ORG_VERIFIED,
          req,
          meta: { orgId: orgDoc._id, ownerId: ownerDoc._id, decision },
          session,
        });

        const nEvt = await enqueueOutboxEvent({
          type: 'notify',
          dedupKey: `org_review:verified:notify:${orgDoc._id}:${ownerDoc._id}`,
          payload: {
            recipientId: ownerDoc._id,
            options: {
              type: NOTIFICATION_TYPES.VERIFICATION,
              i18nKey: 'notifications.orgVerified',
              params: { orgName: orgDoc.name },
              title: 'Organization Verified',
              message: `Your organization "${orgDoc.name}" has been verified. Welcome to MediBridge!`,
              link: '/ngo/dashboard',
            },
          },
          session,
        });
        const eEvt = await enqueueOutboxEvent({
          type: 'email',
          template: 'org_verified',
          dedupKey: `org_review:verified:email:${orgDoc._id}:${ownerDoc._id}`,
          payload: {
            userId: ownerDoc._id,
            orgName: orgDoc.name,
          },
          session,
        });
        if (nEvt) outboxEvents.push(nEvt);
        if (eEvt) outboxEvents.push(eEvt);
      } else {
        orgDoc.verificationStatus = ORG_STATUS.REJECTED;
        orgDoc.verificationNote = note;

        ownerDoc.approvalStatus = APPROVAL_STATUS.REJECTED;
        ownerDoc.approvalNote = note;

        await orgDoc.save(session ? { session } : undefined);
        await ownerDoc.save(session ? { session } : undefined);

        await recordAuditLog({
          userId: req.user._id,
          action: AUDIT_ACTIONS.ORG_REJECTED,
          req,
          meta: { orgId: orgDoc._id, ownerId: ownerDoc._id, note },
          session,
        });

        const nEvt = await enqueueOutboxEvent({
          type: 'notify',
          dedupKey: `org_review:rejected:notify:${orgDoc._id}:${ownerDoc._id}:${reviewedAt.getTime()}`,
          payload: {
            recipientId: ownerDoc._id,
            options: {
              type: NOTIFICATION_TYPES.VERIFICATION,
              i18nKey: 'notifications.orgRejected',
              params: { orgName: orgDoc.name },
              title: 'Organization Verification Update',
              message: `Your organization "${orgDoc.name}" was not approved: ${note}`,
              link: '/ngo/onboarding',
            },
          },
          session,
        });
        const eEvt = await enqueueOutboxEvent({
          type: 'email',
          template: 'org_rejected',
          dedupKey: `org_review:rejected:email:${orgDoc._id}:${ownerDoc._id}:${reviewedAt.getTime()}`,
          payload: {
            userId: ownerDoc._id,
            orgName: orgDoc.name,
            note,
          },
          session,
        });
        if (nEvt) outboxEvents.push(nEvt);
        if (eEvt) outboxEvents.push(eEvt);
      }

      return orgDoc;
    },
    { conflictMessage: 'Organization review collided with a concurrent update. Please retry.' }
  );

  if (outboxEvents.length > 0) {
    await flushOutboxBestEffort(outboxEvents);
  } else {
    if (decision === 'verified') {
      await notify(owner._id, {
        type: NOTIFICATION_TYPES.VERIFICATION,
        i18nKey: 'notifications.orgVerified',
        params: { orgName: savedOrg.name },
        title: 'Organization Verified',
        message: `Your organization "${savedOrg.name}" has been verified. Welcome to MediBridge!`,
        link: '/ngo/dashboard',
      });
      await sendOrgVerifiedEmail({
        to: owner.email,
        name: owner.name,
        orgName: savedOrg.name,
        lang: owner.preferredLanguage || 'en',
      });
    } else {
      await notify(owner._id, {
        type: NOTIFICATION_TYPES.VERIFICATION,
        i18nKey: 'notifications.orgRejected',
        params: { orgName: savedOrg.name },
        title: 'Organization Verification Update',
        message: `Your organization "${savedOrg.name}" was not approved: ${note}`,
        link: '/ngo/onboarding',
      });
      await sendOrgRejectedEmail({
        to: owner.email,
        name: owner.name,
        orgName: savedOrg.name,
        note,
        lang: owner.preferredLanguage || 'en',
      });
    }
  }

  res.status(200).json(
    new ApiResponse(
      200,
      { organization: savedOrg },
      `Organization successfully ${decision === 'verified' ? 'verified' : 'rejected'}.`
    )
  );
});

/**
 * Get users list for admin management (especially pharmacists pending verification).
 * @route GET /api/admin/users
 */
export const getUsers = asyncHandler(async (req, res) => {
  const page = parseInt(req.query.page, 10) || 1;
  const limit = parseInt(req.query.limit, 10) || 10;
  const skip = (page - 1) * limit;

  const { role, approvalStatus, status, search } = req.query;

  const query = {};
  if (role && role !== 'all') query.role = role;
  const effectiveApproval = approvalStatus || status;
  if (effectiveApproval && effectiveApproval !== 'all') query.approvalStatus = effectiveApproval;

  if (search) {
    const searchRegex = new RegExp(search.trim(), 'i');
    query.$or = [
      { name: searchRegex },
      { email: searchRegex },
      { phone: searchRegex },
      { 'pharmacistProfile.licenseNumber': searchRegex },
      { 'pharmacistProfile.pharmacyName': searchRegex },
    ];
  }

  const [users, total, pendingPharmacists, approvedPharmacists, rejectedPharmacists] =
    await Promise.all([
      User.find(query).sort({ createdAt: -1 }).skip(skip).limit(limit),
      User.countDocuments(query),
      User.countDocuments({ role: ROLES.PHARMACIST, approvalStatus: APPROVAL_STATUS.PENDING }),
      User.countDocuments({ role: ROLES.PHARMACIST, approvalStatus: APPROVAL_STATUS.APPROVED }),
      User.countDocuments({ role: ROLES.PHARMACIST, approvalStatus: APPROVAL_STATUS.REJECTED }),
    ]);

  res.status(200).json(
    new ApiResponse(
      200,
      {
        users,
        total,
        page,
        totalPages: Math.ceil(total / limit) || 1,
        counts: {
          pendingPharmacists,
          approvedPharmacists,
          rejectedPharmacists,
        },
      },
      'Users retrieved successfully.'
    )
  );
});

/**
 * Review user application (specifically pharmacists).
 * @route PATCH /api/admin/users/:id/review
 */
export const reviewUser = asyncHandler(async (req, res, next) => {
  const { decision, note } = req.body;

  const user = await User.findById(req.params.id);
  if (!user) {
    return next(new ApiError(404, 'User not found.'));
  }

  if (user.role !== ROLES.PHARMACIST) {
    return next(
      new ApiError(
        400,
        'Direct user review is only applicable to pharmacists. NGO approval is handled via organization review.'
      )
    );
  }

  if (decision === 'approved') {
    user.approvalStatus = APPROVAL_STATUS.APPROVED;
    user.approvalNote = note || null;
    user.approvedBy = req.user._id;
    user.approvedAt = new Date();
    await user.save();

    await notify(user._id, {
      type: NOTIFICATION_TYPES.VERIFICATION,
      i18nKey: 'notifications.pharmacistApproved',
      title: 'Pharmacist Account Approved',
      message: 'Your pharmacist registration has been verified and approved.',
      link: '/pharmacist/dashboard',
    });

    await sendUserApprovedEmail({
      to: user.email,
      name: user.name,
      role: user.role,
      lang: user.preferredLanguage || 'en',
    });

    await recordAuditLog({
      userId: req.user._id,
      action: AUDIT_ACTIONS.USER_APPROVED,
      req,
      meta: { targetUserId: user._id, role: user.role },
    });
  } else {
    // decision === 'rejected'
    user.approvalStatus = APPROVAL_STATUS.REJECTED;
    user.approvalNote = note;
    await user.save();

    await notify(user._id, {
      type: NOTIFICATION_TYPES.VERIFICATION,
      i18nKey: 'notifications.pharmacistRejected',
      title: 'Pharmacist Verification Update',
      message: `Your verification was not approved: ${note}`,
      link: '/approval-pending',
    });

    await sendUserRejectedEmail({
      to: user.email,
      name: user.name,
      role: user.role,
      note,
      lang: user.preferredLanguage || 'en',
    });

    await recordAuditLog({
      userId: req.user._id,
      action: AUDIT_ACTIONS.USER_REJECTED,
      req,
      meta: { targetUserId: user._id, role: user.role, note },
    });
  }

  res.status(200).json(
    new ApiResponse(
      200,
      { user },
      `Pharmacist ${decision === 'approved' ? 'approved' : 'rejected'} successfully.`
    )
  );
});

/**
 * Get real overview metrics for the administrator dashboard.
 * @route GET /api/admin/overview
 */
export const getOverview = asyncHandler(async (_req, res) => {
  const now = new Date();

  const slaHours = env.VERIFICATION_SLA_HOURS || 24;
  const overdueCutoff = new Date(now.getTime() - slaHours * 3600000);

  const [
    pendingOrganizations,
    verifiedOrganizations,
    pendingPharmacists,
    approvedPharmacists,
    totalDonors,
    totalUsers,
    recentActivity,
    donationsAwaitingVerification,
    oldestDonation,
    donationsAwaitingMatch,
    pendingClaims,
    highRiskAwaitingReview,
    overdueReviews,
  ] = await Promise.all([
    Organization.countDocuments({ verificationStatus: ORG_STATUS.PENDING }),
    Organization.countDocuments({ verificationStatus: ORG_STATUS.VERIFIED }),
    User.countDocuments({ role: ROLES.PHARMACIST, approvalStatus: APPROVAL_STATUS.PENDING }),
    User.countDocuments({ role: ROLES.PHARMACIST, approvalStatus: APPROVAL_STATUS.APPROVED }),
    User.countDocuments({ role: ROLES.DONOR }),
    User.countDocuments(),
    AuditLog.find()
      .populate('userId', 'name email role')
      .sort({ createdAt: -1 })
      .limit(10),
    Donation.countDocuments({ status: DONATION_STATUS.UNDER_VERIFICATION }),
    Donation.findOne({ status: DONATION_STATUS.UNDER_VERIFICATION })
      .sort({ submittedAt: 1 })
      .select('submittedAt'),
    Donation.countDocuments({ status: DONATION_STATUS.APPROVED }),
    Claim.countDocuments({ status: CLAIM_STATUS.PENDING }),
    Donation.countDocuments({
      'riskAssessment.level': RISK_LEVELS.HIGH,
      'riskReview.decision': { $in: [null, undefined] },
    }),
    Donation.countDocuments({
      status: DONATION_STATUS.UNDER_VERIFICATION,
      $or: [
        { slaDeadline: { $lte: now } },
        { slaDeadline: null, submittedAt: { $lte: overdueCutoff } },
      ],
    }),
  ]);

  const oldestWaitingHours =
    oldestDonation && oldestDonation.submittedAt
      ? Math.max(0, Math.floor((now.getTime() - new Date(oldestDonation.submittedAt).getTime()) / 3600000))
      : 0;

  res.status(200).json(
    new ApiResponse(
      200,
      {
        pendingOrganizations,
        verifiedOrganizations,
        pendingPharmacists,
        approvedPharmacists,
        totalDonors,
        totalUsers,
        recentActivity,
        donationsAwaitingVerification,
        oldestWaitingHours,
        donationsAwaitingMatch,
        pendingClaims,
        highRiskAwaitingReview,
        overdueReviews,
      },
      'Admin overview retrieved successfully.'
    )
  );
});

/**
 * Force release a claimed donation.
 * @route POST /api/admin/verification/donations/:id/force-release
 */
export const forceReleaseDonation = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new ApiError(400, 'Invalid donation ID format.');
  }
  const reason = (req.validated || req.body)?.reason || '';
  const result = await verificationService.releaseDonation({
    donationId: id,
    userId: req.user._id,
    isAdmin: true,
    reason,
    req,
  });

  res.status(200).json(new ApiResponse(200, result, 'Donation claim force-released by administrator.'));
});

/**
 * Filterable verification audit log for admins.
 * @route GET /api/admin/verification/log
 */
export const getVerificationLog = asyncHandler(async (req, res) => {
  const { decision, pharmacistId, search, from, to, page, limit } = req.query;
  const result = await verificationService.getAdminVerificationLog({
    decision,
    pharmacistId,
    search,
    from,
    to,
    page,
    limit,
  });

  res.status(200).json(new ApiResponse(200, result, 'Verification log retrieved successfully.'));
});

/**
 * High-level verification summary and active claims for admins.
 * @route GET /api/admin/verification/summary
 */
export const getVerificationSummary = asyncHandler(async (_req, res) => {
  const summary = await verificationService.getAdminVerificationSummary();
  res.status(200).json(new ApiResponse(200, summary, 'Verification summary retrieved successfully.'));
});

/**
 * List donor verification appeals for admin eligibility review (no donor email/phone/address).
 * @route GET /api/admin/verification/appeals
 */
export const getVerificationAppeals = asyncHandler(async (req, res) => {
  const querySource = req.validatedQuery || req.query;
  const result = await listAppealsForAdmin(querySource);
  res.status(200).json(new ApiResponse(200, result, 'Verification appeals retrieved successfully.'));
});

/**
 * Admin marks an appeal strictly as reapproval_eligible or closed_ineligible.
 * Never approves or reverses clinical pharmacist decisions.
 * @route PATCH /api/admin/verification/appeals/:appealId/eligibility
 */
export const updateVerificationAppealEligibility = asyncHandler(async (req, res) => {
  const { appealId } = req.params;
  const { outcome, note } = req.validated || req.body;
  const appeal = await updateAppealEligibilityService({
    appealId,
    adminId: req.user._id,
    outcome,
    note,
    req,
  });
  res
    .status(200)
    .json(new ApiResponse(200, appeal, 'Verification appeal eligibility status updated.'));
});

/**
 * Matching and claims overview summary for admin.
 * @route GET /api/admin/matching/summary
 */
export const getMatchingSummary = asyncHandler(async (_req, res) => {
  const [
    totalClaims,
    pendingClaims,
    acceptedClaims,
    closedClaims,
    donationsAwaitingMatch,
    openRequirements,
    distanceAgg,
  ] = await Promise.all([
    Claim.countDocuments(),
    Claim.countDocuments({ status: CLAIM_STATUS.PENDING }),
    Claim.countDocuments({ status: CLAIM_STATUS.ACCEPTED }),
    Claim.countDocuments({
      status: {
        $in: [
          CLAIM_STATUS.DECLINED,
          CLAIM_STATUS.WITHDRAWN,
          CLAIM_STATUS.CANCELLED,
          CLAIM_STATUS.EXPIRED,
          CLAIM_STATUS.SUPERSEDED,
        ],
      },
    }),
    Donation.countDocuments({ status: DONATION_STATUS.APPROVED }),
    Request.countDocuments({ status: REQUEST_STATUS.OPEN }),
    Claim.aggregate([
      { $match: { status: CLAIM_STATUS.ACCEPTED } },
      { $group: { _id: null, avgDistance: { $avg: '$distanceKm' } } },
    ]),
  ]);

  const avgDistanceKm =
    distanceAgg.length > 0 && distanceAgg[0].avgDistance
      ? Math.round(distanceAgg[0].avgDistance * 10) / 10
      : 0;

  res.status(200).json(
    new ApiResponse(
      200,
      {
        totalClaims,
        pendingClaims,
        acceptedClaims,
        closedClaims,
        donationsAwaitingMatch,
        openRequirements,
        avgDistanceKm,
      },
      'Admin matching summary retrieved.'
    )
  );
});

/**
 * Filterable claims list for admins.
 * @route GET /api/admin/claims
 */
export const getAdminClaims = asyncHandler(async (req, res) => {
  const { status, search, page = 1, limit = 15 } = req.query;
  const query = {};
  if (status && status !== 'all') {
    query.status = status;
  }
  if (search) {
    query.claimCode = { $regex: search, $options: 'i' };
  }

  const pageNum = parseInt(page, 10) || 1;
  const limitNum = Math.min(parseInt(limit, 10) || 15, 50);
  const skip = (pageNum - 1) * limitNum;

  const [claims, total] = await Promise.all([
    Claim.find(query)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limitNum)
      .populate('organizationId', 'name city state')
      .populate('donorId', 'name city state')
      .populate('donationId', 'donationCode status'),
    Claim.countDocuments(query),
  ]);

  res.status(200).json(
    new ApiResponse(
      200,
      {
        claims,
        pagination: {
          page: pageNum,
          limit: limitNum,
          total,
          pages: Math.ceil(total / limitNum),
        },
      },
      'Admin claims list retrieved.'
    )
  );
});

/**
 * Admin force-cancellation of an active or pending claim.
 * @route POST /api/admin/claims/:id/cancel
 */
export const cancelAdminClaim = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { reason } = req.body;

  const claim = await cancelClaimService({
    claimId: id,
    user: req.user,
    reason,
    req,
    isAdmin: true,
  });

  res.status(200).json(
    new ApiResponse(200, { claim }, 'Claim cancelled by administrator.')
  );
});

/**
 * Requirements list for admins.
 * @route GET /api/admin/requirements
 */
export const getAdminRequirements = asyncHandler(async (req, res) => {
  const { status, urgency, search, page = 1, limit = 15 } = req.query;
  const query = {};
  if (status && status !== 'all') query.status = status;
  if (urgency && urgency !== 'all') query.urgency = urgency;
  let reqSearchAssist = null;
  if (search && String(search).trim()) {
    const escaped = String(search).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(escaped, 'i');
    if (env.FEATURE_NAME_NORMALIZATION) {
      const poolRows = await Request.aggregate([
        { $group: { _id: { $ifNull: ['$medicineKey', '$medicineNameLower'] }, name: { $first: '$medicineName' } } },
        { $limit: 200 },
      ]);
      const pool = poolRows.map((r) => r.name || r._id).filter(Boolean);
      const smart = await buildSmartMedicineQuery(search, pool);
      const orClauses = [{ medicineName: regex }, { genericName: regex }];
      if (smart.expandedKeys.length > 0) {
        orClauses.push({ medicineKey: { $in: smart.expandedKeys } });
        orClauses.push({ genericKey: { $in: smart.expandedKeys } });
        orClauses.push({ medicineNameLower: { $in: smart.expandedKeys } });
      }
      if (smart.prefixRegex) {
        orClauses.push({ medicineKey: smart.prefixRegex });
        orClauses.push({ genericKey: smart.prefixRegex });
        orClauses.push({ medicineNameLower: smart.prefixRegex });
      }
      query.$or = orClauses;
      reqSearchAssist = {
        includingSimilarNames: smart.includingSimilarNames,
        matchedViaGeneric: smart.matchedViaGeneric,
        matchedTerms: (smart.similarTerms || []).slice(0, 6),
        didYouMean: smart.didYouMean,
      };
    } else {
      query.medicineName = { $regex: search, $options: 'i' };
    }
  }

  const pageNum = parseInt(page, 10) || 1;
  const limitNum = Math.min(parseInt(limit, 10) || 15, 50);
  const skip = (pageNum - 1) * limitNum;

  const [requirements, total] = await Promise.all([
    Request.find(query)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limitNum)
      .populate('organizationId', 'name city state pincode')
      .populate('requestedBy', 'name email'),
    Request.countDocuments(query),
  ]);

  res.status(200).json(
    new ApiResponse(
      200,
      {
        requirements,
        pagination: {
          page: pageNum,
          limit: limitNum,
          total,
          pages: Math.ceil(total / limitNum),
        },
        searchAssist: reqSearchAssist,
      },
      'Admin requirements list retrieved.'
    )
  );
});

/**
 * Verified organizations map coordinates.
 * @route GET /api/admin/organizations/map
 */
export const getOrganizationsMap = asyncHandler(async (_req, res) => {
  const organizations = await Organization.find({
    verificationStatus: ORG_STATUS.VERIFIED,
  }).select('name type city state pincode location servicesOffered');

  res.status(200).json(
    new ApiResponse(200, { organizations }, 'Verified organizations map data retrieved.')
  );
});

/**
 * List all transfers for admin overview.
 * @route GET /api/admin/transfers
 */
export const getAdminTransfers = asyncHandler(async (req, res) => {
  const page = parseInt(req.query.page, 10) || 1;
  const limit = Math.min(parseInt(req.query.limit, 10) || 15, 50);
  const skip = (page - 1) * limit;
  const { status, search } = req.query;

  const query = {};

  if (status && status !== 'all') {
    query.status = status;
  }

  if (search && search.trim()) {
    const searchRegex = new RegExp(search.trim(), 'i');
    const [matchingDonations, matchingOrgs, matchingUsers] = await Promise.all([
      Donation.find({ donationCode: searchRegex }).select('_id'),
      Organization.find({ name: searchRegex }).select('_id'),
      User.find({ name: searchRegex }).select('_id'),
    ]);

    query.$or = [
      { transferCode: searchRegex },
      { donationId: { $in: matchingDonations.map((d) => d._id) } },
      { organizationId: { $in: matchingOrgs.map((o) => o._id) } },
      { donorId: { $in: matchingUsers.map((u) => u._id) } },
    ];
  }

  const [transfers, total] = await Promise.all([
    Transfer.find(query)
      .populate('donationId', 'donationCode pickupAddress location')
      .populate('organizationId', 'name city state')
      .populate('donorId', 'name email phone')
      .populate('claimId', 'claimCode')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit),
    Transfer.countDocuments(query),
  ]);

  res.status(200).json(
    new ApiResponse(
      200,
      {
        transfers,
        pagination: {
          total,
          page,
          limit,
          pages: Math.ceil(total / limit),
        },
      },
      'Admin transfers retrieved successfully.'
    )
  );
});

/**
 * Get summary stats for all transfers.
 * @route GET /api/admin/transfers/summary
 */
export const getAdminTransfersSummary = asyncHandler(async (_req, res) => {
  const [
    total,
    scheduled,
    partiallyCompleted,
    completed,
    cancelled,
    medicinesTransferred,
  ] = await Promise.all([
    Transfer.countDocuments(),
    Transfer.countDocuments({ status: TRANSFER_STATUS.SCHEDULED }),
    Transfer.countDocuments({ status: TRANSFER_STATUS.PARTIALLY_COMPLETED }),
    Transfer.countDocuments({ status: TRANSFER_STATUS.COMPLETED }),
    Transfer.countDocuments({ status: TRANSFER_STATUS.CANCELLED }),
    Medicine.countDocuments({ status: MEDICINE_STATUS.TRANSFERRED }),
  ]);

  res.status(200).json(
    new ApiResponse(
      200,
      {
        total,
        scheduled,
        partiallyCompleted,
        completed,
        cancelled,
        medicinesTransferred,
      },
      'Transfer summary statistics retrieved.'
    )
  );
});

/**
 * Get unredacted custody trace for any medicine.
 * @route GET /api/admin/custody/:medicineId
 */
export const getAdminCustodyTrace = asyncHandler(async (req, res) => {
  const { medicineId } = req.params;

  const medicine = await Medicine.findOne({
    $or: [
      { medicineId },
      { _id: medicineId.match(/^[0-9a-fA-F]{24}$/) ? medicineId : null },
    ],
  });

  if (!medicine) {
    throw new ApiError(404, 'Medicine record not found.');
  }

  const trace = await buildTrace(medicine._id, ROLES.ADMIN);

  res.status(200).json(new ApiResponse(200, trace, 'Admin custody trace retrieved.'));
});

/**
 * Runs full cryptographic hash chain verification across all medicine custody chains.
 * @route POST /api/admin/custody/verify
 */
export const verifyAllCustodyChains = asyncHandler(async (_req, res) => {
  const distinctMedicineIds = await CustodyEvent.distinct('medicineId');

  let validChains = 0;
  const brokenChains = [];

  for (const medId of distinctMedicineIds) {
    const result = await verifyChain(medId);
    if (result.valid) {
      validChains++;
    } else {
      brokenChains.push({
        medicineId: medId,
        reason: result.reason,
        eventSeq: result.eventSeq,
      });
    }
  }

  res.status(200).json(
    new ApiResponse(
      200,
      {
        totalChains: distinctMedicineIds.length,
        validChains,
        brokenChainsCount: brokenChains.length,
        brokenChains,
      },
      brokenChains.length === 0
        ? 'All custody chains verified successfully. Cryptographic integrity confirmed.'
        : `Custody integrity alert: ${brokenChains.length} chain(s) failed hash verification!`
    )
  );
});

/**
 * Helper to mask IP addresses (hide last octet for privacy)
 */
const maskIp = (ip) => {
  if (!ip) return 'N/A';
  const parts = String(ip).split('.');
  if (parts.length === 4) {
    return `${parts[0]}.${parts[1]}.${parts[2]}.xxx`;
  }
  return 'xxx.xxx.xxx.xxx';
};

/**
 * Get all users across the platform with role-specific metrics.
 * @route GET /api/admin/users/all
 */
export const getAllUsers = asyncHandler(async (req, res) => {
  const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
  const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 10, 1), 100);
  const skip = (page - 1) * limit;

  const { role, accountStatus, search } = req.query;

  const query = {};
  if (role && role !== 'all') query.role = role;
  if (accountStatus && accountStatus !== 'all') {
    const statuses = String(accountStatus)
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    query.accountStatus = statuses.length > 1 ? { $in: statuses } : statuses[0];
  }

  if (search) {
    const searchRegex = new RegExp(search.trim(), 'i');
    query.$or = [
      { name: searchRegex },
      { email: searchRegex },
      { phone: searchRegex },
    ];
  }

  const [users, total, counts] = await Promise.all([
    User.find(query)
      .select('name email role accountStatus approvalStatus statusReason createdAt lastLoginAt organizationId')
      .populate('organizationId', 'name type')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    User.countDocuments(query),
    Promise.all([
      User.countDocuments({ role: ROLES.DONOR }),
      User.countDocuments({ role: ROLES.PHARMACIST }),
      User.countDocuments({ role: ROLES.NGO }),
      User.countDocuments({ accountStatus: 'suspended' }),
      User.countDocuments({ accountStatus: 'blocked' }),
    ]),
  ]);

  // Enrich users with role-specific counts
  const enrichedUsers = await Promise.all(
    users.map(async (u) => {
      let donationsCount = 0;
      let decisionsCount = 0;
      let orgName = u.organizationId?.name || null;

      if (u.role === ROLES.DONOR) {
        donationsCount = await Donation.countDocuments({
          donorId: u._id,
          status: { $ne: DONATION_STATUS.DRAFT },
        });
      } else if (u.role === ROLES.PHARMACIST) {
        decisionsCount = await Verification.countDocuments({ pharmacistId: u._id });
      }

      return {
        ...u,
        donationsCount,
        decisionsCount,
        organizationName: orgName,
      };
    })
  );

  res.status(200).json(
    new ApiResponse(
      200,
      {
        users: enrichedUsers,
        total,
        page,
        totalPages: Math.ceil(total / limit) || 1,
        counts: {
          donors: counts[0],
          pharmacists: counts[1],
          ngos: counts[2],
          suspended: counts[3],
          blocked: counts[4],
        },
      },
      'All platform users retrieved successfully.'
    )
  );
});

/**
 * Update user account status (suspend, reactivate, block)
 * @route PATCH /api/admin/users/:id/status
 */
export const updateUserStatus = asyncHandler(async (req, res, next) => {
  const { id } = req.params;
  const { action, reason } = req.body;

  const targetUser = await User.findById(id);
  if (!targetUser) {
    return next(new ApiError(404, 'User account not found.'));
  }

  // Prevent modifying own status or other admins
  if (targetUser._id.equals(req.user._id)) {
    return next(new ApiError(403, 'Administrators cannot modify their own account status.'));
  }

  if (targetUser.role === ROLES.ADMIN) {
    return next(new ApiError(403, 'Cannot modify the account status of another administrator.'));
  }

  const statusOutboxEvents = [];
  const updatedTargetUser = await withTransaction(
    async (session) => {
      const userDoc = session ? await withSession(User.findById(id), session) : targetUser;
      if (!userDoc) {
        throw new ApiError(404, 'User account not found.');
      }

      let resolvedAction = null;
      let resolvedReleased = 0;

      if (action === 'suspend') {
        userDoc.accountStatus = 'suspended';
        userDoc.statusReason = reason;
        userDoc.tokenVersion = (userDoc.tokenVersion || 0) + 1;
        resolvedAction = AUDIT_ACTIONS.USER_SUSPENDED;
      } else if (action === 'reactivate') {
        userDoc.accountStatus = 'active';
        userDoc.statusReason = null;
        userDoc.failedLoginAttempts = 0;
        userDoc.lockUntil = null;
        resolvedAction = AUDIT_ACTIONS.USER_REACTIVATED;
      } else if (action === 'block') {
        userDoc.accountStatus = 'blocked';
        userDoc.statusReason = reason;
        userDoc.tokenVersion = (userDoc.tokenVersion || 0) + 1;
        resolvedAction = AUDIT_ACTIONS.USER_BLOCKED;
      }

      // Release active verification claims held by suspended or blocked pharmacist atomically inside TX
      if ((action === 'block' || action === 'suspend') && userDoc.role === ROLES.PHARMACIST) {
        const releaseResult = await Donation.updateMany(
          {
            'review.claimedBy': userDoc._id,
            status: {
              $in: [DONATION_STATUS.UNDER_VERIFICATION, DONATION_STATUS.MORE_INFO_REQUIRED],
            },
          },
          {
            $set: {
              'review.claimedBy': null,
              'review.claimedAt': null,
              'review.claimExpiresAt': null,
            },
          },
          ...(session ? [{ session }] : [])
        );
        resolvedReleased = releaseResult?.modifiedCount || 0;
      }

      await userDoc.save(session ? { session } : undefined);

      if (resolvedReleased > 0) {
        await recordAuditLog({
          userId: req.user._id,
          action: AUDIT_ACTIONS.VERIFICATION_ADMIN_FORCE_RELEASE,
          req,
          meta: {
            releasedClaimOf: userDoc._id,
            releasedClaimsCount: resolvedReleased,
            reason: `Automatic claim release due to pharmacist ${action}: ${reason || 'admin action'}`,
          },
          session,
        });
      }

      await recordAuditLog({
        userId: req.user._id,
        action: resolvedAction,
        req,
        meta: {
          targetUserId: userDoc._id,
          targetUserEmail: userDoc.email,
          targetUserRole: userDoc.role,
          action,
          reason,
        },
        session,
      });

      const nEvt = await enqueueOutboxEvent({
        type: 'notify',
        dedupKey: `user_status:${action}:notify:${userDoc._id}:v${userDoc.tokenVersion || 0}`,
        payload: {
          recipientId: userDoc._id,
          options: {
            type: NOTIFICATION_TYPES.SYSTEM,
            i18nKey: 'notifications.accountStatusChanged',
            params: { action },
            title: `Account ${action.charAt(0).toUpperCase() + action.slice(1)}ed`,
            message: `Your account has been ${action}ed by an administrator.${reason ? ` Reason: ${reason}` : ''}`,
          },
        },
        session,
      });
      if (nEvt) statusOutboxEvents.push(nEvt);

      if (userDoc.email) {
        const eEvt = await enqueueOutboxEvent({
          type: 'email',
          template: 'account_status_changed',
          dedupKey: `user_status:${action}:email:${userDoc._id}:v${userDoc.tokenVersion || 0}`,
          payload: {
            userId: userDoc._id,
            action,
            reason,
          },
          session,
        });
        if (eEvt) statusOutboxEvents.push(eEvt);
      }

      return userDoc;
    },
    { conflictMessage: 'User status update conflicted with a concurrent action. Please retry.' }
  );

  if (statusOutboxEvents.length > 0) {
    await flushOutboxBestEffort(statusOutboxEvents);
  } else {
    await notify(updatedTargetUser._id, {
      type: NOTIFICATION_TYPES.SYSTEM,
      i18nKey: 'notifications.accountStatusChanged',
      params: { action },
      title: `Account ${action.charAt(0).toUpperCase() + action.slice(1)}ed`,
      message: `Your account has been ${action}ed by an administrator.${reason ? ` Reason: ${reason}` : ''}`,
    }).catch(() => {});

    if (updatedTargetUser.email) {
      await sendAccountStatusChangedEmail({
        to: updatedTargetUser.email,
        name: updatedTargetUser.name,
        action,
        reason,
        lang: updatedTargetUser.preferredLanguage || 'en',
      }).catch(() => {});
    }
  }

  Object.assign(targetUser, {
    accountStatus: updatedTargetUser.accountStatus,
    statusReason: updatedTargetUser.statusReason,
    tokenVersion: updatedTargetUser.tokenVersion,
  });

  res.status(200).json(
    new ApiResponse(
      200,
      {
        user: {
          _id: targetUser._id,
          name: targetUser.name,
          email: targetUser.email,
          role: targetUser.role,
          accountStatus: targetUser.accountStatus,
          statusReason: targetUser.statusReason,
        },
      },
      `User account successfully ${action}ed.`
    )
  );
});

/**
 * View paginated audit logs with masked IPs
 * @route GET /api/admin/audit
 */
export const getAuditLogs = asyncHandler(async (req, res) => {
  const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
  const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 20, 1), 100);
  const skip = (page - 1) * limit;

  const { userId, action, from, to, search } = req.query;

  const query = {};
  if (userId) query.userId = userId;
  if (action && action !== 'all') query.action = action;

  if (from || to) {
    query.createdAt = {};
    if (from) query.createdAt.$gte = new Date(from);
    if (to) query.createdAt.$lte = new Date(to);
  }

  if (search) {
    const searchRegex = new RegExp(search.trim(), 'i');
    query.$or = [{ action: searchRegex }, { actorType: searchRegex }];
  }

  const [logs, total] = await Promise.all([
    AuditLog.find(query)
      .populate('userId', 'name email role')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    AuditLog.countDocuments(query),
  ]);

  const maskedLogs = logs.map((l) => ({
    ...l,
    ip: maskIp(l.ip),
  }));

  res.status(200).json(
    new ApiResponse(
      200,
      {
        logs: maskedLogs,
        total,
        page,
        totalPages: Math.ceil(total / limit) || 1,
      },
      'Audit logs retrieved successfully.'
    )
  );
});

/**
 * Export audit logs to safe CSV
 * @route GET /api/admin/audit/export.csv
 */
export const exportAuditLogsCsv = asyncHandler(async (req, res) => {
  const { userId, action, from, to } = req.query;

  const query = {};
  if (userId) query.userId = userId;
  if (action && action !== 'all') query.action = action;

  if (from || to) {
    query.createdAt = {};
    if (from) query.createdAt.$gte = new Date(from);
    if (to) query.createdAt.$lte = new Date(to);
  }

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="medibridge-audit-logs.csv"');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');

  res.write('\uFEFF'); // UTF-8 BOM
  const headers = ['Action', 'Actor Type', 'User Role', 'Timestamp (ISO)', 'Timestamp (IST)', 'Masked IP'];
  res.write(headers.map(sanitizeCsvCell).join(',') + '\n');

  const cursor = AuditLog.find(query)
    .populate('userId', 'role')
    .sort({ createdAt: -1 })
    .limit(5000)
    .lean()
    .cursor({ batchSize: 500 });

  let rowCount = 0;
  for await (const doc of cursor) {
    rowCount++;
    const dt = doc.createdAt ? DateTime.fromJSDate(new Date(doc.createdAt)) : null;
    const row = [
      doc.action || '',
      doc.actorType || '',
      doc.userId?.role || 'system',
      dt ? dt.toUTC().toISO() : '',
      dt ? dt.setZone('Asia/Kolkata').toFormat('dd-MM-yyyy HH:mm:ss') : '',
      maskIp(doc.ip),
    ];
    res.write(row.map(sanitizeCsvCell).join(',') + '\n');
  }

  res.end();

  await recordAuditLog({
    userId: req.user._id,
    action: AUDIT_ACTIONS.ADMIN_AUDIT_EXPORTED,
    req,
    meta: {
      rowCount,
      query: { action, from, to },
    },
  });
});

/**
 * Read-only privacy-safe list of ALL donations for administrators.
 * Never returns donor phone, email, street address, or coordinates.
 * @route GET /api/admin/donations
 */
export const getAdminDonations = asyncHandler(async (req, res) => {
  const querySource = req.validatedQuery || req.query;
  const { status, search, from, to, page = 1, limit = 15 } = querySource;

  const pageNum = Math.max(1, parseInt(page, 10) || 1);
  const limitNum = Math.min(50, Math.max(1, parseInt(limit, 10) || 15));
  const skip = (pageNum - 1) * limitNum;

  const filter = {};
  if (status && status !== 'all') {
    if (status === 'rejected') {
      filter.status = { $in: [DONATION_STATUS.SCREENING_REJECTED, DONATION_STATUS.REJECTED] };
    } else if (status === 'needs_response') {
      filter.status = DONATION_STATUS.MORE_INFO_REQUIRED;
    } else if (status === 'active') {
      filter.status = {
        $in: [
          DONATION_STATUS.SUBMITTED,
          DONATION_STATUS.UNDER_VERIFICATION,
          DONATION_STATUS.MORE_INFO_REQUIRED,
          DONATION_STATUS.APPROVED,
          DONATION_STATUS.MATCHED,
          DONATION_STATUS.HANDED_OVER,
        ],
      };
    } else {
      filter.status = status;
    }
  }

  if (from || to) {
    const dateRange = {};
    if (from) dateRange.$gte = new Date(from);
    if (to) {
      const toDate = new Date(to);
      if (String(to).length <= 10) {
        toDate.setHours(23, 59, 59, 999);
      }
      dateRange.$lte = toDate;
    }
    filter.createdAt = dateRange;
  }

  let searchAssist = null;
  if (search && String(search).trim()) {
    const escaped = String(search).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const searchRegex = new RegExp(escaped, 'i');
    const matchingDonors = await User.find({ name: searchRegex }).select('_id name').lean();
    const firstNameMatchedIds = matchingDonors
      .filter((u) => {
        const firstName = (u.name || '').trim().split(/\s+/)[0] || '';
        return searchRegex.test(firstName);
      })
      .map((u) => u._id);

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

      filter.$or = [
        { donationCode: searchRegex },
        ...(firstNameMatchedIds.length > 0 ? [{ donorId: { $in: firstNameMatchedIds } }] : []),
        ...(matchedDonationIds.length > 0 ? [{ _id: { $in: matchedDonationIds } }] : []),
      ];
    } else {
      filter.$or = [
        { donationCode: searchRegex },
        ...(firstNameMatchedIds.length > 0 ? [{ donorId: { $in: firstNameMatchedIds } }] : []),
      ];
    }
  }

  const now = new Date();
  const [donations, total, allCount, underVerificationCount, moreInfoCount, approvedCount, completedCount] =
    await Promise.all([
      Donation.find(filter)
        .select('donationCode donorId status pickupAddress.city items submittedAt createdAt')
        .populate('donorId', 'firstName name city')
        .sort({ submittedAt: -1, createdAt: -1 })
        .skip(skip)
        .limit(limitNum)
        .lean(),
      Donation.countDocuments(filter),
      Donation.countDocuments(),
      Donation.countDocuments({ status: DONATION_STATUS.UNDER_VERIFICATION }),
      Donation.countDocuments({ status: DONATION_STATUS.MORE_INFO_REQUIRED }),
      Donation.countDocuments({ status: DONATION_STATUS.APPROVED }),
      Donation.countDocuments({ status: DONATION_STATUS.COMPLETED }),
    ]);

  const rows = donations.map((d) => {
    const rawName = d.donorId?.firstName || d.donorId?.name || 'Donor';
    const donorFirstName = String(rawName).trim().split(/\s+/)[0] || 'Donor';
    const donorCity = d.pickupAddress?.city || d.donorId?.city || 'India';
    const refTime = d.submittedAt || d.createdAt;
    const waitingHours =
      [DONATION_STATUS.SUBMITTED, DONATION_STATUS.UNDER_VERIFICATION, DONATION_STATUS.MORE_INFO_REQUIRED].includes(
        d.status
      ) && refTime
        ? Math.max(0, Math.floor((now.getTime() - new Date(refTime).getTime()) / 3600000))
        : 0;

    return {
      _id: d._id,
      donationCode: d.donationCode || null,
      status: d.status,
      donorFirstName,
      donorCity,
      itemCount: Array.isArray(d.items) ? d.items.length : 0,
      submittedAt: d.submittedAt || null,
      createdAt: d.createdAt,
      waitingHours,
    };
  });

  res.status(200).json(
    new ApiResponse(
      200,
      {
        donations: rows,
        pagination: {
          page: pageNum,
          limit: limitNum,
          total,
          totalPages: Math.ceil(total / limitNum) || 1,
        },
        counts: {
          all: allCount,
          under_verification: underVerificationCount,
          more_info_required: moreInfoCount,
          approved: approvedCount,
          completed: completedCount,
        },
        searchAssist,
      },
      'Admin donations retrieved successfully.'
    )
  );
});

/**
 * Privacy-safe single donation inspection for administrators (drawer payload).
 * Strips donor phone, email, exact address line1/pincode, and coordinates.
 * @route GET /api/admin/donations/:id
 */
export const getAdminDonationById = asyncHandler(async (req, res, next) => {
  const donation = await Donation.findById(req.params.id)
    .select('donationCode donorId status pickupAddress.city pickupAddress.state submittedAt createdAt items statusHistory')
    .populate('donorId', 'firstName name city')
    .populate({
      path: 'items',
      select: 'medicineId name genericName manufacturer batchNumber expiryDate quantity unit status rejectionReasonText priority',
    })
    .populate('statusHistory.by', 'firstName name role')
    .lean();

  if (!donation) {
    return next(new ApiError(404, 'Donation record not found.'));
  }

  const now = new Date();
  const rawName = donation.donorId?.firstName || donation.donorId?.name || 'Donor';
  const donorFirstName = String(rawName).trim().split(/\s+/)[0] || 'Donor';
  const donorCity = donation.pickupAddress?.city || donation.donorId?.city || 'India';
  const refTime = donation.submittedAt || donation.createdAt;
  const waitingHours =
    [DONATION_STATUS.SUBMITTED, DONATION_STATUS.UNDER_VERIFICATION, DONATION_STATUS.MORE_INFO_REQUIRED].includes(
      donation.status
    ) && refTime
      ? Math.max(0, Math.floor((now.getTime() - new Date(refTime).getTime()) / 3600000))
      : 0;

  const custodyEventsRaw = await CustodyEvent.find({ donationId: donation._id })
    .select('medicineCode seq type at actorRole actorUserId organizationId meta hash prevHash')
    .populate('actorUserId', 'firstName name role')
    .populate('organizationId', 'name type')
    .sort({ at: 1, seq: 1 })
    .lean();

  const custodyTimeline = custodyEventsRaw.map((ev) => {
    const actorNameRaw = ev.actorUserId?.firstName || ev.actorUserId?.name || null;
    const actorFirstName = actorNameRaw ? String(actorNameRaw).trim().split(/\s+/)[0] : 'System';
    return {
      _id: ev._id,
      medicineCode: ev.medicineCode,
      seq: ev.seq,
      type: ev.type,
      at: ev.at,
      actorRole: ev.actorRole,
      actorFirstName,
      organizationName: ev.organizationId?.name || null,
      hash: ev.hash,
      prevHash: ev.prevHash,
    };
  });

  const safeStatusHistory = (donation.statusHistory || []).map((entry) => {
    const rawBy = entry.by?.firstName || entry.by?.name || null;
    const byFirstName = rawBy ? String(rawBy).trim().split(/\s+/)[0] : 'System';
    return {
      status: entry.status,
      note: entry.note,
      at: entry.at,
      byRole: entry.by?.role || 'system',
      byFirstName,
    };
  });

  res.status(200).json(
    new ApiResponse(
      200,
      {
        donation: {
          _id: donation._id,
          donationCode: donation.donationCode || null,
          status: donation.status,
          submittedAt: donation.submittedAt || null,
          createdAt: donation.createdAt,
          waitingHours,
          donorFirstName,
          donorCity,
          donorState: donation.pickupAddress?.state || null,
          itemCount: Array.isArray(donation.items) ? donation.items.length : 0,
          items: donation.items || [],
          statusHistory: safeStatusHistory,
          custodyTimeline,
        },
      },
      'Admin donation detail retrieved successfully.'
    )
  );
});

/**
 * Get Atlas M0 (512 MiB) database & GridFS storage usage visibility for admins.
 * @route GET /api/admin/system/storage
 */
export const getSystemStorage = asyncHandler(async (req, res) => {
  const includeOrphans = req.query?.includeOrphans === 'true';
  const storage = await getAtlasStorageUsage(undefined, { includeOrphans });
  const diagnostics =
    env.NODE_ENV !== 'production' || env.SENTRY_TEST_ROUTE
      ? { sentryTestRoute: true }
      : {};
  res
    .status(200)
    .json(new ApiResponse(200, { ...storage, ...diagnostics }, 'Atlas storage usage summary retrieved.'));
});

/**
 * Hidden admin-only Sentry verification error endpoint.
 * Strictly disabled (404) in production unless SENTRY_TEST_ROUTE=true.
 * @route POST /api/admin/system/sentry-test
 */
export const triggerSentryTestError = asyncHandler(async (req, res, next) => {
  const isProd = env.NODE_ENV === 'production';
  if (isProd && !env.SENTRY_TEST_ROUTE) {
    return next(
      new ApiError(
        404,
        'Monitoring test route is disabled in production.',
        [],
        '',
        null,
        'ROUTE_NOT_FOUND'
      )
    );
  }

  const err = new Error('MediBridge Sentry verification test error (synthetic 500)');
  err.statusCode = 500;
  err.code = 'SENTRY_TEST_ERROR';
  err.module = 'admin-sentry-test';
  return next(err);
});

export default {
  getOrganizations,
  getOrganizationById,
  reviewOrganization,
  getUsers,
  getAllUsers,
  updateUserStatus,
  getAuditLogs,
  exportAuditLogsCsv,
  reviewUser,
  getOverview,
  forceReleaseDonation,
  getVerificationLog,
  getVerificationSummary,
  getVerificationAppeals,
  updateVerificationAppealEligibility,
  getMatchingSummary,
  getAdminClaims,
  cancelAdminClaim,
  getAdminRequirements,
  getOrganizationsMap,
  getAdminTransfers,
  getAdminTransfersSummary,
  getAdminCustodyTrace,
  verifyAllCustodyChains,
  getAdminDonations,
  getAdminDonationById,
  getSystemStorage,
  triggerSentryTestError,
};


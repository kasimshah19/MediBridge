import asyncHandler from '../middleware/asyncHandler.js';
import ApiResponse from '../utils/ApiResponse.js';
import ApiError from '../utils/ApiError.js';
import Request from '../models/Request.js';
import Medicine from '../models/Medicine.js';
import {
  REQUEST_STATUS,
  MEDICINE_STATUS,
  AUDIT_ACTIONS,
  ROLES,
  MAX_OPEN_REQUIREMENTS_PER_ORG,
} from '../config/constants.js';
import { recordAuditLog } from '../services/audit.service.js';
import {
  getMergedAliasMap,
  computeKeysForItem,
  resolveMedicineWithAliases,
} from '../services/nameAlias.service.js';
import { normalizeName, similarity } from '../utils/medicineNames.js';

/**
 * Create a new medicine requirement for an NGO organization.
 * @route POST /api/requirements
 */
export const createRequirement = asyncHandler(async (req, res) => {
  const org = req.organization;

  // Check open requirement limit
  const openCount = await Request.countDocuments({
    organizationId: org._id,
    status: REQUEST_STATUS.OPEN,
  });

  if (openCount >= MAX_OPEN_REQUIREMENTS_PER_ORG) {
    throw new ApiError(
      400,
      `Your organization already has ${openCount} open requirements. Maximum allowed is ${MAX_OPEN_REQUIREMENTS_PER_ORG}.`
    );
  }

  const {
    medicineName,
    genericName,
    quantityNeeded,
    unit,
    urgency,
    description,
    neededBy,
  } = req.body;

  const aliasMap = await getMergedAliasMap();
  const keys = computeKeysForItem(
    { name: medicineName, genericName: genericName || '' },
    aliasMap
  );

  const requirement = await Request.create({
    organizationId: org._id,
    requestedBy: req.user._id,
    medicineName,
    genericName: genericName || '',
    medicineKey: keys.medicineKey,
    genericKey: keys.genericKey,
    quantityNeeded,
    unit,
    urgency,
    description: description || '',
    neededBy: neededBy || null,
    status: REQUEST_STATUS.OPEN,
    statusHistory: [
      {
        status: REQUEST_STATUS.OPEN,
        note: 'Requirement published',
        at: new Date(),
        by: req.user._id,
      },
    ],
  });

  await recordAuditLog({
    userId: req.user._id,
    action: AUDIT_ACTIONS.REQUIREMENT_CREATED,
    req,
    meta: {
      requirementId: requirement._id,
      medicineName,
      organizationId: org._id,
    },
  });

  res.status(201).json(
    new ApiResponse(201, { requirement }, 'Requirement published successfully.')
  );
});

/**
 * Get requirements published by current NGO organization.
 * @route GET /api/requirements/my
 */
export const getMyRequirements = asyncHandler(async (req, res) => {
  const org = req.organization;
  const querySource = req.validatedQuery || req.query;
  const { status, urgency, page = 1, limit = 10 } = querySource;

  const query = { organizationId: org._id };
  if (status && status !== 'all') query.status = status;
  if (urgency && urgency !== 'all') query.urgency = urgency;

  const pageNum = parseInt(page, 10) || 1;
  const limitNum = Math.min(parseInt(limit, 10) || 10, 50);
  const skip = (pageNum - 1) * limitNum;

  const [requirements, total] = await Promise.all([
    Request.find(query)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limitNum)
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
      },
      'My requirements retrieved successfully.'
    )
  );
});

/**
 * Get requirement by ID.
 * @route GET /api/requirements/:id
 */
export const getRequirementById = asyncHandler(async (req, res) => {
  const requirement = await Request.findById(req.params.id)
    .populate('organizationId', 'name type city state pincode')
    .populate('requestedBy', 'name');

  if (!requirement) {
    throw new ApiError(404, 'Requirement not found.');
  }

  res.status(200).json(
    new ApiResponse(200, { requirement }, 'Requirement details retrieved.')
  );
});

/**
 * Update a requirement.
 * @route PATCH /api/requirements/:id
 */
export const updateRequirement = asyncHandler(async (req, res) => {
  const requirement = await Request.findById(req.params.id);
  if (!requirement) {
    throw new ApiError(404, 'Requirement not found.');
  }

  const isAdmin = req.user.role === ROLES.ADMIN;
  const isOwner = req.organization && requirement.organizationId.equals(req.organization._id);

  if (!isAdmin && !isOwner) {
    throw new ApiError(403, 'You do not have permission to update this requirement.');
  }

  if (requirement.status !== REQUEST_STATUS.OPEN) {
    throw new ApiError(400, `Cannot update requirement with status '${requirement.status}'.`);
  }

  const fields = ['quantityNeeded', 'unit', 'urgency', 'description', 'neededBy'];
  let hasChanges = false;

  for (const f of fields) {
    if (req.body[f] !== undefined) {
      requirement[f] = req.body[f];
      hasChanges = true;
    }
  }

  if (hasChanges) {
    requirement.statusHistory.push({
      status: requirement.status,
      note: 'Requirement updated',
      at: new Date(),
      by: req.user._id,
    });
    await requirement.save();

    await recordAuditLog({
      userId: req.user._id,
      action: AUDIT_ACTIONS.REQUIREMENT_UPDATED,
      req,
      meta: { requirementId: requirement._id },
    });
  }

  res.status(200).json(
    new ApiResponse(200, { requirement }, 'Requirement updated successfully.')
  );
});

/**
 * Close/cancel a requirement.
 * @route POST /api/requirements/:id/close
 */
export const closeRequirement = asyncHandler(async (req, res) => {
  const requirement = await Request.findById(req.params.id);
  if (!requirement) {
    throw new ApiError(404, 'Requirement not found.');
  }

  const isAdmin = req.user.role === ROLES.ADMIN;
  const isOwner = req.organization && requirement.organizationId.equals(req.organization._id);

  if (!isAdmin && !isOwner) {
    throw new ApiError(403, 'You do not have permission to close this requirement.');
  }

  if (requirement.status !== REQUEST_STATUS.OPEN) {
    throw new ApiError(400, `Cannot close requirement with status '${requirement.status}'.`);
  }

  const { reason = 'Closed by user' } = req.body;
  requirement.status = REQUEST_STATUS.CANCELLED;
  requirement.closedReason = reason;
  requirement.statusHistory.push({
    status: REQUEST_STATUS.CANCELLED,
    note: `Closed: ${reason}`,
    at: new Date(),
    by: req.user._id,
  });
  await requirement.save();

  await recordAuditLog({
    userId: req.user._id,
    action: AUDIT_ACTIONS.REQUIREMENT_CLOSED,
    req,
    meta: { requirementId: requirement._id, reason },
  });

  res.status(200).json(
    new ApiResponse(200, { requirement }, 'Requirement closed successfully.')
  );
});

/**
 * Suggest standardized medicine names for verified NGOs creating requirements.
 * Combines curated/admin active aliases, previously approved medicines, and existing requirement names.
 * Strictly zero PII (names + optional canonical generic hint + didYouMean only).
 * @route GET /api/requirements/suggest?q=
 */
export const suggestRequirements = asyncHandler(async (req, res) => {
  const rawQ = String(req.validatedQuery?.q ?? req.query?.q ?? '').trim();
  if (rawQ.length < 1) {
    return res.status(200).json(
      new ApiResponse(200, { names: [], didYouMean: null, canonicalSuggestion: null }, 'Suggestions loaded.')
    );
  }

  const escaped = rawQ.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regex = new RegExp(escaped, 'i');
  const normQ = normalizeName(rawQ);
  const prefixRegex = normQ
    ? new RegExp(`^${normQ.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`)
    : null;

  const approvedStatuses = [
    MEDICINE_STATUS.APPROVED,
    MEDICINE_STATUS.RESERVED,
    MEDICINE_STATUS.TRANSFERRED,
  ];

  const [medAgg, reqAgg, poolAgg] = await Promise.all([
    Medicine.aggregate([
      {
        $match: {
          status: { $in: approvedStatuses },
          $or: [
            { name: regex },
            ...(prefixRegex ? [{ medicineKey: prefixRegex }, { genericKey: prefixRegex }] : []),
          ],
        },
      },
      {
        $group: {
          _id: { $toLower: { $trim: { input: '$name' } } },
          label: { $first: '$name' },
          count: { $sum: 1 },
        },
      },
      { $sort: { count: -1, label: 1 } },
      { $limit: 8 },
    ]),
    Request.aggregate([
      {
        $match: {
          $or: [
            { medicineName: regex },
            ...(prefixRegex ? [{ medicineKey: prefixRegex }, { genericKey: prefixRegex }] : []),
          ],
        },
      },
      {
        $group: {
          _id: { $toLower: { $trim: { input: '$medicineName' } } },
          label: { $first: '$medicineName' },
          count: { $sum: 1 },
        },
      },
      { $sort: { count: -1, label: 1 } },
      { $limit: 8 },
    ]),
    Medicine.aggregate([
      { $match: { status: { $in: approvedStatuses } } },
      {
        $group: {
          _id: { $ifNull: ['$medicineKey', '$nameLower'] },
          label: { $first: '$name' },
          genericKey: { $first: '$genericKey' },
        },
      },
      { $limit: 200 },
    ]),
  ]);

  const aliasMap = await getMergedAliasMap();
  const names = [];
  const seen = new Set();

  const pushName = (val) => {
    const clean = String(val || '').trim();
    if (!clean) return;
    const key = clean.toLowerCase();
    if (seen.has(key) || names.length >= 8) return;
    seen.add(key);
    names.push(clean);
  };

  for (const r of medAgg) pushName(r.label);
  for (const r of reqAgg) pushName(r.label);

  if (names.length < 8 && normQ) {
    for (const entry of aliasMap.values()) {
      if (names.length >= 8) break;
      if (
        entry.aliasKey.startsWith(normQ) ||
        (entry.genericKey && entry.genericKey.startsWith(normQ))
      ) {
        pushName(entry.displayName);
      }
    }
  }

  const knownEntries = poolAgg.map((p) => ({
    canonicalKey: p._id,
    displayName: p.label,
    genericKey: p.genericKey || null,
  }));

  const resolved = await resolveMedicineWithAliases(rawQ, { knownEntries });
  const canonicalSuggestion =
    resolved?.genericKey && (resolved.matchedBy === 'brand_map' || resolved.matchedBy === 'alias')
      ? {
          displayName: resolved.displayName,
          canonicalKey: resolved.canonicalKey,
          genericKey: resolved.genericKey,
          matchedBy: resolved.matchedBy,
        }
      : null;

  let didYouMean = resolved?.didYouMean || null;
  if (!didYouMean && names.length === 0 && normQ.length >= 3) {
    let best = null;
    let bestScore = 0;
    for (const cand of knownEntries) {
      const s = similarity(normQ, cand.canonicalKey || cand.displayName);
      if (s >= 0.8 && s > bestScore) {
        bestScore = s;
        best = {
          canonicalKey: cand.canonicalKey,
          displayName: cand.displayName,
          genericKey: cand.genericKey || null,
          confidence: Number(s.toFixed(3)),
        };
      }
    }
    didYouMean = best;
  }

  res.status(200).json(
    new ApiResponse(
      200,
      { names, didYouMean, canonicalSuggestion },
      'Requirement medicine suggestions retrieved.'
    )
  );
});

export default {
  createRequirement,
  getMyRequirements,
  getRequirementById,
  updateRequirement,
  closeRequirement,
  suggestRequirements,
};

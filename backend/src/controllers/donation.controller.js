import Donation from '../models/Donation.js';
import Medicine from '../models/Medicine.js';
import Verification from '../models/Verification.js';
import { notify } from '../services/notification.service.js';
import AuditLog from '../models/AuditLog.js';
import Claim from '../models/Claim.js';
import {
  DONATION_STATUS,
  MEDICINE_STATUS,
  AUDIT_ACTIONS,
  REJECTION_SOURCES,
  SCREENING_CODES,
  ROLES,
  APPROVAL_STATUS,
  REJECTION_REASON_LABELS,
  CLAIM_STATUS,
  CLAIM_INITIATOR,
  CUSTODY_EVENT_TYPES,
  NOTIFICATION_TYPES,
  CATEGORY_SOURCES,
} from '../config/constants.js';
import { normalizeTherapeuticCategory } from '../utils/therapeuticCategories.js';
import env from '../config/env.js';
import ApiError from '../utils/ApiError.js';
import ApiResponse from '../utils/ApiResponse.js';
import { generateDonationCode, generateMedicineId } from '../utils/generateId.js';
import { screenMedicine } from '../services/screening.service.js';
import { calculatePriority, normalizeExpiryDate, decorateMedicine } from '../services/expiry.service.js';
import storageService from '../services/storage.service.js';
import verificationService from '../services/verification.service.js';
import {
  findNearbyOrganizationsForDonation,
  findNearestVerifiedOrganization,
} from '../services/geo.service.js';
import { recordEvent, isDbConnected } from '../services/custody.service.js';
import { generateLabelsPdf } from '../services/pdf.service.js';
import { assessAndSaveDonationRisk } from '../services/risk.service.js';
import { initSlaForDonation } from '../services/verificationSla.service.js';
import {
  submitAppeal,
  getAppealsByItemIds,
  evaluateAppealEligibility,
} from '../services/appeal.service.js';
import { sanitizePublicOrganizationSummary } from '../services/rating.service.js';
import { stripRiskAndHashFields } from '../utils/phash.js';
import { withTransaction, createDoc } from '../utils/withTransaction.js';
import { maybeInjectFailure } from '../utils/testFailureHook.js';
import { checkDonorDuplicates } from '../services/duplicateWarning.service.js';
import {
  getMergedAliasMap,
  computeKeysForItem,
  buildSmartMedicineQuery,
  getCappedMedicineCandidatePool,
  buildIndexedMedicineMatchOr,
} from '../services/nameAlias.service.js';

/**
 * Helper to attach donor-safe verification summary to medicine items.
 * Strips pharmacist personal phone/email and internal details.
 */
const attachDonorSafeVerification = async (items = []) => {
  if (!items || items.length === 0) return items;

  const vIds = [];
  for (const item of items) {
    const raw = item?.toObject ? item.toObject() : item;
    if (raw?.verificationState?.latestVerificationId) {
      vIds.push(raw.verificationState.latestVerificationId);
    }
  }

  const verifications =
    vIds.length > 0
      ? await Verification.find({ _id: { $in: vIds } }).populate(
          'pharmacistId',
          'firstName name pharmacyName'
        )
      : [];

  const vMap = new Map();
  for (const v of verifications) {
    vMap.set(v._id.toString(), v);
  }

  return items.map((item) => {
    const raw = item?.toObject ? item.toObject() : { ...item };
    const vId = raw?.verificationState?.latestVerificationId?.toString();
    const v = vId ? vMap.get(vId) : null;

    let verificationData = null;
    if (v) {
      const pharmUser = v.pharmacistId || {};
      const pharmFirstName =
        pharmUser.firstName || (pharmUser.name ? pharmUser.name.split(' ')[0] : 'Pharmacist');

      const checklistObj = v.checklist?.toObject ? v.checklist.toObject() : v.checklist || {};
      const checksPassedCount = Object.values(checklistObj).filter(Boolean).length;

      verificationData = {
        latestDecision: v.decision,
        reasonCode: v.reasonCode,
        reasonLabel: v.reasonCode ? REJECTION_REASON_LABELS[v.reasonCode] || v.reasonCode : null,
        reason: v.reason,
        question: v.question,
        requestedTypes: v.requestedTypes || [],
        round: v.round,
        decidedAt: v.verifiedAt,
        checksPassedCount,
        pharmacist: {
          firstName: pharmFirstName,
          pharmacyName: pharmUser.pharmacyName || null,
        },
      };
    }

    return {
      ...raw,
      verification: verificationData,
    };
  });
};

/**
 * Resolves optional broad therapeutic category fields without ever touching screening or approvals.
 */
function buildItemCategoryFields(item) {
  if (!env.FEATURE_CATEGORIES) {
    return {};
  }
  if (item.category === null || item.category === '') {
    return { category: null, categorySource: null };
  }
  const normalizedCat = normalizeTherapeuticCategory(item.category);
  if (!normalizedCat) {
    return {};
  }
  return {
    category: normalizedCat,
    categorySource:
      item.categorySource === CATEGORY_SOURCES.SUGGESTED
        ? CATEGORY_SOURCES.SUGGESTED
        : CATEGORY_SOURCES.MANUAL,
  };
}

/**
 * 1. POST /api/donations - Create a DRAFT donation with items.
 */
export const createDraftDonation = async (req, res, next) => {
  try {
    const donorId = req.user._id;

    // Limit active drafts per donor (max 5)
    const draftCount = await Donation.countDocuments({
      donorId,
      status: DONATION_STATUS.DRAFT,
    });

    if (draftCount >= 5) {
      throw new ApiError(
        409,
        'You already have 5 active draft donations. Please complete, submit, or delete existing drafts before creating a new one.'
      );
    }

    const { items, pickupAddress, location, contactPhone, preferredTimeSlot, notes } = req.body;

    const aliasMap = await getMergedAliasMap();
    const donation = await withTransaction(
      async (session) => {
        const draftShell = new Donation({
          donorId,
          status: DONATION_STATUS.DRAFT,
          pickupAddress,
          location: {
            type: 'Point',
            coordinates: [location.lng, location.lat],
          },
          contactPhone,
          preferredTimeSlot: preferredTimeSlot || '',
          notes: notes || '',
          statusHistory: [
            {
              status: DONATION_STATUS.DRAFT,
              note: 'Donation draft initialized',
              by: donorId,
              at: new Date(),
            },
          ],
        });

        const createdItemIds = [];
        try {
          for (const item of items) {
            const normalizedExpiry = normalizeExpiryDate(item.expiryDate);
            const priority = normalizedExpiry
              ? calculatePriority(normalizedExpiry)
              : 'normal';
            const keys = computeKeysForItem(
              { name: item.name, genericName: item.genericName || '' },
              aliasMap
            );

            const medicine = await createDoc(
              Medicine,
              {
                donationId: draftShell._id,
                donorId,
                name: item.name,
                nameLower: (item.name || '').toLowerCase().trim(),
                genericName: item.genericName || '',
                medicineKey: keys.medicineKey,
                genericKey: keys.genericKey,
                manufacturer: item.manufacturer || '',
                batchNumber: (item.batchNumber || '').toUpperCase().trim(),
                manufacturingDate: item.manufacturingDate || null,
                expiryDate: normalizedExpiry || new Date(),
                quantity: item.quantity,
                unit: item.unit,
                unitsPerPack: item.unitsPerPack || null,
                medicineType: item.medicineType,
                packagingCondition: item.packagingCondition,
                storageCondition: item.storageCondition,
                storageHistory: item.storageHistory || '',
                isPrescriptionOnly: Boolean(item.isPrescriptionOnly),
                ...buildItemCategoryFields(item),
                ...(item.fieldSources ? { fieldSources: item.fieldSources } : {}),
                priority,
                status: MEDICINE_STATUS.PENDING,
                photos: [],
              },
              session
            );

            createdItemIds.push(medicine._id);
          }

          draftShell.items = createdItemIds;
          await draftShell.save(session ? { session } : undefined);

          await createDoc(
            AuditLog,
            {
              userId: donorId,
              action: AUDIT_ACTIONS.DONATION_CREATED,
              ip: req.ip || req.connection?.remoteAddress,
              userAgent: req.headers['user-agent'],
              meta: { donationId: draftShell._id, itemCount: createdItemIds.length },
            },
            session
          );

          return draftShell;
        } catch (err) {
          // Compensation mode cleanup if standalone without transactions fails after inserting child items
          if (!session && createdItemIds.length > 0 && typeof Medicine.deleteMany === 'function') {
            await Medicine.deleteMany({ _id: { $in: createdItemIds } }).catch(() => {});
          }
          throw err;
        }
      },
      { conflictMessage: 'Conflict while creating donation draft. Please retry.' }
    );

    const populatedDonation = await Donation.findById(donation._id).populate('items');

    return res
      .status(201)
      .json(new ApiResponse(201, populatedDonation, 'Donation draft created successfully.'));
  } catch (error) {
    next(error);
  }
};

/**
 * 2. GET /api/donations/my - Paginated list of my donations with counts.
 */
export const getMyDonations = async (req, res, next) => {
  try {
    const donorId = req.user._id;
    const querySource = req.validatedQuery || req.query;
    const { status, search, page = 1, limit = 10 } = querySource;

    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limitNum = Math.min(50, Math.max(1, parseInt(limit, 10) || 10));
    const skip = (pageNum - 1) * limitNum;

    const filter = { donorId };

    if (status && status !== 'all') {
      if (status === 'rejected') {
        filter.status = { $in: [DONATION_STATUS.SCREENING_REJECTED, DONATION_STATUS.REJECTED] };
      } else if (status === 'approved') {
        filter.status = {
          $in: [
            DONATION_STATUS.APPROVED,
            DONATION_STATUS.MATCHED,
            DONATION_STATUS.HANDED_OVER,
            DONATION_STATUS.COMPLETED,
          ],
        };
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

    let searchAssist = null;
    if (search && String(search).trim()) {
      const escaped = String(search).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const searchRegex = new RegExp(escaped, 'i');

      if (env.FEATURE_NAME_NORMALIZATION) {
        const pool = await getCappedMedicineCandidatePool({ donorId });
        const smart = await buildSmartMedicineQuery(search, pool);
        const medOr = buildIndexedMedicineMatchOr(smart);
        const matchingMeds = await Medicine.find({
          donorId,
          $or: medOr,
        }).select('donationId name genericName');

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
          { _id: { $in: matchedDonationIds } },
        ];
      } else {
        // Search by donationCode OR matching medicine name
        const matchingMeds = await Medicine.find({
          donorId,
          $or: [{ name: searchRegex }, { genericName: searchRegex }],
        }).select('donationId');

        const matchedDonationIds = matchingMeds.map((m) => m.donationId);

        filter.$or = [
          { donationCode: searchRegex },
          { _id: { $in: matchedDonationIds } },
        ];
      }
    }

    const [donations, total] = await Promise.all([
      Donation.find(filter)
        .populate('items')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limitNum),
      Donation.countDocuments(filter),
    ]);

    const now = new Date();
    const formattedDonations = await Promise.all(
      donations.map(async (d) => {
        const dObj = d.toObject ? d.toObject() : { ...d };
        if (Array.isArray(dObj.items)) {
          const decorated = dObj.items.map((item) => decorateMedicine(item, now));
          dObj.items = await attachDonorSafeVerification(decorated);
        }
        return stripRiskAndHashFields(dObj);
      })
    );

    // Calculate status counts for UI tabs
    const [
      allCount,
      draftCount,
      submittedCount,
      underVerificationCount,
      needsResponseCount,
      approvedCount,
      rejectedCount,
      cancelledCount,
    ] = await Promise.all([
      Donation.countDocuments({ donorId }),
      Donation.countDocuments({ donorId, status: DONATION_STATUS.DRAFT }),
      Donation.countDocuments({ donorId, status: DONATION_STATUS.SUBMITTED }),
      Donation.countDocuments({ donorId, status: DONATION_STATUS.UNDER_VERIFICATION }),
      Donation.countDocuments({ donorId, status: DONATION_STATUS.MORE_INFO_REQUIRED }),
      Donation.countDocuments({
        donorId,
        status: {
          $in: [
            DONATION_STATUS.APPROVED,
            DONATION_STATUS.MATCHED,
            DONATION_STATUS.HANDED_OVER,
            DONATION_STATUS.COMPLETED,
          ],
        },
      }),
      Donation.countDocuments({
        donorId,
        status: { $in: [DONATION_STATUS.SCREENING_REJECTED, DONATION_STATUS.REJECTED] },
      }),
      Donation.countDocuments({ donorId, status: DONATION_STATUS.CANCELLED }),
    ]);

    return res.status(200).json(
      new ApiResponse(
        200,
        {
          donations: formattedDonations,
          pagination: {
            page: pageNum,
            limit: limitNum,
            total,
            totalPages: Math.ceil(total / limitNum) || 1,
          },
          counts: {
            all: allCount,
            draft: draftCount,
            submitted: submittedCount,
            under_verification: underVerificationCount,
            needsResponse: needsResponseCount,
            approved: approvedCount,
            rejected: rejectedCount,
            cancelled: cancelledCount,
          },
          searchAssist,
        },
        'Donations retrieved successfully.'
      )
    );
  } catch (error) {
    next(error);
  }
};

/**
 * 3. GET /api/donations/my/summary - Real dashboard counts for donor.
 */
export const getMyDonationsSummary = async (req, res, next) => {
  try {
    const donorId = req.user._id;

    const [
      total,
      drafts,
      underVerification,
      needsResponse,
      approved,
      matched,
      rejected,
      cancelled,
      totalMedicineItems,
      incomingRequests,
    ] = await Promise.all([
      Donation.countDocuments({ donorId }),
      Donation.countDocuments({ donorId, status: DONATION_STATUS.DRAFT }),
      Donation.countDocuments({
        donorId,
        status: {
          $in: [
            DONATION_STATUS.SUBMITTED,
            DONATION_STATUS.UNDER_VERIFICATION,
          ],
        },
      }),
      Donation.countDocuments({ donorId, status: DONATION_STATUS.MORE_INFO_REQUIRED }),
      Donation.countDocuments({ donorId, status: DONATION_STATUS.APPROVED }),
      Donation.countDocuments({ donorId, status: DONATION_STATUS.MATCHED }),
      Donation.countDocuments({
        donorId,
        status: { $in: [DONATION_STATUS.SCREENING_REJECTED, DONATION_STATUS.REJECTED] },
      }),
      Donation.countDocuments({ donorId, status: DONATION_STATUS.CANCELLED }),
      Medicine.countDocuments({ donorId }),
      Claim.countDocuments({
        donorId,
        initiatedBy: CLAIM_INITIATOR.NGO,
        status: CLAIM_STATUS.PENDING,
      }),
    ]);

    return res.status(200).json(
      new ApiResponse(
        200,
        {
          total,
          drafts,
          underVerification,
          needsResponse,
          approved,
          matched,
          rejected,
          cancelled,
          totalMedicineItems,
          incomingRequests,
        },
        'Donations summary retrieved successfully.'
      )
    );
  } catch (error) {
    next(error);
  }
};

/**
 * 4. GET /api/donations/:id - Full details with items & photo metadata.
 */
export const getDonationById = async (req, res, next) => {
  try {
    const { id } = req.params;
    const donation = await Donation.findById(id)
      .populate('items')
      .populate('matchedOrganizationIds', 'name type city state servicesOffered');

    if (!donation) {
      throw new ApiError(404, 'Donation record not found.');
    }

    // Authorization: Owner, Admin, or Approved Pharmacist (visibility & PII rules)
    const isOwner = donation.donorId.equals(req.user._id);
    const isAdmin = req.user.role === ROLES.ADMIN;
    const isApprovedPharmacist =
      req.user.role === ROLES.PHARMACIST && req.user.approvalStatus === APPROVAL_STATUS.APPROVED;

    if (!isOwner && !isAdmin && !isApprovedPharmacist) {
      // 404 to avoid revealing existence
      throw new ApiError(404, 'Donation record not found.');
    }

    // Pharmacists must never view drafts or auto screening_rejected donations
    if (
      isApprovedPharmacist &&
      !isOwner &&
      !isAdmin &&
      [DONATION_STATUS.DRAFT, DONATION_STATUS.SCREENING_REJECTED].includes(donation.status)
    ) {
      throw new ApiError(404, 'Donation record not found.');
    }

    const now = new Date();
    const donationObj = donation.toObject ? donation.toObject() : { ...donation };
    if (Array.isArray(donationObj.items)) {
      const decorated = donationObj.items.map((item) => decorateMedicine(item, now));
      donationObj.items = await attachDonorSafeVerification(decorated);
    }

    // Pharmacists must never receive donor phone, exact address, or coordinates
    if (isApprovedPharmacist && !isOwner && !isAdmin) {
      delete donationObj.contactPhone;
      delete donationObj.location;
      donationObj.pickupAddress = {
        city: donationObj.pickupAddress?.city || '',
        state: donationObj.pickupAddress?.state || '',
        ...(donationObj.pickupAddress?.district ? { district: donationObj.pickupAddress.district } : {}),
      };
      delete donationObj.claims;
    }

    // Attach claims and appeal status/eligibility for owner or admin
    if (isOwner || isAdmin) {
      const claims = await Claim.find({ donationId: donation._id })
        .populate('organizationId', 'name type city state pincode ratingSummary')
        .sort({ createdAt: -1 });
      donationObj.claims = claims.map((c) => {
        const obj = c.toObject ? c.toObject() : { ...c };
        if (obj.organizationId) {
          obj.organizationId = sanitizePublicOrganizationSummary(obj.organizationId);
        }
        return obj;
      });

      if (Array.isArray(donationObj.items) && donationObj.items.length > 0) {
        const rejectedIds = donationObj.items
          .filter((it) => it.status === MEDICINE_STATUS.REJECTED)
          .map((it) => it._id);
        const appealMap = rejectedIds.length > 0 ? await getAppealsByItemIds(rejectedIds) : new Map();

        donationObj.items = donationObj.items.map((it) => {
          const mid = String(it._id);
          const existingAppeal = appealMap.get(mid) || null;
          const latestVerification = it.verification
            ? {
                reasonCode: it.verification.reasonCode || null,
                verifiedAt: it.verification.decidedAt || null,
              }
            : null;
          const eligibility = evaluateAppealEligibility({
            medicine: it,
            latestVerification,
            existingAppeal,
            now,
          });
          return {
            ...it,
            appeal: existingAppeal
              ? {
                  _id: existingAppeal._id,
                  status: existingAppeal.status,
                  reason: existingAppeal.reason,
                  adminNote: existingAppeal.adminNote || null,
                  reviewedAt: existingAppeal.reviewedAt || null,
                  createdAt: existingAppeal.createdAt,
                  history: existingAppeal.history || [],
                }
              : null,
            appealEligibility: eligibility,
          };
        });
      }
    }

    return res
      .status(200)
      .json(new ApiResponse(200, stripRiskAndHashFields(donationObj), 'Donation retrieved successfully.'));
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/donations/:id/nearby-organizations - Find nearby verified NGOs for an approved donation.
 */
export const getNearbyOrganizationsForDonation = async (req, res, next) => {
  try {
    const { id } = req.params;
    const querySource = req.validatedQuery || req.query;
    const { radiusKm, sort, page, limit } = querySource;

    const donation = await Donation.findById(id);
    if (!donation) {
      throw new ApiError(404, 'Donation record not found.');
    }

    const isOwner = donation.donorId.equals(req.user._id);
    const isAdmin = req.user.role === ROLES.ADMIN;

    if (!isOwner && !isAdmin) {
      throw new ApiError(403, 'You do not have permission to view nearby organizations for this donation.');
    }

    const organizations = await findNearbyOrganizationsForDonation(donation, {
      ...(radiusKm ? { radiusKm: parseFloat(radiusKm) } : {}),
      ...(sort ? { sort } : {}),
      ...(page ? { page } : {}),
      ...(limit ? { limit } : {}),
    });

    let nearestOrganization = null;
    if (organizations.length === 0 && donation.location?.coordinates?.length === 2) {
      nearestOrganization = await findNearestVerifiedOrganization({
        lat: donation.location.coordinates[1],
        lng: donation.location.coordinates[0],
      });
    }

    return res.status(200).json(
      new ApiResponse(
        200,
        {
          organizations,
          total: organizations.length,
          nearestOrganization,
        },
        'Nearby organizations retrieved successfully.'
      )
    );
  } catch (error) {
    next(error);
  }
};

/**
 * 5. PATCH /api/donations/:id - Edit draft donation details and items.
 */
export const updateDraftDonation = async (req, res, next) => {
  try {
    const { id } = req.params;
    const donorId = req.user._id;

    const donation = await Donation.findOne({ _id: id, donorId });
    if (!donation) {
      throw new ApiError(404, 'Draft donation not found.');
    }

    if (donation.status !== DONATION_STATUS.DRAFT) {
      throw new ApiError(409, 'Only draft donations can be updated.');
    }

    const { items, pickupAddress, location, contactPhone, preferredTimeSlot, notes } = req.body;

    if (pickupAddress) donation.pickupAddress = pickupAddress;
    if (location) {
      donation.location = {
        type: 'Point',
        coordinates: [location.lng, location.lat],
      };
    }
    if (contactPhone) donation.contactPhone = contactPhone;
    if (preferredTimeSlot !== undefined) donation.preferredTimeSlot = preferredTimeSlot;
    if (notes !== undefined) donation.notes = notes;

    // Handle items merge/replace if items provided
    if (items && Array.isArray(items)) {
      const existingMeds = await Medicine.find({ donationId: donation._id });
      const incomingItemIds = items.filter((i) => i._id).map((i) => String(i._id));

      // 1. Delete removed items and their photos
      for (const med of existingMeds) {
        if (!incomingItemIds.includes(String(med._id))) {
          // Delete photos from disk
          for (const photo of med.photos) {
            await storageService.deleteMedicinePhoto(donation._id, med._id, photo.storedName);
          }
          await med.deleteOne();
        }
      }

      // 2. Update existing or create new items
      const aliasMap = await getMergedAliasMap();
      const updatedItemIds = [];
      for (const item of items) {
        const normalizedExpiry = normalizeExpiryDate(item.expiryDate);
        const priority = normalizedExpiry
          ? calculatePriority(normalizedExpiry)
          : 'normal';
        const keys = computeKeysForItem(
          { name: item.name, genericName: item.genericName || '' },
          aliasMap
        );

        if (item._id) {
          const updatedMed = await Medicine.findByIdAndUpdate(
            item._id,
            {
              name: item.name,
              nameLower: (item.name || '').toLowerCase().trim(),
              genericName: item.genericName || '',
              medicineKey: keys.medicineKey,
              genericKey: keys.genericKey,
              manufacturer: item.manufacturer || '',
              batchNumber: (item.batchNumber || '').toUpperCase().trim(),
              manufacturingDate: item.manufacturingDate || null,
              expiryDate: normalizedExpiry || new Date(),
              quantity: item.quantity,
              unit: item.unit,
              unitsPerPack: item.unitsPerPack || null,
              medicineType: item.medicineType,
              packagingCondition: item.packagingCondition,
              storageCondition: item.storageCondition,
              storageHistory: item.storageHistory || '',
              isPrescriptionOnly: Boolean(item.isPrescriptionOnly),
              ...buildItemCategoryFields(item),
              ...(item.fieldSources ? { fieldSources: item.fieldSources } : {}),
              priority,
            },
            { new: true }
          );
          if (updatedMed) updatedItemIds.push(updatedMed._id);
        } else {
          const newMed = await Medicine.create({
            donationId: donation._id,
            donorId,
            name: item.name,
            nameLower: (item.name || '').toLowerCase().trim(),
            genericName: item.genericName || '',
            medicineKey: keys.medicineKey,
            genericKey: keys.genericKey,
            manufacturer: item.manufacturer || '',
            batchNumber: (item.batchNumber || '').toUpperCase().trim(),
            manufacturingDate: item.manufacturingDate || null,
            expiryDate: normalizedExpiry || new Date(),
            quantity: item.quantity,
            unit: item.unit,
            unitsPerPack: item.unitsPerPack || null,
            medicineType: item.medicineType,
            packagingCondition: item.packagingCondition,
            storageCondition: item.storageCondition,
            storageHistory: item.storageHistory || '',
            isPrescriptionOnly: Boolean(item.isPrescriptionOnly),
            ...buildItemCategoryFields(item),
            ...(item.fieldSources ? { fieldSources: item.fieldSources } : {}),
            priority,
            status: MEDICINE_STATUS.PENDING,
            photos: [],
          });
          updatedItemIds.push(newMed._id);
        }
      }

      donation.items = updatedItemIds;
    }

    await donation.save();

    await AuditLog.create({
      userId: donorId,
      action: AUDIT_ACTIONS.DONATION_UPDATED,
      ip: req.ip || req.connection?.remoteAddress,
      userAgent: req.headers['user-agent'],
      meta: { donationId: donation._id },
    });

    const updatedDonation = await Donation.findById(donation._id).populate('items');
    return res
      .status(200)
      .json(new ApiResponse(200, updatedDonation, 'Donation draft updated successfully.'));
  } catch (error) {
    next(error);
  }
};

/**
 * 6. DELETE /api/donations/:id - Delete draft donation and photo files.
 */
export const deleteDraftDonation = async (req, res, next) => {
  try {
    const { id } = req.params;
    const donorId = req.user._id;

    const donation = await Donation.findOne({ _id: id, donorId });
    if (!donation) {
      throw new ApiError(404, 'Draft donation not found.');
    }

    if (donation.status !== DONATION_STATUS.DRAFT) {
      throw new ApiError(409, 'Only draft donations can be deleted.');
    }

    // Delete photos folder from disk storage
    await storageService.deleteDonationPhotos(donation._id);

    // Delete medicine documents
    await Medicine.deleteMany({ donationId: donation._id });

    // Delete donation
    await donation.deleteOne();

    await AuditLog.create({
      userId: donorId,
      action: AUDIT_ACTIONS.DONATION_DELETED,
      ip: req.ip || req.connection?.remoteAddress,
      userAgent: req.headers['user-agent'],
      meta: { donationId: id },
    });

    return res
      .status(200)
      .json(new ApiResponse(200, null, 'Draft donation and associated files deleted.'));
  } catch (error) {
    next(error);
  }
};

/**
 * 7. POST /api/donations/:id/items/:itemId/photos - Upload photo for a medicine item.
 * Allowed in DRAFT status OR when the item has MORE_INFO_REQUIRED status.
 */
export const uploadItemPhoto = async (req, res, next) => {
  try {
    const { id, itemId } = req.params;
    const donorId = req.user._id;

    const donation = await Donation.findOne({ _id: id, donorId });
    if (!donation) {
      throw new ApiError(404, 'Donation not found.');
    }

    const medicine = await Medicine.findOne({ _id: itemId, donationId: donation._id });
    if (!medicine) {
      throw new ApiError(404, 'Medicine item not found in this donation.');
    }

    const isDraft = donation.status === DONATION_STATUS.DRAFT;
    const isMoreInfoItem = medicine.status === MEDICINE_STATUS.MORE_INFO_REQUIRED;

    if (!isDraft && !isMoreInfoItem) {
      throw new ApiError(
        409,
        'Photos can only be added to draft donations or medicine items requiring additional clarification.'
      );
    }

    if (medicine.photos.length >= env.MAX_PHOTOS_PER_MEDICINE) {
      throw new ApiError(
        400,
        `Maximum ${env.MAX_PHOTOS_PER_MEDICINE} photos allowed per medicine item.`
      );
    }

    const maxPhotosPerDonation =
      (env.MAX_ITEMS_PER_DONATION || 10) * (env.MAX_PHOTOS_PER_MEDICINE || 4);
    if (typeof Medicine.find === 'function' && Medicine.db?.readyState === 1 && Medicine.db?.db) {
      const donationItems = await Medicine.find({ donationId: donation._id })
        .select('photos._id')
        .lean();
      const totalDonationPhotos = donationItems.reduce(
        (sum, item) => sum + (Array.isArray(item.photos) ? item.photos.length : 0),
        0
      );
      if (totalDonationPhotos >= maxPhotosPerDonation) {
        throw new ApiError(
          400,
          `Maximum ${maxPhotosPerDonation} total photos allowed per donation.`
        );
      }
    }

    const saved = await storageService.saveMedicinePhoto(donation._id, medicine._id, req.file);

    medicine.photos.push({
      originalName: saved.originalName,
      storedName: saved.storedName,
      mimeType: saved.mimeType,
      size: saved.size,
      uploadedAt: new Date(),
      phash: saved.phash || null,
      phashChunks: Array.isArray(saved.phashChunks) ? saved.phashChunks : [],
      qualityFlags: Array.isArray(saved.qualityFlags) ? saved.qualityFlags : [],
    });

    await medicine.save();

    await AuditLog.create({
      userId: donorId,
      action: AUDIT_ACTIONS.DONATION_PHOTO_UPLOADED,
      ip: req.ip || req.connection?.remoteAddress,
      userAgent: req.headers['user-agent'],
      meta: { donationId: donation._id, itemId: medicine._id },
    });

    const newPhoto = medicine.photos[medicine.photos.length - 1];

    return res.status(201).json(
      new ApiResponse(
        201,
        {
          _id: newPhoto._id,
          originalName: newPhoto.originalName,
          mimeType: newPhoto.mimeType,
          size: newPhoto.size,
          uploadedAt: newPhoto.uploadedAt,
          qualityFlags: Array.isArray(newPhoto.qualityFlags) ? newPhoto.qualityFlags : [],
        },
        'Photo uploaded successfully.'
      )
    );
  } catch (error) {
    next(error);
  }
};

/**
 * 8. DELETE /api/donations/:id/items/:itemId/photos/:photoId - Delete photo from draft or more_info item.
 */
export const deleteItemPhoto = async (req, res, next) => {
  try {
    const { id, itemId, photoId } = req.params;
    const donorId = req.user._id;

    const donation = await Donation.findOne({ _id: id, donorId });
    if (!donation) {
      throw new ApiError(404, 'Donation not found.');
    }

    const medicine = await Medicine.findOne({
      _id: itemId,
      donationId: donation._id,
    }).select('+photos.storedName');

    if (!medicine) {
      throw new ApiError(404, 'Medicine item not found in this donation.');
    }

    const isDraft = donation.status === DONATION_STATUS.DRAFT;
    const isMoreInfoItem = medicine.status === MEDICINE_STATUS.MORE_INFO_REQUIRED;

    if (!isDraft && !isMoreInfoItem) {
      throw new ApiError(
        409,
        'Photos can only be removed from draft donations or medicine items requiring additional clarification.'
      );
    }

    const photo = medicine.photos.id(photoId);
    if (!photo) {
      throw new ApiError(404, 'Photo record not found.');
    }

    // Delete file from disk
    await storageService.deleteMedicinePhoto(donation._id, medicine._id, photo.storedName);

    // Remove subdocument
    medicine.photos.pull({ _id: photoId });
    await medicine.save();

    await AuditLog.create({
      userId: donorId,
      action: AUDIT_ACTIONS.DONATION_PHOTO_DELETED,
      ip: req.ip || req.connection?.remoteAddress,
      userAgent: req.headers['user-agent'],
      meta: { donationId: donation._id, itemId: medicine._id, photoId },
    });

    return res.status(200).json(new ApiResponse(200, null, 'Photo deleted successfully.'));
  } catch (error) {
    next(error);
  }
};

/**
 * 9. GET /api/donations/:donationId/items/:itemId/photos/:photoId/file - Stream photo.
 * Allowed for: Owner Donor, Admin, or Approved Pharmacist.
 */
export const streamItemPhoto = async (req, res, next) => {
  try {
    const { donationId, itemId, photoId } = req.params;

    const donation = await Donation.findById(donationId);
    if (!donation) {
      throw new ApiError(404, 'Donation not found.');
    }

    // Authorization check
    const isOwner = donation.donorId.equals(req.user._id);
    const isAdmin = req.user.role === ROLES.ADMIN;
    const isApprovedPharmacist =
      req.user.role === ROLES.PHARMACIST && req.user.approvalStatus === APPROVAL_STATUS.APPROVED;

    if (!isOwner && !isAdmin && !isApprovedPharmacist) {
      throw new ApiError(403, 'You do not have permission to view this medicine photograph.');
    }

    const medicine = await Medicine.findOne({
      _id: itemId,
      donationId: donation._id,
    }).select('+photos.storedName');

    if (!medicine) {
      throw new ApiError(404, 'Medicine item not found.');
    }

    const photo = medicine.photos.id(photoId);
    if (!photo) {
      throw new ApiError(404, 'Photo not found.');
    }

    const etag = `W/"${photo.storedName}-${photo.size || 0}"`;
    res.setHeader('Content-Type', photo.mimeType);
    res.setHeader('Content-Disposition', `inline; filename="${encodeURIComponent(photo.originalName)}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, max-age=3600');
    res.setHeader('ETag', etag);

    if (req.headers['if-none-match'] === etag) {
      return res.status(304).end();
    }

    const fileStream = storageService.readMedicinePhotoStream(
      donation._id,
      medicine._id,
      photo.storedName
    );

    fileStream.on('error', (err) => {
      if (err.code === 'ENOENT') {
        return next(new ApiError(404, 'Photo file not found on storage.'));
      }
      return next(err);
    });

    fileStream.pipe(res);
  } catch (error) {
    next(error);
  }
};

/**
 * 10. POST /api/donations/:id/submit - Main screening and submission logic.
 */
export const submitDonation = async (req, res, next) => {
  try {
    const { id } = req.params;
    const donorId = req.user._id;

    const donation = await Donation.findOne({ _id: id, donorId });
    if (!donation) {
      throw new ApiError(404, 'Donation not found.');
    }

    if (donation.status !== DONATION_STATUS.DRAFT) {
      throw new ApiError(409, 'Only draft donations can be submitted for verification.');
    }

    const { declarations } = req.body;
    if (
      !declarations ||
      !declarations.sealedAndUnused ||
      !declarations.storedProperly ||
      !declarations.notControlled ||
      !declarations.genuineInfo
    ) {
      throw new ApiError(
        422,
        'All compliance declarations must be confirmed as true before submission.'
      );
    }

    donation.declarations = declarations;

    // Fetch all items for this donation
    const medicines = await Medicine.find({ donationId: donation._id });
    if (medicines.length === 0) {
      throw new ApiError(400, 'At least 1 medicine item is required to submit a donation.');
    }

    // Fetch donor's existing active items to detect duplicates across submissions
    const activeDonations = await Donation.find({
      donorId,
      status: { $nin: [DONATION_STATUS.DRAFT, DONATION_STATUS.CANCELLED] },
      _id: { $ne: donation._id },
    }).select('_id');

    const activeDonationIds = activeDonations.map((d) => d._id);
    const existingActiveMedicines = await Medicine.find({
      donorId,
      donationId: { $in: activeDonationIds },
    });

    const submittedAt = new Date();
    const { passedCount, failedCount, finalDonation } = await withTransaction(
      async (session) => {
        const txDonation = session
          ? await Donation.findOne({ _id: id, donorId }).session(session)
          : donation;
        if (!txDonation || txDonation.status !== DONATION_STATUS.DRAFT) {
          throw new ApiError(409, 'Only draft donations can be submitted for verification.');
        }

        txDonation.declarations = declarations;
        if (!txDonation.donationCode) {
          txDonation.donationCode = await generateDonationCode(session);
        }
        txDonation.submittedAt = submittedAt;

        const txMeds = session
          ? await Medicine.find({ donationId: txDonation._id }).session(session)
          : medicines;
        let passed = 0;
        let failed = 0;

        for (const med of txMeds) {
          if (!med.medicineId) {
            med.medicineId = await generateMedicineId(session);
          }

          const isDuplicate = existingActiveMedicines.some((existing) => {
            const sameName =
              (existing.nameLower || existing.name.toLowerCase()).trim() ===
              (med.nameLower || med.name.toLowerCase()).trim();
            const sameBatch =
              (existing.batchNumber || '').toUpperCase().trim() ===
              (med.batchNumber || '').toUpperCase().trim();
            const sameExpiry =
              new Date(existing.expiryDate).getTime() === new Date(med.expiryDate).getTime();
            return sameName && sameBatch && sameExpiry;
          });

          const screeningResult = screenMedicine(med, {
            now: submittedAt,
            minShelfLifeDays: env.MIN_REMAINING_SHELF_LIFE_DAYS,
            declarations,
          });

          if (isDuplicate) {
            screeningResult.reasons.unshift({
              code: SCREENING_CODES.DUPLICATE_ITEM,
              message: `Duplicate item: A donation for "${med.name}" with batch "${med.batchNumber}" and identical expiration date has already been submitted.`,
            });
            screeningResult.status = 'rejected';
          }

          med.priority = calculatePriority(med.expiryDate);

          if (screeningResult.status === 'passed') {
            med.status = MEDICINE_STATUS.PENDING;
            med.rejectionSource = null;
            med.screening = {
              status: 'passed',
              reasons: [],
              checkedAt: submittedAt,
            };
            passed++;
          } else {
            med.status = MEDICINE_STATUS.REJECTED;
            med.rejectionSource = REJECTION_SOURCES.AUTO_SCREENING;
            med.screening = {
              status: 'rejected',
              reasons: screeningResult.reasons,
              checkedAt: submittedAt,
            };
            failed++;
          }

          await (session ? med.save({ session }) : med.save());

          await recordEvent({
            medicineId: med._id,
            eventType: CUSTODY_EVENT_TYPES.SUBMITTED,
            actorId: donorId,
            actorRole: ROLES.DONOR,
            data: {
              donationCode: txDonation.donationCode || 'DRAFT',
              quantity: med.quantity,
              unit: med.unit,
            },
            session,
          });

          await recordEvent({
            medicineId: med._id,
            eventType: CUSTODY_EVENT_TYPES.AUTO_SCREENED,
            actorId: null,
            actorRole: 'system',
            data: {
              result: screeningResult.status,
              reasons: (screeningResult.reasons || []).map((r) => r.code),
            },
            session,
          });

          await maybeInjectFailure('donation.submit.after_custody_insert', {
            donationId: txDonation._id,
            medicineId: med._id,
          });
        }

        await maybeInjectFailure('donation.submit.after_medicines_update', {
          donationId: txDonation._id,
        });

        if (passed === 0) {
          txDonation.status = DONATION_STATUS.SCREENING_REJECTED;
          txDonation.rejectionReason =
            'All submitted items failed automated safety and regulatory compliance checks.';
          txDonation.statusHistory.push({
            status: DONATION_STATUS.SCREENING_REJECTED,
            note: 'All items failed automated screening',
            by: donorId,
            at: submittedAt,
          });
        } else {
          txDonation.status = DONATION_STATUS.UNDER_VERIFICATION;
          txDonation.rejectionReason = null;
          initSlaForDonation(txDonation, txDonation.submittedAt);
          txDonation.statusHistory.push({
            status: DONATION_STATUS.UNDER_VERIFICATION,
            note: `${passed} of ${txMeds.length} items passed automated screening and queued for pharmacist verification`,
            by: donorId,
            at: submittedAt,
          });
        }

        await (session ? txDonation.save({ session }) : txDonation.save());
        return { passedCount: passed, failedCount: failed, finalDonation: txDonation };
      },
      { conflictMessage: 'Donation submission conflicted concurrently. Please retry.' }
    );

    if (passedCount === 0) {
      await AuditLog.create({
        userId: donorId,
        action: AUDIT_ACTIONS.DONATION_SCREENING_REJECTED,
        ip: req.ip || req.connection?.remoteAddress,
        userAgent: req.headers['user-agent'],
        meta: {
          donationId: finalDonation._id,
          donationCode: finalDonation.donationCode,
          itemCount: medicines.length,
        },
      });

      await notify(donorId, {
        type: NOTIFICATION_TYPES.DONATION,
        i18nKey: 'notifications.donationScreeningRejected',
        params: { donationCode: finalDonation.donationCode },
        title: 'Donation Screening Notice',
        message: `Donation ${finalDonation.donationCode} could not be accepted because none of the items met regulatory acceptance policies. Click to review item details.`,
        link: `/donor/donations/${finalDonation._id}`,
      });
    } else {
      await AuditLog.create({
        userId: donorId,
        action: AUDIT_ACTIONS.DONATION_SUBMITTED,
        ip: req.ip || req.connection?.remoteAddress,
        userAgent: req.headers['user-agent'],
        meta: {
          donationId: finalDonation._id,
          donationCode: finalDonation.donationCode,
          passedCount,
          failedCount,
        },
      });

      await notify(donorId, {
        type: NOTIFICATION_TYPES.DONATION,
        i18nKey: 'notifications.donationSubmitted',
        params: { donationCode: finalDonation.donationCode, passedCount },
        title: 'Donation Submitted for Verification',
        message: `Donation ${finalDonation.donationCode} (${passedCount} items) passed automated screening and is now awaiting licensed pharmacist inspection.`,
        link: `/donor/donations/${finalDonation._id}`,
      });
    }

    // Fail-safe risk scoring (flags only; never modifies statuses, never blocks submission)
    await assessAndSaveDonationRisk({
      donationId: finalDonation._id,
      trigger: 'submit',
      actorId: donorId,
    });

    const resultDonation = await Donation.findById(finalDonation._id).populate('items');

    return res.status(200).json(
      new ApiResponse(
        200,
        stripRiskAndHashFields(resultDonation),
        passedCount > 0
          ? 'Donation submitted successfully and queued for pharmacist inspection.'
          : 'Donation screening completed. All items failed safety acceptance checks.'
      )
    );
  } catch (error) {
    next(error);
  }
};

/**
 * 11. POST /api/donations/:id/cancel - Cancel donation before approval.
 */
export const cancelDonation = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { reason } = req.body;
    const donorId = req.user._id;

    const donation = await Donation.findOne({ _id: id, donorId });
    if (!donation) {
      throw new ApiError(404, 'Donation not found.');
    }

    const cancellableStatuses = [
      DONATION_STATUS.UNDER_VERIFICATION,
      DONATION_STATUS.MORE_INFO_REQUIRED,
      DONATION_STATUS.SUBMITTED,
    ];

    if (!cancellableStatuses.includes(donation.status)) {
      throw new ApiError(
        409,
        `Donation with status "${donation.status}" cannot be cancelled.`
      );
    }

    const cancelledAt = new Date();
    const updatedDonation = await withTransaction(
      async (session) => {
        const txDonation = session
          ? await Donation.findOne({ _id: id, donorId }).session(session)
          : donation;
        if (!txDonation || !cancellableStatuses.includes(txDonation.status)) {
          throw new ApiError(409, `Donation with status "${txDonation?.status || donation.status}" cannot be cancelled.`);
        }

        txDonation.status = DONATION_STATUS.CANCELLED;
        txDonation.cancelledAt = cancelledAt;
        txDonation.cancelReason = reason;
        txDonation.statusHistory.push({
          status: DONATION_STATUS.CANCELLED,
          note: `Cancelled by donor: ${reason}`,
          by: donorId,
          at: cancelledAt,
        });

        if (isDbConnected()) {
          const pendingQuery = Medicine.find({
            donationId: txDonation._id,
            status: MEDICINE_STATUS.PENDING,
          });
          const pendingMeds = session ? await pendingQuery.session(session) : await pendingQuery;
          if (Array.isArray(pendingMeds)) {
            for (const med of pendingMeds) {
              await recordEvent({
                medicineId: med._id,
                eventType: CUSTODY_EVENT_TYPES.DONOR_CANCELLED,
                actorId: donorId,
                actorRole: ROLES.DONOR,
                data: { reason },
                session,
              });
            }
          }
        }

        await Medicine.updateMany(
          { donationId: txDonation._id, status: MEDICINE_STATUS.PENDING },
          {
            status: MEDICINE_STATUS.REJECTED,
            rejectionSource: REJECTION_SOURCES.DONOR_CANCELLED,
          },
          session ? { session } : {}
        );

        await (session ? txDonation.save({ session }) : txDonation.save());
        return txDonation;
      },
      { conflictMessage: 'Donation cancellation conflicted concurrently. Please retry.' }
    );

    await AuditLog.create({
      userId: donorId,
      action: AUDIT_ACTIONS.DONATION_CANCELLED,
      ip: req.ip || req.connection?.remoteAddress,
      userAgent: req.headers['user-agent'],
      meta: { donationId: updatedDonation._id, reason },
    });

    return res
      .status(200)
      .json(new ApiResponse(200, updatedDonation, 'Donation cancelled successfully.'));
  } catch (error) {
    next(error);
  }
};

/**
 * 12. POST /api/donations/:id/items/:itemId/respond - Donor responds to pharmacist clarification request.
 */
export const respondToMoreInfo = async (req, res, next) => {
  try {
    const { id, itemId } = req.params;
    const { message, storageHistory, batchNumber } = req.body;
    const donorId = req.user._id;

    const result = await verificationService.respondToMoreInfo({
      donationId: id,
      itemId,
      donorId,
      message,
      storageHistory,
      batchNumber,
      req,
    });

    return res.status(200).json(
      new ApiResponse(200, result, 'Clarification submitted successfully. Item returned to verification queue.')
    );
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/donations/:id/labels.pdf - Download 2x4 printable PDF label sheet for approved items.
 */
export const downloadLabelsPdf = async (req, res, next) => {
  try {
    const { id } = req.params;
    const donation = await Donation.findById(id).populate('items');
    if (!donation) {
      throw new ApiError(404, 'Donation record not found.');
    }

    const isOwner = donation.donorId.equals(req.user._id);
    const isAdmin = req.user.role === ROLES.ADMIN;
    const isApprovedPharmacist =
      req.user.role === ROLES.PHARMACIST && req.user.approvalStatus === APPROVAL_STATUS.APPROVED;

    if (!isOwner && !isAdmin && !isApprovedPharmacist) {
      throw new ApiError(403, 'You do not have permission to download labels for this donation.');
    }

    const approvedItems = (donation.items || []).filter(
      (item) =>
        item.status === MEDICINE_STATUS.APPROVED ||
        item.status === MEDICINE_STATUS.RESERVED ||
        item.status === MEDICINE_STATUS.TRANSFERRED
    );

    if (approvedItems.length === 0) {
      throw new ApiError(400, 'No approved medicines available to generate printable labels.');
    }

    const pdfBuffer = await generateLabelsPdf(donation, approvedItems);

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `inline; filename="medibridge-labels-${donation.donationCode || id}.pdf"`
    );
    res.setHeader('Content-Length', pdfBuffer.length);
    return res.send(pdfBuffer);
  } catch (error) {
    next(error);
  }
};

/**
 * POST /api/donations/duplicate-check
 * Assistive donor-only early duplicate check against the same donor's non-cancelled items (last 12m).
 * Does not mutate any records or replace the server-side DUPLICATE_ITEM submit authority.
 */
export const checkDuplicateWarnings = async (req, res, next) => {
  try {
    const donorId = req.user._id;
    const { items = [], excludeDonationId = null } = req.body;
    const result = await checkDonorDuplicates({
      donorId,
      items,
      excludeDonationId,
    });
    return res.status(200).json(new ApiResponse(200, result, 'Duplicate check completed.'));
  } catch (error) {
    next(error);
  }
};

/**
 * POST /api/donations/:id/items/:itemId/appeal
 * Donor submits an eligibility review appeal on an eligible pharmacist-rejected medicine item.
 */
export const submitItemAppeal = async (req, res, next) => {
  try {
    const { id, itemId } = req.params;
    const { reason } = req.validated || req.body;
    const appeal = await submitAppeal({
      donationId: id,
      itemId,
      donorId: req.user._id,
      reason,
      req,
    });
    return res
      .status(201)
      .json(new ApiResponse(201, appeal, 'Verification appeal submitted for admin eligibility review.'));
  } catch (error) {
    next(error);
  }
};

export default {
  createDraftDonation,
  getMyDonations,
  getMyDonationsSummary,
  getDonationById,
  updateDraftDonation,
  deleteDraftDonation,
  uploadItemPhoto,
  deleteItemPhoto,
  streamItemPhoto,
  submitDonation,
  cancelDonation,
  respondToMoreInfo,
  getNearbyOrganizationsForDonation,
  downloadLabelsPdf,
  checkDuplicateWarnings,
  submitItemAppeal,
};

import Medicine from '../models/Medicine.js';
import Donation from '../models/Donation.js';
import Claim from '../models/Claim.js';
import ApiError from '../utils/ApiError.js';
import ApiResponse from '../utils/ApiResponse.js';
import { ROLES, APPROVAL_STATUS, MEDICINE_STATUS } from '../config/constants.js';
import { buildVerifyUrl, generateQrSvg, generateQrPng } from '../services/qr.service.js';
import { decorateMedicine } from '../services/expiry.service.js';
import env from '../config/env.js';
import { getMergedAliasMap, resolveMedicineWithAliases } from '../services/nameAlias.service.js';
import { normalizeName, similarity } from '../utils/medicineNames.js';
import { suggestCategoryForItem } from '../services/therapeuticCategory.service.js';
import { runAssistiveHint } from '../utils/assistFailSafe.js';

/**
 * GET /api/medicines/suggest?q=
 * Donor-only autocomplete returning up to 8 distinct names and manufacturers
 * from previously pharmacist-approved medicines (no PII, never auto-applied).
 * When FEATURE_NAME_NORMALIZATION is enabled, also includes canonical/did-you-mean assistive hints.
 */
export const suggestMedicines = async (req, res, next) => {
  try {
    const rawQ = String(req.validatedQuery?.q ?? req.query?.q ?? '').trim();
    const normEnabled = Boolean(env.FEATURE_NAME_NORMALIZATION);
    if (rawQ.length < 1) {
      return res.status(200).json(
        new ApiResponse(
          200,
          {
            names: [],
            manufacturers: [],
            ...(normEnabled ? { didYouMean: null, canonicalSuggestion: null } : {}),
          },
          'Suggestions loaded.'
        )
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

    const nameMatchQuery = {
      status: { $in: approvedStatuses },
      $or: [
        { name: { $regex: regex } },
        ...(prefixRegex ? [{ medicineKey: prefixRegex }, { genericKey: prefixRegex }] : []),
      ],
    };

    const [nameAgg, mfrAgg, candidateAgg] = await Promise.all([
      Medicine.aggregate([
        { $match: nameMatchQuery },
        {
          $group: {
            _id: { $toLower: { $trim: { input: '$name' } } },
            label: { $first: '$name' },
            count: { $sum: 1 },
          },
        },
        { $sort: { count: -1, label: 1 } },
        { $limit: 8 },
        { $project: { _id: 0, value: '$label' } },
      ]),
      Medicine.aggregate([
        {
          $match: {
            status: { $in: approvedStatuses },
            manufacturer: { $regex: regex, $ne: '' },
          },
        },
        {
          $group: {
            _id: { $toLower: { $trim: { input: '$manufacturer' } } },
            label: { $first: '$manufacturer' },
            count: { $sum: 1 },
          },
        },
        { $sort: { count: -1, label: 1 } },
        { $limit: 8 },
        { $project: { _id: 0, value: '$label' } },
      ]),
      normEnabled
        ? Medicine.aggregate([
            { $match: { status: { $in: approvedStatuses } } },
            {
              $group: {
                _id: { $ifNull: ['$medicineKey', '$nameLower'] },
                label: { $first: '$name' },
                genericKey: { $first: '$genericKey' },
              },
            },
            { $limit: 200 },
          ])
        : Promise.resolve([]),
    ]);

    const directNames = nameAgg.map((entry) => entry.value).filter(Boolean).slice(0, 8);
    let didYouMean = null;
    let canonicalSuggestion = null;
    let suggestedCategory = null;

    const aliasMap = normEnabled || env.FEATURE_CATEGORIES ? await getMergedAliasMap() : null;

    if (normEnabled) {
      const knownEntries = candidateAgg.map((c) => ({
        canonicalKey: c._id,
        displayName: c.label,
        genericKey: c.genericKey || null,
      }));

      const resolved = await resolveMedicineWithAliases(rawQ, { knownEntries });
      if (resolved?.genericKey && (resolved.matchedBy === 'brand_map' || resolved.matchedBy === 'alias')) {
        canonicalSuggestion = {
          displayName: resolved.displayName,
          canonicalKey: resolved.canonicalKey,
          genericKey: resolved.genericKey,
          matchedBy: resolved.matchedBy,
        };
      }

      // If no direct hits or resolver found a 0.80..0.88 match, surface conservative didYouMean
      if (resolved?.didYouMean) {
        didYouMean = resolved.didYouMean;
      } else if (directNames.length === 0 && normQ.length >= 3) {
        // Also check alias keys + approved medicine pool
        let best = null;
        let bestScore = 0;
        for (const cand of knownEntries) {
          const s = similarity(normQ, cand.canonicalKey || cand.displayName);
          if (s >= 0.80 && s > bestScore) {
            bestScore = s;
            best = {
              canonicalKey: cand.canonicalKey,
              displayName: cand.displayName,
              genericKey: cand.genericKey || null,
              confidence: Number(s.toFixed(3)),
            };
          }
        }
        if (best) didYouMean = best;
      }

      // Also include canonical/curated active alias matches into names if needed (< 8)
      if (directNames.length < 8 && normQ) {
        for (const entry of aliasMap.values()) {
          if (directNames.length >= 8) break;
          if (
            entry.aliasKey.startsWith(normQ) ||
            (entry.genericKey && entry.genericKey.startsWith(normQ))
          ) {
            const label = entry.displayName;
            if (label && !directNames.some((n) => n.toLowerCase() === label.toLowerCase())) {
              directNames.push(label);
            }
          }
        }
      }
    }

    if (env.FEATURE_CATEGORIES) {
      suggestedCategory = await runAssistiveHint(
        () =>
          suggestCategoryForItem(
            {
              name: rawQ,
              genericKey: canonicalSuggestion?.genericKey || null,
            },
            aliasMap
          ),
        { label: 'medicine_suggest_category', fallback: null }
      );
    }

    return res.status(200).json(
      new ApiResponse(
        200,
        {
          names: directNames.slice(0, 8),
          manufacturers: mfrAgg.map((entry) => entry.value).filter(Boolean).slice(0, 8),
          ...(normEnabled ? { didYouMean, canonicalSuggestion } : {}),
          ...(env.FEATURE_CATEGORIES ? { suggestedCategory } : {}),
        },
        'Suggestions loaded.'
      )
    );
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/medicines/category-suggest?name=&genericName=&genericKey=
 * Advisory therapeutic category lookup for a medicine name or generic name.
 * Unknown medicines return { suggestion: null }.
 */
export const suggestMedicineCategory = async (req, res, next) => {
  try {
    const query = req.validatedQuery || req.query || {};
    const suggestion = await runAssistiveHint(
      () =>
        suggestCategoryForItem({
          name: query.name || '',
          genericName: query.genericName || '',
          genericKey: query.genericKey || '',
        }),
      { label: 'category_suggest_lookup', fallback: null }
    );

    return res.status(200).json(
      new ApiResponse(200, { suggestion: suggestion || null }, 'Category suggestion resolved.')
    );
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/medicines/:medicineId/qr - Get QR payloads (URL, SVG, PNG) for an approved medicine.
 */
export const getMedicineQr = async (req, res, next) => {
  try {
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

    const donation = await Donation.findById(medicine.donationId);
    if (!donation) {
      throw new ApiError(404, 'Parent donation record not found.');
    }

    // Permission check
    const isDonorOwner = donation.donorId.equals(req.user._id);
    const isAdmin = req.user.role === ROLES.ADMIN;
    const isApprovedPharmacist =
      req.user.role === ROLES.PHARMACIST && req.user.approvalStatus === APPROVAL_STATUS.APPROVED;

    let isMatchedNgo = false;
    if (req.user.role === ROLES.NGO && req.user.organizationId) {
      const activeClaim = await Claim.exists({
        organizationId: req.user.organizationId,
        medicineIds: medicine._id,
      });
      if (activeClaim) isMatchedNgo = true;
    }

    if (!isDonorOwner && !isAdmin && !isApprovedPharmacist && !isMatchedNgo) {
      throw new ApiError(403, 'You do not have permission to view the QR code for this medicine.');
    }

    const verifyUrl = buildVerifyUrl(medicine.medicineId);
    const [qrSvg, qrPngBuffer] = await Promise.all([
      generateQrSvg(verifyUrl),
      generateQrPng(verifyUrl, { width: 300 }),
    ]);

    const qrPngBase64 = `data:image/png;base64,${qrPngBuffer.toString('base64')}`;

    return res.status(200).json(
      new ApiResponse(
        200,
        {
          medicineId: medicine.medicineId,
          name: medicine.name,
          batchNumber: medicine.batchNumber,
          expiryDate: medicine.expiryDate,
          qrIdentifier: medicine.medicineId,
          issuedAt: medicine.qr?.issuedAt || null,
          verifyUrl,
          qrSvg,
          qrPngBase64,
        },
        'QR code generated successfully.'
      )
    );
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/medicines/:medicineId - Get single medicine item details.
 */
export const getMedicineById = async (req, res, next) => {
  try {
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

    const decorated = decorateMedicine(medicine);
    return res.status(200).json(new ApiResponse(200, decorated, 'Medicine retrieved successfully.'));
  } catch (error) {
    next(error);
  }
};

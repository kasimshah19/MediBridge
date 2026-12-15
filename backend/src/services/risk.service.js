import Donation from '../models/Donation.js';
import Medicine from '../models/Medicine.js';
import Verification from '../models/Verification.js';
import User from '../models/User.js';
import AuditLog from '../models/AuditLog.js';
import Notification from '../models/Notification.js';
import env from '../config/env.js';
import {
  DONATION_STATUS,
  MEDICINE_STATUS,
  REJECTION_SOURCES,
  SCREENING_CODES,
  REJECTION_REASON_CODES,
  VERIFICATION_DECISION,
  AUDIT_ACTIONS,
  NOTIFICATION_TYPES,
  RISK_LEVELS,
  RISK_REVIEW_DECISIONS,
  RISK_SIGNAL_CODES,
  ROLES,
} from '../config/constants.js';
import { hammingDistance } from '../utils/phash.js';
import { logger } from '../utils/logger.js';
import { notifyMany } from './notification.service.js';

const ACTIVE_SUBMISSION_STATUSES = Object.values(DONATION_STATUS).filter(
  (status) => status !== DONATION_STATUS.DRAFT && status !== DONATION_STATUS.CANCELLED
);

const MS_PER_HOUR = 60 * 60 * 1000;
const MS_PER_DAY = 24 * MS_PER_HOUR;

/**
 * Build runtime risk threshold configuration (supports unit-test overrides).
 */
export const getRiskConfig = (overrides = {}) => ({
  enabled: env.RISK_ENABLED,
  levelMedium: env.RISK_LEVEL_MEDIUM,
  levelHigh: env.RISK_LEVEL_HIGH,
  modelVersion: env.RISK_MODEL_VERSION,
  lookbackDays: env.RISK_LOOKBACK_DAYS,
  photoLookbackDays: env.RISK_PHOTO_LOOKBACK_DAYS,
  phashMaxDistance: env.RISK_PHASH_MAX_DISTANCE,
  velocity24hMed: env.RISK_VELOCITY_24H_MED,
  velocity24hHigh: env.RISK_VELOCITY_24H_HIGH,
  velocity7dMed: env.RISK_VELOCITY_7D_MED,
  rejectionMinItems: env.RISK_REJECTION_MIN_ITEMS,
  rejectionRatioMed: env.RISK_REJECTION_RATIO_MED,
  rejectionRatioHigh: env.RISK_REJECTION_RATIO_HIGH,
  restrictedMed: env.RISK_RESTRICTED_MED,
  restrictedHigh: env.RISK_RESTRICTED_HIGH,
  controlledWeight: env.RISK_CONTROLLED_WEIGHT,
  newAcct24hItems: env.RISK_NEW_ACCT_24H_ITEMS,
  newAcct24hQty: env.RISK_NEW_ACCT_24H_QTY,
  newAcct7dItems: env.RISK_NEW_ACCT_7D_ITEMS,
  sharedBatchDonorsMed: env.RISK_SHARED_BATCH_DONORS_MED,
  sharedBatchDonorsHigh: env.RISK_SHARED_BATCH_DONORS_HIGH,
  sharedBatchDays: env.RISK_SHARED_BATCH_DAYS,
  pharmRejectionsMed: env.RISK_PHARM_REJECTIONS_MED,
  maxNormalQuantity: env.RISK_MAX_NORMAL_QUANTITY,
  ...overrides,
});

// ---------------------------------------------------------------------------
// 9 PURE EXPLAINABLE RISK SIGNALS (no DB calls, no personal attributes)
// ---------------------------------------------------------------------------

export const evaluateHighSubmissionVelocity = (context, config) => {
  const { submissions24h = 0, submissions7d = 0 } = context;

  let points = 0;
  let message = '';

  if (submissions24h >= config.velocity24hHigh) {
    points = 25;
    message = `High number of donations submitted within 24 hours (${submissions24h} in 24 hours, ${submissions7d} in 7 days).`;
  } else if (submissions7d >= config.velocity7dMed) {
    points = 20;
    message = `Several donations submitted within 7 days (${submissions7d} in 7 days, ${submissions24h} in 24 hours).`;
  } else if (submissions24h >= config.velocity24hMed) {
    points = 15;
    message = `Several donations were submitted within 24 hours (${submissions24h} in 24 hours).`;
  }

  if (points === 0) return null;

  return {
    code: RISK_SIGNAL_CODES.HIGH_SUBMISSION_VELOCITY,
    points,
    message,
    evidence: { submissions24h, submissions7d },
  };
};

export const evaluateRepeatedScreeningRejections = (context, config) => {
  const { totalLookbackItems = 0, autoRejectedLookbackItems = 0 } = context;
  if (totalLookbackItems < config.rejectionMinItems || totalLookbackItems === 0) {
    return null;
  }

  const ratio = autoRejectedLookbackItems / totalLookbackItems;
  const roundedRatio = Number(ratio.toFixed(2));

  if (ratio >= config.rejectionRatioHigh) {
    return {
      code: RISK_SIGNAL_CODES.REPEATED_SCREENING_REJECTIONS,
      points: 25,
      message: `Most recent items failed automated safety screening (${autoRejectedLookbackItems} of ${totalLookbackItems} items).`,
      evidence: {
        totalItems: totalLookbackItems,
        autoRejectedCount: autoRejectedLookbackItems,
        rejectionRatio: roundedRatio,
      },
    };
  }

  if (ratio >= config.rejectionRatioMed) {
    return {
      code: RISK_SIGNAL_CODES.REPEATED_SCREENING_REJECTIONS,
      points: 15,
      message: `A large share of recent items failed automated safety screening (${autoRejectedLookbackItems} of ${totalLookbackItems} items).`,
      evidence: {
        totalItems: totalLookbackItems,
        autoRejectedCount: autoRejectedLookbackItems,
        rejectionRatio: roundedRatio,
      },
    };
  }

  return null;
};

export const evaluateRestrictedItemAttempts = (context, config) => {
  const {
    controlledAttemptCount = 0,
    injectionAttemptCount = 0,
    coldChainAttemptCount = 0,
  } = context;

  const weightedCount = Number(
    (
      controlledAttemptCount * config.controlledWeight +
      injectionAttemptCount +
      coldChainAttemptCount
    ).toFixed(2)
  );
  const rawCount = controlledAttemptCount + injectionAttemptCount + coldChainAttemptCount;

  if (weightedCount >= config.restrictedHigh) {
    return {
      code: RISK_SIGNAL_CODES.RESTRICTED_ITEM_ATTEMPTS,
      points: 30,
      message: `Repeated submissions of policy-restricted medicine categories (${rawCount} recent items).`,
      evidence: {
        controlledCount: controlledAttemptCount,
        injectionCount: injectionAttemptCount,
        coldChainCount: coldChainAttemptCount,
        weightedCount,
      },
    };
  }

  if (weightedCount >= config.restrictedMed) {
    return {
      code: RISK_SIGNAL_CODES.RESTRICTED_ITEM_ATTEMPTS,
      points: 15,
      message: `Multiple submissions of policy-restricted medicine categories (${rawCount} recent items).`,
      evidence: {
        controlledCount: controlledAttemptCount,
        injectionCount: injectionAttemptCount,
        coldChainCount: coldChainAttemptCount,
        weightedCount,
      },
    };
  }

  return null;
};

export const evaluateNewAccountLargeDonation = (context, config) => {
  const {
    accountAgeHours = 9999,
    currentDonationItemCount = 0,
    currentDonationTotalQuantity = 0,
    items7dCount = 0,
  } = context;

  const accountAgeDays = accountAgeHours / 24;

  if (
    accountAgeHours < 24 &&
    (currentDonationItemCount >= config.newAcct24hItems ||
      currentDonationTotalQuantity >= config.newAcct24hQty)
  ) {
    return {
      code: RISK_SIGNAL_CODES.NEW_ACCOUNT_LARGE_DONATION,
      points: 15,
      message: `Recently created account submitting a larger-than-typical batch (${currentDonationItemCount} items, ${currentDonationTotalQuantity} units).`,
      evidence: {
        accountAgeHours: Math.max(0, Math.round(accountAgeHours)),
        currentDonationItems: currentDonationItemCount,
        currentTotalQty: currentDonationTotalQuantity,
        totalItems7d: items7dCount,
      },
    };
  }

  if (accountAgeDays < 7 && items7dCount >= config.newAcct7dItems) {
    return {
      code: RISK_SIGNAL_CODES.NEW_ACCOUNT_LARGE_DONATION,
      points: 10,
      message: `Account under 7 days old with high cumulative item count (${items7dCount} items).`,
      evidence: {
        accountAgeHours: Math.max(0, Math.round(accountAgeHours)),
        currentDonationItems: currentDonationItemCount,
        currentTotalQty: currentDonationTotalQuantity,
        totalItems7d: items7dCount,
      },
    };
  }

  return null;
};

export const evaluateDuplicatePhotoCrossAccount = (context) => {
  const {
    crossAccountPhotoMatches = 0,
    crossAccountDistinctDonations = 0,
    crossAccountDistinctDonors = 0,
    crossAccountMinDistance = null,
  } = context;

  const distinctMatchedDonations = crossAccountDistinctDonations || crossAccountDistinctDonors;
  if (crossAccountPhotoMatches < 1 || distinctMatchedDonations < 1) {
    return null;
  }

  const points = Math.min(40, distinctMatchedDonations >= 2 ? 40 : 30);
  return {
    code: RISK_SIGNAL_CODES.DUPLICATE_PHOTO_CROSS_ACCOUNT,
    points,
    message: 'A similar photo appears in another recent donation.',
    evidence: {
      matchedPhotos: crossAccountPhotoMatches,
      distinctMatchingDonations: distinctMatchedDonations,
      minDistance: crossAccountMinDistance ?? 0,
    },
  };
};

export const evaluateDuplicatePhotoSameDonor = (context) => {
  const {
    sameDonorDifferentMedicineMatches = 0,
    sameDonorMinDistance = null,
  } = context;

  if (sameDonorDifferentMedicineMatches < 1) {
    return null;
  }

  return {
    code: RISK_SIGNAL_CODES.DUPLICATE_PHOTO_SAME_DONOR,
    points: 10,
    message: 'A similar photo was used across different medicines or batches in your submissions.',
    evidence: {
      matchedDifferentMedicinePhotos: sameDonorDifferentMedicineMatches,
      minDistance: sameDonorMinDistance ?? 0,
    },
  };
};

export const evaluateSharedBatchPattern = (context, config) => {
  const { sharedBatchTotalDonors = 0, sharedBatchMatchedItems = 0 } = context;

  if (sharedBatchTotalDonors >= config.sharedBatchDonorsHigh) {
    return {
      code: RISK_SIGNAL_CODES.SHARED_BATCH_PATTERN,
      points: 20,
      message:
        'Same medicine name, batch number, and expiry month appeared across multiple recent submissions; note that this can be normal when many donors hold the same manufacturing lot.',
      evidence: {
        totalDistinctDonors: sharedBatchTotalDonors,
        matchedItemsCount: sharedBatchMatchedItems,
      },
    };
  }

  if (sharedBatchTotalDonors >= config.sharedBatchDonorsMed) {
    return {
      code: RISK_SIGNAL_CODES.SHARED_BATCH_PATTERN,
      points: 10,
      message:
        'Same medicine name, batch number, and expiry month appeared in several recent donations; this can be normal when multiple people hold the same manufacturing lot.',
      evidence: {
        totalDistinctDonors: sharedBatchTotalDonors,
        matchedItemsCount: sharedBatchMatchedItems,
      },
    };
  }

  return null;
};

export const evaluatePharmacistCounterfeitHistory = (context, config) => {
  const { suspectedCounterfeitCount = 0, pharmacistRejectionsLookback = 0 } = context;

  if (suspectedCounterfeitCount >= 1) {
    return {
      code: RISK_SIGNAL_CODES.PHARMACIST_COUNTERFEIT_HISTORY,
      points: suspectedCounterfeitCount >= 2 ? 35 : 25,
      message:
        'Prior submission history includes pharmacist inspection rejections requiring extra packaging checks.',
      evidence: {
        suspectedCounterfeitCount,
        pharmacistRejectionsLookback,
      },
    };
  }

  if (pharmacistRejectionsLookback >= config.pharmRejectionsMed) {
    return {
      code: RISK_SIGNAL_CODES.PHARMACIST_COUNTERFEIT_HISTORY,
      points: 10,
      message: `Several prior items were rejected during licensed pharmacist quality checks (${pharmacistRejectionsLookback} recent rejections).`,
      evidence: {
        suspectedCounterfeitCount: 0,
        pharmacistRejectionsLookback,
      },
    };
  }

  return null;
};

export const evaluateUnusualQuantity = (context, config) => {
  const { currentDonationMaxItemQty = 0, currentDonationTotalQuantity = 0 } = context;
  const maxNormal = config.maxNormalQuantity;

  if (currentDonationMaxItemQty <= maxNormal) {
    return null;
  }

  return {
    code: RISK_SIGNAL_CODES.UNUSUAL_QUANTITY,
    points: 10,
    message: `Higher unit quantity on a single item than typical household donations (${currentDonationMaxItemQty} units).`,
    evidence: {
      maxItemQty: currentDonationMaxItemQty,
      totalDonationQty: currentDonationTotalQuantity,
      threshold: maxNormal,
    },
  };
};

/**
 * Pure risk assessment evaluator across all 9 explainable signals.
 */
export const evaluateRiskSignals = (context, configOverrides = {}) => {
  const config = getRiskConfig(configOverrides);
  const now = context.now instanceof Date ? context.now : new Date();

  const evaluators = [
    evaluateHighSubmissionVelocity,
    evaluateRepeatedScreeningRejections,
    evaluateRestrictedItemAttempts,
    evaluateNewAccountLargeDonation,
    evaluateDuplicatePhotoCrossAccount,
    evaluateDuplicatePhotoSameDonor,
    evaluateSharedBatchPattern,
    evaluatePharmacistCounterfeitHistory,
    evaluateUnusualQuantity,
  ];

  const signals = [];
  for (const fn of evaluators) {
    const res = fn(context, config);
    if (res && res.points > 0) {
      signals.push(res);
    }
  }

  signals.sort((a, b) => b.points - a.points);

  const rawScore = signals.reduce((sum, s) => sum + s.points, 0);
  const score = Math.min(100, Math.max(0, Math.round(rawScore)));

  let level = RISK_LEVELS.LOW;
  if (score >= config.levelHigh) {
    level = RISK_LEVELS.HIGH;
  } else if (score >= config.levelMedium) {
    level = RISK_LEVELS.MEDIUM;
  }

  const accountAgeHours = Number(context.accountAgeHours ?? 9999);
  const insufficientData =
    Number(context.pastSubmittedDonationsCount || 0) < 2 && accountAgeHours < 7 * 24;

  return {
    score,
    level,
    signals,
    modelVersion: config.modelVersion,
    computedAt: now,
    insufficientData,
  };
};

// ---------------------------------------------------------------------------
// DATABASE CONTEXT BUILDER (indexed queries only, batched per-donation)
// ---------------------------------------------------------------------------

const normalizeBatchKey = (val) => String(val || '').toUpperCase().trim();
const getExpiryMonthKey = (dateVal) => {
  if (!dateVal) return '';
  const d = new Date(dateVal);
  if (Number.isNaN(d.getTime())) return '';
  return d.toISOString().slice(0, 7);
};

export const buildRiskContext = async (donationId, configOverrides = {}) => {
  const config = getRiskConfig(configOverrides);
  const now = new Date();
  const cutoff24h = new Date(now.getTime() - 24 * MS_PER_HOUR);
  const cutoff7d = new Date(now.getTime() - 7 * MS_PER_DAY);
  const lookbackStart = new Date(now.getTime() - config.lookbackDays * MS_PER_DAY);
  const photoLookbackStart = new Date(now.getTime() - config.photoLookbackDays * MS_PER_DAY);
  const sharedBatchStart = new Date(now.getTime() - config.sharedBatchDays * MS_PER_DAY);

  const donation = await Donation.findById(donationId).lean();
  if (!donation) {
    return null;
  }

  const donorId = donation.donorId;
  const currentItemIds = Array.isArray(donation.items) ? donation.items : [];

  const [donorUser, currentItems, recentDonorDonations, recentDonorMedicines] = await Promise.all([
    User.findById(donorId).select('createdAt').lean(),
    currentItemIds.length > 0
      ? Medicine.find({ _id: { $in: currentItemIds } })
          .select('+photos.phash +photos.phashChunks')
          .lean()
      : [],
    Donation.find({
      donorId,
      status: { $in: ACTIVE_SUBMISSION_STATUSES },
      submittedAt: { $gte: lookbackStart },
    })
      .select('_id submittedAt')
      .lean(),
    Medicine.find({
      donorId,
      createdAt: { $gte: lookbackStart },
    })
      .select('_id status rejectionSource screeningReasons quantity createdAt')
      .lean(),
  ]);

  // 1. Velocity counts (non-draft, non-cancelled submissions including the current one)
  let submissions24h = 0;
  let submissions7d = 0;
  let pastSubmittedDonationsCount = 0;
  for (const d of recentDonorDonations) {
    const ts = d.submittedAt ? new Date(d.submittedAt).getTime() : 0;
    if (ts >= cutoff24h.getTime()) submissions24h += 1;
    if (ts >= cutoff7d.getTime()) submissions7d += 1;
    if (String(d._id) !== String(donation._id)) {
      pastSubmittedDonationsCount += 1;
    }
  }

  const currentInList = recentDonorDonations.some((d) => String(d._id) === String(donation._id));
  if (!currentInList && ACTIVE_SUBMISSION_STATUSES.includes(donation.status)) {
    submissions24h += 1;
    submissions7d += 1;
  }

  // 2 & 3. Screening rejection ratio + restricted attempts across lookback items
  let totalLookbackItems = 0;
  let autoRejectedLookbackItems = 0;
  let controlledAttemptCount = 0;
  let injectionAttemptCount = 0;
  let coldChainAttemptCount = 0;
  let items7dCount = 0;
  const pharmacistRejectedItemIds = [];

  for (const med of recentDonorMedicines) {
    totalLookbackItems += 1;
    const medCreatedMs = med.createdAt ? new Date(med.createdAt).getTime() : 0;
    if (medCreatedMs >= cutoff7d.getTime()) {
      items7dCount += 1;
    }
    if (
      med.status === MEDICINE_STATUS.REJECTED &&
      med.rejectionSource === REJECTION_SOURCES.AUTO_SCREENING
    ) {
      autoRejectedLookbackItems += 1;
    }
    if (
      med.status === MEDICINE_STATUS.REJECTED &&
      med.rejectionSource === REJECTION_SOURCES.PHARMACIST
    ) {
      pharmacistRejectedItemIds.push(med._id);
    }
    const reasons = Array.isArray(med.screeningReasons) ? med.screeningReasons : [];
    if (reasons.includes(SCREENING_CODES.CONTROLLED_SUBSTANCE)) controlledAttemptCount += 1;
    if (reasons.includes(SCREENING_CODES.INJECTION_NOT_ACCEPTED)) injectionAttemptCount += 1;
    if (reasons.includes(SCREENING_CODES.COLD_CHAIN_NOT_ACCEPTED)) coldChainAttemptCount += 1;
  }

  // 4. Current donation quantities & account age
  let currentDonationTotalQuantity = 0;
  let currentDonationMaxItemQty = 0;
  for (const item of currentItems) {
    const qty = Number(item.quantity || 0);
    currentDonationTotalQuantity += qty;
    if (qty > currentDonationMaxItemQty) currentDonationMaxItemQty = qty;
  }

  const accountCreatedMs = donorUser?.createdAt ? new Date(donorUser.createdAt).getTime() : now.getTime();
  const accountAgeHours = Math.max(0, (now.getTime() - accountCreatedMs) / MS_PER_HOUR);

  // 5 & 6. Perceptual hash matching (single batched $in query on indexed photos.phashChunks)
  const currentPhotosWithItemMeta = [];
  const chunkSet = new Set();
  for (const item of currentItems) {
    const itemNameLower = (item.nameLower || item.name || '').toLowerCase().trim();
    const itemBatchNorm = normalizeBatchKey(item.batchNumber);
    for (const p of item.photos || []) {
      if (p.phash && Array.isArray(p.phashChunks) && p.phashChunks.length === 4) {
        currentPhotosWithItemMeta.push({
          itemId: String(item._id),
          phash: p.phash,
          nameLower: itemNameLower,
          batchNorm: itemBatchNorm,
        });
        p.phashChunks.forEach((c) => chunkSet.add(c));
      }
    }
  }

  let crossAccountPhotoMatches = 0;
  const crossDonationSet = new Set();
  const crossDonorSet = new Set();
  let crossAccountMinDistance = null;
  let sameDonorDifferentMedicineMatches = 0;
  let sameDonorMinDistance = null;

  if (chunkSet.size > 0) {
    const candidatePhotosDocs = await Medicine.find({
      'photos.phashChunks': { $in: Array.from(chunkSet) },
      createdAt: { $gte: photoLookbackStart },
    })
      .select('+photos.phash +photos.phashChunks donorId donationId name nameLower batchNumber status')
      .limit(250)
      .lean();

    // Filter candidate donations to only active non-draft, non-cancelled submissions (one batched $in query)
    const otherDonationIds = Array.from(
      new Set(
        candidatePhotosDocs
          .map((d) => String(d.donationId))
          .filter((id) => id && id !== String(donation._id))
      )
    );
    const validDonationIdSet = new Set([String(donation._id)]);
    if (otherDonationIds.length > 0) {
      const validDonations = await Donation.find({
        _id: { $in: otherDonationIds },
        status: { $in: ACTIVE_SUBMISSION_STATUSES },
      })
        .select('_id')
        .lean();
      for (const vd of validDonations) {
        validDonationIdSet.add(String(vd._id));
      }
    }

    for (const cur of currentPhotosWithItemMeta) {
      let matchedCrossForThisPhoto = false;
      let matchedSameDiffMedForThisPhoto = false;

      for (const cand of candidatePhotosDocs) {
        if (!validDonationIdSet.has(String(cand.donationId))) continue;
        // Skip comparing an item against itself in the current donation
        if (String(cand._id) === cur.itemId) continue;

        const candNameLower = (cand.nameLower || cand.name || '').toLowerCase().trim();
        const candBatchNorm = normalizeBatchKey(cand.batchNumber);

        for (const candPhoto of cand.photos || []) {
          if (!candPhoto.phash) continue;
          const dist = hammingDistance(cur.phash, candPhoto.phash);
          if (dist <= config.phashMaxDistance) {
            if (String(cand.donorId) !== String(donorId)) {
              matchedCrossForThisPhoto = true;
              crossDonationSet.add(String(cand.donationId));
              crossDonorSet.add(String(cand.donorId));
              if (crossAccountMinDistance === null || dist < crossAccountMinDistance) {
                crossAccountMinDistance = dist;
              }
            } else if (candNameLower !== cur.nameLower || candBatchNorm !== cur.batchNorm) {
              // Same donor reused photo across DIFFERENT medicine name or batch
              matchedSameDiffMedForThisPhoto = true;
              if (sameDonorMinDistance === null || dist < sameDonorMinDistance) {
                sameDonorMinDistance = dist;
              }
            }
          }
        }
      }
      if (matchedCrossForThisPhoto) crossAccountPhotoMatches += 1;
      if (matchedSameDiffMedForThisPhoto) sameDonorDifferentMedicineMatches += 1;
    }
  }

  // 7. Shared batch pattern (same name + batch + expiry month across >= 3 different donors in 14d)
  let sharedBatchTotalDonors = 0;
  let sharedBatchMatchedItems = 0;
  const batchOrFilters = [];
  for (const item of currentItems) {
    if (item.nameLower && item.batchNumber && item.expiryDate) {
      const d = new Date(item.expiryDate);
      if (!Number.isNaN(d.getTime())) {
        const startOfMonth = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));
        const startOfNextMonth = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1));
        batchOrFilters.push({
          nameLower: item.nameLower,
          batchNumber: item.batchNumber,
          expiryDate: { $gte: startOfMonth, $lt: startOfNextMonth },
        });
      }
    }
  }

  if (batchOrFilters.length > 0) {
    const batchMatches = await Medicine.find({
      $or: batchOrFilters,
      donorId: { $ne: donorId },
      createdAt: { $gte: sharedBatchStart },
    })
      .select('donorId donationId nameLower batchNumber expiryDate')
      .limit(200)
      .lean();

    if (batchMatches.length > 0) {
      const batchDonationIds = Array.from(new Set(batchMatches.map((m) => m.donationId)));
      const validBatchDonations = await Donation.find({
        _id: { $in: batchDonationIds },
        status: { $in: ACTIVE_SUBMISSION_STATUSES },
      })
        .select('_id')
        .lean();
      const validBatchSet = new Set(validBatchDonations.map((d) => String(d._id)));

      const byTuple = new Map();
      for (const m of batchMatches) {
        if (!validBatchSet.has(String(m.donationId))) continue;
        const key = `${m.nameLower}|${m.batchNumber}|${getExpiryMonthKey(m.expiryDate)}`;
        if (!byTuple.has(key)) {
          byTuple.set(key, { donors: new Set([String(donorId)]), count: 0 });
        }
        const entry = byTuple.get(key);
        entry.donors.add(String(m.donorId));
        entry.count += 1;
      }

      for (const entry of byTuple.values()) {
        if (entry.donors.size > sharedBatchTotalDonors) {
          sharedBatchTotalDonors = entry.donors.size;
        }
        sharedBatchMatchedItems += entry.count;
      }
    }
  }

  // 8. Pharmacist counterfeit / rejection history
  let suspectedCounterfeitCount = 0;
  const pharmacistRejectionsLookback = pharmacistRejectedItemIds.length;
  if (pharmacistRejectedItemIds.length > 0) {
    const verifications = await Verification.find({
      medicineId: { $in: pharmacistRejectedItemIds },
      decision: VERIFICATION_DECISION.REJECTED,
    })
      .select('reasonCode')
      .lean();

    for (const v of verifications) {
      if (v.reasonCode === REJECTION_REASON_CODES.SUSPECTED_COUNTERFEIT_OR_TAMPERED) {
        suspectedCounterfeitCount += 1;
      }
    }
  }

  return {
    now,
    submissions24h,
    submissions7d,
    pastSubmittedDonationsCount,
    totalLookbackItems,
    autoRejectedLookbackItems,
    controlledAttemptCount,
    injectionAttemptCount,
    coldChainAttemptCount,
    accountAgeHours,
    currentDonationItemCount: currentItems.length,
    currentDonationTotalQuantity,
    currentDonationMaxItemQty,
    items7dCount,
    crossAccountPhotoMatches,
    crossAccountDistinctDonations: crossDonationSet.size,
    crossAccountDistinctDonors: crossDonorSet.size,
    crossAccountMinDistance,
    sameDonorDifferentMedicineMatches,
    sameDonorMinDistance,
    sharedBatchTotalDonors,
    sharedBatchMatchedItems,
    suspectedCounterfeitCount,
    pharmacistRejectionsLookback,
  };
};

// ---------------------------------------------------------------------------
// FAIL-SAFE ORCHESTRATOR (never blocks submission or changes donation status)
// ---------------------------------------------------------------------------

/**
 * Assess risk for a donation and persist to Donation.riskAssessment.
 * Fail-safe: catches any error, logs donationCode (never phash/PII), stores null on error.
 */
export const assessAndSaveDonationRisk = async ({
  donationId,
  trigger = 'submit',
  actorId = null,
} = {}) => {
  if (!env.RISK_ENABLED) {
    return null;
  }

  let donationCodeForLog = String(donationId);
  try {
    const existing = await Donation.findById(donationId).select('donationCode donorId riskAssessment').lean();
    if (!existing) return null;
    donationCodeForLog = existing.donationCode;

    const context = await buildRiskContext(donationId);
    if (!context) return null;

    const assessment = evaluateRiskSignals(context);

    await Donation.updateOne(
      { _id: donationId },
      {
        $set: {
          riskAssessment: assessment,
        },
      }
    );

    const signalCodes = assessment.signals.map((s) => s.code);

    if (trigger === 'recompute') {
      await AuditLog.create({
        userId: actorId || null,
        actorType: actorId ? 'user' : 'system',
        action: AUDIT_ACTIONS.RISK_RECOMPUTED,
        meta: {
          donationId,
          donationCode: existing.donationCode,
          level: assessment.level,
          score: assessment.score,
          signalCodes,
        },
      });
    } else if (assessment.level !== RISK_LEVELS.LOW) {
      await AuditLog.create({
        userId: actorId || null,
        actorType: actorId ? 'user' : 'system',
        action: AUDIT_ACTIONS.RISK_FLAGGED,
        meta: {
          donationId,
          donationCode: existing.donationCode,
          level: assessment.level,
          score: assessment.score,
          signalCodes,
        },
      });
    }

    // Notify admins ONCE per high-risk submission (grouped per donation; skip if already notified)
    if (assessment.level === RISK_LEVELS.HIGH) {
      const targetLink = `/admin/risk/${donationId}`;
      const existingNotif = await Notification.findOne({
        type: NOTIFICATION_TYPES.RISK_HIGH,
        link: targetLink,
      })
        .select('_id')
        .lean();

      if (!existingNotif) {
        const admins = await User.find({ role: ROLES.ADMIN, accountStatus: 'active' })
          .select('_id')
          .lean();

        if (admins.length > 0) {
          const topSignalsText =
            signalCodes.length > 0 ? signalCodes.slice(0, 2).join(', ') : 'Multiple risk signals';
          await notifyMany(
            admins.map((admin) => admin._id),
            {
              type: NOTIFICATION_TYPES.RISK_HIGH,
              i18nKey: 'notifications.riskHigh',
              params: { donationCode: existing.donationCode, score: assessment.score },
              title: 'High-risk donation flagged for review',
              message: `Donation ${existing.donationCode} received automated risk score ${assessment.score}/100 (${topSignalsText}). Review when convenient; no automatic action was taken.`,
              link: targetLink,
            }
          );
        }
      }
    }

    return assessment;
  } catch (err) {
    logger.error(
      { err: err?.message || 'Risk assessment failed', donationCode: donationCodeForLog },
      'Risk scoring error (fail-safe skipped)'
    );
    await Donation.updateOne({ _id: donationId }, { $set: { riskAssessment: null } }).catch(() => {});
    return null;
  }
};

// ---------------------------------------------------------------------------
// ADMIN QUERIES & HUMAN REVIEW WORKFLOW
// ---------------------------------------------------------------------------

export const getDonorRiskAggregate = async (donorId, lookbackDays = env.RISK_LOOKBACK_DAYS) => {
  const sinceWindow = new Date(Date.now() - lookbackDays * MS_PER_DAY);
  const donations = await Donation.find({
    donorId,
    status: { $ne: DONATION_STATUS.DRAFT },
    submittedAt: { $gte: sinceWindow },
  })
    .select('donationCode status submittedAt riskAssessment riskReview')
    .sort({ submittedAt: -1 })
    .lean();

  let totalSubmitted = 0;
  let flaggedInWindow = 0;
  let highCount = 0;
  let mediumCount = 0;
  let maxScore = 0;

  for (const d of donations) {
    totalSubmitted += 1;
    const ra = d.riskAssessment;
    if (ra) {
      if (ra.score > maxScore) maxScore = ra.score;
      if (ra.level === RISK_LEVELS.HIGH) highCount += 1;
      if (ra.level === RISK_LEVELS.MEDIUM) mediumCount += 1;
      if (ra.level === RISK_LEVELS.MEDIUM || ra.level === RISK_LEVELS.HIGH) {
        flaggedInWindow += 1;
      }
    }
  }

  const medicines = await Medicine.find({
    donorId,
    createdAt: { $gte: sinceWindow },
  })
    .select('_id status rejectionSource screeningReasons')
    .lean();

  let totalItems = 0;
  let autoRejectedItems = 0;
  let pharmacistRejectedItems = 0;
  let restrictedAttempts = 0;
  const pharmRejectedIds = [];

  for (const m of medicines) {
    totalItems += 1;
    if (m.status === MEDICINE_STATUS.REJECTED) {
      if (m.rejectionSource === REJECTION_SOURCES.AUTO_SCREENING) autoRejectedItems += 1;
      if (m.rejectionSource === REJECTION_SOURCES.PHARMACIST) {
        pharmacistRejectedItems += 1;
        pharmRejectedIds.push(m._id);
      }
    }
    const reasons = Array.isArray(m.screeningReasons) ? m.screeningReasons : [];
    if (
      reasons.some((r) =>
        [
          SCREENING_CODES.CONTROLLED_SUBSTANCE,
          SCREENING_CODES.INJECTION_NOT_ACCEPTED,
          SCREENING_CODES.COLD_CHAIN_NOT_ACCEPTED,
        ].includes(r)
      )
    ) {
      restrictedAttempts += 1;
    }
  }

  let counterfeitRejections = 0;
  if (pharmRejectedIds.length > 0) {
    counterfeitRejections = await Verification.countDocuments({
      medicineId: { $in: pharmRejectedIds },
      decision: VERIFICATION_DECISION.REJECTED,
      reasonCode: REJECTION_REASON_CODES.SUSPECTED_COUNTERFEIT_OR_TAMPERED,
    });
  }

  const maxRiskLevel =
    highCount > 0
      ? RISK_LEVELS.HIGH
      : mediumCount > 0
      ? RISK_LEVELS.MEDIUM
      : RISK_LEVELS.LOW;

  return {
    lookbackDays,
    totalSubmittedDonations: totalSubmitted,
    flaggedLast30d: flaggedInWindow,
    highRiskDonations: highCount,
    mediumRiskDonations: mediumCount,
    highestScore: maxScore,
    maxRiskLevel,
    totalItems,
    autoRejectedItems,
    rejectionRatio: totalItems > 0 ? Number((autoRejectedItems / totalItems).toFixed(2)) : 0,
    restrictedAttempts,
    pharmacistRejectedItems,
    counterfeitRejections,
    recentDonations: donations.slice(0, 10).map((d) => ({
      _id: d._id,
      donationCode: d.donationCode,
      status: d.status,
      submittedAt: d.submittedAt,
      riskLevel: d.riskAssessment?.level || RISK_LEVELS.LOW,
      riskScore: d.riskAssessment?.score ?? 0,
      reviewDecision: d.riskReview?.decision || null,
    })),
  };
};

export const getAdminRiskSummary = async () => {
  const since30d = new Date(Date.now() - 30 * MS_PER_DAY);

  const [
    flaggedLast30d,
    highRiskCount,
    mediumRiskCount,
    awaitingReviewCount,
    clearedCount,
    confirmedCount,
    escalatedCount,
    topSignalAgg,
  ] = await Promise.all([
    Donation.countDocuments({
      'riskAssessment.level': { $in: [RISK_LEVELS.MEDIUM, RISK_LEVELS.HIGH] },
      submittedAt: { $gte: since30d },
    }),
    Donation.countDocuments({ 'riskAssessment.level': RISK_LEVELS.HIGH }),
    Donation.countDocuments({ 'riskAssessment.level': RISK_LEVELS.MEDIUM }),
    Donation.countDocuments({
      'riskAssessment.level': { $in: [RISK_LEVELS.MEDIUM, RISK_LEVELS.HIGH] },
      'riskReview.decision': { $in: [null, undefined] },
    }),
    Donation.countDocuments({ 'riskReview.decision': RISK_REVIEW_DECISIONS.CLEARED }),
    Donation.countDocuments({ 'riskReview.decision': RISK_REVIEW_DECISIONS.CONCERN_CONFIRMED }),
    Donation.countDocuments({ 'riskReview.decision': RISK_REVIEW_DECISIONS.ESCALATED }),
    Donation.aggregate([
      {
        $match: {
          'riskAssessment.level': { $in: [RISK_LEVELS.MEDIUM, RISK_LEVELS.HIGH] },
          submittedAt: { $gte: since30d },
        },
      },
      { $unwind: '$riskAssessment.signals' },
      {
        $group: {
          _id: '$riskAssessment.signals.code',
          count: { $sum: 1 },
          avgPoints: { $avg: '$riskAssessment.signals.points' },
        },
      },
      { $sort: { count: -1 } },
      { $limit: 9 },
    ]),
  ]);

  return {
    flaggedLast30d,
    highRiskCount,
    mediumRiskCount,
    awaitingReviewCount,
    clearedCount,
    confirmedCount,
    escalatedCount,
    topSignals: topSignalAgg.map((row) => ({
      code: row._id,
      count: row.count,
      avgPoints: Math.round(row.avgPoints || 0),
    })),
  };
};

export const getAdminRiskDonations = async (query = {}) => {
  const {
    level = 'flagged',
    review,
    reviewState,
    signal = 'all',
    search = '',
    from = '',
    to = '',
    page = 1,
    limit = 20,
  } = query;

  const effectiveReviewFilter = review || reviewState || 'all';

  const filter = {
    status: { $ne: DONATION_STATUS.DRAFT },
  };

  if (level === 'flagged') {
    filter['riskAssessment.level'] = { $in: [RISK_LEVELS.MEDIUM, RISK_LEVELS.HIGH] };
  } else if (level !== 'all') {
    filter['riskAssessment.level'] = level;
  }

  if (effectiveReviewFilter === 'pending' || effectiveReviewFilter === 'unreviewed') {
    filter['riskReview.decision'] = { $in: [null, undefined] };
  } else if (effectiveReviewFilter === 'reviewed') {
    filter['riskReview.decision'] = { $in: Object.values(RISK_REVIEW_DECISIONS) };
  } else if (effectiveReviewFilter !== 'all') {
    filter['riskReview.decision'] = effectiveReviewFilter;
  }

  if (signal && signal !== 'all') {
    filter['riskAssessment.signals.code'] = signal;
  }

  if (from || to) {
    filter.submittedAt = {};
    if (from) filter.submittedAt.$gte = new Date(from);
    if (to) {
      const end = new Date(to);
      end.setUTCHours(23, 59, 59, 999);
      filter.submittedAt.$lte = end;
    }
  }

  if (search && search.trim()) {
    const safe = search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const matchingDonors = await User.find({
      role: ROLES.DONOR,
      $or: [{ firstName: { $regex: safe, $options: 'i' } }, { name: { $regex: safe, $options: 'i' } }],
    })
      .select('_id')
      .limit(50)
      .lean();
    const donorIds = matchingDonors.map((u) => u._id);

    filter.$or = [
      { donationCode: { $regex: safe, $options: 'i' } },
      ...(donorIds.length > 0 ? [{ donorId: { $in: donorIds } }] : []),
    ];
  }

  const pageNum = Math.max(1, Number(page) || 1);
  const limitNum = Math.min(50, Math.max(1, Number(limit) || 20));
  const skip = (pageNum - 1) * limitNum;

  const [items, total] = await Promise.all([
    Donation.find(filter)
      .select('+riskAssessment +riskReview')
      .populate('donorId', 'firstName name accountStatus')
      .populate('riskReview.reviewedBy', 'name role')
      .sort({ 'riskAssessment.score': -1, submittedAt: -1 })
      .skip(skip)
      .limit(limitNum)
      .lean(),
    Donation.countDocuments(filter),
  ]);

  return {
    items: items.map((d) => {
      const rawDonor = d.donorId;
      const firstName =
        rawDonor?.firstName || (rawDonor?.name ? rawDonor.name.split(' ')[0] : 'Donor');
      const refCode = rawDonor?._id
        ? `DNR-${String(rawDonor._id).slice(-6).toUpperCase()}`
        : 'DNR-000000';

      return {
        _id: d._id,
        donationCode: d.donationCode,
        status: d.status,
        submittedAt: d.submittedAt,
        itemCount: Array.isArray(d.items) ? d.items.length : 0,
        // List endpoint strictly exposes firstName + id-less reference (no email, phone, address, or userId)
        donor: {
          firstName,
          ref: refCode,
          accountStatus: rawDonor?.accountStatus || 'active',
        },
        riskAssessment: d.riskAssessment || null,
        riskReview: d.riskReview || null,
      };
    }),
    pagination: {
      page: pageNum,
      limit: limitNum,
      total,
      totalPages: Math.max(1, Math.ceil(total / limitNum)),
    },
  };
};

export const getAdminRiskDonationDetail = async (donationId) => {
  const donation = await Donation.findById(donationId)
    .select('+riskAssessment +riskReview +riskReviewHistory')
    .populate('donorId', 'name email accountStatus createdAt')
    .populate('riskReview.reviewedBy', 'name email role')
    .populate('riskReviewHistory.reviewedBy', 'name email role')
    .populate({
      path: 'items',
      select:
        'medicineId name genericName strength form batchNumber expiryDate quantity unit packagingCondition status rejectionSource rejectionReason screeningReasons photos',
    })
    .lean();

  if (!donation) {
    return null;
  }

  const donorAggregate = donation.donorId
    ? await getDonorRiskAggregate(donation.donorId._id)
    : null;

  return {
    _id: donation._id,
    donationCode: donation.donationCode,
    status: donation.status,
    submittedAt: donation.submittedAt,
    donor: donation.donorId,
    donorAggregate,
    items: donation.items || [],
    riskAssessment: donation.riskAssessment || null,
    riskReview: donation.riskReview || null,
    riskReviewHistory: donation.riskReviewHistory || [],
  };
};

/**
 * Finds visually similar photos via indexed phashChunks prefilter + exact Hamming distance.
 * Read-only, admin-only, capped at 6 matches, and redacts other donors to an internal ref code.
 */
export const getAdminRiskSimilarPhotos = async (donationId, { limit = 6 } = {}) => {
  const maxCap = Math.min(6, Math.max(1, Number(limit) || 6));
  const config = getRiskConfig();
  const photoLookbackStart = new Date(Date.now() - config.photoLookbackDays * MS_PER_DAY);

  const donation = await Donation.findById(donationId)
    .select('_id donationCode donorId status submittedAt riskAssessment')
    .lean();
  if (!donation) {
    return null;
  }

  const currentItems = await Medicine.find({ donationId: donation._id })
    .select('+photos.phash +photos.phashChunks')
    .lean();

  const sourcePhotos = [];
  const chunkSet = new Set();
  for (const item of currentItems) {
    for (const p of item.photos || []) {
      if (p.phash && Array.isArray(p.phashChunks) && p.phashChunks.length === 4) {
        sourcePhotos.push({
          itemId: String(item._id),
          medicineCode: item.medicineId || null,
          medicineName: item.name,
          batchNumber: item.batchNumber || null,
          photoId: String(p._id),
          originalName: p.originalName || null,
          qualityFlags: Array.isArray(p.qualityFlags) ? p.qualityFlags : [],
          uploadedAt: p.uploadedAt || null,
          phash: p.phash,
        });
        p.phashChunks.forEach((c) => chunkSet.add(c));
      }
    }
  }

  const hasDuplicatePhotoSignal = Boolean(
    (donation.riskAssessment?.signals || []).some(
      (s) =>
        s.code === RISK_SIGNAL_CODES.DUPLICATE_PHOTO_CROSS_ACCOUNT ||
        s.code === RISK_SIGNAL_CODES.DUPLICATE_PHOTO_SAME_DONOR
    )
  );

  if (sourcePhotos.length === 0 || chunkSet.size === 0) {
    return {
      donationId: String(donation._id),
      donationCode: donation.donationCode,
      phashMaxDistance: config.phashMaxDistance,
      hasDuplicatePhotoSignal,
      totalFound: 0,
      cappedAt: maxCap,
      matches: [],
      note: 'Visual similarity hint based on perceptual dHash Hamming distance. Admin inspection only; never alters statuses or blocks submissions automatically.',
    };
  }

  const candidateDocs = await Medicine.find({
    'photos.phashChunks': { $in: Array.from(chunkSet) },
    createdAt: { $gte: photoLookbackStart },
  })
    .select('+photos.phash +photos.phashChunks')
    .limit(250)
    .lean();

  const candidateDonationIds = Array.from(
    new Set(candidateDocs.map((d) => String(d.donationId)).filter(Boolean))
  );

  const validDonations =
    candidateDonationIds.length > 0
      ? await Donation.find({
          _id: { $in: candidateDonationIds },
          status: { $in: ACTIVE_SUBMISSION_STATUSES },
        })
          .select('_id donationCode status submittedAt donorId')
          .lean()
      : [];

  const donationById = new Map(validDonations.map((d) => [String(d._id), d]));
  const rawMatches = [];

  for (const src of sourcePhotos) {
    for (const cand of candidateDocs) {
      if (String(cand._id) === src.itemId) continue;
      const candDon = donationById.get(String(cand.donationId));
      if (!candDon) continue;

      for (const candPhoto of cand.photos || []) {
        if (!candPhoto.phash) continue;
        const dist = hammingDistance(src.phash, candPhoto.phash);
        if (dist > config.phashMaxDistance) continue;

        const isCrossAccount = String(cand.donorId) !== String(donation.donorId);
        const donorRef = cand.donorId
          ? `DNR-${String(cand.donorId).slice(-6).toUpperCase()}`
          : 'DNR-000000';

        rawMatches.push({
          matchKey: `${src.itemId}:${src.photoId}:${cand._id}:${candPhoto._id}`,
          matchScope: isCrossAccount ? 'cross_account' : 'same_donor',
          hammingDistance: dist,
          similarityPct: Math.max(0, Math.round(((64 - dist) / 64) * 100)),
          sourcePhoto: {
            donationId: String(donation._id),
            donationCode: donation.donationCode,
            itemId: src.itemId,
            medicineId: src.medicineCode,
            medicineName: src.medicineName,
            batchNumber: src.batchNumber,
            photoId: src.photoId,
            originalName: src.originalName,
            qualityFlags: src.qualityFlags,
            uploadedAt: src.uploadedAt,
            blobPath: `/admin/risk/donations/${donation._id}/items/${src.itemId}/photos/${src.photoId}/file`,
          },
          matchedPhoto: {
            donationId: String(candDon._id),
            donationCode: candDon.donationCode,
            donationStatus: candDon.status,
            submittedAt: candDon.submittedAt || cand.createdAt || null,
            donorRef,
            itemId: String(cand._id),
            medicineId: cand.medicineId || null,
            medicineName: cand.name,
            batchNumber: cand.batchNumber || null,
            photoId: String(candPhoto._id),
            originalName: candPhoto.originalName || null,
            qualityFlags: Array.isArray(candPhoto.qualityFlags) ? candPhoto.qualityFlags : [],
            uploadedAt: candPhoto.uploadedAt || null,
            blobPath: `/admin/risk/donations/${candDon._id}/items/${cand._id}/photos/${candPhoto._id}/file`,
            adminRiskRoute: `/admin/risk/${candDon._id}`,
          },
        });
      }
    }
  }

  rawMatches.sort((a, b) => {
    if (a.hammingDistance !== b.hammingDistance) {
      return a.hammingDistance - b.hammingDistance;
    }
    if (a.matchScope !== b.matchScope) {
      return a.matchScope === 'cross_account' ? -1 : 1;
    }
    return 0;
  });

  return {
    donationId: String(donation._id),
    donationCode: donation.donationCode,
    phashMaxDistance: config.phashMaxDistance,
    hasDuplicatePhotoSignal,
    totalFound: rawMatches.length,
    cappedAt: maxCap,
    matches: rawMatches.slice(0, maxCap),
    note: 'Visual similarity hint based on perceptual dHash Hamming distance. Admin inspection only; never alters statuses or blocks submissions automatically.',
  };
};

export const reviewAdminRiskDonation = async ({
  donationId,
  decision,
  note,
  adminId,
  req = null,
}) => {
  const donation = await Donation.findById(donationId).select(
    '+riskAssessment +riskReview +riskReviewHistory'
  );
  if (!donation) {
    return null;
  }

  const reviewedAt = new Date();
  const reviewEntry = {
    decision,
    note: String(note || '').trim(),
    reviewedBy: adminId,
    reviewedAt,
  };

  donation.riskReview = reviewEntry;
  if (!Array.isArray(donation.riskReviewHistory)) {
    donation.riskReviewHistory = [];
  }
  donation.riskReviewHistory.push(reviewEntry);
  await donation.save();

  await AuditLog.create({
    userId: adminId,
    actorType: 'user',
    action: AUDIT_ACTIONS.RISK_REVIEWED,
    ip: req?.ip || null,
    userAgent: req?.headers?.['user-agent'] || null,
    meta: {
      donationId: donation._id,
      donationCode: donation.donationCode,
      decision,
      riskLevel: donation.riskAssessment?.level || null,
    },
  });

  return getAdminRiskDonationDetail(donationId);
};

export default {
  getRiskConfig,
  evaluateHighSubmissionVelocity,
  evaluateRepeatedScreeningRejections,
  evaluateRestrictedItemAttempts,
  evaluateNewAccountLargeDonation,
  evaluateDuplicatePhotoCrossAccount,
  evaluateDuplicatePhotoSameDonor,
  evaluateSharedBatchPattern,
  evaluatePharmacistCounterfeitHistory,
  evaluateUnusualQuantity,
  evaluateRiskSignals,
  buildRiskContext,
  assessAndSaveDonationRisk,
  getDonorRiskAggregate,
  getAdminRiskSummary,
  getAdminRiskDonations,
  getAdminRiskDonationDetail,
  getAdminRiskSimilarPhotos,
  reviewAdminRiskDonation,
};

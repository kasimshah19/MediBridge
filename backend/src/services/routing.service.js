import mongoose from 'mongoose';
import Donation from '../models/Donation.js';
import Medicine from '../models/Medicine.js';
import Organization from '../models/Organization.js';
import Request from '../models/Request.js';
import Claim from '../models/Claim.js';
import User from '../models/User.js';
import env from '../config/env.js';
import {
  DONATION_STATUS,
  MEDICINE_STATUS,
  ORG_STATUS,
  REQUEST_STATUS,
  CLAIM_STATUS,
  ROLES,
  NOTIFICATION_TYPES,
} from '../config/constants.js';
import { decorateMedicine, getDaysLeft, isExpired } from './expiry.service.js';
import {
  scoreMatch,
  scoreOrgResponsiveness,
  getActiveMatchWeights,
} from '../utils/geo.js';
import { getOrgStatsMap } from './orgStats.service.js';
import { getMergedAliasMap } from './nameAlias.service.js';
import { formatPublicOrgRatingSummary } from './rating.service.js';
import { notify } from './notification.service.js';

/**
 * Computes deterministic expiry urgency boost (0..18 capped cleanly within 0..100 scoreMatch total).
 * Prioritizes shortest shelf-life first while rewarding quick-responding verified partners
 * when an adequate history sample (>= minSample) exists.
 */
export function computeUrgencyBoost({
  minDaysLeft,
  orgStats = null,
  minSample = env.MATCH_RESPONSIVENESS_MIN_SAMPLE || 5,
} = {}) {
  const days = Number(minDaysLeft);
  if (!Number.isFinite(days) || days < 0) return 0;

  let urgencyBoost = 5;
  if (days <= 7) urgencyBoost = 15;
  else if (days <= 15) urgencyBoost = 12;
  else if (days <= 30) urgencyBoost = 8;

  const decidedCount =
    Number(orgStats?.claimsAccepted || 0) +
    Number(orgStats?.claimsDeclined || 0) +
    Number(orgStats?.claimsExpiredNoResponse || 0);

  if (
    orgStats &&
    decidedCount >= minSample &&
    typeof orgStats.medianResponseHours === 'number' &&
    Number.isFinite(orgStats.medianResponseHours)
  ) {
    if (orgStats.medianResponseHours <= 24) urgencyBoost += 3;
    else if (orgStats.medianResponseHours <= 48) urgencyBoost += 1;
  }

  return urgencyBoost;
}

/**
 * Evaluates estimated time feasibility ONLY when decidedCount >= minSample (default 5).
 * Compares (medianResponseHours + pickupMarginHours) against remaining hours until expiry.
 * Never exposes raw acceptance percentages, claim counts, or negative labels.
 */
export function evaluateFeasibility({
  minDaysLeft,
  minExpiryMs = null,
  now = new Date(),
  orgStats = null,
  minSample = env.MATCH_RESPONSIVENESS_MIN_SAMPLE || 5,
  pickupMarginHours = env.ROUTING_PICKUP_MARGIN_HOURS ?? 24,
} = {}) {
  const decidedCount =
    Number(orgStats?.claimsAccepted || 0) +
    Number(orgStats?.claimsDeclined || 0) +
    Number(orgStats?.claimsExpiredNoResponse || 0);

  if (
    !orgStats ||
    decidedCount < minSample ||
    typeof orgStats.medianResponseHours !== 'number' ||
    !Number.isFinite(orgStats.medianResponseHours)
  ) {
    return {
      hasEnoughSample: false,
      typicalResponseHours: null,
      pickupMarginHours,
      estimatedHoursNeeded: null,
      mayNotReachInTime: false,
    };
  }

  const typicalResponseHours = Math.max(1, Math.round(orgStats.medianResponseHours));
  const estimatedHoursNeeded = Math.round(
    orgStats.medianResponseHours + Math.max(0, pickupMarginHours)
  );
  const availableHours =
    typeof minExpiryMs === 'number' && Number.isFinite(minExpiryMs)
      ? Math.max(0, Math.round((minExpiryMs - now.getTime()) / 3600000))
      : Math.max(0, Number(minDaysLeft || 0) * 24);

  const mayNotReachInTime = estimatedHoursNeeded > availableHours;

  return {
    hasEnoughSample: true,
    typicalResponseHours,
    pickupMarginHours,
    estimatedHoursNeeded,
    mayNotReachInTime,
  };
}

/**
 * Suggests up to 3 best-matching verified organizations within max radius for
 * APPROVED, unreserved, non-expired donation items expiring within `urgentDays` (default 45).
 * Purely assistive: never notifies or sends claims automatically, and strips all donor PII.
 */
export async function suggestRecipients(
  target,
  {
    now = new Date(),
    urgentDays = env.ROUTING_URGENT_DAYS || 45,
    radiusKm = null,
    maxResults = 3,
    minSample = env.MATCH_RESPONSIVENESS_MIN_SAMPLE || 5,
    pickupMarginHours = env.ROUTING_PICKUP_MARGIN_HOURS ?? 24,
  } = {}
) {
  let donation = null;
  let preloadedItems = null;

  if (typeof target === 'string' || target instanceof mongoose.Types.ObjectId) {
    donation = await Donation.findById(target)
      .select('_id donationCode donorId status location pickupAddress.city')
      .lean();
  } else if (target && typeof target === 'object') {
    if (target.donation) {
      donation = target.donation;
      preloadedItems = Array.isArray(target.items) ? target.items : null;
    } else {
      donation = target;
      preloadedItems =
        Array.isArray(target.items) &&
        target.items.length > 0 &&
        target.items.every((it) => it && typeof it === 'object' && it.expiryDate)
          ? target.items
          : null;
    }
    if (donation?._id && (!donation.location?.coordinates || !donation.status || !donation.donationCode)) {
      const dbDonation = await Donation.findById(donation._id)
        .select('_id donationCode donorId status location pickupAddress.city')
        .lean();
      if (dbDonation) {
        donation = { ...dbDonation, ...donation, location: donation.location || dbDonation.location };
      }
    }
  }

  const resolvedRadiusKm = radiusKm
    ? Math.min(env.MAX_RADIUS_KM || 500, Math.max(1, Number(radiusKm)))
    : env.MAX_RADIUS_KM || 500;

  if (!donation || donation.status !== DONATION_STATUS.APPROVED) {
    return {
      donationId: donation?._id ? String(donation._id) : null,
      donationCode: donation?.donationCode || null,
      urgentWindowDays: urgentDays,
      maxRadiusKm: resolvedRadiusKm,
      minDaysLeft: null,
      eligibleItems: [],
      suggestions: [],
      disclaimer: 'AI assists, human decides.',
    };
  }

  const rawItems =
    preloadedItems ||
    (await Medicine.find({ donationId: donation._id })
      .select(
        '_id medicineId name genericName nameNormalized medicineKey genericKey batchNumber expiryDate quantity unit medicineType status reservation priority'
      )
      .lean());

  const urgentItems = [];
  for (const raw of rawItems) {
    if (!raw || raw.status !== MEDICINE_STATUS.APPROVED) continue;
    if (raw.reservation && raw.reservation.claimId) continue;
    if (isExpired(raw.expiryDate, now)) continue;
    const dec = decorateMedicine(raw, now);
    if (dec.daysLeft < 0 || dec.daysLeft > urgentDays) continue;
    urgentItems.push(dec);
  }

  urgentItems.sort((a, b) => a.daysLeft - b.daysLeft);

  if (urgentItems.length === 0 || !donation.location?.coordinates?.length) {
    return {
      donationId: String(donation._id),
      donationCode: donation.donationCode,
      urgentWindowDays: urgentDays,
      maxRadiusKm: resolvedRadiusKm,
      minDaysLeft: null,
      eligibleItems: [],
      suggestions: [],
      disclaimer: 'AI assists, human decides.',
    };
  }

  const minDaysLeft = urgentItems[0].daysLeft;
  const minExpiryMs = Math.min(
    ...urgentItems.map((it) => new Date(it.expiryDate).getTime()).filter(Number.isFinite)
  );

  const nearbyOrgs = await Organization.aggregate([
    {
      $geoNear: {
        near: donation.location,
        distanceField: 'distanceMeters',
        maxDistance: resolvedRadiusKm * 1000,
        spherical: true,
        key: 'location',
        query: { verificationStatus: ORG_STATUS.VERIFIED },
      },
    },
    {
      $project: {
        _id: 1,
        name: 1,
        type: 1,
        city: 1,
        state: 1,
        servicesOffered: 1,
        description: 1,
        ratingSummary: 1,
        distanceKm: {
          $round: [{ $divide: ['$distanceMeters', 1000] }, 1],
        },
        location: {
          lat: { $arrayElemAt: ['$location.coordinates', 1] },
          lng: { $arrayElemAt: ['$location.coordinates', 0] },
        },
      },
    },
  ]);

  if (nearbyOrgs.length === 0) {
    return {
      donationId: String(donation._id),
      donationCode: donation.donationCode,
      urgentWindowDays: urgentDays,
      maxRadiusKm: resolvedRadiusKm,
      minDaysLeft,
      eligibleItems: urgentItems.map((it) => ({
        _id: String(it._id),
        medicineCode: it.medicineId || null,
        name: it.name,
        quantity: it.quantity,
        unit: it.unit,
        daysLeft: it.daysLeft,
      })),
      suggestions: [],
      disclaimer: 'AI assists, human decides.',
    };
  }

  const orgIds = nearbyOrgs.map((o) => o._id);
  const matchRankingEnabled = Boolean(env.FEATURE_MATCH_RANKING);
  const [openReqs, activeClaims, orgStatsMap, aliasMap] = await Promise.all([
    Request.find({
      organizationId: { $in: orgIds },
      status: REQUEST_STATUS.OPEN,
      $or: [{ neededBy: null }, { neededBy: { $gte: now } }],
    }).lean(),
    Claim.find({
      donationId: donation._id,
      organizationId: { $in: orgIds },
      status: { $in: [CLAIM_STATUS.PENDING, CLAIM_STATUS.ACCEPTED] },
    })
      .select('organizationId')
      .lean(),
    getOrgStatsMap(orgIds, { now }).catch(() => new Map()),
    env.FEATURE_NAME_NORMALIZATION ? getMergedAliasMap() : Promise.resolve(null),
  ]);

  const activeClaimSet = new Set(activeClaims.map((c) => String(c.organizationId)));
  const reqMap = new Map();
  for (const r of openReqs) {
    const k = String(r.organizationId);
    if (!reqMap.has(k)) reqMap.set(k, []);
    reqMap.get(k).push(r);
  }

  const weights = getActiveMatchWeights({ useBehavioural: matchRankingEnabled });
  const scoredCandidates = [];

  for (const org of nearbyOrgs) {
    const orgIdStr = String(org._id);
    const orgReqs = reqMap.get(orgIdStr) || [];
    const orgStats = orgStatsMap.get(orgIdStr);
    const baseResp = scoreOrgResponsiveness(orgStats, {
      maxWeight: matchRankingEnabled ? weights.responsiveness : 10,
      minSample,
    });
    const boost = computeUrgencyBoost({
      minDaysLeft,
      orgStats,
      minSample,
    });
    const feasibility = evaluateFeasibility({
      minDaysLeft,
      minExpiryMs,
      now,
      orgStats,
      minSample,
      pickupMarginHours,
    });

    let bestScore = -1;
    let bestBaseScore = 0;
    let bestReasons = [];
    const matchedItemIds = new Set();

    const candidateReqs = orgReqs.length > 0 ? orgReqs : [null];

    for (const item of urgentItems) {
      for (const req of candidateReqs) {
        const s = scoreMatch(item, req, {
          distanceKm: org.distanceKm,
          maxRadiusKm: resolvedRadiusKm,
          now,
          aliasMap,
          orgStats: matchRankingEnabled ? orgStats : undefined,
          useBehavioural: matchRankingEnabled,
        });
        const total = Math.min(100, Math.max(0, Math.round(s.score + boost)));
        if (s.score > 0 && req) {
          matchedItemIds.add(String(item._id));
        }
        if (total > bestScore) {
          bestScore = total;
          bestBaseScore = s.score;
          bestReasons = [...s.reasons];
        }
      }
    }

    const urgencyReason =
      minDaysLeft === 0
        ? 'Expires today — immediate routing prioritized'
        : `Urgent expiry window (${minDaysLeft} day${minDaysLeft === 1 ? '' : 's'} left)`;
    if (!bestReasons.includes(urgencyReason)) {
      bestReasons.unshift(urgencyReason);
    }
    if (feasibility.hasEnoughSample) {
      bestReasons.push(`Typical response about ${feasibility.typicalResponseHours} hours`);
      if (feasibility.mayNotReachInTime) {
        bestReasons.push('May not respond and complete pickup before expiry');
      }
    }

    scoredCandidates.push({
      organization: {
        _id: org._id,
        name: org.name,
        type: org.type,
        city: org.city,
        state: org.state,
        servicesOffered: org.servicesOffered || [],
        description: org.description || '',
        ratingSummary: formatPublicOrgRatingSummary(org.ratingSummary),
        location: org.location,
        distanceKm: org.distanceKm,
        ...(matchRankingEnabled ? { responsivenessChip: baseResp.chipKey } : {}),
      },
      routingScore: Math.max(0, bestScore),
      baseMatchScore: bestBaseScore,
      urgencyBoost: boost,
      hasActiveClaim: activeClaimSet.has(orgIdStr),
      matchedMedicineIds:
        matchedItemIds.size > 0
          ? Array.from(matchedItemIds)
          : urgentItems.map((it) => String(it._id)),
      reasons: bestReasons.slice(0, 4),
      feasibility,
    });
  }

  scoredCandidates.sort((a, b) => {
    if (b.routingScore !== a.routingScore) return b.routingScore - a.routingScore;
    const distDiff = (a.organization.distanceKm ?? 0) - (b.organization.distanceKm ?? 0);
    if (distDiff !== 0) return distDiff;
    const nameCmp = String(a.organization.name || '').localeCompare(
      String(b.organization.name || ''),
      'en',
      { sensitivity: 'base' }
    );
    if (nameCmp !== 0) return nameCmp;
    return String(a.organization._id).localeCompare(String(b.organization._id));
  });

  const topN = scoredCandidates.slice(0, Math.max(1, Number(maxResults) || 3));

  return {
    donationId: String(donation._id),
    donationCode: donation.donationCode,
    urgentWindowDays: urgentDays,
    maxRadiusKm: resolvedRadiusKm,
    minDaysLeft,
    eligibleItems: urgentItems.map((it) => ({
      _id: String(it._id),
      medicineCode: it.medicineId || null,
      name: it.name,
      genericName: it.genericName || '',
      quantity: it.quantity,
      unit: it.unit,
      medicineType: it.medicineType,
      daysLeft: it.daysLeft,
      expiryDate: it.expiryDate,
    })),
    suggestions: topN,
    disclaimer: 'AI assists, human decides.',
  };
}

/**
 * Shared loader for approved, unreserved items inside `urgentDays` on approved donations
 * with ZERO active claims (pending or accepted). Zero donor PII selected.
 */
async function findExpiringUnmatchedItems({
  now = new Date(),
  urgentDays = env.ROUTING_URGENT_DAYS || 45,
} = {}) {
  const upperBound = new Date(now.getTime() + (Math.max(1, urgentDays) + 2) * 86400000);
  const candidates = await Medicine.find({
    status: MEDICINE_STATUS.APPROVED,
    $or: [{ reservation: null }, { 'reservation.claimId': null }],
    expiryDate: { $gt: now, $lte: upperBound },
  })
    .select('_id medicineId donationId name genericName quantity unit medicineType expiryDate routingAlerts')
    .lean();

  const windowItems = [];
  const donationIdSet = new Set();
  for (const med of candidates) {
    if (isExpired(med.expiryDate, now)) continue;
    const daysLeft = getDaysLeft(med.expiryDate, now);
    if (daysLeft < 0 || daysLeft > urgentDays) continue;
    windowItems.push({ ...med, daysLeft });
    donationIdSet.add(String(med.donationId));
  }

  if (windowItems.length === 0) return [];

  const donationIds = Array.from(donationIdSet);
  const [donations, activeClaims] = await Promise.all([
    Donation.find({ _id: { $in: donationIds }, status: DONATION_STATUS.APPROVED })
      .select('_id donationCode pickupAddress.city')
      .lean(),
    Claim.find({
      donationId: { $in: donationIds },
      status: { $in: [CLAIM_STATUS.PENDING, CLAIM_STATUS.ACCEPTED] },
    })
      .select('donationId')
      .lean(),
  ]);

  const approvedDonationMap = new Map(donations.map((d) => [String(d._id), d]));
  const claimedDonationSet = new Set(activeClaims.map((c) => String(c.donationId)));

  const unmatched = [];
  for (const med of windowItems) {
    const dId = String(med.donationId);
    const parent = approvedDonationMap.get(dId);
    if (!parent || claimedDonationSet.has(dId)) continue;
    unmatched.push({
      medicineDocId: med._id,
      medicineId: String(med._id),
      medicineCode: med.medicineId || String(med._id),
      donationId: dId,
      donationCode: parent.donationCode,
      name: med.name,
      genericName: med.genericName || '',
      quantity: med.quantity,
      unit: med.unit,
      medicineType: med.medicineType,
      daysLeft: med.daysLeft,
      expiryDate: med.expiryDate,
      city: parent.pickupAddress?.city || '—',
      routingAlerts: med.routingAlerts || {},
    });
  }

  unmatched.sort((a, b) => a.daysLeft - b.daysLeft || a.medicineCode.localeCompare(b.medicineCode));
  return unmatched;
}

/**
 * Read-only admin worklist of approved, unreserved items expiring <= urgentDays (default 45)
 * that currently have no active claim. Counts & codes only — strictly zero donor PII.
 */
export async function getAdminRoutingWorklist({
  now = new Date(),
  urgentDays = env.ROUTING_URGENT_DAYS || 45,
  page = 1,
  limit = 20,
} = {}) {
  const unmatched = await findExpiringUnmatchedItems({ now, urgentDays });
  const pageNum = Math.max(1, parseInt(page, 10) || 1);
  const limitNum = Math.max(1, Math.min(100, parseInt(limit, 10) || 20));
  const skip = (pageNum - 1) * limitNum;

  const uniqueDonations = new Set(unmatched.map((i) => i.donationId));
  let critical7 = 0;
  let urgent15 = 0;
  let warning45 = 0;
  for (const item of unmatched) {
    if (item.daysLeft <= 7) critical7++;
    else if (item.daysLeft <= 15) urgent15++;
    else warning45++;
  }

  const slice = unmatched.slice(skip, skip + limitNum).map((item) => ({
    medicineId: item.medicineId,
    medicineCode: item.medicineCode,
    donationId: item.donationId,
    donationCode: item.donationCode,
    name: item.name,
    genericName: item.genericName,
    quantity: item.quantity,
    unit: item.unit,
    medicineType: item.medicineType,
    daysLeft: item.daysLeft,
    expiryDate: item.expiryDate,
    city: item.city,
    lastAlertedAt:
      item.routingAlerts?.d7At ||
      item.routingAlerts?.d15At ||
      item.routingAlerts?.d45At ||
      null,
  }));

  return {
    urgentWindowDays: urgentDays,
    totalItems: unmatched.length,
    totalDonations: uniqueDonations.size,
    summaryByBracket: {
      critical7,
      urgent15,
      warning45,
    },
    pagination: {
      page: pageNum,
      limit: limitNum,
      total: unmatched.length,
      totalPages: Math.ceil(unmatched.length / limitNum) || 1,
    },
    items: slice,
    disclaimer: 'AI assists, human decides.',
  };
}

/**
 * Hourly maintenance hook: detects newly crossed threshold (45d / 15d / 7d) for approved,
 * unmatched, near-expiry items, stamps Medicine.routingAlerts once per threshold (idempotent),
 * and sends one grouped summary notification per admin (counts & donation codes only).
 */
export async function processHourlyRoutingAlerts({
  now = new Date(),
  dryRun = false,
  urgentDays = env.ROUTING_URGENT_DAYS || 45,
} = {}) {
  if (!env.FEATURE_ROUTING_SUGGESTIONS) {
    return {
      skipped: true,
      scanned: 0,
      newlyAlerted: 0,
      notificationsCreated: 0,
    };
  }

  const unmatched = await findExpiringUnmatchedItems({ now, urgentDays });
  const bulkOps = [];
  const newlyAlertedDonationCodes = new Set();
  let newlyAlerted = 0;

  for (const item of unmatched) {
    const alerts = item.routingAlerts || {};
    let threshold = null;
    if (item.daysLeft <= 7 && !alerts.d7At) {
      threshold = 'd7';
    } else if (item.daysLeft <= 15 && !alerts.d15At) {
      threshold = 'd15';
    } else if (item.daysLeft <= urgentDays && !alerts.d45At) {
      threshold = 'd45';
    }

    if (!threshold) continue;
    newlyAlerted++;
    newlyAlertedDonationCodes.add(item.donationCode);

    if (!dryRun) {
      const setPayload = {};
      if (threshold === 'd7') {
        setPayload['routingAlerts.d7At'] = now;
        setPayload['routingAlerts.d15At'] = alerts.d15At || now;
        setPayload['routingAlerts.d45At'] = alerts.d45At || now;
      } else if (threshold === 'd15') {
        setPayload['routingAlerts.d15At'] = now;
        setPayload['routingAlerts.d45At'] = alerts.d45At || now;
      } else {
        setPayload['routingAlerts.d45At'] = now;
      }

      bulkOps.push({
        updateOne: {
          filter: { _id: item.medicineDocId },
          update: { $set: setPayload },
        },
      });
    }
  }

  let notificationsCreated = 0;
  if (!dryRun && bulkOps.length > 0) {
    await Medicine.bulkWrite(bulkOps, { ordered: false });

    const admins = await User.find({ role: ROLES.ADMIN, accountStatus: 'active' })
      .select('_id')
      .lean();
    const codeList = Array.from(newlyAlertedDonationCodes);
    const previewCodes = codeList.slice(0, 5).join(', ');

    for (const admin of admins) {
      await notify(admin._id, {
        type: NOTIFICATION_TYPES.EXPIRY_WARNING,
        i18nKey: 'notifications.adminRoutingUrgent',
        params: {
          itemCount: newlyAlerted,
          donationCount: codeList.length,
          codes: previewCodes,
        },
        title: 'Expiring Unmatched Donations Need Routing',
        message: `${newlyAlerted} approved item(s) across ${codeList.length} donation(s) (${previewCodes}) expire within ${urgentDays} days and have no active claim.`,
        link: '/admin/expiry#routing-worklist',
      });
      notificationsCreated++;
    }
  }

  return {
    skipped: false,
    scanned: unmatched.length,
    newlyAlerted,
    donationCount: newlyAlertedDonationCodes.size,
    notificationsCreated,
  };
}

export default {
  computeUrgencyBoost,
  evaluateFeasibility,
  suggestRecipients,
  getAdminRoutingWorklist,
  processHourlyRoutingAlerts,
};

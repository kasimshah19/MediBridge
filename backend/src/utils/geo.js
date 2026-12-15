import { calendarDaysBetweenIST } from './dates.js';
import {
  REQUIREMENT_URGENCY,
  MATCH_WEIGHTS_LEGACY,
  MATCH_WEIGHTS_BEHAVIOURAL_DEFAULT,
} from '../config/constants.js';
import env from '../config/env.js';
import { normalizeName, resolveName } from './medicineNames.js';

/**
 * Calculates great-circle distance between two geographic coordinates using the Haversine formula.
 *
 * @param {{ lat: number, lng: number } | { coordinates: [number, number] } | [number, number]} a - First coordinate
 * @param {{ lat: number, lng: number } | { coordinates: [number, number] } | [number, number]} b - Second coordinate
 * @returns {number} Distance in kilometers rounded to 1 decimal place.
 */
export const haversineKm = (a, b) => {
  if (!a || !b) return 0;

  const pa = Array.isArray(a?.coordinates) ? a.coordinates : a;
  const pb = Array.isArray(b?.coordinates) ? b.coordinates : b;

  const lat1 = pa.lat !== undefined ? pa.lat : pa[1];
  const lon1 = pa.lng !== undefined ? pa.lng : pa[0];
  const lat2 = pb.lat !== undefined ? pb.lat : pb[1];
  const lon2 = pb.lng !== undefined ? pb.lng : pb[0];

  if (typeof lat1 !== 'number' || typeof lon1 !== 'number' || typeof lat2 !== 'number' || typeof lon2 !== 'number') {
    return 0;
  }

  // Same coordinates return 0 directly
  if (lat1 === lat2 && lon1 === lon2) return 0;

  const R = 6371; // Earth's mean radius in km
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const rLat1 = (lat1 * Math.PI) / 180;
  const rLat2 = (lat2 * Math.PI) / 180;

  const sinDLat = Math.sin(dLat / 2);
  const sinDLon = Math.sin(dLon / 2);

  const h = sinDLat * sinDLat + Math.cos(rLat1) * Math.cos(rLat2) * sinDLon * sinDLon;
  const c = 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
  const distance = R * c;

  return Math.round(distance * 10) / 10;
};

/**
 * Rounds geographic coordinates to approximate grid precision (default 2 decimals ~1.1 km).
 * Used to protect donor privacy before a claim is accepted.
 *
 * @param {number} lat - Latitude
 * @param {number} lng - Longitude
 * @param {number} [decimals=2] - Decimal places
 * @returns {{ lat: number, lng: number }}
 */
export const roundCoordinate = (lat, lng, decimals = 2) => {
  const factor = Math.pow(10, decimals);
  return {
    lat: Math.round(lat * factor) / factor,
    lng: Math.round(lng * factor) / factor,
  };
};

/**
 * Validates whether latitude and longitude are within mainland India bounds.
 * Latitude: 6° to 38°, Longitude: 68° to 98°.
 *
 * @param {number} lat
 * @param {number} lng
 * @returns {boolean}
 */
export const isWithinIndia = (lat, lng) => {
  return (
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    lat >= 6 &&
    lat <= 38 &&
    lng >= 68 &&
    lng <= 98
  );
};

/**
 * Normalizes medicine names using the shared medicineNames pure library.
 *
 * @param {string} name
 * @returns {string}
 */
export const normalizeMedicineName = (name = '') => {
  return normalizeName(name, {
    keepWords: [
      'syrup',
      'syp',
      'tab',
      'tabs',
      'cap',
      'caps',
      'susp',
      'inj',
      'drop',
      'drops',
      'oint',
      'ointment',
      'cream',
      'gel',
      'lotion',
      'powder',
      'sachet',
      'sachets',
      'spray',
      'inhaler',
      'ip',
      'bp',
      'usp',
    ],
  });
};

/**
 * Extracts non-empty tokens from a string.
 * @param {string} str
 * @returns {Set<string>}
 */
const getTokens = (str) => {
  const normalized = normalizeMedicineName(str);
  return new Set(normalized.split(' ').filter((t) => t.length > 2));
};

/**
 * Resolves active matching score weights and verifies their total equals 100.
 * When `useBehavioural === false` (FEATURE_MATCH_RANKING=false), returns legacy weights cleanly.
 */
export function getActiveMatchWeights({
  useBehavioural = env.FEATURE_MATCH_RANKING,
  overrides = null,
} = {}) {
  if (!useBehavioural) {
    return { ...MATCH_WEIGHTS_LEGACY };
  }

  const weights = {
    name: Number(overrides?.name ?? env.MATCH_WEIGHT_NAME ?? MATCH_WEIGHTS_BEHAVIOURAL_DEFAULT.name),
    urgency: Number(
      overrides?.urgency ?? env.MATCH_WEIGHT_URGENCY ?? MATCH_WEIGHTS_BEHAVIOURAL_DEFAULT.urgency
    ),
    distance: Number(
      overrides?.distance ?? env.MATCH_WEIGHT_DISTANCE ?? MATCH_WEIGHTS_BEHAVIOURAL_DEFAULT.distance
    ),
    shelfLife: Number(
      overrides?.shelfLife ?? env.MATCH_WEIGHT_SHELF_LIFE ?? MATCH_WEIGHTS_BEHAVIOURAL_DEFAULT.shelfLife
    ),
    responsiveness: Number(
      overrides?.responsiveness ??
        env.MATCH_WEIGHT_RESPONSIVENESS ??
        MATCH_WEIGHTS_BEHAVIOURAL_DEFAULT.responsiveness
    ),
  };

  const sum =
    weights.name +
    weights.urgency +
    weights.distance +
    weights.shelfLife +
    weights.responsiveness;
  if (Math.round(sum) !== 100) {
    throw new Error(`Match ranking weights must sum to 100 (received ${sum}).`);
  }

  return weights;
}

/**
 * Evaluates fair, monotonic organization responsiveness points (default 0..10).
 * Organizations with fewer than `minSample` decided claims receive a neutral midpoint score
 * so new organizations are never penalized. Never outputs raw percentages or negative labels.
 */
export function scoreOrgResponsiveness(
  orgStats,
  {
    maxWeight = 10,
    minSample = env.MATCH_RESPONSIVENESS_MIN_SAMPLE || 5,
  } = {}
) {
  if (maxWeight <= 0) {
    return {
      points: 0,
      chipKey: null,
      reasonText: null,
      decidedCount: 0,
      isNeutral: true,
    };
  }

  const accepted = Number(orgStats?.claimsAccepted || 0);
  const declined = Number(orgStats?.claimsDeclined || 0);
  const expired = Number(orgStats?.claimsExpiredNoResponse || 0);
  const decidedCount = accepted + declined + expired;

  if (!orgStats || decidedCount < minSample) {
    return {
      points: Math.round(maxWeight * 0.5),
      chipKey: 'not_enough_history',
      reasonText: 'Not enough history yet',
      decidedCount,
      isNeutral: true,
    };
  }

  const acceptanceRate = Math.max(0, Math.min(1, accepted / decidedCount));
  const medianHours =
    typeof orgStats.medianResponseHours === 'number' && Number.isFinite(orgStats.medianResponseHours)
      ? Math.max(0, orgStats.medianResponseHours)
      : 72;
  const speedScore = Math.max(0, Math.min(1, 1 - medianHours / 72));
  const combined = 0.6 * acceptanceRate + 0.4 * speedScore;
  const points = Math.max(0, Math.min(maxWeight, Math.round(maxWeight * combined)));

  let chipKey = null;
  let reasonText = null;
  if (typeof orgStats.medianResponseHours === 'number' && orgStats.medianResponseHours <= 24) {
    chipKey = 'responds_1d';
    reasonText = 'Usually responds within a day';
  } else if (
    typeof orgStats.medianResponseHours === 'number' &&
    orgStats.medianResponseHours <= 48
  ) {
    chipKey = 'responds_2d';
    reasonText = 'Usually responds within 2 days';
  } else {
    chipKey = 'verified_partner';
    reasonText = 'Active verified partner';
  }

  return {
    points,
    chipKey,
    reasonText,
    decidedCount,
    isNeutral: false,
  };
}

/**
 * Multi-factor matching score between a medicine item and an NGO requirement (0 to 100).
 * Behaviour-aware weights (default: name 45, urgency 15, distance 15, shelfLife 15, responsiveness 10)
 * fall back cleanly to legacy weights (50, 20, 15, 15, 0) when FEATURE_MATCH_RANKING=false.
 */
export const scoreMatch = (
  item = {},
  requirement = null,
  {
    distanceKm = 0,
    maxRadiusKm = 20,
    now = new Date(),
    aliasMap = null,
    orgStats = undefined,
    useBehavioural = env.FEATURE_MATCH_RANKING,
    weightOverrides = null,
  } = {}
) => {
  if (!item) {
    return {
      score: 0,
      reasons: [],
      breakdown: { name: 0, urgency: 0, distance: 0, shelfLife: 0, responsiveness: 0 },
      weights: getActiveMatchWeights({ useBehavioural, overrides: weightOverrides }),
      responsivenessChip: null,
    };
  }

  const weights = getActiveMatchWeights({ useBehavioural, overrides: weightOverrides });
  const breakdown = { name: 0, urgency: 0, distance: 0, shelfLife: 0, responsiveness: 0 };
  const reasons = [];

  // 1. Name Matching (proportionally scaled to weights.name)
  if (requirement) {
    const itemNameNorm = item.medicineKey || normalizeMedicineName(item.name);
    const itemGenericNorm = item.genericKey || normalizeMedicineName(item.genericName || '');
    const reqNameNorm = requirement.medicineKey || normalizeMedicineName(requirement.medicineName);
    const reqGenericNorm =
      requirement.genericKey || normalizeMedicineName(requirement.genericName || '');

    const itemResolved = aliasMap ? resolveName(item.name || '', aliasMap) : null;
    const reqResolved = aliasMap ? resolveName(requirement.medicineName || '', aliasMap) : null;
    const resolvedItemGen =
      itemGenericNorm ||
      (itemResolved && itemResolved.matchedBy !== 'fuzzy' ? itemResolved.genericKey : null);
    const resolvedReqGen =
      reqGenericNorm ||
      (reqResolved && reqResolved.matchedBy !== 'fuzzy' ? reqResolved.genericKey : null);

    const isExactDirect = itemNameNorm && reqNameNorm && itemNameNorm === reqNameNorm;
    const isExactGeneric =
      (resolvedItemGen && resolvedReqGen && resolvedItemGen === resolvedReqGen) ||
      (itemNameNorm && resolvedReqGen && itemNameNorm === resolvedReqGen) ||
      (resolvedItemGen && reqNameNorm && resolvedItemGen === reqNameNorm);

    if (isExactDirect) {
      breakdown.name = weights.name;
      reasons.push(`Exact match: ${requirement.medicineName}`);
    } else if (isExactGeneric) {
      const genericLabel =
        resolvedItemGen || resolvedReqGen || requirement.genericName || item.genericName;
      breakdown.name = Math.round(weights.name * (48 / 50));
      reasons.push(
        `Same active ingredient: ${String(genericLabel).charAt(0).toUpperCase() + String(genericLabel).slice(1)}`
      );
    } else {
      const itemTokens = new Set([...getTokens(item.name), ...getTokens(item.genericName || '')]);
      const reqTokens = new Set([
        ...getTokens(requirement.medicineName),
        ...getTokens(requirement.genericName || ''),
      ]);

      if (itemTokens.size > 0 && reqTokens.size > 0) {
        let intersectionCount = 0;
        for (const token of reqTokens) {
          if (itemTokens.has(token)) intersectionCount++;
        }
        const overlapRatio = intersectionCount / reqTokens.size;
        if (overlapRatio >= 0.5) {
          breakdown.name = Math.round(weights.name * (30 / 50));
          reasons.push(`Partial match: ${requirement.medicineName}`);
        }
      }
    }

    // 2. Urgency weighting (proportionally scaled to weights.urgency)
    const urg = requirement.urgency || REQUIREMENT_URGENCY.ROUTINE;
    if (urg === REQUIREMENT_URGENCY.URGENT) {
      breakdown.urgency = weights.urgency;
      reasons.push('High priority: Urgent NGO requirement');
    } else if (urg === REQUIREMENT_URGENCY.SOON) {
      breakdown.urgency = Math.round(weights.urgency * (12 / 20));
      reasons.push('Needed soon by NGO');
    } else {
      breakdown.urgency = Math.round(weights.urgency * (5 / 20));
    }
  }

  // 3. Proximity / Distance weighting (up to weights.distance)
  const dKm = Math.max(0, distanceKm);
  const maxR = Math.max(1, maxRadiusKm);
  if (dKm <= maxR) {
    breakdown.distance = Math.max(0, Math.round((1 - dKm / maxR) * weights.distance));
    reasons.push(`${dKm.toFixed(1)} km away`);
  }

  // 4. Remaining shelf-life weighting (up to weights.shelfLife)
  const daysLeft =
    item.daysLeft !== undefined
      ? item.daysLeft
      : calendarDaysBetweenIST(now, item.expiryDate);
  if (daysLeft > 180) {
    breakdown.shelfLife = weights.shelfLife;
    reasons.push(`High shelf-life (${Math.round(daysLeft / 30)} months remaining)`);
  } else if (daysLeft > 90) {
    breakdown.shelfLife = Math.round(weights.shelfLife * (10 / 15));
    reasons.push(`Good shelf-life (${daysLeft} days remaining)`);
  } else if (daysLeft > 30) {
    breakdown.shelfLife = Math.round(weights.shelfLife * (5 / 15));
    reasons.push(`Expiring soon (${daysLeft} days remaining)`);
  }

  // 5. Organization behaviour-aware responsiveness (only when enabled and evaluating against a requirement or orgStats)
  let responsivenessChip = null;
  if (weights.responsiveness > 0 && (requirement !== null || orgStats !== undefined)) {
    const resp = scoreOrgResponsiveness(orgStats, { maxWeight: weights.responsiveness });
    breakdown.responsiveness = resp.points;
    responsivenessChip = resp.chipKey;
    if (resp.reasonText) {
      reasons.push(resp.reasonText);
    }
  }

  const rawScore =
    breakdown.name +
    breakdown.urgency +
    breakdown.distance +
    breakdown.shelfLife +
    breakdown.responsiveness;
  const score = Math.min(100, Math.max(0, rawScore));

  return {
    score,
    reasons,
    breakdown,
    weights,
    responsivenessChip,
  };
};

/**
 * Deterministic comparator for ranked organization matches (score -> distance -> name -> _id).
 */
export function compareRankedOrganizations(a, b, { sort = 'best_match' } = {}) {
  if (sort === 'nearest') {
    const distDiff = (a.organization?.distanceKm ?? 0) - (b.organization?.distanceKm ?? 0);
    if (distDiff !== 0) return distDiff;
    const scoreDiff = (b.bestMatchScore ?? 0) - (a.bestMatchScore ?? 0);
    if (scoreDiff !== 0) return scoreDiff;
  } else {
    const scoreDiff = (b.bestMatchScore ?? 0) - (a.bestMatchScore ?? 0);
    if (scoreDiff !== 0) return scoreDiff;
    const distDiff = (a.organization?.distanceKm ?? 0) - (b.organization?.distanceKm ?? 0);
    if (distDiff !== 0) return distDiff;
  }

  const nameCmp = String(a.organization?.name || '').localeCompare(
    String(b.organization?.name || ''),
    'en',
    { sensitivity: 'base' }
  );
  if (nameCmp !== 0) return nameCmp;

  return String(a.organization?._id || '').localeCompare(String(b.organization?._id || ''));
}

export default {
  haversineKm,
  roundCoordinate,
  isWithinIndia,
  normalizeMedicineName,
  getActiveMatchWeights,
  scoreOrgResponsiveness,
  compareRankedOrganizations,
  scoreMatch,
};

import asyncHandler from '../middleware/asyncHandler.js';
import ApiResponse from '../utils/ApiResponse.js';
import Request from '../models/Request.js';
import Claim from '../models/Claim.js';
import { REQUEST_STATUS, CLAIM_STATUS, DEFAULT_RADIUS_KM } from '../config/constants.js';
import env from '../config/env.js';
import { findAvailableMedicinesNear } from '../services/geo.service.js';
import { getOrgStatsMap } from '../services/orgStats.service.js';
import { scoreOrgResponsiveness } from '../utils/geo.js';

function formatOwnResponseStats(statsDoc) {
  if (!statsDoc) return null;
  const accepted = Number(statsDoc.claimsAccepted || 0);
  const declined = Number(statsDoc.claimsDeclined || 0);
  const expired = Number(statsDoc.claimsExpiredNoResponse || 0);
  const decidedCount = accepted + declined + expired;
  const minSampleRequired = env.MATCH_RESPONSIVENESS_MIN_SAMPLE || 5;
  const resp = scoreOrgResponsiveness(statsDoc, {
    maxWeight: env.MATCH_WEIGHT_RESPONSIVENESS || 10,
    minSample: minSampleRequired,
  });

  return {
    window: statsDoc.window || `${env.MATCH_STATS_WINDOW_DAYS || 180}d`,
    claimsReceived: Number(statsDoc.claimsReceived || 0),
    claimsAccepted: accepted,
    claimsDeclined: declined,
    claimsExpiredNoResponse: expired,
    decidedCount,
    acceptanceRate:
      decidedCount > 0 ? Math.round((accepted / decidedCount) * 1000) / 10 : null,
    medianResponseHours: statsDoc.medianResponseHours ?? null,
    handoverCompletionRate:
      statsDoc.handoverCompletionRate !== null && statsDoc.handoverCompletionRate !== undefined
        ? Math.round(statsDoc.handoverCompletionRate * 1000) / 10
        : null,
    responsivenessPoints: resp.points,
    maxResponsivenessPoints: env.MATCH_WEIGHT_RESPONSIVENESS || 10,
    isNeutralSample: decidedCount < minSampleRequired,
    minSampleRequired,
    updatedAt: statsDoc.updatedAt,
  };
}

/**
 * Get NGO dashboard overview statistics.
 * @route GET /api/ngo/summary
 */
export const getNgoSummary = asyncHandler(async (req, res) => {
  const org = req.organization;

  const [
    openRequirements,
    fulfilledRequirements,
    pendingClaims,
    acceptedMatches,
    recentClaims,
  ] = await Promise.all([
    Request.countDocuments({
      organizationId: org._id,
      status: REQUEST_STATUS.OPEN,
    }),
    Request.countDocuments({
      organizationId: org._id,
      status: REQUEST_STATUS.FULFILLED,
    }),
    Claim.countDocuments({
      organizationId: org._id,
      status: CLAIM_STATUS.PENDING,
    }),
    Claim.countDocuments({
      organizationId: org._id,
      status: CLAIM_STATUS.ACCEPTED,
    }),
    Claim.find({ organizationId: org._id })
      .sort({ createdAt: -1 })
      .limit(5)
      .populate('donorId', 'city')
      .populate('donationId', 'donationCode'),
  ]);

  // Find available medicines count in default radius
  let availableNearbyCount = 0;
  if (
    org.location?.coordinates &&
    (org.location.coordinates[0] !== 0 || org.location.coordinates[1] !== 0)
  ) {
    try {
      const nearbyRes = await findAvailableMedicinesNear(org, {
        radiusKm: DEFAULT_RADIUS_KM,
        limit: 1,
      });
      availableNearbyCount = nearbyRes.pagination?.total ?? nearbyRes.total ?? 0;
    } catch (_err) {
      availableNearbyCount = 0;
    }
  }

  let responseStats = null;
  if (env.FEATURE_MATCH_RANKING) {
    try {
      const statsMap = await getOrgStatsMap([org._id]);
      responseStats = formatOwnResponseStats(statsMap.get(String(org._id)));
    } catch {
      responseStats = null;
    }
  }

  res.status(200).json(
    new ApiResponse(
      200,
      {
        openRequirements,
        fulfilledRequirements,
        pendingClaims,
        acceptedMatches,
        availableNearbyCount,
        recentClaims,
        responseStats,
      },
      'NGO summary metrics retrieved.'
    )
  );
});

/**
 * Get logged-in NGO's own 180-day precomputed responsiveness & handover stats.
 * @route GET /api/ngo/response-stats
 */
export const getMyResponseStats = asyncHandler(async (req, res) => {
  const org = req.organization;
  const statsMap = await getOrgStatsMap([org._id]);
  const responseStats = formatOwnResponseStats(statsMap.get(String(org._id)));

  res.status(200).json(
    new ApiResponse(200, responseStats, 'Organization response statistics retrieved.')
  );
});

/**
 * Search available approved medicines within radius of the NGO.
 * @route GET /api/ngo/available
 */
export const getAvailableMedicines = asyncHandler(async (req, res) => {
  const org = req.organization;
  const {
    radiusKm = DEFAULT_RADIUS_KM,
    search = '',
    type = null,
    priority = null,
    category = null,
    matchOnly = false,
    expiringSoon = false,
    sort = 'best_match',
    page = 1,
    limit = 10,
  } = req.query;

  const hasCustomCoords = req.query.lat !== undefined && req.query.lng !== undefined;
  const targetOrg = hasCustomCoords
    ? {
        ...(org.toObject ? org.toObject() : org),
        _id: org._id,
        location: {
          type: 'Point',
          coordinates: [parseFloat(req.query.lng), parseFloat(req.query.lat)],
        },
      }
    : org;

  const result = await findAvailableMedicinesNear(targetOrg, {
    radiusKm: parseFloat(radiusKm) || DEFAULT_RADIUS_KM,
    search,
    type: type || null,
    priority: priority || null,
    category: category || null,
    matchOnly: matchOnly === true || matchOnly === 'true',
    expiringSoon: expiringSoon === true || expiringSoon === 'true',
    sort,
    page: parseInt(page, 10) || 1,
    limit: parseInt(limit, 10) || 10,
  });

  res.status(200).json(
    new ApiResponse(
      200,
      result,
      'Available medicines retrieved successfully.'
    )
  );
});

export default {
  getNgoSummary,
  getAvailableMedicines,
};

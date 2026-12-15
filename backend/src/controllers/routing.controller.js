import asyncHandler from '../middleware/asyncHandler.js';
import ApiError from '../utils/ApiError.js';
import ApiResponse from '../utils/ApiResponse.js';
import Donation from '../models/Donation.js';
import { ROLES } from '../config/constants.js';
import {
  suggestRecipients,
  getAdminRoutingWorklist,
} from '../services/routing.service.js';

/**
 * Get top-3 verified organization recipient suggestions for an approved donation's
 * unreserved, near-expiry medicines (daysLeft <= ROUTING_URGENT_DAYS).
 * Accessible strictly by the donation owner (Donor) or Admin. Zero donor PII returned.
 * @route GET /api/routing/suggestions/:donationId
 */
export const getRoutingSuggestions = asyncHandler(async (req, res) => {
  const { donationId } = req.params;
  const query = req.validatedQuery || req.query || {};

  const donation = await Donation.findById(donationId)
    .select('_id donorId donationCode status location pickupAddress.city')
    .lean();

  if (!donation) {
    throw new ApiError(404, 'Donation not found.', 'NOT_FOUND');
  }

  const isOwner = String(donation.donorId) === String(req.user._id);
  const isAdmin = req.user.role === ROLES.ADMIN;
  if (!isOwner && !isAdmin) {
    throw new ApiError(
      403,
      'You do not have permission to view routing suggestions for this donation.',
      'FORBIDDEN'
    );
  }

  const result = await suggestRecipients(donation, {
    radiusKm: query.radiusKm,
    maxResults: query.maxResults,
  });

  res.status(200).json(
    new ApiResponse(200, result, 'Expiry-aware routing suggestions retrieved.')
  );
});

/**
 * Read-only admin worklist of approved, unreserved medicines expiring within
 * ROUTING_URGENT_DAYS (default 45) that currently have no active claim.
 * Returns counts and codes only — strictly zero donor PII.
 * @route GET /api/admin/routing/worklist
 */
export const getRoutingWorklist = asyncHandler(async (req, res) => {
  const query = req.validatedQuery || req.query || {};
  const result = await getAdminRoutingWorklist({
    page: query.page,
    limit: query.limit,
  });

  res.status(200).json(
    new ApiResponse(200, result, 'Expiring unmatched routing worklist retrieved.')
  );
});

export default {
  getRoutingSuggestions,
  getRoutingWorklist,
};

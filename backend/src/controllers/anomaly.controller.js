import asyncHandler from '../middleware/asyncHandler.js';
import ApiError from '../utils/ApiError.js';
import ApiResponse from '../utils/ApiResponse.js';
import {
  listAnomalyAlerts,
  updateAnomalyAlertStatus,
} from '../services/anomaly.service.js';

/**
 * List admin anomaly alerts with summary metrics and baseline health indicator.
 * @route GET /api/admin/anomalies
 */
export const getAdminAnomalies = asyncHandler(async (req, res) => {
  const query = req.validatedQuery || req.query || {};
  const data = await listAnomalyAlerts({
    type: query.type,
    severity: query.severity,
    status: query.status,
    page: query.page,
    limit: query.limit,
  });

  res.status(200).json(new ApiResponse(200, data, 'Admin anomaly alerts retrieved.'));
});

/**
 * Acknowledge or resolve an admin anomaly alert with optional operator note.
 * Flag/review tracking only: never alters user/organization/donation statuses.
 * @route PATCH /api/admin/anomalies/:id
 */
export const patchAdminAnomaly = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { action, note } = req.body || {};

  const updated = await updateAnomalyAlertStatus(id, {
    action,
    note,
    adminUser: req.user,
    req,
  });

  if (!updated) {
    throw new ApiError(404, 'Anomaly alert not found.', 'NOT_FOUND');
  }

  res.status(200).json(
    new ApiResponse(
      200,
      {
        alert: {
          _id: updated._id,
          alertCode: updated.alertCode,
          type: updated.type,
          severity: updated.severity,
          status: updated.status,
          note: updated.note,
          resolvedAt: updated.resolvedAt,
          lastSeenAt: updated.lastSeenAt,
        },
      },
      'Anomaly alert updated.'
    )
  );
});

export default {
  getAdminAnomalies,
  patchAdminAnomaly,
};

import asyncHandler from '../middleware/asyncHandler.js';
import ApiError from '../utils/ApiError.js';
import ApiResponse from '../utils/ApiResponse.js';
import {
  subscribeUserDevice,
  unsubscribeDevice,
  listUserDevices,
  removeUserDeviceById,
  hashEndpoint,
  isPushConfigured,
} from '../services/push.service.js';
import { ERROR_CODES } from '../config/errorCodes.js';

/**
 * POST /api/push/subscribe
 */
export const subscribePush = asyncHandler(async (req, res, next) => {
  if (!isPushConfigured()) {
    return next(
      new ApiError(503, 'Web Push VAPID keys are not configured on the server.', ERROR_CODES.FEATURE_DISABLED)
    );
  }

  const { subscription, language } = req.body;
  const userAgentRaw = req.get('user-agent') || '';

  const saved = await subscribeUserDevice({
    userId: req.user._id,
    subscription,
    userAgentRaw,
    language: language || req.user.preferredLanguage,
  });

  res.status(201).json(
    new ApiResponse(
      201,
      {
        device: {
          id: String(saved._id),
          browserLabel: saved.userAgent,
          language: saved.language,
          createdAt: saved.createdAt,
          currentDevice: true,
        },
      },
      'Push subscription saved.'
    )
  );
});

/**
 * DELETE /api/push/subscribe
 * Unsubscribes the current browser device using its endpoint or endpointHash.
 */
export const unsubscribePush = asyncHandler(async (req, res) => {
  const endpoint = req.body?.endpoint || req.get('x-push-endpoint') || '';
  const endpointHash = req.body?.endpointHash || req.get('x-push-endpoint-hash') || '';

  const result = await unsubscribeDevice({
    userId: req.user._id,
    endpoint,
    endpointHash,
  });

  res.status(200).json(new ApiResponse(200, result, 'Push subscription removed.'));
});

/**
 * GET /api/push/devices
 */
export const getPushDevices = asyncHandler(async (req, res) => {
  const rawEndpoint = req.query?.endpoint || req.get('x-push-endpoint') || '';
  const currentEndpointHash =
    req.query?.endpointHash ||
    req.get('x-push-endpoint-hash') ||
    (rawEndpoint ? hashEndpoint(rawEndpoint) : '');

  const devices = await listUserDevices({
    userId: req.user._id,
    currentEndpointHash,
  });

  res.status(200).json(new ApiResponse(200, { devices }, 'Push devices retrieved.'));
});

/**
 * DELETE /api/push/devices/:id
 */
export const deletePushDevice = asyncHandler(async (req, res, next) => {
  const removed = await removeUserDeviceById({
    userId: req.user._id,
    deviceId: req.params.id,
  });

  if (!removed) {
    return next(new ApiError(404, 'Device subscription not found.', ERROR_CODES.NOT_FOUND));
  }

  res.status(200).json(new ApiResponse(200, { removedId: String(removed._id) }, 'Device removed.'));
});

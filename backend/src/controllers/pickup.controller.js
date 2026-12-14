import asyncHandler from '../middleware/asyncHandler.js';
import env from '../config/env.js';
import ApiResponse from '../utils/ApiResponse.js';
import {
  getPickupByTransferId,
  proposePickupSlots,
  confirmPickupSlot,
  declinePickupProposals,
  reschedulePickup,
  reportPickupNoShow,
  listMyPickups,
  listAdminPickups,
  generatePickupIcs,
} from '../services/pickup.service.js';

function resolveRequestNow(req) {
  if (env.NODE_ENV !== 'production' && env.ALLOW_DEV_TIME_TRAVEL) {
    const raw = req.get('x-test-now') || req.query?.asOf || req.body?.asOf;
    if (raw) {
      const parsed = new Date(raw);
      if (!Number.isNaN(parsed.getTime())) {
        return parsed;
      }
    }
  }
  return new Date();
}

export const getMyPickups = asyncHandler(async (req, res) => {
  const { page = 1, limit = 10, status = 'all' } = req.validatedQuery || req.query || {};
  const result = await listMyPickups({
    user: req.user,
    status,
    page: Number(page),
    limit: Number(limit),
    now: resolveRequestNow(req),
  });
  res.status(200).json(new ApiResponse(200, result, 'Pickups retrieved successfully.'));
});

export const getPickupDetail = asyncHandler(async (req, res) => {
  const result = await getPickupByTransferId({
    transferId: req.params.transferId,
    user: req.user,
    now: resolveRequestNow(req),
  });
  res.status(200).json(new ApiResponse(200, { pickup: result }, 'Pickup schedule retrieved.'));
});

export const proposeSlots = asyncHandler(async (req, res) => {
  const { slots, note } = req.body;
  const result = await proposePickupSlots({
    transferId: req.params.transferId,
    user: req.user,
    slots,
    note,
    req,
    now: resolveRequestNow(req),
  });
  res.status(200).json(new ApiResponse(200, { pickup: result }, 'Pickup slots proposed.'));
});

export const confirmSlot = asyncHandler(async (req, res) => {
  const { slotId } = req.body;
  const result = await confirmPickupSlot({
    transferId: req.params.transferId,
    user: req.user,
    slotId,
    req,
    now: resolveRequestNow(req),
  });
  res.status(200).json(new ApiResponse(200, { pickup: result }, 'Pickup slot confirmed.'));
});

export const declineProposals = asyncHandler(async (req, res) => {
  const { note, slots } = req.body || {};
  const result = await declinePickupProposals({
    transferId: req.params.transferId,
    user: req.user,
    note,
    slots,
    req,
    now: resolveRequestNow(req),
  });
  res.status(200).json(new ApiResponse(200, { pickup: result }, 'Pickup proposals declined.'));
});

export const rescheduleSlot = asyncHandler(async (req, res) => {
  const { reason, slots } = req.body || {};
  const result = await reschedulePickup({
    transferId: req.params.transferId,
    user: req.user,
    reason,
    slots,
    req,
    now: resolveRequestNow(req),
  });
  res.status(200).json(new ApiResponse(200, { pickup: result }, 'Reschedule requested.'));
});

export const reportNoShow = asyncHandler(async (req, res) => {
  const { reasonCode, note } = req.body;
  const result = await reportPickupNoShow({
    transferId: req.params.transferId,
    user: req.user,
    reasonCode,
    note,
    req,
    now: resolveRequestNow(req),
  });
  res.status(200).json(new ApiResponse(200, { pickup: result }, 'No-show report recorded.'));
});

export const downloadPickupIcs = asyncHandler(async (req, res) => {
  const { filename, content } = await generatePickupIcs({
    transferId: req.params.transferId,
    user: req.user,
  });
  res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.setHeader('Cache-Control', 'no-store');
  res.status(200).send(content);
});

export const getAdminPickups = asyncHandler(async (req, res) => {
  const { page = 1, limit = 15, status, noShow } = req.validatedQuery || req.query || {};
  const result = await listAdminPickups({
    status,
    noShow,
    page: Number(page),
    limit: Number(limit),
    now: resolveRequestNow(req),
  });
  res.status(200).json(new ApiResponse(200, result, 'Admin pickups retrieved.'));
});

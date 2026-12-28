import {
  AUDIT_ACTIONS,
  HANDOVER_AUTO_CANCEL_DAYS,
  NOTIFICATION_TYPES,
  PICKUP_NO_SHOW_REASONS_ARRAY,
  PICKUP_POLICY,
  PICKUP_PROPOSED_BY,
  PICKUP_STATUS,
  ROLES,
  TRANSFER_STATUS,
} from '../config/constants.js';
import env from '../config/env.js';
import Pickup from '../models/Pickup.js';
import Transfer from '../models/Transfer.js';
import Donation from '../models/Donation.js';
import Organization from '../models/Organization.js';
import User from '../models/User.js';
import ApiError from '../utils/ApiError.js';
import { generatePickupCode } from '../utils/generateId.js';
import { nowIST } from '../utils/dates.js';
import { notify, notifyMany } from './notification.service.js';
import recordAuditLog from './audit.service.js';

const ACTIVE_TRANSFER_STATUSES = [
  TRANSFER_STATUS.SCHEDULED,
  TRANSFER_STATUS.PARTIALLY_COMPLETED,
];

function getIstMinutesOfDay(dt) {
  return dt.hour * 60 + dt.minute + dt.second / 60 + dt.millisecond / 60000;
}

/**
 * Formats a Date into an IST human label (used for notification params, never replaces UI Intl).
 */
export function formatIstSlotLabel(startAt, endAt) {
  const s = nowIST(startAt);
  const e = nowIST(endAt);
  return `${s.toFormat('dd LLL yyyy, hh:mm a')} - ${e.toFormat('hh:mm a')} IST`;
}

/**
 * Pure validator enforcing MediBridge pickup slot boundaries in Asia/Kolkata:
 * - 1..3 non-overlapping slots
 * - Duration 30..180 minutes
 * - Between 07:00 and 21:00 IST on the same IST day
 * - Starts >= now + 2 hours and <= now + 14 days
 * - Ends on or before the transfer's 14-day auto-cancel deadline
 */
export function validatePickupSlots(slots, { transferCreatedAt, now = new Date() } = {}) {
  if (!Array.isArray(slots) || slots.length === 0) {
    throw new ApiError(422, 'At least one meeting slot is required.');
  }
  if (slots.length > PICKUP_POLICY.MAX_SLOTS_PER_PROPOSAL) {
    throw new ApiError(422, `You can propose at most ${PICKUP_POLICY.MAX_SLOTS_PER_PROPOSAL} slots at a time.`);
  }

  const nowMs = now.getTime();
  const minStartMs = nowMs + PICKUP_POLICY.MIN_LEAD_HOURS * 60 * 60 * 1000;
  const maxStartMs = nowMs + PICKUP_POLICY.WINDOW_DAYS * 24 * 60 * 60 * 1000;
  const transferDeadlineMs = transferCreatedAt
    ? new Date(transferCreatedAt).getTime() +
      (env.HANDOVER_AUTO_CANCEL_DAYS || HANDOVER_AUTO_CANCEL_DAYS) * 24 * 60 * 60 * 1000
    : maxStartMs;

  const minIstMinutes = PICKUP_POLICY.START_HOUR_IST * 60;
  const maxIstMinutes = PICKUP_POLICY.END_HOUR_IST * 60;

  const normalized = slots.map((slot, index) => {
    const startAt = new Date(slot.startAt);
    const endAt = new Date(slot.endAt);
    if (Number.isNaN(startAt.getTime()) || Number.isNaN(endAt.getTime())) {
      throw new ApiError(422, `Slot ${index + 1} has an invalid date or time.`);
    }

    const durationMinutes = (endAt.getTime() - startAt.getTime()) / 60000;
    if (durationMinutes <= 0) {
      throw new ApiError(422, `Slot ${index + 1} end time must be after start time.`);
    }
    if (
      durationMinutes < PICKUP_POLICY.MIN_DURATION_MINUTES ||
      durationMinutes > PICKUP_POLICY.MAX_DURATION_MINUTES
    ) {
      throw new ApiError(
        422,
        `Each slot must be between ${PICKUP_POLICY.MIN_DURATION_MINUTES} and ${PICKUP_POLICY.MAX_DURATION_MINUTES} minutes long.`
      );
    }

    if (startAt.getTime() < minStartMs) {
      throw new ApiError(
        422,
        `Slots must start at least ${PICKUP_POLICY.MIN_LEAD_HOURS} hours from now.`
      );
    }
    if (startAt.getTime() > maxStartMs) {
      throw new ApiError(
        422,
        `Slots must fall within the next ${PICKUP_POLICY.WINDOW_DAYS} days.`
      );
    }
    if (endAt.getTime() > transferDeadlineMs) {
      throw new ApiError(
        422,
        'Proposed slot exceeds the 14-day handover deadline. Confirmed pickups do not extend transfer expiry.'
      );
    }

    const startIst = nowIST(startAt);
    const endIst = nowIST(endAt);
    if (startIst.toFormat('yyyy-MM-dd') !== endIst.toFormat('yyyy-MM-dd')) {
      throw new ApiError(422, 'Each meeting slot must start and end on the same IST day.');
    }

    const startMin = getIstMinutesOfDay(startIst);
    const endMin = getIstMinutesOfDay(endIst);
    if (startMin < minIstMinutes || endMin > maxIstMinutes) {
      throw new ApiError(
        422,
        `Pickup meetings can only be scheduled between 07:00 and 21:00 IST.`
      );
    }

    return { startAt, endAt };
  });

  const sorted = [...normalized].sort((a, b) => a.startAt.getTime() - b.startAt.getTime());
  for (let i = 1; i < sorted.length; i += 1) {
    if (sorted[i].startAt.getTime() < sorted[i - 1].endAt.getTime()) {
      throw new ApiError(422, 'Proposed slots must not overlap each other.');
    }
  }

  return normalized;
}

/**
 * Verifies donor / receiving NGO ownership or admin read-only permission.
 */
async function resolveTransferAccess(transferId, user, { allowAdminRead = false } = {}) {
  const transfer = await Transfer.findById(transferId);
  if (!transfer) {
    throw new ApiError(404, 'Transfer record not found.');
  }

  if (user.role === ROLES.DONOR && transfer.donorId.equals(user._id)) {
    return { transfer, actorRole: PICKUP_PROPOSED_BY.DONOR };
  }

  if (
    user.role === ROLES.NGO &&
    user.organizationId &&
    transfer.organizationId.equals(user.organizationId)
  ) {
    return { transfer, actorRole: PICKUP_PROPOSED_BY.ORG };
  }

  if (allowAdminRead && user.role === ROLES.ADMIN) {
    return { transfer, actorRole: ROLES.ADMIN };
  }

  throw new ApiError(403, 'You do not have permission to access this pickup schedule.');
}

async function getOrganizationUserId(organizationId) {
  const ngoUser = await User.findOne({
    organizationId,
    role: ROLES.NGO,
  })
    .select('_id')
    .lean();
  return ngoUser?._id || null;
}

async function getCounterpartyUserId(pickup, callerRole) {
  if (callerRole === PICKUP_PROPOSED_BY.DONOR) {
    return getOrganizationUserId(pickup.organizationId);
  }
  return pickup.donorId;
}

function getLinkForRole(role, transferId) {
  return role === PICKUP_PROPOSED_BY.DONOR
    ? `/donor/handovers/${transferId}`
    : `/ngo/handovers/${transferId}`;
}

/**
 * Ensures a Pickup record exists for a scheduled Transfer (called automatically
 * when a transfer is created or lazily on first pickup read/proposal).
 */
export async function ensurePickupForTransfer(transfer, { session = null, actorId = null } = {}) {
  if (!transfer?._id) return null;

  const existing = await Pickup.findOne({ transferId: transfer._id }).session(session);
  if (existing) return existing;

  const pickupCode = await generatePickupCode(session);
  const initialStatus =
    transfer.status === TRANSFER_STATUS.COMPLETED
      ? PICKUP_STATUS.COMPLETED
      : transfer.status === TRANSFER_STATUS.CANCELLED
      ? PICKUP_STATUS.CANCELLED
      : PICKUP_STATUS.PROPOSED;

  const created = new Pickup({
    pickupCode,
    transferId: transfer._id,
    claimId: transfer.claimId,
    donationId: transfer.donationId,
    donorId: transfer.donorId,
    organizationId: transfer.organizationId,
    status: initialStatus,
    proposals: [],
    activeRoundBy: null,
    proposalRounds: 0,
    rescheduleCount: 0,
    history: [
      {
        status: initialStatus,
        by: actorId || transfer.donorId,
        role: 'system',
        note: `Pickup initialized for transfer ${transfer.transferCode}`,
        at: transfer.createdAt || new Date(),
      },
    ],
  });

  try {
    await created.save({ session });
    return created;
  } catch (err) {
    // Handle concurrent creation race safely
    if (err?.code === 11000) {
      return Pickup.findOne({ transferId: transfer._id }).session(session);
    }
    throw err;
  }
}

async function serializePickupView(pickup, transfer, { now = new Date() } = {}) {
  const [donation, org] = await Promise.all([
    Donation.findById(pickup.donationId).select('donationCode preferredTimeSlot').lean(),
    Organization.findById(pickup.organizationId).select('name type city').lean(),
  ]);

  const transferDeadlineAt = new Date(
    new Date(transfer.createdAt).getTime() +
      (env.HANDOVER_AUTO_CANCEL_DAYS || HANDOVER_AUTO_CANCEL_DAYS) * 24 * 60 * 60 * 1000
  );

  const canPromptFeedback =
    pickup.status === PICKUP_STATUS.CONFIRMED &&
    Boolean(pickup.confirmedSlot?.endAt) &&
    now.getTime() >=
      new Date(pickup.confirmedSlot.endAt).getTime() +
        PICKUP_POLICY.NO_SHOW_PROMPT_AFTER_HOURS * 60 * 60 * 1000;

  const canReportNoShow =
    pickup.status === PICKUP_STATUS.CONFIRMED &&
    Boolean(pickup.confirmedSlot?.endAt) &&
    now.getTime() >= new Date(pickup.confirmedSlot.endAt).getTime();

  return {
    ...pickup.toObject(),
    transferCode: transfer.transferCode,
    transferStatus: transfer.status,
    transferDeadlineAt: transferDeadlineAt.toISOString(),
    preferredTimeSlot: donation?.preferredTimeSlot || null,
    donationCode: donation?.donationCode || null,
    organizationName: org?.name || null,
    limits: {
      maxProposalRounds: PICKUP_POLICY.MAX_PROPOSAL_ROUNDS,
      maxRescheduleCount: PICKUP_POLICY.MAX_RESCHEDULE_COUNT,
      remainingProposalRounds: Math.max(
        0,
        PICKUP_POLICY.MAX_PROPOSAL_ROUNDS - (pickup.proposalRounds || 0)
      ),
      remainingReschedules: Math.max(
        0,
        PICKUP_POLICY.MAX_RESCHEDULE_COUNT - (pickup.rescheduleCount || 0)
      ),
    },
    canPromptFeedback,
    canReportNoShow,
    serverTime: now.toISOString(),
  };
}

/**
 * GET /api/pickups/:transferId
 */
export async function getPickupByTransferId({ transferId, user, now = new Date() }) {
  const { transfer } = await resolveTransferAccess(transferId, user, { allowAdminRead: true });
  const pickup = await ensurePickupForTransfer(transfer, { actorId: user._id });

  // Lazy expiration if proposal window elapsed past transfer deadline without confirmation
  const transferDeadlineAt = new Date(
    new Date(transfer.createdAt).getTime() +
      (env.HANDOVER_AUTO_CANCEL_DAYS || HANDOVER_AUTO_CANCEL_DAYS) * 24 * 60 * 60 * 1000
  );
  if (
    [PICKUP_STATUS.PROPOSED, PICKUP_STATUS.RESCHEDULE_REQUESTED].includes(pickup.status) &&
    now.getTime() > transferDeadlineAt.getTime()
  ) {
    pickup.status = PICKUP_STATUS.EXPIRED;
    pickup.proposals = [];
    pickup.activeRoundBy = null;
    pickup.history.push({
      status: PICKUP_STATUS.EXPIRED,
      by: null,
      role: 'system',
      note: 'Pickup scheduling window expired alongside handover deadline',
      at: now,
    });
    await pickup.save();
  }

  return serializePickupView(pickup, transfer, { now });
}

/**
 * POST /api/pickups/:transferId/propose
 */
export async function proposePickupSlots({
  transferId,
  user,
  slots,
  note = '',
  req = null,
  now = new Date(),
}) {
  const { transfer, actorRole } = await resolveTransferAccess(transferId, user);
  if (!ACTIVE_TRANSFER_STATUSES.includes(transfer.status)) {
    throw new ApiError(409, 'Pickup scheduling is closed because the handover is no longer active.');
  }

  const pickup = await ensurePickupForTransfer(transfer, { actorId: user._id });
  if (![PICKUP_STATUS.PROPOSED, PICKUP_STATUS.RESCHEDULE_REQUESTED].includes(pickup.status)) {
    throw new ApiError(
      409,
      pickup.status === PICKUP_STATUS.CONFIRMED
        ? 'A meeting slot is already confirmed. Use Reschedule to propose a different time.'
        : `Cannot propose slots while pickup status is '${pickup.status}'.`
    );
  }

  if (pickup.proposals.length > 0 && pickup.activeRoundBy && pickup.activeRoundBy !== actorRole) {
    throw new ApiError(
      409,
      'Respond to the other party’s pending proposals first (confirm a slot or decline to counter-propose).'
    );
  }

  const isUpdatingOwnUnconfirmed =
    pickup.proposals.length > 0 && pickup.activeRoundBy === actorRole;

  if (!isUpdatingOwnUnconfirmed && pickup.proposalRounds >= PICKUP_POLICY.MAX_PROPOSAL_ROUNDS) {
    throw new ApiError(
      409,
      'Maximum 3 proposal rounds reached. Please cancel the match or contact an administrator.'
    );
  }

  const validSlots = validatePickupSlots(slots, {
    transferCreatedAt: transfer.createdAt,
    now,
  });

  if (!isUpdatingOwnUnconfirmed) {
    pickup.proposalRounds += 1;
  }
  pickup.activeRoundBy = actorRole;
  pickup.proposals = validSlots.map((s) => ({
    proposedBy: actorRole,
    startAt: s.startAt,
    endAt: s.endAt,
    createdAt: now,
  }));
  pickup.history.push({
    status: pickup.status,
    by: user._id,
    role: actorRole,
    note:
      note?.trim() ||
      `Proposed ${validSlots.length} pickup slot(s) (Round ${pickup.proposalRounds}/${PICKUP_POLICY.MAX_PROPOSAL_ROUNDS})`,
    at: now,
  });

  await pickup.save();

  const otherRole =
    actorRole === PICKUP_PROPOSED_BY.DONOR ? PICKUP_PROPOSED_BY.ORG : PICKUP_PROPOSED_BY.DONOR;
  const recipientId = await getCounterpartyUserId(pickup, actorRole);
  if (recipientId) {
    await notify(recipientId, {
      type: NOTIFICATION_TYPES.PICKUP_PROPOSED,
      i18nKey: 'notifications.pickupProposed',
      params: {
        transferCode: transfer.transferCode,
        count: validSlots.length,
      },
      title: 'New Pickup Time Proposed',
      message: `${validSlots.length} meeting slot(s) proposed for handover ${transfer.transferCode}. Confirm or counter-propose a time.`,
      link: getLinkForRole(otherRole, transfer._id),
      push: true,
    });
  }

  await recordAuditLog({
    userId: user._id,
    action: AUDIT_ACTIONS.PICKUP_PROPOSED,
    req,
    meta: {
      pickupCode: pickup.pickupCode,
      transferId: transfer._id,
      round: pickup.proposalRounds,
      slotCount: validSlots.length,
    },
  });

  return serializePickupView(pickup, transfer, { now });
}

/**
 * POST /api/pickups/:transferId/confirm
 * Atomic findOneAndUpdate guarantees only one concurrent confirmation can succeed.
 */
export async function confirmPickupSlot({
  transferId,
  user,
  slotId,
  req = null,
  now = new Date(),
}) {
  const { transfer, actorRole } = await resolveTransferAccess(transferId, user);
  if (!ACTIVE_TRANSFER_STATUSES.includes(transfer.status)) {
    throw new ApiError(409, 'Pickup confirmation failed because the handover is no longer active.');
  }

  const existing = await Pickup.findOne({ transferId: transfer._id });
  if (!existing) {
    throw new ApiError(404, 'No pickup proposals found for this transfer.');
  }

  const otherRole =
    actorRole === PICKUP_PROPOSED_BY.DONOR ? PICKUP_PROPOSED_BY.ORG : PICKUP_PROPOSED_BY.DONOR;
  const chosenSlot = existing.proposals.find((p) => String(p._id) === String(slotId));

  if (!chosenSlot) {
    throw new ApiError(409, 'Selected slot is no longer available in active proposals.');
  }
  if (chosenSlot.proposedBy === actorRole) {
    throw new ApiError(403, 'You cannot confirm your own proposed slot. Wait for the other party to confirm.');
  }
  if (new Date(chosenSlot.endAt).getTime() <= now.getTime()) {
    throw new ApiError(409, 'This proposed time slot has already passed. Please decline and propose new slots.');
  }

  const slotLabel = formatIstSlotLabel(chosenSlot.startAt, chosenSlot.endAt);

  const updated = await Pickup.findOneAndUpdate(
    {
      _id: existing._id,
      status: { $in: [PICKUP_STATUS.PROPOSED, PICKUP_STATUS.RESCHEDULE_REQUESTED] },
      activeRoundBy: otherRole,
      proposals: {
        $elemMatch: {
          _id: chosenSlot._id,
          proposedBy: otherRole,
        },
      },
    },
    {
      $set: {
        status: PICKUP_STATUS.CONFIRMED,
        confirmedSlot: {
          startAt: chosenSlot.startAt,
          endAt: chosenSlot.endAt,
          confirmedBy: user._id,
          confirmedAt: now,
        },
        proposals: [],
        activeRoundBy: null,
        remindersSent: { h24At: null, h2At: null },
        promptSentAt: null,
      },
      $push: {
        history: {
          status: PICKUP_STATUS.CONFIRMED,
          by: user._id,
          role: actorRole,
          note: `Confirmed pickup slot: ${slotLabel}`,
          at: now,
        },
      },
    },
    { returnDocument: 'after' }
  );

  if (!updated) {
    throw new ApiError(409, 'This pickup slot was already confirmed or updated by another action.');
  }

  const recipientId = await getCounterpartyUserId(updated, actorRole);
  if (recipientId) {
    await notify(recipientId, {
      type: NOTIFICATION_TYPES.PICKUP_CONFIRMED,
      i18nKey: 'notifications.pickupConfirmed',
      params: {
        transferCode: transfer.transferCode,
        slotLabel,
      },
      title: 'Pickup Time Confirmed',
      message: `Meeting time confirmed for handover ${transfer.transferCode}: ${slotLabel}.`,
      link: getLinkForRole(otherRole, transfer._id),
      push: true,
    });
  }

  await recordAuditLog({
    userId: user._id,
    action: AUDIT_ACTIONS.PICKUP_CONFIRMED,
    req,
    meta: {
      pickupCode: updated.pickupCode,
      transferId: transfer._id,
      startAt: updated.confirmedSlot.startAt,
      endAt: updated.confirmedSlot.endAt,
    },
  });

  return serializePickupView(updated, transfer, { now });
}

/**
 * POST /api/pickups/:transferId/decline
 * Declines all active proposals from the other party and optionally counter-proposes in one call.
 */
export async function declinePickupProposals({
  transferId,
  user,
  note = '',
  slots = null,
  req = null,
  now = new Date(),
}) {
  const { transfer, actorRole } = await resolveTransferAccess(transferId, user);
  if (!ACTIVE_TRANSFER_STATUSES.includes(transfer.status)) {
    throw new ApiError(409, 'Cannot decline proposals because the handover is no longer active.');
  }

  const pickup = await Pickup.findOne({ transferId: transfer._id });
  if (!pickup || pickup.proposals.length === 0) {
    throw new ApiError(409, 'There are no pending pickup proposals to decline.');
  }

  const otherRole =
    actorRole === PICKUP_PROPOSED_BY.DONOR ? PICKUP_PROPOSED_BY.ORG : PICKUP_PROPOSED_BY.DONOR;
  if (pickup.activeRoundBy !== otherRole) {
    throw new ApiError(403, 'You can only decline proposals submitted by the other party.');
  }

  let validCounterSlots = null;
  if (Array.isArray(slots) && slots.length > 0) {
    if (pickup.proposalRounds >= PICKUP_POLICY.MAX_PROPOSAL_ROUNDS) {
      throw new ApiError(
        409,
        'Maximum 3 proposal rounds reached. Please cancel the match or contact an administrator.'
      );
    }
    validCounterSlots = validatePickupSlots(slots, {
      transferCreatedAt: transfer.createdAt,
      now,
    });
  }

  pickup.proposals = [];
  pickup.activeRoundBy = null;
  pickup.history.push({
    status: pickup.status,
    by: user._id,
    role: actorRole,
    note: note?.trim() || 'Declined proposed meeting slots',
    at: now,
  });

  if (validCounterSlots) {
    pickup.proposalRounds += 1;
    pickup.activeRoundBy = actorRole;
    pickup.proposals = validCounterSlots.map((s) => ({
      proposedBy: actorRole,
      startAt: s.startAt,
      endAt: s.endAt,
      createdAt: now,
    }));
    pickup.history.push({
      status: pickup.status,
      by: user._id,
      role: actorRole,
      note: `Counter-proposed ${validCounterSlots.length} slot(s) (Round ${pickup.proposalRounds}/${PICKUP_POLICY.MAX_PROPOSAL_ROUNDS})`,
      at: now,
    });
  }

  await pickup.save();

  const recipientId = await getCounterpartyUserId(pickup, actorRole);
  if (recipientId) {
    await notify(recipientId, {
      type: validCounterSlots
        ? NOTIFICATION_TYPES.PICKUP_PROPOSED
        : NOTIFICATION_TYPES.PICKUP_DECLINED,
      i18nKey: validCounterSlots ? 'notifications.pickupProposed' : 'notifications.pickupDeclined',
      params: {
        transferCode: transfer.transferCode,
        count: validCounterSlots ? validCounterSlots.length : 0,
      },
      title: validCounterSlots ? 'Counter-Proposal Received' : 'Pickup Slots Declined',
      message: validCounterSlots
        ? `Alternative meeting time(s) proposed for handover ${transfer.transferCode}.`
        : `Proposed slots for handover ${transfer.transferCode} were declined. Please suggest another time.`,
      link: getLinkForRole(otherRole, transfer._id),
      push: true,
    });
  }

  await recordAuditLog({
    userId: user._id,
    action: AUDIT_ACTIONS.PICKUP_DECLINED,
    req,
    meta: {
      pickupCode: pickup.pickupCode,
      transferId: transfer._id,
      counterProposedCount: validCounterSlots ? validCounterSlots.length : 0,
    },
  });

  return serializePickupView(pickup, transfer, { now });
}

/**
 * POST /api/pickups/:transferId/reschedule
 */
export async function reschedulePickup({
  transferId,
  user,
  reason = '',
  slots = null,
  req = null,
  now = new Date(),
}) {
  const { transfer, actorRole } = await resolveTransferAccess(transferId, user);
  if (!ACTIVE_TRANSFER_STATUSES.includes(transfer.status)) {
    throw new ApiError(409, 'Cannot reschedule because the handover is no longer active.');
  }

  const pickup = await Pickup.findOne({ transferId: transfer._id });
  if (!pickup || pickup.status !== PICKUP_STATUS.CONFIRMED) {
    throw new ApiError(409, 'Only a confirmed pickup meeting can be rescheduled.');
  }

  if (pickup.rescheduleCount >= PICKUP_POLICY.MAX_RESCHEDULE_COUNT) {
    throw new ApiError(
      409,
      'Maximum 2 reschedules reached for this handover. Please cancel the match or contact an administrator.'
    );
  }

  let validNewSlots = null;
  if (Array.isArray(slots) && slots.length > 0) {
    if (pickup.proposalRounds >= PICKUP_POLICY.MAX_PROPOSAL_ROUNDS) {
      throw new ApiError(
        409,
        'Maximum 3 proposal rounds reached. Please cancel the match or contact an administrator.'
      );
    }
    validNewSlots = validatePickupSlots(slots, {
      transferCreatedAt: transfer.createdAt,
      now,
    });
  }

  pickup.rescheduleCount += 1;
  pickup.status = PICKUP_STATUS.RESCHEDULE_REQUESTED;
  pickup.confirmedSlot = {
    startAt: null,
    endAt: null,
    confirmedBy: null,
    confirmedAt: null,
  };
  pickup.remindersSent = { h24At: null, h2At: null };
  pickup.promptSentAt = null;
  pickup.proposals = [];
  pickup.activeRoundBy = null;
  pickup.history.push({
    status: PICKUP_STATUS.RESCHEDULE_REQUESTED,
    by: user._id,
    role: actorRole,
    note: reason?.trim() || `Reschedule requested (${pickup.rescheduleCount}/${PICKUP_POLICY.MAX_RESCHEDULE_COUNT})`,
    at: now,
  });

  if (validNewSlots) {
    pickup.proposalRounds += 1;
    pickup.activeRoundBy = actorRole;
    pickup.proposals = validNewSlots.map((s) => ({
      proposedBy: actorRole,
      startAt: s.startAt,
      endAt: s.endAt,
      createdAt: now,
    }));
  }

  await pickup.save();

  const otherRole =
    actorRole === PICKUP_PROPOSED_BY.DONOR ? PICKUP_PROPOSED_BY.ORG : PICKUP_PROPOSED_BY.DONOR;
  const recipientId = await getCounterpartyUserId(pickup, actorRole);
  if (recipientId) {
    await notify(recipientId, {
      type: NOTIFICATION_TYPES.PICKUP_RESCHEDULED,
      i18nKey: 'notifications.pickupRescheduled',
      params: { transferCode: transfer.transferCode },
      title: 'Pickup Reschedule Requested',
      message: `The meeting time for handover ${transfer.transferCode} needs to be rescheduled.`,
      link: getLinkForRole(otherRole, transfer._id),
      push: true,
    });
  }

  await recordAuditLog({
    userId: user._id,
    action: AUDIT_ACTIONS.PICKUP_RESCHEDULED,
    req,
    meta: {
      pickupCode: pickup.pickupCode,
      transferId: transfer._id,
      rescheduleCount: pickup.rescheduleCount,
    },
  });

  return serializePickupView(pickup, transfer, { now });
}

/**
 * POST /api/pickups/:transferId/no-show
 * Marks the OTHER party as no-show after confirmed slot ends. Flag only, never auto-suspends.
 */
export async function reportPickupNoShow({
  transferId,
  user,
  reasonCode,
  note,
  req = null,
  now = new Date(),
}) {
  if (!PICKUP_NO_SHOW_REASONS_ARRAY.includes(reasonCode)) {
    throw new ApiError(422, 'Invalid no-show reason code.');
  }

  const { transfer, actorRole } = await resolveTransferAccess(transferId, user);
  if (!ACTIVE_TRANSFER_STATUSES.includes(transfer.status)) {
    throw new ApiError(409, 'Cannot report no-show because this handover is no longer active.');
  }

  const pickup = await Pickup.findOne({ transferId: transfer._id });
  if (!pickup || pickup.status !== PICKUP_STATUS.CONFIRMED || !pickup.confirmedSlot?.endAt) {
    throw new ApiError(409, 'No-show can only be reported after a confirmed pickup meeting time.');
  }

  if (now.getTime() < new Date(pickup.confirmedSlot.endAt).getTime()) {
    throw new ApiError(409, 'No-show can only be reported after the confirmed meeting window has ended.');
  }

  const culpritRole =
    actorRole === PICKUP_PROPOSED_BY.DONOR ? PICKUP_PROPOSED_BY.ORG : PICKUP_PROPOSED_BY.DONOR;
  const noShowStatus =
    culpritRole === PICKUP_PROPOSED_BY.ORG
      ? PICKUP_STATUS.NO_SHOW_ORG
      : PICKUP_STATUS.NO_SHOW_DONOR;

  pickup.status = noShowStatus;
  pickup.noShow = {
    reportedBy: user._id,
    role: culpritRole,
    reasonCode,
    note: note.trim(),
    at: now,
    flagNotifiedAt: null,
  };
  pickup.history.push({
    status: noShowStatus,
    by: user._id,
    role: actorRole,
    note: `No-show reported (${reasonCode}): ${note.trim()}`,
    at: now,
  });

  // Check 60-day no-show count for culprit; alert admins once at >= 3 (never auto-suspend)
  const lookbackStart = new Date(
    now.getTime() - PICKUP_POLICY.NO_SHOW_LOOKBACK_DAYS * 24 * 60 * 60 * 1000
  );
  const culpritFilter =
    culpritRole === PICKUP_PROPOSED_BY.DONOR
      ? { donorId: pickup.donorId, status: PICKUP_STATUS.NO_SHOW_DONOR }
      : { organizationId: pickup.organizationId, status: PICKUP_STATUS.NO_SHOW_ORG };

  const previousCount = await Pickup.countDocuments({
    ...culpritFilter,
    _id: { $ne: pickup._id },
    'noShow.at': { $gte: lookbackStart },
  });
  const totalIn60Days = previousCount + 1;

  const shouldFlagAdmins =
    totalIn60Days >= PICKUP_POLICY.NO_SHOW_FLAG_THRESHOLD &&
    !(await Pickup.exists({
      ...culpritFilter,
      'noShow.flagNotifiedAt': { $gte: lookbackStart },
    }));

  if (shouldFlagAdmins) {
    pickup.noShow.flagNotifiedAt = now;
  }

  await pickup.save();

  // Notify the reported counterparty so they see the report and can respond/dispute
  const recipientId = await getCounterpartyUserId(pickup, actorRole);
  if (recipientId) {
    await notify(recipientId, {
      type: NOTIFICATION_TYPES.PICKUP_NO_SHOW,
      i18nKey: 'notifications.pickupNoShow',
      params: { transferCode: transfer.transferCode },
      title: 'Missed Pickup Reported',
      message: `A missed pickup was recorded for handover ${transfer.transferCode}. If this is inaccurate, you can review or dispute it in MediBridge.`,
      link: getLinkForRole(culpritRole, transfer._id),
      push: true,
    });
  }

  if (shouldFlagAdmins) {
    const admins = await User.find({ role: ROLES.ADMIN, accountStatus: 'active' })
      .select('_id')
      .lean();
    if (admins.length > 0) {
      await notifyMany(
        admins.map((a) => a._id),
        {
          type: NOTIFICATION_TYPES.PICKUP_NO_SHOW,
          i18nKey: 'notifications.pickupNoShowAdminFlag',
          params: {
            transferCode: transfer.transferCode,
            count: totalIn60Days,
            partyRole: culpritRole,
          },
          title: 'Repeated No-Show Flag (Review Only)',
          message: `Handover ${transfer.transferCode} marked ${totalIn60Days} missed pickups in the last 60 days. Manual review recommended; no automatic action taken.`,
          link: '/admin/handovers',
          push: true,
        }
      );
    }
    await recordAuditLog({
      userId: user._id,
      action: AUDIT_ACTIONS.PICKUP_NO_SHOW_FLAGGED,
      req,
      meta: {
        pickupCode: pickup.pickupCode,
        culpritRole,
        countIn60Days: totalIn60Days,
      },
    });
  }

  await recordAuditLog({
    userId: user._id,
    action: AUDIT_ACTIONS.PICKUP_NO_SHOW_REPORTED,
    req,
    meta: {
      pickupCode: pickup.pickupCode,
      transferId: transfer._id,
      culpritRole,
      reasonCode,
      countIn60Days: totalIn60Days,
    },
  });

  return serializePickupView(pickup, transfer, { now });
}

/**
 * Generates minimal, privacy-safe RFC 5545 ICS calendar event for confirmed pickup ONLY.
 * Strictly contains title ("MediBridge handover TRF-..."), UTC timestamps, and internal link.
 * ZERO address, ZERO phone, ZERO PII.
 */
export async function generatePickupIcs({ transferId, user }) {
  const { transfer, actorRole } = await resolveTransferAccess(transferId, user);
  const pickup = await Pickup.findOne({ transferId: transfer._id });

  if (
    !pickup ||
    pickup.status !== PICKUP_STATUS.CONFIRMED ||
    !pickup.confirmedSlot?.startAt ||
    !pickup.confirmedSlot?.endAt
  ) {
    throw new ApiError(409, 'Calendar export is available only when a pickup slot is confirmed.');
  }

  const fmtUtc = (d) =>
    new Date(d)
      .toISOString()
      .replace(/[-:]/g, '')
      .replace(/\.\d{3}Z$/, 'Z');

  const clientBase = (env.CLIENT_URL || 'https://medi-bridge-taupe.vercel.app').replace(/\/+$/, '');
  const link = `${clientBase}${getLinkForRole(actorRole, transfer._id)}`;
  const summary = `MediBridge handover ${transfer.transferCode}`;

  const ics = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//MediBridge//Pickup Scheduler//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${pickup.pickupCode}@medibridge.local`,
    `DTSTAMP:${fmtUtc(new Date())}`,
    `DTSTART:${fmtUtc(pickup.confirmedSlot.startAt)}`,
    `DTEND:${fmtUtc(pickup.confirmedSlot.endAt)}`,
    `SUMMARY:${summary}`,
    `DESCRIPTION:Scheduled MediBridge handover (${transfer.transferCode}). Open ${link} for QR pass verification.`,
    `URL:${link}`,
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ].join('\r\n');

  return {
    filename: `handover-${transfer.transferCode}.ics`,
    content: ics,
  };
}

/**
 * GET /api/pickups/my?status=&page=&limit=
 */
export async function listMyPickups({ user, status = 'all', page = 1, limit = 10, now = new Date() }) {
  const query = {};
  if (user.role === ROLES.DONOR) {
    query.donorId = user._id;
  } else if (user.role === ROLES.NGO && user.organizationId) {
    query.organizationId = user.organizationId;
  } else {
    return { items: [], pagination: { page, limit, total: 0, totalPages: 0 } };
  }

  if (status === 'upcoming') {
    query.status = PICKUP_STATUS.CONFIRMED;
    query['confirmedSlot.endAt'] = { $gte: now };
  } else if (status && status !== 'all') {
    query.status = status;
  }

  const skip = (page - 1) * limit;
  const sortOrder =
    status === 'upcoming' ? { 'confirmedSlot.startAt': 1 } : { updatedAt: -1 };

  const [total, pickups] = await Promise.all([
    Pickup.countDocuments(query),
    Pickup.find(query)
      .sort(sortOrder)
      .skip(skip)
      .limit(limit)
      .populate('transferId', 'transferCode status')
      .populate('organizationId', 'name city')
      .populate('donorId', 'name')
      .lean(),
  ]);

  const items = pickups.map((p) => ({
    ...p,
    transferCode: p.transferId?.transferCode || null,
    transferStatus: p.transferId?.status || null,
    transferId: p.transferId?._id ? String(p.transferId._id) : String(p.transferId),
    organizationName: p.organizationId?.name || null,
    organizationCity: p.organizationId?.city || null,
    donorFirstName: p.donorId?.name ? p.donorId.name.split(' ')[0] : null,
    donorId: p.donorId?._id ? String(p.donorId._id) : String(p.donorId),
    organizationId: p.organizationId?._id
      ? String(p.organizationId._id)
      : String(p.organizationId),
  }));

  return {
    items,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
}

/**
 * GET /api/admin/pickups?status=&noShow=true
 */
export async function listAdminPickups({ status, noShow, page = 1, limit = 15, now = new Date() }) {
  const query = {};
  if (status) {
    query.status = status;
  } else if (noShow === 'true') {
    query.status = { $in: [PICKUP_STATUS.NO_SHOW_DONOR, PICKUP_STATUS.NO_SHOW_ORG] };
  }

  const skip = (page - 1) * limit;
  const lookbackStart = new Date(
    now.getTime() - PICKUP_POLICY.NO_SHOW_LOOKBACK_DAYS * 24 * 60 * 60 * 1000
  );

  const [total, rows, donorNoShowAgg, orgNoShowAgg] = await Promise.all([
    Pickup.countDocuments(query),
    Pickup.find(query)
      .sort({ updatedAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate('transferId', 'transferCode status')
      .populate('organizationId', 'name city')
      .populate('donorId', 'name')
      .lean(),
    Pickup.aggregate([
      {
        $match: {
          status: PICKUP_STATUS.NO_SHOW_DONOR,
          'noShow.at': { $gte: lookbackStart },
        },
      },
      { $group: { _id: '$donorId', count: { $sum: 1 } } },
    ]),
    Pickup.aggregate([
      {
        $match: {
          status: PICKUP_STATUS.NO_SHOW_ORG,
          'noShow.at': { $gte: lookbackStart },
        },
      },
      { $group: { _id: '$organizationId', count: { $sum: 1 } } },
    ]),
  ]);

  const donorCounts = Object.fromEntries(donorNoShowAgg.map((d) => [String(d._id), d.count]));
  const orgCounts = Object.fromEntries(orgNoShowAgg.map((o) => [String(o._id), o.count]));

  const items = rows.map((row) => {
    const dId = String(row.donorId?._id || row.donorId);
    const oId = String(row.organizationId?._id || row.organizationId);
    return {
      ...row,
      transferCode: row.transferId?.transferCode || null,
      transferStatus: row.transferId?.status || null,
      donorName: row.donorId?.name || null,
      organizationName: row.organizationId?.name || null,
      noShowCounters60d: {
        donor: donorCounts[dId] || 0,
        organization: orgCounts[oId] || 0,
      },
    };
  });

  return {
    items,
    summary: {
      donorNoShow60dTotal: donorNoShowAgg.reduce((acc, d) => acc + d.count, 0),
      orgNoShow60dTotal: orgNoShowAgg.reduce((acc, o) => acc + o.count, 0),
      flaggedAccounts60d:
        donorNoShowAgg.filter((d) => d.count >= PICKUP_POLICY.NO_SHOW_FLAG_THRESHOLD).length +
        orgNoShowAgg.filter((o) => o.count >= PICKUP_POLICY.NO_SHOW_FLAG_THRESHOLD).length,
    },
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
}

/**
 * Propagates transfer completion -> pickup completed.
 */
export async function markPickupCompletedForTransfer(
  transferId,
  { by = null, at = new Date(), session = null } = {}
) {
  const pickup = await Pickup.findOne({ transferId }).session(session);
  if (!pickup || pickup.status === PICKUP_STATUS.COMPLETED) return pickup;

  pickup.status = PICKUP_STATUS.COMPLETED;
  pickup.proposals = [];
  pickup.activeRoundBy = null;
  pickup.history.push({
    status: PICKUP_STATUS.COMPLETED,
    by,
    role: 'system',
    note: 'Handover finalized and receipt completed',
    at,
  });
  await pickup.save({ session });
  return pickup;
}

/**
 * Propagates transfer/claim cancellation -> pickup cancelled & notifies counterparty if needed.
 */
export async function cancelPickupForTransfer(
  transferId,
  { by = null, reason = '', at = new Date(), notifyParties = false, session = null } = {}
) {
  const pickup = await Pickup.findOne({ transferId }).session(session);
  if (!pickup) return null;
  if ([PICKUP_STATUS.COMPLETED, PICKUP_STATUS.CANCELLED].includes(pickup.status)) {
    return pickup;
  }

  pickup.status = PICKUP_STATUS.CANCELLED;
  pickup.proposals = [];
  pickup.activeRoundBy = null;
  pickup.history.push({
    status: PICKUP_STATUS.CANCELLED,
    by,
    role: by ? 'user' : 'system',
    note: reason || 'Match or transfer cancelled',
    at,
  });
  await pickup.save({ session });

  if (notifyParties && !session) {
    const ngoUserId = await getOrganizationUserId(pickup.organizationId);
    const targets = [pickup.donorId, ngoUserId].filter(
      (id) => id && (!by || !id.equals(by))
    );
    for (const targetId of targets) {
      const targetRole = targetId.equals(pickup.donorId) ? 'donor' : 'ngo';
      await notify(targetId, {
        type: NOTIFICATION_TYPES.HANDOVER_CANCELLED,
        i18nKey: 'notifications.handoverCancelled',
        params: { pickupCode: pickup.pickupCode },
        title: 'Pickup Cancelled',
        message: `Scheduled pickup ${pickup.pickupCode} was cancelled along with the handover match.`,
        link: `/${targetRole}/handovers/${pickup.transferId}`,
        push: true,
      });
    }
  }

  return pickup;
}

/**
 * Hourly scheduled task processor:
 * - 24h reminders (between 2h..24h before startAt), sent at most once (remindersSent.h24At)
 * - 2h reminders (within 2h before startAt), sent at most once (remindersSent.h2At)
 * - No-show / completion check-in prompt (>= 2h after confirmedSlot.endAt), sent once (promptSentAt)
 * Generic reminder text: NO address or PII.
 */
export async function processHourlyPickupTasks({ now = new Date(), dryRun = false } = {}) {
  const h2Boundary = new Date(now.getTime() + 2 * 60 * 60 * 1000);
  const h24Boundary = new Date(now.getTime() + 24 * 60 * 60 * 1000);
  const promptThreshold = new Date(
    now.getTime() - PICKUP_POLICY.NO_SHOW_PROMPT_AFTER_HOURS * 60 * 60 * 1000
  );

  const reminderStats = { h24Sent: 0, h2Sent: 0, sent: 0 };
  const promptStats = { flagged: 0 };

  // 1) 24-hour reminders (> 2h and <= 24h before startAt)
  const h24Candidates = await Pickup.find({
    status: PICKUP_STATUS.CONFIRMED,
    'remindersSent.h24At': null,
    'confirmedSlot.startAt': { $gt: h2Boundary, $lte: h24Boundary },
  })
    .select('_id transferId donorId organizationId pickupCode confirmedSlot')
    .lean();

  if (dryRun) {
    reminderStats.h24Sent = h24Candidates.length;
  } else {
    for (const row of h24Candidates) {
      const locked = await Pickup.findOneAndUpdate(
        { _id: row._id, status: PICKUP_STATUS.CONFIRMED, 'remindersSent.h24At': null },
        { $set: { 'remindersSent.h24At': now } },
        { returnDocument: 'after' }
      );
      if (!locked) continue;

      const transfer = await Transfer.findById(row.transferId).select('transferCode status').lean();
      if (!transfer || !ACTIVE_TRANSFER_STATUSES.includes(transfer.status)) continue;

      const slotLabel = formatIstSlotLabel(row.confirmedSlot.startAt, row.confirmedSlot.endAt);
      const ngoUserId = await getOrganizationUserId(row.organizationId);
      const recipients = [
        { id: row.donorId, role: 'donor' },
        ...(ngoUserId ? [{ id: ngoUserId, role: 'ngo' }] : []),
      ];

      for (const rec of recipients) {
        await notify(rec.id, {
          type: NOTIFICATION_TYPES.PICKUP_REMINDER,
          i18nKey: 'notifications.pickupReminder24h',
          params: { transferCode: transfer.transferCode, slotLabel },
          title: 'Upcoming Handover Tomorrow',
          message: `Reminder: MediBridge handover ${transfer.transferCode} is scheduled for ${slotLabel}.`,
          link: `/${rec.role}/handovers/${row.transferId}`,
          push: true,
        });
      }
      reminderStats.h24Sent += 1;
    }
  }

  // 2) 2-hour reminders (> now and <= now + 2h)
  const h2Candidates = await Pickup.find({
    status: PICKUP_STATUS.CONFIRMED,
    'remindersSent.h2At': null,
    'confirmedSlot.startAt': { $gt: now, $lte: h2Boundary },
  })
    .select('_id transferId donorId organizationId pickupCode confirmedSlot')
    .lean();

  if (dryRun) {
    reminderStats.h2Sent = h2Candidates.length;
  } else {
    for (const row of h2Candidates) {
      const locked = await Pickup.findOneAndUpdate(
        { _id: row._id, status: PICKUP_STATUS.CONFIRMED, 'remindersSent.h2At': null },
        { $set: { 'remindersSent.h2At': now } },
        { returnDocument: 'after' }
      );
      if (!locked) continue;

      const transfer = await Transfer.findById(row.transferId).select('transferCode status').lean();
      if (!transfer || !ACTIVE_TRANSFER_STATUSES.includes(transfer.status)) continue;

      const slotLabel = formatIstSlotLabel(row.confirmedSlot.startAt, row.confirmedSlot.endAt);
      const ngoUserId = await getOrganizationUserId(row.organizationId);
      const recipients = [
        { id: row.donorId, role: 'donor' },
        ...(ngoUserId ? [{ id: ngoUserId, role: 'ngo' }] : []),
      ];

      for (const rec of recipients) {
        await notify(rec.id, {
          type: NOTIFICATION_TYPES.PICKUP_REMINDER,
          i18nKey: 'notifications.pickupReminder2h',
          params: { transferCode: transfer.transferCode, slotLabel },
          title: 'Handover Starting Soon (2h)',
          message: `Reminder: MediBridge handover ${transfer.transferCode} starts soon (${slotLabel}). Bring your QR pass.`,
          link: `/${rec.role}/handovers/${row.transferId}`,
          push: true,
        });
      }
      reminderStats.h2Sent += 1;
    }
  }

  reminderStats.sent = reminderStats.h24Sent + reminderStats.h2Sent;

  // 3) Post-meeting prompt ("Did the handover happen?") after endAt + 2h
  const promptCandidates = await Pickup.find({
    status: PICKUP_STATUS.CONFIRMED,
    promptSentAt: null,
    'confirmedSlot.endAt': { $lte: promptThreshold },
  })
    .select('_id transferId donorId organizationId pickupCode')
    .lean();

  if (dryRun) {
    promptStats.flagged = promptCandidates.length;
  } else {
    for (const row of promptCandidates) {
      const transfer = await Transfer.findById(row.transferId).select('transferCode status').lean();
      if (!transfer || transfer.status === TRANSFER_STATUS.COMPLETED) continue;
      if (transfer.status === TRANSFER_STATUS.CANCELLED) continue;

      const locked = await Pickup.findOneAndUpdate(
        { _id: row._id, status: PICKUP_STATUS.CONFIRMED, promptSentAt: null },
        { $set: { promptSentAt: now } },
        { returnDocument: 'after' }
      );
      if (!locked) continue;

      const ngoUserId = await getOrganizationUserId(row.organizationId);
      const recipients = [
        { id: row.donorId, role: 'donor' },
        ...(ngoUserId ? [{ id: ngoUserId, role: 'ngo' }] : []),
      ];

      for (const rec of recipients) {
        await notify(rec.id, {
          type: NOTIFICATION_TYPES.PICKUP_PROMPT,
          i18nKey: 'notifications.pickupPrompt',
          params: { transferCode: transfer.transferCode },
          title: 'Did the handover happen?',
          message: `Your scheduled pickup window for handover ${transfer.transferCode} has ended. Confirm QR completion, reschedule, or report an issue.`,
          link: `/${rec.role}/handovers/${row.transferId}`,
          push: true,
        });
      }
      promptStats.flagged += 1;
    }
  }

  return {
    pickupReminders: reminderStats,
    noShowPrompts: promptStats,
  };
}

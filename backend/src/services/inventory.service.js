import mongoose from 'mongoose';
import PDFDocument from 'pdfkit';
import { DateTime } from 'luxon';
import InventoryLot from '../models/InventoryLot.js';
import InventoryMovement from '../models/InventoryMovement.js';
import Medicine from '../models/Medicine.js';
import Organization from '../models/Organization.js';
import Transfer from '../models/Transfer.js';
import User from '../models/User.js';
import ApiError from '../utils/ApiError.js';
import { assertNoPiiInText } from '../utils/piiFilter.js';
import { TIMEZONE, nowIST, startOfDayIST } from '../utils/dates.js';
import {
  AUDIT_ACTIONS,
  CUSTODY_EVENT_TYPES,
  EXPIRY_THRESHOLDS,
  INVENTORY_AGE_BANDS,
  INVENTORY_LOT_STATUS,
  INVENTORY_MOVEMENT_TYPES,
  INVENTORY_REVERSAL_WINDOW_HOURS,
  MEDICINE_UNIT,
  NOTIFICATION_TYPES,
  PRIORITY_LEVELS,
  ROLES,
  TRANSFER_ITEM_STATUS,
} from '../config/constants.js';
import {
  calculatePriority,
  getDaysLeft,
  getExpiryLabel,
  isExpired,
} from './expiry.service.js';
import { recordEvent } from './custody.service.js';
import recordAuditLog from './audit.service.js';
import { notify } from './notification.service.js';
import { createOrgWriteOffDisposalRecord } from './disposal.service.js';
import { sanitizeCsvCell } from './report.service.js';
import { normalizeMedicineName } from '../utils/geo.js';
import logger from '../utils/logger.js';
import { withTransaction, createDoc } from '../utils/withTransaction.js';

const REVERSAL_WINDOW_MS = INVENTORY_REVERSAL_WINDOW_HOURS * 60 * 60 * 1000;
const CLOCK_SKEW_TOLERANCE_MS = 60 * 1000;

function escapeRegex(str = '') {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function getISTMonthBounds(now = new Date()) {
  const dt = nowIST(now);
  return {
    start: dt.startOf('month').toJSDate(),
    end: dt.endOf('month').toJSDate(),
  };
}

function getISTDayEndOffset(now = new Date(), days = 0) {
  return nowIST(now).plus({ days }).endOf('day').toJSDate();
}

function formatIST(date) {
  if (!date) return 'N/A';
  return DateTime.fromJSDate(new Date(date)).setZone(TIMEZONE).toFormat('dd-MM-yyyy HH:mm');
}

function decorateInventoryLot(lot, now = new Date()) {
  const obj = lot?.toObject ? lot.toObject() : { ...lot };
  const daysLeft = getDaysLeft(obj.expiryDate, now);
  const expired = isExpired(obj.expiryDate, now);
  const priority = calculatePriority(obj.expiryDate, now);
  const effectiveStatus =
    obj.qtyRemaining <= 0
      ? INVENTORY_LOT_STATUS.EMPTY
      : expired
        ? INVENTORY_LOT_STATUS.EXPIRED_STOCK
        : INVENTORY_LOT_STATUS.IN_STOCK;

  return {
    ...obj,
    status: effectiveStatus,
    daysLeft,
    isExpired: expired,
    priority,
    expiryLabel: getExpiryLabel(obj.expiryDate, now),
    expiringSoon: !expired && obj.qtyRemaining > 0 && daysLeft <= EXPIRY_THRESHOLDS.critical,
  };
}

function buildLotPriorityFilter(priority, now = new Date()) {
  const todayStart = startOfDayIST(now);
  const criticalEnd = getISTDayEndOffset(now, EXPIRY_THRESHOLDS.critical);
  const highEnd = getISTDayEndOffset(now, EXPIRY_THRESHOLDS.high);
  const mediumEnd = getISTDayEndOffset(now, EXPIRY_THRESHOLDS.medium);

  if (priority === PRIORITY_LEVELS.CRITICAL) {
    return { expiryDate: { $gte: todayStart, $lte: criticalEnd } };
  }
  if (priority === PRIORITY_LEVELS.HIGH) {
    return { expiryDate: { $gt: criticalEnd, $lte: highEnd } };
  }
  if (priority === PRIORITY_LEVELS.MEDIUM) {
    return { expiryDate: { $gt: highEnd, $lte: mediumEnd } };
  }
  if (priority === PRIORITY_LEVELS.NORMAL) {
    return { expiryDate: { $gt: mediumEnd } };
  }
  return { expiryDate: { $gte: todayStart } };
}

/**
 * Ensures expired in-stock lots reflect `expired_stock` status without ever altering qtyRemaining.
 */
export async function syncExpiredLots({ organizationId = null, now = new Date() } = {}) {
  const todayStart = startOfDayIST(now);
  const filter = {
    status: INVENTORY_LOT_STATUS.IN_STOCK,
    qtyRemaining: { $gt: 0 },
    expiryDate: { $lt: todayStart },
  };
  if (organizationId) {
    filter.organizationId = organizationId;
  }
  return InventoryLot.updateMany(filter, {
    $set: { status: INVENTORY_LOT_STATUS.EXPIRED_STOCK },
  });
}

/**
 * Resolves the verified organization document owned by the current NGO user.
 */
export async function resolveVerifiedOrgForUser(user) {
  if (!user?._id) {
    throw new ApiError(401, 'Authentication required.');
  }
  if (user.role !== ROLES.NGO) {
    throw new ApiError(403, 'Only NGO accounts can access organization inventory.');
  }

  let org = null;
  if (user.organizationId) {
    org = await Organization.findById(user.organizationId);
  }
  if (!org) {
    org = await Organization.findOne({ ownerId: user._id });
  }
  if (!org) {
    throw new ApiError(404, 'Organization profile not found for your account.');
  }
  if (org.verificationStatus !== 'verified') {
    throw new ApiError(403, 'Your organization must be verified to manage inventory.');
  }
  return org;
}

/**
 * Idempotently creates an InventoryLot and its initial `received` InventoryMovement
 * when a medicine line is received during handover (or during backfill).
 */
export async function ensureLotForReceivedTransferItem({
  transfer,
  transferItem,
  medicine = null,
  quantity = null,
  receivedAt = null,
  actorUserId = null,
  now = new Date(),
  session = null,
} = {}) {
  const organizationId = transfer?.organizationId?._id || transfer?.organizationId;
  const medicineCode = transferItem?.medicineCode;
  if (!organizationId || !medicineCode) {
    return { lot: null, created: false };
  }

  const lotQuery = InventoryLot.findOne({ organizationId, medicineCode });
  if (session) lotQuery.session(session);
  let lot = await lotQuery;
  let created = false;

  const qty = Number(
    quantity ?? transferItem.receivedQuantity ?? transferItem.snapshot?.quantity ?? 0
  );
  if (!Number.isFinite(qty) || qty < 1) {
    return { lot: lot || null, created: false };
  }

  const resolvedReceivedAt = receivedAt
    ? new Date(receivedAt)
    : transferItem.receivedAt
      ? new Date(transferItem.receivedAt)
      : transfer.completedAt
        ? new Date(transfer.completedAt)
        : new Date(now);

  if (!lot) {
    let medDoc = medicine;
    if (!medDoc && transferItem.medicineId) {
      const mQ = Medicine.findById(transferItem.medicineId)
        .select('genericName manufacturer expiryDate batchNumber unit name')
        .lean();
      if (session) mQ.session(session);
      medDoc = await mQ;
    }

    const expiryDate = transferItem.snapshot?.expiryDate || medDoc?.expiryDate;
    const lotName = transferItem.snapshot?.name || medDoc?.name || 'Medicine';
    const initialStatus = isExpired(expiryDate, now)
      ? INVENTORY_LOT_STATUS.EXPIRED_STOCK
      : INVENTORY_LOT_STATUS.IN_STOCK;

    const lotPayload = {
      organizationId,
      transferId: transfer._id,
      medicineId: transferItem.medicineId || medDoc?._id || null,
      medicineCode,
      name: lotName,
      nameNormalized: normalizeMedicineName(lotName) || lotName.toLowerCase().trim(),
      genericName: medDoc?.genericName || '',
      manufacturer: medDoc?.manufacturer || '',
      batchNumber: String(
        transferItem.snapshot?.batchNumber || medDoc?.batchNumber || 'UNKNOWN'
      ).toUpperCase(),
      expiryDate,
      unit: transferItem.snapshot?.unit || medDoc?.unit || MEDICINE_UNIT.STRIP,
      qtyReceived: qty,
      qtyRemaining: qty,
      receivedAt: resolvedReceivedAt,
      status: initialStatus,
    };

    try {
      lot = await createDoc(InventoryLot, lotPayload, session);
      created = true;
    } catch (err) {
      if (err?.code === 11000 && !session) {
        lot = await InventoryLot.findOne({ organizationId, medicineCode });
      } else {
        throw err;
      }
    }
  }

  if (lot) {
    const existsQuery = InventoryMovement.exists({
      lotId: lot._id,
      type: INVENTORY_MOVEMENT_TYPES.RECEIVED,
    });
    if (session) existsQuery.session(session);
    const existingReceivedMovement = await existsQuery;
    if (!existingReceivedMovement) {
      const resolvedActorId =
        actorUserId ||
        transferItem.receivedBy ||
        transfer.receivedByUserId ||
        transfer.donorId;
      await createDoc(
        InventoryMovement,
        {
          lotId: lot._id,
          organizationId,
          type: INVENTORY_MOVEMENT_TYPES.RECEIVED,
          quantity: lot.qtyReceived,
          balanceAfter: lot.qtyReceived,
          actorUserId: resolvedActorId,
          at: resolvedReceivedAt,
        },
        session
      );
    }
  }

  return { lot, created };
}

/**
 * Idempotently creates InventoryLots and initial movements for all already-received transfer items.
 */
export async function backfillInventoryFromTransfers({
  actorUserId = null,
  now = new Date(),
} = {}) {
  const transfers = await Transfer.find({
    'items.status': TRANSFER_ITEM_STATUS.RECEIVED,
  }).lean();

  let scannedItems = 0;
  let createdLots = 0;
  let existingLots = 0;

  for (const transfer of transfers) {
    for (const item of transfer.items || []) {
      if (item.status !== TRANSFER_ITEM_STATUS.RECEIVED) continue;
      scannedItems += 1;
      const result = await ensureLotForReceivedTransferItem({
        transfer,
        transferItem: item,
        receivedAt: item.receivedAt || transfer.completedAt || transfer.updatedAt,
        actorUserId: item.receivedBy || transfer.receivedByUserId,
        now,
      });
      if (result.created) createdLots += 1;
      else if (result.lot) existingLots += 1;
    }
  }

  if (actorUserId && createdLots > 0) {
    await recordAuditLog({
      action: AUDIT_ACTIONS.INVENTORY_BACKFILLED,
      userId: actorUserId,
      meta: { scannedTransfers: transfers.length, scannedItems, createdLots, existingLots },
    });
  }

  return {
    scannedTransfers: transfers.length,
    scannedItems,
    createdLots,
    existingLots,
  };
}

/**
 * Returns live summary metrics for one verified NGO's inventory.
 */
export async function getInventorySummary({ organizationId, now = new Date() }) {
  await syncExpiredLots({ organizationId, now });

  const lots = await InventoryLot.find({ organizationId }).lean();
  const { start: monthStart, end: monthEnd } = getISTMonthBounds(now);

  let unitsInStock = 0;
  let totalUnitsReceived = 0;
  let inStockLots = 0;
  let emptyLots = 0;
  let expiredStockLots = 0;
  let expiredStockUnits = 0;
  let expiringWithin30Units = 0;
  let expiringWithin30Lots = 0;
  let urgentExpiringUnits = 0;
  let urgentExpiringLots = 0;
  let highExpiringUnits = 0;
  let highExpiringLots = 0;

  for (const lot of lots) {
    totalUnitsReceived += Number(lot.qtyReceived || 0);
    const remaining = Number(lot.qtyRemaining || 0);
    if (remaining <= 0) {
      emptyLots += 1;
      continue;
    }

    if (isExpired(lot.expiryDate, now)) {
      expiredStockLots += 1;
      expiredStockUnits += remaining;
      continue;
    }

    inStockLots += 1;
    unitsInStock += remaining;

    const daysLeft = getDaysLeft(lot.expiryDate, now);
    if (daysLeft <= 7) {
      urgentExpiringLots += 1;
      urgentExpiringUnits += remaining;
      expiringWithin30Lots += 1;
      expiringWithin30Units += remaining;
    } else if (daysLeft <= EXPIRY_THRESHOLDS.critical) {
      highExpiringLots += 1;
      highExpiringUnits += remaining;
      expiringWithin30Lots += 1;
      expiringWithin30Units += remaining;
    }
  }

  const monthMovements = await InventoryMovement.find({
    organizationId,
    at: { $gte: monthStart, $lte: monthEnd },
    type: {
      $in: [
        INVENTORY_MOVEMENT_TYPES.DISPENSED,
        INVENTORY_MOVEMENT_TYPES.WRITTEN_OFF,
        INVENTORY_MOVEMENT_TYPES.REVERSAL,
      ],
    },
  })
    .select('type quantity reversalOfId')
    .lean();

  const reversedIds = monthMovements
    .filter((m) => m.type === INVENTORY_MOVEMENT_TYPES.REVERSAL && m.reversalOfId)
    .map((m) => m.reversalOfId);

  const reversedOriginals = reversedIds.length
    ? await InventoryMovement.find({ _id: { $in: reversedIds } })
        .select('type quantity')
        .lean()
    : [];

  let dispensedThisMonth = 0;
  let writtenOffThisMonth = 0;
  for (const mv of monthMovements) {
    if (mv.type === INVENTORY_MOVEMENT_TYPES.DISPENSED) dispensedThisMonth += mv.quantity;
    if (mv.type === INVENTORY_MOVEMENT_TYPES.WRITTEN_OFF) writtenOffThisMonth += mv.quantity;
  }
  for (const orig of reversedOriginals) {
    if (orig.type === INVENTORY_MOVEMENT_TYPES.DISPENSED) {
      dispensedThisMonth = Math.max(0, dispensedThisMonth - orig.quantity);
    } else if (orig.type === INVENTORY_MOVEMENT_TYPES.WRITTEN_OFF) {
      writtenOffThisMonth = Math.max(0, writtenOffThisMonth - orig.quantity);
    }
  }

  return {
    unitsInStock,
    totalUnitsReceived,
    totalLots: lots.length,
    inStockLots,
    emptyLots,
    expiredStockLots,
    expiredStockUnits,
    expiringWithin30Days: {
      lots: expiringWithin30Lots,
      units: expiringWithin30Units,
      byPriority: {
        within7Days: { lots: urgentExpiringLots, units: urgentExpiringUnits },
        within30Days: { lots: highExpiringLots, units: highExpiringUnits },
      },
    },
    dispensedThisMonth,
    writtenOffThisMonth,
  };
}

/**
 * Lists inventory lots for an NGO with filters, live tab counts, and FEFO sorting.
 */
export async function listInventoryLots({ organizationId, query = {}, now = new Date() }) {
  await syncExpiredLots({ organizationId, now });

  const { status = 'all', search = '', priority = null, page = 1, limit = 15 } = query;
  const todayStart = startOfDayIST(now);
  const in30DaysEnd = getISTDayEndOffset(now, EXPIRY_THRESHOLDS.critical);

  const baseFilter = { organizationId };

  const [allCount, inStockCount, expiringSoonCount, expiredCount, emptyCount] =
    await Promise.all([
      InventoryLot.countDocuments(baseFilter),
      InventoryLot.countDocuments({
        ...baseFilter,
        status: INVENTORY_LOT_STATUS.IN_STOCK,
        qtyRemaining: { $gt: 0 },
      }),
      InventoryLot.countDocuments({
        ...baseFilter,
        status: INVENTORY_LOT_STATUS.IN_STOCK,
        qtyRemaining: { $gt: 0 },
        expiryDate: { $gte: todayStart, $lte: in30DaysEnd },
      }),
      InventoryLot.countDocuments({
        ...baseFilter,
        status: INVENTORY_LOT_STATUS.EXPIRED_STOCK,
        qtyRemaining: { $gt: 0 },
      }),
      InventoryLot.countDocuments({
        ...baseFilter,
        $or: [{ status: INVENTORY_LOT_STATUS.EMPTY }, { qtyRemaining: 0 }],
      }),
    ]);

  const filter = { ...baseFilter };
  if (status === INVENTORY_LOT_STATUS.IN_STOCK) {
    filter.status = INVENTORY_LOT_STATUS.IN_STOCK;
    filter.qtyRemaining = { $gt: 0 };
  } else if (status === 'expiring_soon') {
    filter.status = INVENTORY_LOT_STATUS.IN_STOCK;
    filter.qtyRemaining = { $gt: 0 };
    filter.expiryDate = { $gte: todayStart, $lte: in30DaysEnd };
  } else if (status === 'expired' || status === INVENTORY_LOT_STATUS.EXPIRED_STOCK) {
    filter.status = INVENTORY_LOT_STATUS.EXPIRED_STOCK;
    filter.qtyRemaining = { $gt: 0 };
  } else if (status === INVENTORY_LOT_STATUS.EMPTY) {
    filter.$or = [{ status: INVENTORY_LOT_STATUS.EMPTY }, { qtyRemaining: 0 }];
  }

  if (priority) {
    Object.assign(filter, buildLotPriorityFilter(priority, now));
  }

  if (search && search.trim()) {
    const regex = new RegExp(escapeRegex(search.trim()), 'i');
    const searchOr = [
      { name: regex },
      { genericName: regex },
      { manufacturer: regex },
      { batchNumber: regex },
      { medicineCode: regex },
    ];
    if (filter.$or) {
      filter.$and = [{ $or: filter.$or }, { $or: searchOr }];
      delete filter.$or;
    } else {
      filter.$or = searchOr;
    }
  }

  const total = await InventoryLot.countDocuments(filter);
  const skip = (page - 1) * limit;

  // FEFO order (earliest expiry first), then newest received
  const rawLots = await InventoryLot.find(filter)
    .sort({ expiryDate: 1, receivedAt: -1 })
    .skip(skip)
    .limit(limit)
    .lean();

  const lots = rawLots.map((lot) => decorateInventoryLot(lot, now));

  return {
    lots,
    tabCounts: {
      all: allCount,
      in_stock: inStockCount,
      expiring_soon: expiringSoonCount,
      expired_stock: expiredCount,
      empty: emptyCount,
    },
    pagination: {
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}

/**
 * Retrieves one lot and its full append-only movement history.
 */
export async function getInventoryLotDetail({ organizationId, lotId, now = new Date() }) {
  if (!mongoose.Types.ObjectId.isValid(lotId)) {
    throw new ApiError(404, 'Inventory lot not found.');
  }

  const lot = await InventoryLot.findById(lotId);
  if (!lot) {
    throw new ApiError(404, 'Inventory lot not found.');
  }
  if (String(lot.organizationId) !== String(organizationId)) {
    throw new ApiError(403, 'You are not authorized to access another organization’s inventory.');
  }

  await syncExpiredLots({ organizationId, now });
  const freshLot = await InventoryLot.findById(lotId).lean();

  const rawMovements = await InventoryMovement.find({ lotId: freshLot._id })
    .sort({ at: -1, _id: -1 })
    .populate('actorUserId', 'name role')
    .lean();

  const reversedMovementIds = new Set(
    rawMovements.filter((m) => m.reversalOfId).map((m) => String(m.reversalOfId))
  );

  const movements = rawMovements.map((mv) => {
    const isReversibleType =
      mv.type === INVENTORY_MOVEMENT_TYPES.DISPENSED ||
      mv.type === INVENTORY_MOVEMENT_TYPES.WRITTEN_OFF;
    const withinWindow =
      now.getTime() - new Date(mv.at).getTime() <= REVERSAL_WINDOW_MS;
    const alreadyReversed = reversedMovementIds.has(String(mv._id));
    return {
      ...mv,
      actorName: mv.actorUserId?.name || 'Staff',
      actorRole: mv.actorUserId?.role || ROLES.NGO,
      reversed: alreadyReversed,
      canReverse: Boolean(isReversibleType && withinWindow && !alreadyReversed),
    };
  });

  return {
    lot: decorateInventoryLot(freshLot, now),
    movements,
  };
}

/**
 * Dispenses units from an in-stock, unexpired lot atomically (prevents parallel oversell).
 */
export async function dispenseFromLot({
  lotId,
  organizationId,
  user,
  payload,
  now = new Date(),
}) {
  if (!mongoose.Types.ObjectId.isValid(lotId)) {
    throw new ApiError(404, 'Inventory lot not found.');
  }

  const lot = await InventoryLot.findById(lotId);
  if (!lot) {
    throw new ApiError(404, 'Inventory lot not found.');
  }
  if (String(lot.organizationId) !== String(organizationId)) {
    throw new ApiError(403, 'You are not authorized to dispense from another organization’s lot.');
  }

  assertNoPiiInText(payload.note, 'Dispense note');

  if (payload.practitionerConfirmed !== true) {
    throw new ApiError(422, 'Licensed practitioner oversight confirmation is required to dispense.');
  }

  const dispenseTime = payload.dispensedAt ? new Date(payload.dispensedAt) : new Date(now);
  if (dispenseTime.getTime() > now.getTime() + CLOCK_SKEW_TOLERANCE_MS) {
    throw new ApiError(422, 'Dispense date cannot be in the future.');
  }
  if (dispenseTime.getTime() < new Date(lot.receivedAt).getTime()) {
    throw new ApiError(422, 'Dispense date cannot be earlier than the lot received date.');
  }

  if (isExpired(lot.expiryDate, now) || lot.status === INVENTORY_LOT_STATUS.EXPIRED_STOCK) {
    await syncExpiredLots({ organizationId, now });
    throw new ApiError(
      409,
      'This lot has expired and cannot be dispensed. Please write off expired stock instead.'
    );
  }

  const qty = Number(payload.quantity);
  const todayStart = startOfDayIST(now);

  const { updatedLot, movement } = await withTransaction(
    async (session) => {
      const findOpts = { returnDocument: 'after', updatePipeline: true };
      if (session) findOpts.session = session;

      const lotDoc = await InventoryLot.findOneAndUpdate(
        {
          _id: lot._id,
          organizationId,
          status: INVENTORY_LOT_STATUS.IN_STOCK,
          qtyRemaining: { $gte: qty },
          expiryDate: { $gte: todayStart },
        },
        [
          {
            $set: {
              qtyRemaining: { $subtract: ['$qtyRemaining', qty] },
              status: {
                $cond: [
                  { $lte: [{ $subtract: ['$qtyRemaining', qty] }, 0] },
                  INVENTORY_LOT_STATUS.EMPTY,
                  INVENTORY_LOT_STATUS.IN_STOCK,
                ],
              },
            },
          },
        ],
        findOpts
      );

      if (!lotDoc) {
        const latest = await InventoryLot.findById(lot._id).lean();
        if (!latest || isExpired(latest.expiryDate, now)) {
          throw new ApiError(
            409,
            'This lot has expired and cannot be dispensed. Please write off expired stock instead.'
          );
        }
        throw new ApiError(
          409,
          `Insufficient remaining units to dispense ${qty}. Available stock: ${latest.qtyRemaining}.`
        );
      }

      const movDoc = await createDoc(
        InventoryMovement,
        {
          lotId: lotDoc._id,
          organizationId,
          type: INVENTORY_MOVEMENT_TYPES.DISPENSED,
          quantity: qty,
          balanceAfter: lotDoc.qtyRemaining,
          purpose: payload.purpose,
          ageBand: payload.ageBand || INVENTORY_AGE_BANDS.UNSPECIFIED,
          note: payload.note || '',
          practitionerConfirmed: true,
          actorUserId: user._id,
          at: dispenseTime,
        },
        session
      );

      if (lotDoc.medicineId) {
        await recordEvent({
          medicineId: lotDoc.medicineId,
          eventType: CUSTODY_EVENT_TYPES.DISPENSED,
          actor: { _id: user._id, role: user.role, organizationId },
          meta: {
            quantity: qty,
            remaining: lotDoc.qtyRemaining,
          },
          timestamp: dispenseTime,
          session,
        });
      }

      return { updatedLot: lotDoc, movement: movDoc };
    },
    { conflictMessage: 'Concurrent inventory update conflict. Please retry dispense.' }
  );

  await recordAuditLog({
    action: AUDIT_ACTIONS.INVENTORY_DISPENSED,
    userId: user._id,
    meta: {
      medicineCode: updatedLot.medicineCode,
      quantity: qty,
      balanceAfter: updatedLot.qtyRemaining,
      purpose: payload.purpose,
      ageBand: payload.ageBand || INVENTORY_AGE_BANDS.UNSPECIFIED,
    },
  });

  return {
    lot: decorateInventoryLot(updatedLot, now),
    movement,
  };
}

/**
 * Writes off remaining units (expired, damaged, recalled, returned, or other).
 */
export async function writeOffLot({
  lotId,
  organizationId,
  user,
  payload,
  now = new Date(),
}) {
  if (!mongoose.Types.ObjectId.isValid(lotId)) {
    throw new ApiError(404, 'Inventory lot not found.');
  }

  const lot = await InventoryLot.findById(lotId);
  if (!lot) {
    throw new ApiError(404, 'Inventory lot not found.');
  }
  if (String(lot.organizationId) !== String(organizationId)) {
    throw new ApiError(403, 'You are not authorized to write off another organization’s lot.');
  }

  assertNoPiiInText(payload.note, 'Write-off note');

  const writeOffTime = payload.writtenOffAt ? new Date(payload.writtenOffAt) : new Date(now);
  if (writeOffTime.getTime() > now.getTime() + CLOCK_SKEW_TOLERANCE_MS) {
    throw new ApiError(422, 'Write-off date cannot be in the future.');
  }
  if (writeOffTime.getTime() < new Date(lot.receivedAt).getTime()) {
    throw new ApiError(422, 'Write-off date cannot be earlier than the lot received date.');
  }

  const qty = Number(payload.quantity);
  const expiredLot = isExpired(lot.expiryDate, now);
  const nonEmptyNextStatus = expiredLot
    ? INVENTORY_LOT_STATUS.EXPIRED_STOCK
    : INVENTORY_LOT_STATUS.IN_STOCK;

  const { updatedLot, movement, disposalRecord, linkedDisposalRecordId } = await withTransaction(
    async (session) => {
      const findOpts = { returnDocument: 'after', updatePipeline: true };
      if (session) findOpts.session = session;

      const lotDoc = await InventoryLot.findOneAndUpdate(
        {
          _id: lot._id,
          organizationId,
          status: { $in: [INVENTORY_LOT_STATUS.IN_STOCK, INVENTORY_LOT_STATUS.EXPIRED_STOCK] },
          qtyRemaining: { $gte: qty },
        },
        [
          {
            $set: {
              qtyRemaining: { $subtract: ['$qtyRemaining', qty] },
              status: {
                $cond: [
                  { $lte: [{ $subtract: ['$qtyRemaining', qty] }, 0] },
                  INVENTORY_LOT_STATUS.EMPTY,
                  nonEmptyNextStatus,
                ],
              },
            },
          },
        ],
        findOpts
      );

      if (!lotDoc) {
        const latest = await InventoryLot.findById(lot._id).lean();
        throw new ApiError(
          409,
          `Insufficient remaining units to write off ${qty}. Available stock: ${latest?.qtyRemaining ?? 0}.`
        );
      }

      let dispId = payload.disposalRecordId || null;
      let dispDoc = null;
      if (payload.createDisposalRecord) {
        dispDoc = await createOrgWriteOffDisposalRecord({
          organizationId,
          user,
          lot: lotDoc,
          quantity: qty,
          method: payload.disposalMethod || 'other',
          disposalPointId: payload.disposalPointId || null,
          note: payload.note || '',
          declaredAt: writeOffTime,
          session,
        });
        dispId = dispDoc._id;
      }

      const movDoc = await createDoc(
        InventoryMovement,
        {
          lotId: lotDoc._id,
          organizationId,
          type: INVENTORY_MOVEMENT_TYPES.WRITTEN_OFF,
          quantity: qty,
          balanceAfter: lotDoc.qtyRemaining,
          reasonCode: payload.reasonCode,
          disposalRecordId: dispId,
          note: payload.note || '',
          practitionerConfirmed: false,
          actorUserId: user._id,
          at: writeOffTime,
        },
        session
      );

      if (lotDoc.medicineId) {
        await recordEvent({
          medicineId: lotDoc.medicineId,
          eventType: CUSTODY_EVENT_TYPES.WRITTEN_OFF,
          actor: { _id: user._id, role: user.role, organizationId },
          meta: {
            quantity: qty,
            remaining: lotDoc.qtyRemaining,
          },
          timestamp: writeOffTime,
          session,
        });
      }

      return {
        updatedLot: lotDoc,
        movement: movDoc,
        disposalRecord: dispDoc,
        linkedDisposalRecordId: dispId,
      };
    },
    { conflictMessage: 'Concurrent inventory write-off conflict. Please retry.' }
  );

  if (disposalRecord) {
    await recordAuditLog({
      userId: user._id,
      action: AUDIT_ACTIONS.DISPOSAL_RECORD_CREATED,
      meta: {
        recordId: String(disposalRecord._id),
        recordCode: disposalRecord.recordCode,
        actorType: 'organization',
        method: disposalRecord.method,
        medicineCode: updatedLot.medicineCode,
        quantity: qty,
      },
    });
  }

  await recordAuditLog({
    action: AUDIT_ACTIONS.INVENTORY_WRITTEN_OFF,
    userId: user._id,
    meta: {
      medicineCode: updatedLot.medicineCode,
      quantity: qty,
      balanceAfter: updatedLot.qtyRemaining,
      reasonCode: payload.reasonCode,
      hasDisposalRecord: Boolean(linkedDisposalRecordId),
    },
  });

  return {
    lot: decorateInventoryLot(updatedLot, now),
    movement,
    disposalRecord,
  };
}

/**
 * Reverses a dispensing or write-off movement within 48 hours via a compensating append-only entry.
 */
export async function reverseInventoryMovement({
  movementId,
  organizationId,
  user,
  payload = {},
  now = new Date(),
}) {
  if (!mongoose.Types.ObjectId.isValid(movementId)) {
    throw new ApiError(404, 'Inventory movement not found.');
  }

  const movement = await InventoryMovement.findById(movementId);
  if (!movement) {
    throw new ApiError(404, 'Inventory movement not found.');
  }
  if (String(movement.organizationId) !== String(organizationId)) {
    throw new ApiError(403, 'You are not authorized to reverse another organization’s movement.');
  }

  assertNoPiiInText(payload.note, 'Reversal note');

  if (
    movement.type !== INVENTORY_MOVEMENT_TYPES.DISPENSED &&
    movement.type !== INVENTORY_MOVEMENT_TYPES.WRITTEN_OFF
  ) {
    throw new ApiError(422, 'Only dispensed or written-off movements can be reversed.');
  }

  if (now.getTime() - new Date(movement.at).getTime() > REVERSAL_WINDOW_MS) {
    throw new ApiError(
      409,
      `Movements can only be reversed within ${INVENTORY_REVERSAL_WINDOW_HOURS} hours of creation.`
    );
  }

  const alreadyReversed = await InventoryMovement.exists({ reversalOfId: movement._id });
  if (alreadyReversed) {
    throw new ApiError(409, 'This movement has already been reversed.');
  }

  const lot = await InventoryLot.findOne({ _id: movement.lotId, organizationId });
  if (!lot) {
    throw new ApiError(404, 'Associated inventory lot not found.');
  }

  const nextStatus = isExpired(lot.expiryDate, now)
    ? INVENTORY_LOT_STATUS.EXPIRED_STOCK
    : INVENTORY_LOT_STATUS.IN_STOCK;

  const { updatedLot, reversalMovement } = await withTransaction(
    async (session) => {
      const findOpts = { returnDocument: 'after', updatePipeline: true };
      if (session) findOpts.session = session;

      const lotDoc = await InventoryLot.findOneAndUpdate(
        { _id: lot._id, organizationId },
        [
          {
            $set: {
              qtyRemaining: { $add: ['$qtyRemaining', movement.quantity] },
              status: nextStatus,
            },
          },
        ],
        findOpts
      );

      let revMov;
      try {
        revMov = await createDoc(
          InventoryMovement,
          {
            lotId: lotDoc._id,
            organizationId,
            type: INVENTORY_MOVEMENT_TYPES.REVERSAL,
            quantity: movement.quantity,
            balanceAfter: lotDoc.qtyRemaining,
            reversalOfId: movement._id,
            note: payload.note || `Reversal of ${movement.type} movement`,
            practitionerConfirmed: false,
            actorUserId: user._id,
            at: now,
          },
          session
        );
      } catch (err) {
        if (err?.code === 11000) {
          if (!session) {
            await InventoryLot.findOneAndUpdate(
              { _id: lot._id, organizationId, qtyRemaining: { $gte: movement.quantity } },
              [
                {
                  $set: {
                    qtyRemaining: { $subtract: ['$qtyRemaining', movement.quantity] },
                    status: {
                      $cond: [
                        { $lte: [{ $subtract: ['$qtyRemaining', movement.quantity] }, 0] },
                        INVENTORY_LOT_STATUS.EMPTY,
                        nextStatus,
                      ],
                    },
                  },
                },
              ],
              { updatePipeline: true }
            );
          }
          throw new ApiError(409, 'This movement has already been reversed.');
        }
        throw err;
      }

      return { updatedLot: lotDoc, reversalMovement: revMov };
    },
    { conflictMessage: 'Concurrent reversal conflict. Please retry.' }
  );

  await recordAuditLog({
    action: AUDIT_ACTIONS.INVENTORY_REVERSED,
    userId: user._id,
    meta: {
      lotId: String(updatedLot._id),
      medicineCode: updatedLot.medicineCode,
      reversedMovementId: String(movement._id),
      restoredQuantity: movement.quantity,
      balanceAfter: updatedLot.qtyRemaining,
    },
  });

  return {
    lot: decorateInventoryLot(updatedLot, now),
    reversalMovement,
  };
}

/**
 * Generates an anonymized CSV or English PDF inventory ledger report for one organization.
 */
export async function generateInventoryReport({
  organization,
  user,
  from,
  to,
  format = 'csv',
  res,
  now = new Date(),
}) {
  const defaultTo = nowIST(now).endOf('day').toJSDate();
  const defaultFrom = nowIST(now).minus({ days: 29 }).startOf('day').toJSDate();

  const fromDate = from ? startOfDayIST(from) : defaultFrom;
  const toDate = to ? nowIST(to).endOf('day').toJSDate() : defaultTo;

  if (fromDate > toDate) {
    throw new ApiError(422, 'Start date must be on or before end date.');
  }

  const movements = await InventoryMovement.find({
    organizationId: organization._id,
    at: { $gte: fromDate, $lte: toDate },
  })
    .sort({ at: -1 })
    .populate('lotId', 'medicineCode name batchNumber unit expiryDate')
    .lean();

  const filenameDate = nowIST(now).toFormat('yyyy-MM-dd');

  if (format === 'csv') {
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="medibridge-inventory-${filenameDate}.csv"`
    );
    res.write('\uFEFF');

    const headers = [
      'Date (IST)',
      'Medicine Code',
      'Medicine Name',
      'Batch Number',
      'Unit',
      'Movement Type',
      'Quantity',
      'Balance After',
      'Purpose / Reason',
      'Age Band',
      'Practitioner Confirmed',
      'Anonymized Note',
    ];
    res.write(headers.map(sanitizeCsvCell).join(',') + '\n');

    for (const mv of movements) {
      const lot = mv.lotId || {};
      const purposeOrReason = mv.purpose || mv.reasonCode || '-';
      const row = [
        formatIST(mv.at),
        lot.medicineCode || '',
        lot.name || '',
        lot.batchNumber || '',
        lot.unit || '',
        mv.type || '',
        mv.quantity ?? 0,
        mv.balanceAfter ?? 0,
        purposeOrReason,
        mv.ageBand || '-',
        mv.type === INVENTORY_MOVEMENT_TYPES.DISPENSED
          ? mv.practitionerConfirmed
            ? 'Yes'
            : 'No'
          : '-',
        mv.note || '',
      ];
      res.write(row.map(sanitizeCsvCell).join(',') + '\n');
    }

    res.end();
  } else {
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="medibridge-inventory-${filenameDate}.pdf"`
    );

    const doc = new PDFDocument({
      size: 'A4',
      margin: 40,
      bufferPages: true,
      info: {
        Title: `MediBridge Inventory Report - ${organization.name}`,
        Author: 'MediBridge Platform',
      },
    });
    doc.pipe(res);

    doc.fontSize(15).fillColor('#0d9488').text('MediBridge — Organization Inventory Report');
    doc.moveDown(0.3);
    doc
      .fontSize(9)
      .fillColor('#334155')
      .text(`Organization: ${organization.name}`)
      .text(`Period (IST): ${formatIST(fromDate)} to ${formatIST(toDate)}`)
      .text(`Generated (IST): ${formatIST(now)}`)
      .text(
        'Quantities use the units declared at donation. Anonymized operational ledger only; zero beneficiary PII stored.'
      );
    doc.moveDown(0.8);

    const summary = await getInventorySummary({ organizationId: organization._id, now });
    doc
      .fontSize(10)
      .fillColor('#0f172a')
      .text(
        `Current In-Stock Units: ${summary.unitsInStock}   |   Expiring <=30d Units: ${summary.expiringWithin30Days.units}   |   Expired Stock Units: ${summary.expiredStockUnits}   |   Movements Listed: ${movements.length}`
      );
    doc.moveDown(0.8);

    let y = doc.y;
    doc.fontSize(8).fillColor('#0284c7');
    doc.text('Date (IST)', 40, y);
    doc.text('Medicine', 120, y);
    doc.text('Batch', 245, y);
    doc.text('Type', 315, y);
    doc.text('Qty', 375, y);
    doc.text('Bal', 410, y);
    doc.text('Purpose/Reason', 445, y);
    y += 14;

    doc.fillColor('#1e293b');
    for (const mv of movements.slice(0, 400)) {
      if (y > 750) {
        doc.addPage();
        y = 50;
      }
      const lot = mv.lotId || {};
      doc.text(formatIST(mv.at).slice(0, 10), 40, y);
      doc.text(String(lot.name || '').slice(0, 22), 120, y);
      doc.text(String(lot.batchNumber || '-').slice(0, 12), 245, y);
      doc.text(mv.type || '-', 315, y);
      doc.text(String(mv.quantity ?? 0), 375, y);
      doc.text(String(mv.balanceAfter ?? 0), 410, y);
      doc.text(String(mv.purpose || mv.reasonCode || '-').slice(0, 20), 445, y);
      y += 13;
    }

    const pages = doc.bufferedPageRange().count;
    for (let i = 0; i < pages; i++) {
      doc.switchToPage(i);
      doc
        .fontSize(7)
        .fillColor('#94a3b8')
        .text(
          'MediBridge records stock for transparency; the organization is responsible for lawful dispensing.',
          40,
          790,
          { align: 'center', width: 515 }
        )
        .text(`Page ${i + 1} of ${pages}`, 40, 802, { align: 'center', width: 515 });
    }

    doc.end();
  }

  await recordAuditLog({
    action: AUDIT_ACTIONS.REPORT_GENERATED,
    userId: user._id,
    meta: {
      type: 'ngo-inventory',
      format,
      range: { from: fromDate.toISOString(), to: toDate.toISOString() },
      rowCount: movements.length,
    },
  });

  return movements.length;
}

/**
 * Admin platform-wide anonymized per-organization inventory overview (zero beneficiary data).
 */
export async function getAdminInventoryOverview({ query = {}, now = new Date() }) {
  await syncExpiredLots({ now });
  const { search = '', page = 1, limit = 20 } = query;

  const [lotAgg, mvAgg, reversals] = await Promise.all([
    InventoryLot.aggregate([
      {
        $group: {
          _id: '$organizationId',
          lotsCount: { $sum: 1 },
          unitsReceived: { $sum: '$qtyReceived' },
          unitsInStock: {
            $sum: {
              $cond: [{ $eq: ['$status', INVENTORY_LOT_STATUS.IN_STOCK] }, '$qtyRemaining', 0],
            },
          },
          expiredStockUnits: {
            $sum: {
              $cond: [
                { $eq: ['$status', INVENTORY_LOT_STATUS.EXPIRED_STOCK] },
                '$qtyRemaining',
                0,
              ],
            },
          },
        },
      },
    ]),
    InventoryMovement.aggregate([
      {
        $match: {
          type: {
            $in: [
              INVENTORY_MOVEMENT_TYPES.DISPENSED,
              INVENTORY_MOVEMENT_TYPES.WRITTEN_OFF,
            ],
          },
        },
      },
      {
        $group: {
          _id: { org: '$organizationId', type: '$type' },
          qty: { $sum: '$quantity' },
        },
      },
    ]),
    InventoryMovement.find({ type: INVENTORY_MOVEMENT_TYPES.REVERSAL, reversalOfId: { $ne: null } })
      .populate('reversalOfId', 'organizationId type quantity')
      .lean(),
  ]);

  const mvByOrg = new Map();
  for (const row of mvAgg) {
    const orgKey = String(row._id.org);
    const entry = mvByOrg.get(orgKey) || { dispensed: 0, writtenOff: 0 };
    if (row._id.type === INVENTORY_MOVEMENT_TYPES.DISPENSED) entry.dispensed += row.qty;
    if (row._id.type === INVENTORY_MOVEMENT_TYPES.WRITTEN_OFF) entry.writtenOff += row.qty;
    mvByOrg.set(orgKey, entry);
  }

  for (const rev of reversals) {
    const orig = rev.reversalOfId;
    if (!orig) continue;
    const orgKey = String(orig.organizationId || rev.organizationId);
    const entry = mvByOrg.get(orgKey) || { dispensed: 0, writtenOff: 0 };
    if (orig.type === INVENTORY_MOVEMENT_TYPES.DISPENSED) {
      entry.dispensed = Math.max(0, entry.dispensed - orig.quantity);
    } else if (orig.type === INVENTORY_MOVEMENT_TYPES.WRITTEN_OFF) {
      entry.writtenOff = Math.max(0, entry.writtenOff - orig.quantity);
    }
    mvByOrg.set(orgKey, entry);
  }

  const orgIds = lotAgg.map((r) => r._id);
  const orgDocs = orgIds.length
    ? await Organization.find({ _id: { $in: orgIds } })
        .select('name type city state verificationStatus')
        .lean()
    : [];
  const orgMap = new Map(orgDocs.map((o) => [String(o._id), o]));

  let rows = lotAgg.map((r) => {
    const orgKey = String(r._id);
    const org = orgMap.get(orgKey);
    const mv = mvByOrg.get(orgKey) || { dispensed: 0, writtenOff: 0 };
    return {
      organizationId: orgKey,
      name: org?.name || 'Organization',
      type: org?.type || 'ngo',
      city: org?.city || '',
      state: org?.state || '',
      lotsCount: r.lotsCount,
      unitsReceived: r.unitsReceived,
      unitsInStock: r.unitsInStock,
      unitsDispensed: mv.dispensed,
      unitsWrittenOff: mv.writtenOff,
      expiredStockUnits: r.expiredStockUnits,
    };
  });

  if (search && search.trim()) {
    const term = search.trim().toLowerCase();
    rows = rows.filter(
      (r) =>
        r.name.toLowerCase().includes(term) ||
        r.city.toLowerCase().includes(term) ||
        r.state.toLowerCase().includes(term)
    );
  }

  rows.sort((a, b) => b.unitsReceived - a.unitsReceived);

  const totals = rows.reduce(
    (acc, r) => {
      acc.organizations += 1;
      acc.lotsCount += r.lotsCount;
      acc.unitsReceived += r.unitsReceived;
      acc.unitsInStock += r.unitsInStock;
      acc.unitsDispensed += r.unitsDispensed;
      acc.unitsWrittenOff += r.unitsWrittenOff;
      acc.expiredStockUnits += r.expiredStockUnits;
      return acc;
    },
    {
      organizations: 0,
      lotsCount: 0,
      unitsReceived: 0,
      unitsInStock: 0,
      unitsDispensed: 0,
      unitsWrittenOff: 0,
      expiredStockUnits: 0,
    }
  );

  const total = rows.length;
  const start = (page - 1) * limit;
  const paged = rows.slice(start, start + limit);

  return {
    totals,
    organizations: paged,
    pagination: {
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}

/**
 * Hourly grouped NGO inventory expiry notifications (idempotent once per threshold per lot).
 * Never alters qtyRemaining and never auto-writes off lots.
 */
export async function processHourlyInventoryAlerts({
  now = new Date(),
  dryRun = false,
} = {}) {
  if (!dryRun) {
    await syncExpiredLots({ now });
  }

  const todayStart = startOfDayIST(now);
  const d7End = getISTDayEndOffset(now, 7);
  const d30End = getISTDayEndOffset(now, EXPIRY_THRESHOLDS.critical);

  const candidateLots = await InventoryLot.find({
    qtyRemaining: { $gt: 0 },
    status: { $in: [INVENTORY_LOT_STATUS.IN_STOCK, INVENTORY_LOT_STATUS.EXPIRED_STOCK] },
    expiryDate: { $lte: d30End },
  })
    .select('organizationId expiryDate alertsSent')
    .lean();

  const grouped = new Map();
  const addLotToBucket = (orgId, bucket, lotId) => {
    const key = `${orgId}:${bucket}`;
    const list = grouped.get(key) || { organizationId: orgId, bucket, lotIds: [] };
    list.lotIds.push(lotId);
    grouped.set(key, list);
  };

  for (const lot of candidateLots) {
    const orgId = String(lot.organizationId);
    const exp = new Date(lot.expiryDate);
    if (exp < todayStart) {
      if (!lot.alertsSent?.expiredAt) addLotToBucket(orgId, 'expired', lot._id);
    } else if (exp <= d7End) {
      if (!lot.alertsSent?.d7At) addLotToBucket(orgId, 'd7', lot._id);
    } else if (exp <= d30End) {
      if (!lot.alertsSent?.d30At) addLotToBucket(orgId, 'd30', lot._id);
    }
  }

  if (grouped.size === 0) {
    return { scannedLots: candidateLots.length, notified: 0 };
  }

  const orgIds = Array.from(new Set(Array.from(grouped.values()).map((g) => g.organizationId)));
  const orgs = await Organization.find({ _id: { $in: orgIds } })
    .select('name ownerId')
    .lean();
  const orgMap = new Map(orgs.map((o) => [String(o._id), o]));

  let notified = 0;

  for (const group of grouped.values()) {
    const org = orgMap.get(group.organizationId);
    let recipientIds = org?.ownerId ? [String(org.ownerId)] : [];
    if (recipientIds.length === 0) {
      const staff = await User.find({
        organizationId: group.organizationId,
        role: ROLES.NGO,
        accountStatus: 'active',
      })
        .select('_id')
        .lean();
      recipientIds = staff.map((u) => String(u._id));
    }

    if (recipientIds.length === 0) continue;

    let field;
    let type;
    let i18nKey;
    let link;
    if (group.bucket === 'expired') {
      field = 'alertsSent.expiredAt';
      type = NOTIFICATION_TYPES.INVENTORY_EXPIRED;
      i18nKey = 'notifications.inventoryExpired';
      link = '/ngo/inventory?status=expired_stock';
    } else if (group.bucket === 'd7') {
      field = 'alertsSent.d7At';
      type = NOTIFICATION_TYPES.INVENTORY_EXPIRING;
      i18nKey = 'notifications.inventoryExpiring7';
      link = '/ngo/inventory?status=expiring_soon';
    } else {
      field = 'alertsSent.d30At';
      type = NOTIFICATION_TYPES.INVENTORY_EXPIRING;
      i18nKey = 'notifications.inventoryExpiring30';
      link = '/ngo/inventory?status=expiring_soon';
    }

    if (dryRun) {
      notified += recipientIds.length;
      continue;
    }

    const markRes = await InventoryLot.updateMany(
      { _id: { $in: group.lotIds }, [field]: null },
      { $set: { [field]: now } }
    );
    const updatedCount = markRes?.modifiedCount || 0;
    if (updatedCount <= 0) continue;

    for (const userId of recipientIds) {
      try {
        await notify(userId, {
          type,
          i18nKey,
          params: {
            count: updatedCount,
            orgName: org?.name || 'Organization',
          },
          link,
          push: true,
        });
        notified += 1;
      } catch (err) {
        logger.warn({ err: err?.message, userId }, 'Failed to send inventory expiry notification');
      }
    }
  }

  return {
    scannedLots: candidateLots.length,
    notified,
  };
}

import mongoose from 'mongoose';
import {
  TRANSFER_STATUS,
  TRANSFER_ITEM_STATUS,
  RECEIPT_DECISION,
  RECEIPT_REJECTION_CODES_ARRAY,
  RECEIPT_CHECKLIST_KEYS,
  CUSTODY_EVENT_TYPES,
  CLAIM_STATUS,
  MEDICINE_STATUS,
  NOTIFICATION_TYPES,
  AUDIT_ACTIONS,
  ROLES,
  REJECTION_SOURCES,
  HANDOVER_TOKEN_STATE,
} from '../config/constants.js';
import env from '../config/env.js';
import Transfer from '../models/Transfer.js';
import Medicine from '../models/Medicine.js';
import Claim from '../models/Claim.js';
import Donation from '../models/Donation.js';
import Organization from '../models/Organization.js';
import User from '../models/User.js';
import { notify } from './notification.service.js';
import ApiError from '../utils/ApiError.js';
import { generateTransferCode } from '../utils/generateId.js';
import {
  generateHandoverToken,
  hashHandoverToken,
  normalizeHandoverToken,
  verifyHandoverToken,
  verifyMedicineToken,
  buildHandoverScanUrl,
} from './qr.service.js';
import { recordEvent } from './custody.service.js';
import { ensureLotForReceivedTransferItem } from './inventory.service.js';
import { requestHandoverRatings } from './rating.service.js';
import { deriveDonationStatus } from './verification.service.js';
import { assertNotExpired } from './expiry.service.js';
import recordAuditLog from './audit.service.js';
import {
  ensurePickupForTransfer,
  markPickupCompletedForTransfer,
  cancelPickupForTransfer,
} from './pickup.service.js';
import { withTransaction } from '../utils/withTransaction.js';
import { maybeInjectFailure } from '../utils/testFailureHook.js';

/**
 * Creates a Transfer document when a Claim is accepted.
 * Records HANDOVER_SCHEDULED custody events for all reserved items.
 */
export const createTransferForClaim = async (claim, session = null) => {
  const existingTransfer = await Transfer.findOne({ claimId: claim._id }).session(session);
  if (existingTransfer) {
    return existingTransfer;
  }

  const transferCode = await generateTransferCode(session);
  const medicines = await Medicine.find({ _id: { $in: claim.medicineIds } }).session(session);

  const transferItems = medicines.map((med) => {
    const snap = (claim.itemsSnapshot || []).find((s) => s.medicineId.equals(med._id)) || {
      name: med.name,
      batchNumber: med.batchNumber,
      expiryDate: med.expiryDate,
      quantity: med.quantity,
      unit: med.unit,
    };

    return {
      medicineId: med._id,
      medicineCode: med.medicineId || med.name,
      snapshot: {
        name: snap.name,
        batchNumber: snap.batchNumber,
        expiryDate: snap.expiryDate,
        quantity: snap.quantity,
        unit: snap.unit,
      },
      status: TRANSFER_ITEM_STATUS.PENDING,
      receivedQuantity: null,
      receivedAt: null,
      receivedBy: null,
      checklist: {
        packagingIntact: false,
        batchMatches: false,
        expiryMatches: false,
        quantityMatches: false,
      },
      labelVerified: false,
      reasonCode: null,
      note: '',
    };
  });

  const transfer = new Transfer({
    transferCode,
    claimId: claim._id,
    donationId: claim.donationId,
    donorId: claim.donorId,
    organizationId: claim.organizationId,
    items: transferItems,
    status: TRANSFER_STATUS.SCHEDULED,
  });

  await transfer.save({ session });
  await ensurePickupForTransfer(transfer, {
    session,
    actorId: claim.respondedBy || claim.donorId,
  });

  // Record custody events for each medicine
  const org = await Organization.findById(claim.organizationId).session(session);
  for (const med of medicines) {
    await recordEvent({
      medicineId: med._id,
      eventType: CUSTODY_EVENT_TYPES.HANDOVER_SCHEDULED,
      actorId: claim.respondedBy || claim.donorId,
      actorRole: ROLES.DONOR,
      data: {
        transferCode,
        claimCode: claim.claimCode,
        organizationName: org?.name || 'Organization',
      },
      session,
    });
  }

  const dispatchSideEffects = async () => {
    await notify(claim.donorId, {
      type: NOTIFICATION_TYPES.HANDOVER_SCHEDULED,
      i18nKey: 'notifications.handoverScheduledDonor',
      params: { transferCode, claimCode: claim.claimCode },
      title: 'Handover Scheduled 📦',
      message: `Transfer ${transferCode} has been scheduled for claim ${claim.claimCode}. View your handover pass.`,
      link: `/donor/handovers/${transfer._id}`,
    });

    const ngoUser = await User.findOne({
      organizationId: claim.organizationId,
      role: ROLES.NGO,
    });

    if (ngoUser) {
      await notify(ngoUser._id, {
        type: NOTIFICATION_TYPES.HANDOVER_SCHEDULED,
        i18nKey: 'notifications.handoverScheduledNgo',
        params: { transferCode },
        title: 'Handover Scheduled 📦',
        message: `Transfer ${transferCode} ready for physical receipt.`,
        link: `/ngo/handovers/${transfer._id}`,
      });
    }

    await recordAuditLog({
      userId: claim.respondedBy || claim.donorId,
      action: AUDIT_ACTIONS.TRANSFER_CREATED,
      meta: {
        transferId: transfer._id,
        transferCode,
        claimId: claim._id,
        itemCount: transferItems.length,
      },
    });
  };

  if (!session) {
    await dispatchSideEffects();
  }

  return transfer;
};

/**
 * Resolves the effective handover status including lazy expiry for 'active' and 'scanned' states.
 * Never exposes token plaintext, token hash, or individual scanner PII.
 */
export const resolveEffectiveHandoverStatus = (transfer, orgName = null, now = new Date()) => {
  const ht = transfer?.handoverToken || {};
  let rawState = ht.state;
  if (!rawState) {
    if (ht.usedAt) {
      rawState = HANDOVER_TOKEN_STATE.USED;
    } else if (ht.expiresAt) {
      rawState = HANDOVER_TOKEN_STATE.ACTIVE;
    } else {
      rawState = HANDOVER_TOKEN_STATE.NONE;
    }
  }

  let effectiveState = rawState;
  if (
    effectiveState === HANDOVER_TOKEN_STATE.ACTIVE &&
    (!ht.expiresAt || new Date(ht.expiresAt) <= now)
  ) {
    effectiveState = HANDOVER_TOKEN_STATE.EXPIRED;
  } else if (
    effectiveState === HANDOVER_TOKEN_STATE.SCANNED &&
    (!ht.scanExpiresAt || new Date(ht.scanExpiresAt) <= now)
  ) {
    effectiveState = HANDOVER_TOKEN_STATE.EXPIRED;
  }

  const resolvedOrgName =
    effectiveState === HANDOVER_TOKEN_STATE.SCANNED ||
    rawState === HANDOVER_TOKEN_STATE.SCANNED ||
    effectiveState === HANDOVER_TOKEN_STATE.CANCELLED
      ? orgName || transfer?.organizationId?.name || null
      : null;

  return {
    state: effectiveState,
    issuedAt: ht.issuedAt || null,
    expiresAt: ht.expiresAt || null,
    scanExpiresAt: ht.scanExpiresAt || null,
    scannedAt: ht.scannedAt || null,
    usedAt: ht.usedAt || null,
    scannedByOrganizationName: resolvedOrgName,
    serverTime: now.toISOString(),
  };
};

/**
 * Generates an ephemeral handover token for a transfer.
 * Always creates a brand-new token + QR URL, resets attempt counters,
 * and invalidates any prior active or scanned token immediately.
 * Only the donor of the transfer can request a token.
 */
export const generateTransferHandoverToken = async (transferId, userId) => {
  const transfer = await Transfer.findById(transferId).select('+handoverToken.hash');
  if (!transfer) {
    throw new ApiError(404, 'Transfer record not found.');
  }

  if (!transfer.donorId.equals(userId)) {
    throw new ApiError(403, 'Only the donor can generate a handover pass token.');
  }

  if (
    ![TRANSFER_STATUS.SCHEDULED, TRANSFER_STATUS.PARTIALLY_COMPLETED].includes(transfer.status)
  ) {
    throw new ApiError(
      400,
      `Cannot generate handover token for transfer with status '${transfer.status}'.`
    );
  }

  const previousHash = transfer.handoverToken?.hash || null;
  let generated = generateHandoverToken();
  let rawToken = typeof generated === 'string' ? generated : generated.token;
  let tokenHash =
    typeof generated === 'string'
      ? hashHandoverToken(rawToken)
      : generated.hash || hashHandoverToken(rawToken);

  let guard = 0;
  while (previousHash && tokenHash === previousHash && guard < 5) {
    generated = generateHandoverToken();
    rawToken = typeof generated === 'string' ? generated : generated.token;
    tokenHash =
      typeof generated === 'string'
        ? hashHandoverToken(rawToken)
        : generated.hash || hashHandoverToken(rawToken);
    guard += 1;
  }

  const now = new Date();
  const ttlMinutes = env.HANDOVER_TOKEN_TTL_MINUTES || 15;
  const expiresAt = new Date(now.getTime() + ttlMinutes * 60 * 1000);

  transfer.handoverToken = {
    hash: tokenHash,
    state: HANDOVER_TOKEN_STATE.ACTIVE,
    issuedAt: now,
    expiresAt,
    scannedAt: null,
    scannedByUserId: null,
    scannedByOrganizationId: null,
    scanExpiresAt: null,
    attempts: 0,
    usedAt: null,
  };

  await transfer.save();

  await recordAuditLog({
    userId,
    action: AUDIT_ACTIONS.HANDOVER_TOKEN_ISSUED,
    meta: {
      transferId: transfer._id,
      transferCode: transfer.transferCode,
      ttlMinutes,
      invalidatedPrevious: Boolean(previousHash),
    },
  });

  return {
    token: rawToken,
    qrUrl: buildHandoverScanUrl(transfer.transferCode, rawToken),
    issuedAt: now.toISOString(),
    expiresAt,
    ttlSeconds: ttlMinutes * 60,
    serverTime: now.toISOString(),
  };
};

/**
 * Looks up and validates a transfer for receipt by an NGO using token and transferCode.
 * Atomically transitions 'active' -> 'scanned' and starts the verification hold window.
 * Idempotent for the same scanning user; generic error for any wrong token or different scanner/org.
 */
export const lookupHandoverTransfer = async ({
  code,
  token,
  organizationId,
  req = null,
  userId = null,
}) => {
  const cleanedToken = normalizeHandoverToken(token);
  if (!cleanedToken) {
    throw new ApiError(400, 'Handover pass token is required.', [], '', 'invalid_or_expired');
  }

  const now = new Date();
  const genericErrorMessage =
    'Invalid or expired handover token. Please verify with the donor and try again.';

  const query = {
    organizationId,
    status: { $in: [TRANSFER_STATUS.SCHEDULED, TRANSFER_STATUS.PARTIALLY_COMPLETED] },
  };

  if (code && typeof code === 'string' && code.trim()) {
    query.transferCode = code.trim().toUpperCase();
  }

  const transfers = await Transfer.find(query)
    .select('+handoverToken.hash')
    .sort({ createdAt: -1 })
    .populate('donationId', 'donationCode pickupAddress location contactPhone')
    .populate('donorId', 'name')
    .populate('organizationId', 'name');

  const maxAttempts = env.HANDOVER_TOKEN_MAX_ATTEMPTS || 5;
  let matchedTransfer = null;
  let blockedByDifferentScanner = false;
  let matchedTerminalError = null;

  for (const transfer of transfers) {
    const ht = transfer.handoverToken;
    if (!ht || !ht.hash) {
      continue;
    }

    const hashMatches = verifyHandoverToken(cleanedToken, ht.hash);
    if (!hashMatches) {
      continue;
    }

    if ((ht.attempts || 0) >= maxAttempts) {
      matchedTerminalError = {
        statusCode: 429,
        reason: 'attempts_exhausted',
        message:
          'Too many failed verification attempts. Please ask the donor to generate a new handover pass.',
      };
      continue;
    }

    const rawState =
      ht.state || (ht.usedAt ? HANDOVER_TOKEN_STATE.USED : HANDOVER_TOKEN_STATE.ACTIVE);

    if (rawState === HANDOVER_TOKEN_STATE.USED || ht.usedAt) {
      matchedTerminalError = {
        statusCode: 409,
        reason: 'already_used',
        message:
          'This handover pass has already been used. Ask the donor to generate a new QR if items remain.',
      };
      continue;
    }

    if (rawState === HANDOVER_TOKEN_STATE.CANCELLED) {
      matchedTerminalError = {
        statusCode: 400,
        reason: 'invalid_or_expired',
        message: 'This handover scan was cancelled. Please ask the donor to generate a new QR.',
      };
      continue;
    }

    if (rawState === HANDOVER_TOKEN_STATE.EXPIRED) {
      const wasScanHoldTimeout = Boolean(
        ht.scannedAt && ht.scanExpiresAt && new Date(ht.scanExpiresAt) <= now
      );
      matchedTerminalError = wasScanHoldTimeout
        ? {
            statusCode: 400,
            reason: 'scan_timed_out',
            message:
              'The handover verification hold timed out before confirmation. Please ask the donor to generate a new QR.',
          }
        : {
            statusCode: 400,
            reason: 'invalid_or_expired',
            message: 'This handover QR has expired. Please ask the donor to generate a new QR.',
          };
      continue;
    }

    if (rawState === HANDOVER_TOKEN_STATE.ACTIVE) {
      if (!ht.expiresAt || new Date(ht.expiresAt) <= now) {
        await Transfer.updateOne(
          { _id: transfer._id, 'handoverToken.state': HANDOVER_TOKEN_STATE.ACTIVE },
          { $set: { 'handoverToken.state': HANDOVER_TOKEN_STATE.EXPIRED } }
        );
        matchedTerminalError = {
          statusCode: 400,
          reason: 'invalid_or_expired',
          message: 'This handover QR has expired. Please ask the donor to generate a new QR.',
        };
        continue;
      }

      const holdMinutes = env.HANDOVER_SCAN_HOLD_MINUTES || 10;
      const scanExpiresAt = new Date(now.getTime() + holdMinutes * 60 * 1000);

      const locked = await Transfer.findOneAndUpdate(
        {
          _id: transfer._id,
          status: { $in: [TRANSFER_STATUS.SCHEDULED, TRANSFER_STATUS.PARTIALLY_COMPLETED] },
          'handoverToken.hash': ht.hash,
          'handoverToken.usedAt': null,
          'handoverToken.expiresAt': { $gt: now },
          $or: [
            { 'handoverToken.state': HANDOVER_TOKEN_STATE.ACTIVE },
            { 'handoverToken.state': { $exists: false } },
          ],
        },
        {
          $set: {
            'handoverToken.state': HANDOVER_TOKEN_STATE.SCANNED,
            'handoverToken.scannedAt': now,
            'handoverToken.scannedByUserId': userId || null,
            'handoverToken.scannedByOrganizationId': organizationId,
            'handoverToken.scanExpiresAt': scanExpiresAt,
          },
        },
        { returnDocument: 'after' }
      )
        .populate('donationId', 'donationCode pickupAddress location contactPhone')
        .populate('donorId', 'name')
        .populate('organizationId', 'name');

      if (locked) {
        matchedTransfer = locked;
        const orgName = locked.organizationId?.name || 'Verified Organization';

        for (const item of locked.items || []) {
          if (item.status === TRANSFER_ITEM_STATUS.PENDING) {
            await recordEvent({
              medicineId: item.medicineId,
              eventType: CUSTODY_EVENT_TYPES.HANDOVER_QR_SCANNED,
              actorId: userId,
              actorRole: ROLES.NGO,
              data: {
                transferCode: locked.transferCode,
                organizationName: orgName,
              },
            });
          }
        }

        await recordAuditLog({
          userId,
          action: AUDIT_ACTIONS.HANDOVER_QR_SCANNED,
          req,
          meta: {
            transferId: locked._id,
            transferCode: locked.transferCode,
            organizationId,
          },
        });

        await notify(locked.donorId?._id || locked.donorId, {
          type: NOTIFICATION_TYPES.HANDOVER_QR_SCANNED,
          i18nKey: 'notifications.handoverQrScanned',
          params: { orgName },
          title: 'Handover QR Scanned',
          message: `Your QR was scanned by ${orgName}. Verification in progress.`,
          link: `/donor/handovers/${locked._id}`,
          push: true,
        });

        break;
      }

      // Concurrent request may have moved state -> 'scanned'; re-evaluate idempotency
      const fresh = await Transfer.findById(transfer._id)
        .select('+handoverToken.hash')
        .populate('donationId', 'donationCode pickupAddress location contactPhone')
        .populate('donorId', 'name')
        .populate('organizationId', 'name');

      if (fresh && fresh.handoverToken?.state === HANDOVER_TOKEN_STATE.SCANNED) {
        const sameOrg =
          fresh.handoverToken.scannedByOrganizationId &&
          fresh.handoverToken.scannedByOrganizationId.equals(organizationId);
        const sameUser =
          !fresh.handoverToken.scannedByUserId ||
          !userId ||
          fresh.handoverToken.scannedByUserId.equals(userId);
        if (
          sameOrg &&
          sameUser &&
          fresh.handoverToken.scanExpiresAt &&
          new Date(fresh.handoverToken.scanExpiresAt) > now
        ) {
          matchedTransfer = fresh;
          break;
        }
        if (fresh.handoverToken.scanExpiresAt && new Date(fresh.handoverToken.scanExpiresAt) <= now) {
          matchedTerminalError = {
            statusCode: 400,
            reason: 'scan_timed_out',
            message:
              'The handover verification hold timed out before confirmation. Please ask the donor to generate a new QR.',
          };
        } else {
          blockedByDifferentScanner = true;
        }
      }
      continue;
    }

    if (rawState === HANDOVER_TOKEN_STATE.SCANNED) {
      if (!ht.scanExpiresAt || new Date(ht.scanExpiresAt) <= now) {
        await Transfer.updateOne(
          { _id: transfer._id, 'handoverToken.state': HANDOVER_TOKEN_STATE.SCANNED },
          { $set: { 'handoverToken.state': HANDOVER_TOKEN_STATE.EXPIRED } }
        );
        matchedTerminalError = {
          statusCode: 400,
          reason: 'scan_timed_out',
          message:
            'The handover verification hold timed out before confirmation. Please ask the donor to generate a new QR.',
        };
        continue;
      }

      const sameOrg =
        ht.scannedByOrganizationId && ht.scannedByOrganizationId.equals(organizationId);
      const sameUser =
        !ht.scannedByUserId || !userId || ht.scannedByUserId.equals(userId);

      if (sameOrg && sameUser) {
        // Idempotent refresh for the same scanning user: return preview without extending hold
        matchedTransfer = transfer;
        break;
      }

      blockedByDifferentScanner = true;
      continue;
    }
  }

  if (!matchedTransfer) {
    if (!blockedByDifferentScanner && !matchedTerminalError) {
      // Check if token belongs to a completed transfer of THIS same organization (already used)
      const completedQuery = {
        organizationId,
        status: TRANSFER_STATUS.COMPLETED,
        'handoverToken.hash': { $exists: true, $ne: null },
      };
      if (query.transferCode) {
        completedQuery.transferCode = query.transferCode;
      }
      const completedTransfers = await Transfer.find(completedQuery)
        .select('+handoverToken.hash handoverToken.state handoverToken.usedAt transferCode')
        .sort({ completedAt: -1 })
        .limit(20);
      for (const ct of completedTransfers) {
        if (ct.handoverToken?.hash && verifyHandoverToken(cleanedToken, ct.handoverToken.hash)) {
          matchedTerminalError = {
            statusCode: 409,
            reason: 'already_used',
            message: 'This handover pass has already been used.',
          };
          break;
        }
      }
    }

    if (matchedTerminalError && !blockedByDifferentScanner) {
      throw new ApiError(
        matchedTerminalError.statusCode,
        matchedTerminalError.message,
        [],
        '',
        matchedTerminalError.reason
      );
    }

    if (!blockedByDifferentScanner && query.transferCode) {
      const specific = await Transfer.findOne({
        transferCode: query.transferCode,
        organizationId,
      }).select('+handoverToken.hash');

      if (specific) {
        if (
          specific.status === TRANSFER_STATUS.COMPLETED ||
          specific.handoverToken?.state === HANDOVER_TOKEN_STATE.USED ||
          specific.handoverToken?.usedAt
        ) {
          throw new ApiError(
            409,
            'This handover pass has already been used.',
            [],
            '',
            'already_used'
          );
        }

        const effectiveSpecific = resolveEffectiveHandoverStatus(specific, null, now);
        if (
          effectiveSpecific.state === HANDOVER_TOKEN_STATE.NONE ||
          effectiveSpecific.state === HANDOVER_TOKEN_STATE.CANCELLED
        ) {
          throw new ApiError(
            400,
            'No active handover QR found for this transfer. Ask the donor to tap Generate handover QR.',
            [],
            '',
            'invalid_or_expired'
          );
        }

        if (effectiveSpecific.state === HANDOVER_TOKEN_STATE.EXPIRED) {
          const wasScanHoldTimeout = Boolean(
            specific.handoverToken?.scannedAt &&
              specific.handoverToken?.scanExpiresAt &&
              new Date(specific.handoverToken.scanExpiresAt) <= now
          );
          if (wasScanHoldTimeout) {
            throw new ApiError(
              400,
              'The handover verification hold timed out before confirmation. Please ask the donor to generate a new QR.',
              [],
              '',
              'scan_timed_out'
            );
          }
          throw new ApiError(
            400,
            'This handover QR has expired. Please ask the donor to generate a new QR.',
            [],
            '',
            'invalid_or_expired'
          );
        }

        if (specific.handoverToken?.hash) {
          if ((specific.handoverToken.attempts || 0) >= maxAttempts) {
            throw new ApiError(
              429,
              'Too many failed verification attempts. Please ask the donor to generate a new handover pass.',
              [],
              '',
              'attempts_exhausted'
            );
          }

          const incremented = await Transfer.findOneAndUpdate(
            { _id: specific._id },
            { $inc: { 'handoverToken.attempts': 1 } },
            { returnDocument: 'after' }
          );
          const attempts = incremented?.handoverToken?.attempts || 1;

          await recordAuditLog({
            userId,
            action: AUDIT_ACTIONS.HANDOVER_LOOKUP_FAILED,
            req,
            meta: {
              transferCode: query.transferCode,
              attempts,
              reason:
                attempts >= maxAttempts ? 'attempts_exhausted' : 'invalid_token',
            },
          });

          if (attempts >= maxAttempts) {
            throw new ApiError(
              429,
              'Too many failed verification attempts. Please ask the donor to generate a new handover pass.',
              [],
              '',
              'attempts_exhausted'
            );
          }

          const remaining = maxAttempts - attempts;
          throw new ApiError(
            400,
            `Invalid handover token. ${remaining} attempt(s) remaining.`,
            [],
            '',
            'invalid_or_expired'
          );
        }
      }
    }

    throw new ApiError(400, genericErrorMessage, [], '', 'invalid_or_expired');
  }

  // Clean donor name to first name + initial for privacy and never expose hash/scanner PII
  const result = matchedTransfer.toObject();
  const orgName = result.organizationId?.name || null;
  result.handoverStatus = resolveEffectiveHandoverStatus(matchedTransfer, orgName, now);
  result.serverTime = now.toISOString();
  delete result.handoverToken;
  if (result.donorId?.name) {
    const parts = result.donorId.name.trim().split(/\s+/);
    result.donor = {
      displayName: parts.length > 1 ? `${parts[0]} ${parts[1][0]}.` : parts[0],
    };
  }

  return result;
};

/**
 * Releases an active scan hold back to 'cancelled' when the scanning NGO backs out.
 */
export const releaseHandoverScan = async ({
  code,
  organizationId,
  user,
  req = null,
}) => {
  if (!code || typeof code !== 'string' || !code.trim()) {
    throw new ApiError(422, 'Transfer code is required to release scan hold.');
  }

  const normalizedCode = code.trim().toUpperCase();
  const filter = { transferCode: normalizedCode };
  if (user.role !== ROLES.ADMIN) {
    if (!organizationId) {
      throw new ApiError(400, 'User is not linked to any verified organization.');
    }
    filter.organizationId = organizationId;
  }

  const transfer = await Transfer.findOne(filter).populate('organizationId', 'name');
  if (!transfer) {
    throw new ApiError(404, 'Transfer record not found.');
  }

  const now = new Date();
  const ht = transfer.handoverToken || {};

  if (ht.state !== HANDOVER_TOKEN_STATE.SCANNED) {
    throw new ApiError(400, 'No active scan hold found for this transfer.');
  }

  if (user.role !== ROLES.ADMIN) {
    if (ht.scannedByOrganizationId && !ht.scannedByOrganizationId.equals(organizationId)) {
      throw new ApiError(
        403,
        'Only the scanning organization can release this scan.',
        [],
        '',
        'wrong_organization'
      );
    }
    if (ht.scannedByUserId && !ht.scannedByUserId.equals(user._id)) {
      throw new ApiError(
        403,
        'Only the user who scanned this handover pass can cancel it.',
        [],
        '',
        'wrong_organization'
      );
    }
  }

  const updated = await withTransaction(
    async (session) => {
      const txUpdated = await Transfer.findOneAndUpdate(
        {
          _id: transfer._id,
          'handoverToken.state': HANDOVER_TOKEN_STATE.SCANNED,
        },
        {
          $set: {
            'handoverToken.state': HANDOVER_TOKEN_STATE.CANCELLED,
            'handoverToken.scanExpiresAt': now,
          },
        },
        { returnDocument: 'after', ...(session ? { session } : {}) }
      ).populate('organizationId', 'name');

      if (!txUpdated) {
        throw new ApiError(409, 'Scan state already changed before release could complete.');
      }

      const orgName = txUpdated.organizationId?.name || 'Receiving Organization';

      for (const item of txUpdated.items || []) {
        if (item.status === TRANSFER_ITEM_STATUS.PENDING) {
          await recordEvent(
            {
              medicineId: item.medicineId,
              eventType: CUSTODY_EVENT_TYPES.HANDOVER_QR_RELEASED,
              actorId: user._id,
              actorRole: user.role,
              data: {
                transferCode: txUpdated.transferCode,
                organizationName: orgName,
              },
            },
            { session }
          );
        }
      }

      await recordAuditLog({
        userId: user._id,
        action: AUDIT_ACTIONS.HANDOVER_QR_RELEASED,
        req,
        meta: {
          transferId: txUpdated._id,
          transferCode: txUpdated.transferCode,
        },
        session,
      });

      return txUpdated;
    },
    { conflictMessage: 'Scan state changed concurrently before release completed.' }
  );

  const orgName = updated.organizationId?.name || 'Receiving Organization';

  await notify(updated.donorId, {
    type: NOTIFICATION_TYPES.HANDOVER_QR_CANCELLED,
    i18nKey: 'notifications.handoverQrCancelled',
    params: { orgName, transferCode: updated.transferCode },
    title: 'Handover Scan Cancelled',
    message: `${orgName} cancelled the verification scan for transfer ${updated.transferCode}. You can generate a new handover QR pass.`,
    link: `/donor/handovers/${updated._id}`,
  });

  const out = updated.toObject();
  out.handoverStatus = resolveEffectiveHandoverStatus(updated, orgName, now);
  out.serverTime = now.toISOString();
  delete out.handoverToken;
  return out;
};

/**
 * Validates and finalizes receipt of items in a transfer.
 */
export const receiveTransferItems = async ({
  transferId,
  user,
  token,
  items,
  req = null,
}) => {
  const transfer = await Transfer.findById(transferId)
    .select('+handoverToken.hash')
    .populate('organizationId', 'name');

  if (!transfer) {
    throw new ApiError(404, 'Transfer not found.');
  }

  // Authorization check
  const isAdmin = user.role === ROLES.ADMIN;
  if (!isAdmin) {
    if (
      user.role !== ROLES.NGO ||
      !user.organizationId ||
      !user.organizationId.equals(transfer.organizationId._id || transfer.organizationId)
    ) {
      throw new ApiError(
        403,
        'Only members of the receiving organization can accept items.',
        [],
        '',
        'wrong_organization'
      );
    }
  }

  if (
    transfer.handoverToken?.state === HANDOVER_TOKEN_STATE.USED ||
    transfer.handoverToken?.usedAt
  ) {
    throw new ApiError(409, 'Handover pass token has already been used.', [], '', 'already_used');
  }

  if (
    ![TRANSFER_STATUS.SCHEDULED, TRANSFER_STATUS.PARTIALLY_COMPLETED].includes(transfer.status)
  ) {
    throw new ApiError(400, `Cannot process handover for transfer with status '${transfer.status}'.`);
  }

  const maxAttempts = env.HANDOVER_TOKEN_MAX_ATTEMPTS || 5;
  if (transfer.handoverToken?.attempts >= maxAttempts) {
    throw new ApiError(
      429,
      'Too many failed attempts on this handover pass. Ask donor for a fresh pass.',
      [],
      '',
      'attempts_exhausted'
    );
  }

  const now = new Date();
  const htState = transfer.handoverToken?.state;

  // Enforce prior scan/lookup: cannot receive directly without scanning/looking up first
  if (
    htState !== HANDOVER_TOKEN_STATE.SCANNED ||
    !transfer.handoverToken?.scannedAt
  ) {
    if (
      htState === HANDOVER_TOKEN_STATE.ACTIVE &&
      (!transfer.handoverToken?.expiresAt || new Date(transfer.handoverToken.expiresAt) <= now)
    ) {
      await Transfer.updateOne(
        { _id: transferId, 'handoverToken.state': HANDOVER_TOKEN_STATE.ACTIVE },
        { $set: { 'handoverToken.state': HANDOVER_TOKEN_STATE.EXPIRED } }
      );
    }
    throw new ApiError(
      400,
      'Handover QR must be scanned and verified via lookup before confirming physical receipt.',
      [],
      '',
      'invalid_or_expired'
    );
  }

  if (
    !transfer.handoverToken?.scanExpiresAt ||
    new Date(transfer.handoverToken.scanExpiresAt) <= now
  ) {
    await Transfer.updateOne(
      { _id: transferId, 'handoverToken.state': HANDOVER_TOKEN_STATE.SCANNED },
      { $set: { 'handoverToken.state': HANDOVER_TOKEN_STATE.EXPIRED } }
    );
    throw new ApiError(
      400,
      'Handover verification window has expired. Please ask the donor for a new handover pass.',
      [],
      '',
      'scan_timed_out'
    );
  }

  if (!isAdmin) {
    if (
      transfer.handoverToken.scannedByOrganizationId &&
      !transfer.handoverToken.scannedByOrganizationId.equals(user.organizationId)
    ) {
      throw new ApiError(
        403,
        'Only the organization that scanned this pass can accept items.',
        [],
        '',
        'wrong_organization'
      );
    }
    if (
      transfer.handoverToken.scannedByUserId &&
      !transfer.handoverToken.scannedByUserId.equals(user._id)
    ) {
      throw new ApiError(
        403,
        'Only the user who scanned this handover pass can complete receipt.',
        [],
        '',
        'wrong_organization'
      );
    }
  }

  const cleanedToken = normalizeHandoverToken(token);
  const tokenMatches = verifyHandoverToken(cleanedToken, transfer.handoverToken.hash);
  if (!tokenMatches) {
    transfer.handoverToken.attempts = (transfer.handoverToken.attempts || 0) + 1;
    await transfer.save();
    throw new ApiError(400, 'Invalid handover pass token.', [], '', 'invalid_or_expired');
  }

  if (!Array.isArray(items) || items.length === 0) {
    throw new ApiError(422, 'At least one item decision must be submitted.');
  }

  const orgName = transfer.organizationId.name || 'Verified Organization';

  // Pre-validate all submitted items before consuming the single-use token or mutating DB state
  const validatedPlans = [];
  for (const submission of items) {
    const {
      medicineId,
      decision,
      receivedQuantity,
      checklist,
      labelToken,
      reasonCode,
      note,
    } = submission;

    const transferItem = transfer.items.find(
      (ti) => ti.medicineId.equals(medicineId) || ti._id.equals(medicineId)
    );

    if (!transferItem) {
      throw new ApiError(400, `Item ${medicineId} does not belong to this transfer.`);
    }

    if (transferItem.status !== TRANSFER_ITEM_STATUS.PENDING) {
      continue;
    }

    const med = await Medicine.findById(transferItem.medicineId);
    if (!med) {
      throw new ApiError(404, `Medicine record for ${transferItem.medicineCode} not found.`);
    }

    if (decision === RECEIPT_DECISION.RECEIVED) {
      const checklistPassed = RECEIPT_CHECKLIST_KEYS.every(
        (key) => checklist && checklist[key] === true
      );
      if (!checklistPassed) {
        throw new ApiError(
          422,
          `All 4 verification checklist points must be verified to accept '${transferItem.snapshot.name}'.`
        );
      }

      const qty = parseInt(receivedQuantity, 10);
      if (isNaN(qty) || qty <= 0 || qty > transferItem.snapshot.quantity) {
        throw new ApiError(
          422,
          `Invalid received quantity for '${transferItem.snapshot.name}'. Must be between 1 and ${transferItem.snapshot.quantity}.`
        );
      }

      assertNotExpired(med.expiryDate);

      let labelVerified = false;
      if (labelToken && typeof labelToken === 'string') {
        labelVerified = verifyMedicineToken(
          labelToken,
          med.medicineId,
          med.qr?.issuedAt || null
        );
      }
      validatedPlans.push({
        transferItem,
        med,
        decision,
        qty,
        labelVerified,
        note: (note || '').trim(),
      });
    } else if (decision === RECEIPT_DECISION.REJECTED) {
      if (!reasonCode || !RECEIPT_REJECTION_CODES_ARRAY.includes(reasonCode)) {
        throw new ApiError(
          422,
          `Valid rejection reasonCode is required when rejecting '${transferItem.snapshot.name}'.`
        );
      }
      validatedPlans.push({
        transferItem,
        med,
        decision,
        reasonCode,
        note: (note || '').trim(),
      });
    } else if (decision === RECEIPT_DECISION.NOT_PRESENTED) {
      // Leave item pending for future handover attempt (partial completion)
      continue;
    } else {
      throw new ApiError(422, `Invalid receipt decision for '${transferItem.snapshot.name}'.`);
    }
  }

  // Atomically consume the single-use handover token & execute all multi-collection writes in one ACID transaction
  const { savedTransfer, receivedCount } = await withTransaction(
    async (session) => {
      const findOpts = { returnDocument: 'after' };
      if (session) findOpts.session = session;

      const consumedLock = await Transfer.findOneAndUpdate(
        {
          _id: transferId,
          status: { $in: [TRANSFER_STATUS.SCHEDULED, TRANSFER_STATUS.PARTIALLY_COMPLETED] },
          'handoverToken.state': HANDOVER_TOKEN_STATE.SCANNED,
          'handoverToken.usedAt': null,
          'handoverToken.scanExpiresAt': { $gt: now },
        },
        {
          $set: {
            'handoverToken.state': HANDOVER_TOKEN_STATE.USED,
            'handoverToken.usedAt': now,
          },
        },
        findOpts
      );

      if (!consumedLock) {
        const latestQuery = Transfer.findById(transferId).select(
          'handoverToken.state handoverToken.usedAt'
        );
        if (session) latestQuery.session(session);
        const latest = await latestQuery;
        if (
          latest?.handoverToken?.state === HANDOVER_TOKEN_STATE.USED ||
          latest?.handoverToken?.usedAt
        ) {
          throw new ApiError(409, 'Handover pass token has already been used.');
        }
        throw new ApiError(400, 'Handover pass token is no longer valid or hold window expired.');
      }

      for (const plan of validatedPlans) {
        const { transferItem: srcItem, decision } = plan;
        const transferItem = consumedLock.items.id(srcItem._id) || srcItem;
        const med = await Medicine.findById(plan.med._id).session(session);
        if (!med) {
          throw new ApiError(404, `Medicine record for ${transferItem.medicineCode} not found.`);
        }

        if (decision === RECEIPT_DECISION.RECEIVED) {
          const { qty, labelVerified, note } = plan;
          transferItem.status = TRANSFER_ITEM_STATUS.RECEIVED;
          transferItem.receivedQuantity = qty;
          transferItem.receivedAt = now;
          transferItem.receivedBy = user._id;
          transferItem.checklist = {
            packagingIntact: true,
            batchMatches: true,
            expiryMatches: true,
            quantityMatches: true,
          };
          transferItem.labelVerified = labelVerified;
          transferItem.reasonCode = null;
          transferItem.note = note;

          med.status = MEDICINE_STATUS.TRANSFERRED;
          med.currentHolder = {
            type: 'organization',
            id: consumedLock.organizationId?._id || consumedLock.organizationId,
            name: orgName,
          };
          med.statusHistory.push({
            status: MEDICINE_STATUS.TRANSFERRED,
            note: `Handed over to ${orgName} via transfer ${consumedLock.transferCode}`,
            at: now,
            by: user._id,
          });
          await med.save({ session });

          await recordEvent({
            medicineId: med._id,
            eventType: CUSTODY_EVENT_TYPES.HANDOVER_RECEIVED,
            actorId: user._id,
            actorRole: user.role,
            data: {
              transferCode: consumedLock.transferCode,
              receivedQuantity: qty,
              unit: transferItem.snapshot.unit,
              labelVerified,
              organizationName: orgName,
            },
            session,
          });

          await ensureLotForReceivedTransferItem({
            transfer: consumedLock,
            transferItem,
            medicine: med,
            quantity: qty,
            receivedAt: now,
            actorUserId: user._id,
            now,
            session,
          });

          await maybeInjectFailure('transfer.receive.after_lot_create', {
            transferId: consumedLock._id,
            medicineId: med._id,
          });
        } else if (decision === RECEIPT_DECISION.REJECTED) {
          const { reasonCode, note } = plan;
          transferItem.status = TRANSFER_ITEM_STATUS.REJECTED;
          transferItem.receivedQuantity = null;
          transferItem.receivedAt = now;
          transferItem.receivedBy = user._id;
          transferItem.reasonCode = reasonCode;
          transferItem.note = note;

          med.status = MEDICINE_STATUS.REJECTED;
          med.rejectionSource = REJECTION_SOURCES.RECEIVING_ORG;
          med.rejectionReason = note || reasonCode;
          med.statusHistory.push({
            status: MEDICINE_STATUS.REJECTED,
            note: `Rejected at receipt by ${orgName}: ${reasonCode} - ${note || ''}`,
            at: now,
            by: user._id,
          });
          await med.save({ session });

          await recordEvent({
            medicineId: med._id,
            eventType: CUSTODY_EVENT_TYPES.HANDOVER_REJECTED_AT_RECEIPT,
            actorId: user._id,
            actorRole: user.role,
            data: {
              transferCode: consumedLock.transferCode,
              reasonCode,
              note,
              organizationName: orgName,
            },
            session,
          });
        }
      }

      // Mark token used cleanly
      consumedLock.handoverToken.state = HANDOVER_TOKEN_STATE.USED;
      consumedLock.handoverToken.usedAt = now;

      // Determine overall transfer status
      const pendingItems = consumedLock.items.filter(
        (ti) => ti.status === TRANSFER_ITEM_STATUS.PENDING
      );
      const receivedItems = consumedLock.items.filter(
        (ti) => ti.status === TRANSFER_ITEM_STATUS.RECEIVED
      );

      if (pendingItems.length === 0) {
        consumedLock.status = TRANSFER_STATUS.COMPLETED;
        consumedLock.completedAt = now;
      } else if (receivedItems.length > 0) {
        consumedLock.status = TRANSFER_STATUS.PARTIALLY_COMPLETED;
      }

      await consumedLock.save({ session });

      // If transfer completed, update Claim & Pickup
      if (consumedLock.status === TRANSFER_STATUS.COMPLETED) {
        const claim = await Claim.findById(consumedLock.claimId).session(session);
        if (claim) {
          claim.status = CLAIM_STATUS.COMPLETED;
          claim.statusHistory.push({
            status: CLAIM_STATUS.COMPLETED,
            note: `Transfer ${consumedLock.transferCode} completed`,
            at: now,
            by: user._id,
          });
          await claim.save({ session });
        }
        await markPickupCompletedForTransfer(consumedLock._id, {
          by: user._id,
          at: now,
          session,
        });
      }

      // Update Donation Status
      const allDonationMeds = await Medicine.find({
        donationId: consumedLock.donationId,
      }).session(session);
      const derivedStatus = deriveDonationStatus(allDonationMeds.map((m) => m.status));
      const donation = await Donation.findById(consumedLock.donationId).session(session);
      if (donation) {
        donation.status = derivedStatus;
        donation.statusHistory.push({
          status: derivedStatus,
          note: `Transfer ${consumedLock.transferCode} receipt processed (${consumedLock.status})`,
          at: now,
          by: user._id,
        });
        await donation.save({ session });
      }

      await maybeInjectFailure('transfer.receive.after_claim_update', {
        transferId: consumedLock._id,
      });

      return { savedTransfer: consumedLock, receivedCount: receivedItems.length };
    },
    { conflictMessage: 'Handover transaction conflicted concurrently. Please retry.' }
  );

  // Notifications & audit logs fire ONLY after atomic commit
  await notify(savedTransfer.donorId, {
    type: NOTIFICATION_TYPES.HANDOVER_COMPLETED,
    i18nKey: 'notifications.handoverCompleted',
    params: { transferCode: savedTransfer.transferCode, orgName },
    title: 'Handover Completed 🎉',
    message: `Transfer ${savedTransfer.transferCode} has been finalized by ${orgName}. Your receipt is ready.`,
    link: `/donor/handovers/${savedTransfer._id}`,
    push: true,
  });

  if (
    savedTransfer.status === TRANSFER_STATUS.COMPLETED ||
    savedTransfer.status === TRANSFER_STATUS.PARTIALLY_COMPLETED
  ) {
    await requestHandoverRatings({ transfer: savedTransfer, orgName });
  }

  await recordAuditLog({
    userId: user._id,
    action: AUDIT_ACTIONS.HANDOVER_COMPLETED,
    req,
    meta: {
      transferId: savedTransfer._id,
      transferCode: savedTransfer.transferCode,
      status: savedTransfer.status,
      receivedCount,
    },
  });

  const out = savedTransfer.toObject();
  out.handoverStatus = resolveEffectiveHandoverStatus(savedTransfer, orgName, now);
  out.serverTime = now.toISOString();
  delete out.handoverToken;
  return out;
};

/**
 * Cancels a transfer associated with a claim cancellation.
 * Throws 409 if any item has already been received.
 */
export const cancelTransferForClaim = async ({
  claimId,
  user,
  reason,
  req = null,
  session = null,
}) => {
  const transfer = await Transfer.findOne({ claimId }).session(session);
  if (!transfer) return null;

  const hasReceivedItem = transfer.items.some(
    (item) => item.status === TRANSFER_ITEM_STATUS.RECEIVED
  );

  if (hasReceivedItem) {
    throw new ApiError(
      409,
      'Cannot cancel match: one or more medicines have already been handed over and received by the organization.'
    );
  }

  const now = new Date();
  transfer.status = TRANSFER_STATUS.CANCELLED;
  transfer.cancelledAt = now;
  transfer.cancelledBy = user._id;
  transfer.cancelReason = reason;

  for (const item of transfer.items) {
    if (item.status === TRANSFER_ITEM_STATUS.PENDING) {
      item.status = TRANSFER_ITEM_STATUS.CANCELLED;
      await recordEvent({
        medicineId: item.medicineId,
        eventType: CUSTODY_EVENT_TYPES.MATCH_CANCELLED,
        actorId: user._id,
        actorRole: user.role,
        data: {
          transferCode: transfer.transferCode,
          reason,
        },
        session,
      });
    }
  }

  await transfer.save({ session });
  await cancelPickupForTransfer(transfer._id, {
    by: user._id,
    reason,
    at: now,
    notifyParties: true,
    session,
  });

  if (!session) {
    await recordAuditLog({
      userId: user._id,
      action: AUDIT_ACTIONS.TRANSFER_CANCELLED,
      req,
      meta: {
        transferId: transfer._id,
        transferCode: transfer.transferCode,
        reason,
      },
    });
  }

  return transfer;
};

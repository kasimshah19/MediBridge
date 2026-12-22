import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import mongoose from 'mongoose';
import Donation from '../src/models/Donation.js';
import Medicine from '../src/models/Medicine.js';
import Claim from '../src/models/Claim.js';
import Transfer from '../src/models/Transfer.js';
import Organization from '../src/models/Organization.js';
import CustodyEvent from '../src/models/CustodyEvent.js';
import InventoryLot from '../src/models/InventoryLot.js';
import InventoryMovement from '../src/models/InventoryMovement.js';
import Pickup from '../src/models/Pickup.js';
import DisposalRecord from '../src/models/DisposalRecord.js';
import PushSubscription from '../src/models/PushSubscription.js';
import User from '../src/models/User.js';
import NameAlias from '../src/models/NameAlias.js';
import OrgStats from '../src/models/OrgStats.js';
import AnomalyAlert from '../src/models/AnomalyAlert.js';
import Verification from '../src/models/Verification.js';
import { verifyChain } from '../src/services/custody.service.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, '../.env') });

export async function runConsistencyCheck({ uri, staleOrgStatsHours = 48 } = {}) {
  const targetUri = uri || process.env.TEST_MONGODB_URI || process.env.MONGODB_URI;
  if (!targetUri) {
    throw new Error('MONGODB_URI or TEST_MONGODB_URI must be set.');
  }

  let ownConnection = false;
  if (mongoose.connection.readyState !== 1) {
    await mongoose.connect(targetUri);
    ownConnection = true;
  }

  const anomalies = [];
  const now = new Date();

  try {
    // 1. Reserved medicines without an active Claim (pending or accepted) or active Transfer
    const reservedMeds = await Medicine.find({ status: 'reserved' }).lean();
    for (const med of reservedMeds) {
      const claim = await Claim.findOne({
        medicineIds: med._id,
        status: { $in: ['pending', 'accepted'] },
      }).lean();
      const activeTransfer = await Transfer.findOne({
        'items.medicineId': med._id,
        status: { $in: ['scheduled', 'in_transit', 'partially_completed'] },
      }).lean();
      if (!claim && !activeTransfer) {
        anomalies.push({
          rule: 'RESERVED_WITHOUT_ACTIVE_CLAIM_OR_TRANSFER',
          entity: `Medicine:${med.medicineId || med._id}`,
          detail: 'Medicine has status=reserved but no active Claim or Transfer references it.',
        });
      }
    }

    // 3. Completed transfers whose received items are not marked transferred/received
    const completedTransfers = await Transfer.find({ status: 'completed' }).lean();
    for (const tr of completedTransfers) {
      for (const item of tr.items || []) {
        if (item.status === 'received') {
          const med = await Medicine.findById(item.medicineId).lean();
          if (!med || med.status !== 'transferred') {
            anomalies.push({
              rule: 'COMPLETED_TRANSFER_MEDICINE_STATUS_MISMATCH',
              entity: `Transfer:${tr.transferCode}`,
              detail: `Item ${item.medicineCode} received in Transfer but Medicine.status=${med?.status || 'missing'}.`,
            });
          }
        }
      }
    }

    // 4. Approved/available medicines past expiryDate (expired stock still marked claimable)
    const expiredApproved = await Medicine.find({
      status: { $in: ['approved', 'reserved'] },
      expiryDate: { $lt: now },
    }).lean();
    for (const med of expiredApproved) {
      anomalies.push({
        rule: 'CLAIMABLE_MEDICINE_PAST_EXPIRY',
        entity: `Medicine:${med.medicineId || med._id}`,
        detail: `Medicine status=${med.status} despite expiryDate=${med.expiryDate?.toISOString()}.`,
      });
    }

    // 5. Draft donations containing verified/allocated/transferred items
    const donations = await Donation.find().lean();
    const donationIds = new Set(donations.map((d) => String(d._id)));
    for (const don of donations) {
      if (don.status === 'draft') {
        const progressed = await Medicine.countDocuments({
          donationId: don._id,
          status: { $in: ['approved', 'reserved', 'allocated', 'transferred'] },
        });
        if (progressed > 0) {
          anomalies.push({
            rule: 'DRAFT_DONATION_WITH_PROGRESSED_ITEMS',
            entity: `Donation:${don.donationCode || don._id}`,
            detail: `Donation is draft yet ${progressed} item(s) reached approved/reserved/allocated/transferred.`,
          });
        }
      }
    }

    // 6. Orphan medicines or claims referencing missing donation/org
    const allMeds = await Medicine.find()
      .select('_id medicineId donationId status rejectionSource')
      .lean();
    for (const med of allMeds) {
      if (!donationIds.has(String(med.donationId))) {
        anomalies.push({
          rule: 'ORPHAN_MEDICINE',
          entity: `Medicine:${med.medicineId || med._id}`,
          detail: `References missing Donation ${med.donationId}.`,
        });
      }
    }

    const claims = await Claim.find().lean();
    const orgIds = new Set((await Organization.find().select('_id').lean()).map((o) => String(o._id)));
    for (const claim of claims) {
      if (!donationIds.has(String(claim.donationId)) || !orgIds.has(String(claim.organizationId))) {
        anomalies.push({
          rule: 'ORPHAN_CLAIM_REFERENCE',
          entity: `Claim:${claim.claimCode}`,
          detail: 'References non-existent Donation or Organization.',
        });
      }
    }

    // 7. Custody hash chain cryptographic integrity
    const medIdsWithCustody = await CustodyEvent.distinct('medicineId');
    for (const medId of medIdsWithCustody) {
      const check = await verifyChain(medId);
      if (!check.valid) {
        anomalies.push({
          rule: 'BROKEN_CUSTODY_CHAIN',
          entity: `Medicine:${medId}`,
          detail: check.error || `Chain verification failed at seq=${check.brokenAtSeq}`,
        });
      }
    }

    // 8 & 9. Inventory lots with negative/exceeding stock and movements not matching balances
    const lots = await InventoryLot.find().lean();
    const movementsByLot = new Map();
    const allMovements = await InventoryMovement.find().sort({ at: 1, _id: 1 }).lean();
    const mvById = new Map(allMovements.map((m) => [String(m._id), m]));

    for (const mv of allMovements) {
      const key = String(mv.lotId);
      if (!movementsByLot.has(key)) movementsByLot.set(key, []);
      movementsByLot.get(key).push(mv);
    }

    for (const lot of lots) {
      if (lot.qtyRemaining < 0 || lot.qtyRemaining > lot.qtyReceived) {
        anomalies.push({
          rule: 'NEGATIVE_INVENTORY_LOT_STOCK',
          entity: `InventoryLot:${lot.medicineCode || lot._id}`,
          detail: `qtyRemaining=${lot.qtyRemaining} outside valid [0, ${lot.qtyReceived}] bounds.`,
        });
      }

      const lotMvs = movementsByLot.get(String(lot._id)) || [];
      let runningBalance = 0;
      for (const mv of lotMvs) {
        if (mv.type === 'received') {
          runningBalance += Number(mv.quantity || 0);
        } else if (mv.type === 'dispensed' || mv.type === 'written_off') {
          runningBalance -= Number(mv.quantity || 0);
        } else if (mv.type === 'reversal') {
          const orig = mv.reversalOfId ? mvById.get(String(mv.reversalOfId)) : null;
          if (!orig) {
            anomalies.push({
              rule: 'INVENTORY_MOVEMENT_BALANCE_MISMATCH',
              entity: `InventoryMovement:${mv._id}`,
              detail: `Reversal movement references missing original movement ${mv.reversalOfId}.`,
            });
          } else if (orig.type === 'dispensed' || orig.type === 'written_off') {
            runningBalance += Number(orig.quantity || 0);
          } else if (orig.type === 'received') {
            runningBalance -= Number(orig.quantity || 0);
          }
        }
        if (mv.balanceAfter !== runningBalance) {
          anomalies.push({
            rule: 'INVENTORY_MOVEMENT_BALANCE_MISMATCH',
            entity: `InventoryLot:${lot.medicineCode || lot._id}`,
            detail: `Movement ${mv._id} (${mv.type}) balanceAfter=${mv.balanceAfter} !== expected ${runningBalance}.`,
          });
        }
      }

      if (lotMvs.length > 0 && runningBalance !== lot.qtyRemaining) {
        anomalies.push({
          rule: 'INVENTORY_MOVEMENT_BALANCE_MISMATCH',
          entity: `InventoryLot:${lot.medicineCode || lot._id}`,
          detail: `Lot qtyRemaining=${lot.qtyRemaining} !== net movements balance=${runningBalance}.`,
        });
      }
    }

    // 10. Pickups still active for cancelled or missing transfers
    const pickups = await Pickup.find().lean();
    const transferMap = new Map(
      (await Transfer.find().select('_id transferCode status').lean()).map((t) => [
        String(t._id),
        t,
      ])
    );
    const terminalPickupStatuses = new Set(['cancelled', 'completed', 'expired']);
    for (const pkp of pickups) {
      const tr = transferMap.get(String(pkp.transferId));
      if (!terminalPickupStatuses.has(pkp.status) && (!tr || tr.status === 'cancelled')) {
        anomalies.push({
          rule: 'ACTIVE_PICKUP_FOR_CANCELLED_TRANSFER',
          entity: `Pickup:${pkp.pickupCode || pkp._id}`,
          detail: `Pickup status=${pkp.status} while Transfer=${tr ? tr.status : 'missing'}.`,
        });
      }
    }

    // 11. Disposed medicines without an append-only DisposalRecord
    const disposedMeds = await Medicine.find({ status: 'disposed' })
      .select('_id medicineId')
      .lean();
    const disposalRecords = await DisposalRecord.find().select('_id recordCode medicineIds').lean();
    const recordedMedIds = new Set();
    for (const dr of disposalRecords) {
      for (const mId of dr.medicineIds || []) {
        recordedMedIds.add(String(mId));
      }
    }
    for (const med of disposedMeds) {
      if (!recordedMedIds.has(String(med._id))) {
        anomalies.push({
          rule: 'DISPOSED_MEDICINE_WITHOUT_RECORD',
          entity: `Medicine:${med.medicineId || med._id}`,
          detail: 'Medicine status=disposed has no linked DisposalRecord.',
        });
      }
    }

    // 12. Orphan or blocked-user push subscriptions
    const pushSubs = await PushSubscription.find().select('_id userId endpointHash').lean();
    const usersById = new Map(
      (await User.find().select('_id accountStatus').lean()).map((u) => [String(u._id), u])
    );
    for (const sub of pushSubs) {
      const owner = usersById.get(String(sub.userId));
      if (!owner || ['suspended', 'blocked'].includes(owner.accountStatus)) {
        anomalies.push({
          rule: 'ORPHAN_PUSH_SUBSCRIPTION',
          entity: `PushSubscription:${sub.endpointHash?.slice(0, 12) || sub._id}`,
          detail: owner
            ? `Subscription belongs to ${owner.accountStatus} user ${sub.userId}.`
            : `Subscription references missing user ${sub.userId}.`,
        });
      }
    }

    // 13. Orphan NameAlias rows (missing user actor ref or blank keys)
    const aliases = await NameAlias.find()
      .select('_id aliasKey canonicalKey createdBy updatedBy')
      .lean();
    for (const alias of aliases) {
      const missingKey = !alias.aliasKey?.trim() || !alias.canonicalKey?.trim();
      const missingCreator = alias.createdBy && !usersById.has(String(alias.createdBy));
      const missingUpdater = alias.updatedBy && !usersById.has(String(alias.updatedBy));
      if (missingKey || missingCreator || missingUpdater) {
        anomalies.push({
          rule: 'ORPHAN_NAME_ALIAS',
          entity: `NameAlias:${alias.aliasKey || alias._id}`,
          detail: missingKey
            ? 'Alias row has empty aliasKey or canonicalKey.'
            : `Alias row references non-existent user (${missingCreator ? alias.createdBy : alias.updatedBy}).`,
        });
      }
    }

    // 14. Stale or orphan OrgStats rows
    const orgStatsRows = await OrgStats.find().select('_id organizationId updatedAt').lean();
    const staleCutoffMs = Math.max(1, Number(staleOrgStatsHours) || 48) * 60 * 60 * 1000;
    for (const stat of orgStatsRows) {
      if (!orgIds.has(String(stat.organizationId))) {
        anomalies.push({
          rule: 'STALE_ORGSTATS',
          entity: `OrgStats:${stat.organizationId}`,
          detail: 'OrgStats references non-existent Organization.',
        });
      } else if (!stat.updatedAt || now.getTime() - new Date(stat.updatedAt).getTime() > staleCutoffMs) {
        anomalies.push({
          rule: 'STALE_ORGSTATS',
          entity: `OrgStats:${stat.organizationId}`,
          detail: `OrgStats updatedAt=${stat.updatedAt ? new Date(stat.updatedAt).toISOString() : 'missing'} exceeds ${staleOrgStatsHours}h freshness window.`,
        });
      }
    }

    // 15. AnomalyAlert dedup duplicates (same dedupKey or duplicate open alert per type+subjectRef)
    const alerts = await AnomalyAlert.find()
      .select('_id alertCode dedupKey type subjectRef status')
      .lean();
    const seenDedupKeys = new Map();
    const seenOpenPairs = new Map();
    for (const al of alerts) {
      if (seenDedupKeys.has(al.dedupKey)) {
        anomalies.push({
          rule: 'DUPLICATE_ANOMALY_ALERT_DEDUP',
          entity: `AnomalyAlert:${al.alertCode || al._id}`,
          detail: `Duplicate dedupKey "${al.dedupKey}" also held by ${seenDedupKeys.get(al.dedupKey)}.`,
        });
      } else {
        seenDedupKeys.set(al.dedupKey, al.alertCode || String(al._id));
      }

      if (al.status === 'open') {
        const pairKey = `${al.type}|${al.subjectRef || ''}`;
        if (seenOpenPairs.has(pairKey)) {
          anomalies.push({
            rule: 'DUPLICATE_ANOMALY_ALERT_DEDUP',
            entity: `AnomalyAlert:${al.alertCode || al._id}`,
            detail: `Multiple open anomaly alerts for (${pairKey}) alongside ${seenOpenPairs.get(pairKey)}.`,
          });
        } else {
          seenOpenPairs.set(pairKey, al.alertCode || String(al._id));
        }
      }
    }

    // 14. Decided medicines (approved/rejected/more_info_required by pharmacist) without a Verification record
    const pharmacistDecidedMeds = allMeds.filter(
      (m) =>
        ['approved', 'rejected', 'more_info_required'].includes(m.status) &&
        !['auto_screening', 'donor_cancelled'].includes(m.rejectionSource)
    );
    const medIdsWithVerification = new Set(
      (await Verification.distinct('medicineId')).map((id) => String(id))
    );
    for (const m of pharmacistDecidedMeds) {
      if (!medIdsWithVerification.has(String(m._id))) {
        anomalies.push({
          rule: 'ORPHAN_VERIFIED_MEDICINE',
          entity: `Medicine:${m.medicineId || m._id}`,
          detail: `Medicine has pharmacist decision status "${m.status}" with no corresponding append-only Verification record.`,
        });
      }
    }

    return {
      ok: anomalies.length === 0,
      checked: {
        donations: donations.length,
        medicines: allMeds.length,
        claims: claims.length,
        transfers: await Transfer.countDocuments(),
        custodyChains: medIdsWithCustody.length,
        inventoryLots: lots.length,
        inventoryMovements: allMovements.length,
        pickups: pickups.length,
        disposalRecords: disposalRecords.length,
        pushSubscriptions: pushSubs.length,
        nameAliases: aliases.length,
        orgStats: orgStatsRows.length,
        anomalyAlerts: alerts.length,
        verifications: medIdsWithVerification.size,
      },
      anomalies,
    };
  } finally {
    if (ownConnection) {
      await mongoose.disconnect();
    }
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  runConsistencyCheck()
    .then((report) => {
      console.log('=== MediBridge DB Consistency Report ===');
      console.log(JSON.stringify(report, null, 2));
      process.exit(report.ok ? 0 : 1);
    })
    .catch((err) => {
      console.error('Consistency check failed:', err);
      process.exit(1);
    });
}

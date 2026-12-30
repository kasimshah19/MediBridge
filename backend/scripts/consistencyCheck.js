import dotenv from 'dotenv';
import fs from 'fs';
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
import OutboxEvent from '../src/models/OutboxEvent.js';
import IdempotencyRecord from '../src/models/IdempotencyRecord.js';
import { verifyChain } from '../src/services/custody.service.js';
import { deriveDonationStatus } from '../src/services/verification.service.js';
import { getGridFSBucket } from '../src/services/storage.service.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, '../.env') });

export async function runConsistencyCheck({
  uri,
  staleOrgStatsHours = 48,
  checkLocalUploads = process.env.STORAGE_DRIVER === 'local',
  uploadsBaseDir = path.resolve(__dirname, '../uploads'),
  repair = false,
} = {}) {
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
    // 1. Reserved medicines without an accepted Claim or active Transfer
    const reservedMeds = await Medicine.find({ status: 'reserved' }).lean();
    for (const med of reservedMeds) {
      const claim = await Claim.findOne({
        medicineIds: med._id,
        status: 'accepted',
      }).lean();
      const activeTransfer = await Transfer.findOne({
        'items.medicineId': med._id,
        status: { $in: ['scheduled', 'in_transit', 'partially_completed'] },
      }).lean();
      if (!claim && !activeTransfer) {
        anomalies.push({
          rule: 'RESERVED_WITHOUT_ACTIVE_CLAIM_OR_TRANSFER',
          entity: `Medicine:${med.medicineId || med._id}`,
          detail: 'Medicine has status=reserved but no accepted Claim or active Transfer references it.',
        });
      }
    }

    // 2. Transferred medicines without received transfer lines AND completed transfers mismatch
    const allTransfers = await Transfer.find().lean();
    const receivedMedIds = new Set();
    for (const tr of allTransfers) {
      for (const item of tr.items || []) {
        if (item.status === 'received') {
          receivedMedIds.add(String(item.medicineId));
          if (tr.status === 'completed') {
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
    }
    const transferredMeds = await Medicine.find({ status: 'transferred' })
      .select('_id medicineId')
      .lean();
    for (const med of transferredMeds) {
      if (!receivedMedIds.has(String(med._id))) {
        anomalies.push({
          rule: 'TRANSFERRED_WITHOUT_RECEIVED_LINE',
          entity: `Medicine:${med.medicineId || med._id}`,
          detail: 'Medicine status=transferred has no Transfer line with status=received.',
        });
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
      .select('_id medicineId donationId status rejectionSource photos.storedName')
      .lean();
    const medsByDonation = new Map();
    for (const med of allMeds) {
      const dKey = String(med.donationId);
      if (!medsByDonation.has(dKey)) medsByDonation.set(dKey, []);
      medsByDonation.get(dKey).push(med);
      if (!donationIds.has(dKey)) {
        anomalies.push({
          rule: 'ORPHAN_MEDICINE',
          entity: `Medicine:${med.medicineId || med._id}`,
          detail: `References missing Donation ${med.donationId}.`,
        });
      }
    }

    // 5b. Donations whose derived status mismatches items (skip draft, screening_rejected, cancelled)
    for (const don of donations) {
      if (['draft', 'screening_rejected', 'cancelled'].includes(don.status)) continue;
      const items = medsByDonation.get(String(don._id)) || [];
      if (items.length === 0) continue;
      const expected = deriveDonationStatus(items);
      const acceptable =
        don.status === expected ||
        (don.status === 'submitted' && expected === 'under_verification');
      if (!acceptable) {
        if (repair) {
          await Donation.updateOne(
            { _id: don._id },
            { $set: { status: expected } }
          );
        } else {
          anomalies.push({
            rule: 'DONATION_STATUS_MISMATCH',
            entity: `Donation:${don.donationCode || don._id}`,
            detail: `Donation.status=${don.status} mismatches derived item status=${expected}.`,
          });
        }
      }
    }

    const claims = await Claim.find().lean();
    const transferClaimIds = new Set(allTransfers.map((t) => String(t.claimId)));
    const orgIds = new Set((await Organization.find().select('_id').lean()).map((o) => String(o._id)));
    for (const claim of claims) {
      if (!donationIds.has(String(claim.donationId)) || !orgIds.has(String(claim.organizationId))) {
        anomalies.push({
          rule: 'ORPHAN_CLAIM_REFERENCE',
          entity: `Claim:${claim.claimCode}`,
          detail: 'References non-existent Donation or Organization.',
        });
      }
      if (claim.status === 'accepted' && !transferClaimIds.has(String(claim._id))) {
        anomalies.push({
          rule: 'ACCEPTED_CLAIM_WITHOUT_TRANSFER',
          entity: `Claim:${claim.claimCode}`,
          detail: 'Claim is accepted but has no Transfer document.',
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

    // 8 & 9. Inventory lots with negative/exceeding stock, movements not matching balances,
    // and received transfer lines missing corresponding InventoryLot
    const lots = await InventoryLot.find().lean();
    const lotByTransferAndMed = new Set(
      lots.map((l) => `${String(l.transferId)}|${String(l.medicineId || l.medicineCode || '')}`)
    );
    for (const tr of allTransfers) {
      for (const item of tr.items || []) {
        if (item.status === 'received') {
          const byIdKey = `${String(tr._id)}|${String(item.medicineId)}`;
          const byCodeKey = `${String(tr._id)}|${String(item.medicineCode || '')}`;
          if (!lotByTransferAndMed.has(byIdKey) && !lotByTransferAndMed.has(byCodeKey)) {
            anomalies.push({
              rule: 'RECEIVED_TRANSFER_LINE_WITHOUT_INVENTORY_LOT',
              entity: `Transfer:${tr.transferCode || tr._id}`,
              detail: `Transfer line for medicine ${item.medicineCode || item.medicineId} is received but has no InventoryLot.`,
            });
          }
        }
      }
    }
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

    // 14. Decided medicines without Verification AND Verification records without matching Medicine decision
    const pharmacistDecidedMeds = allMeds.filter(
      (m) =>
        ['approved', 'rejected', 'more_info_required'].includes(m.status) &&
        !['auto_screening', 'donor_cancelled'].includes(m.rejectionSource)
    );
    const medsById = new Map(allMeds.map((m) => [String(m._id), m]));
    const allVerifications = await Verification.find()
      .select('_id medicineId decision verifiedAt createdAt')
      .sort({ verifiedAt: 1, createdAt: 1, _id: 1 })
      .lean();
    const medIdsWithVerification = new Set(allVerifications.map((v) => String(v.medicineId)));
    const latestVerifByMed = new Map();
    for (const v of allVerifications) {
      const mId = String(v.medicineId);
      if (!medsById.has(mId)) {
        anomalies.push({
          rule: 'VERIFICATION_WITHOUT_MEDICINE',
          entity: `Verification:${v._id}`,
          detail: `Verification references non-existent Medicine ${v.medicineId}.`,
        });
      } else {
        latestVerifByMed.set(mId, v);
      }
    }
    for (const [mId, latest] of latestVerifByMed.entries()) {
      const med = medsById.get(mId);
      if (!med) continue;
      const decisionToExpected = {
        approved: new Set(['approved', 'reserved', 'transferred', 'expired', 'disposed']),
        rejected: new Set(['rejected', 'disposed']),
        more_info_required: new Set(['more_info_required', 'pending', 'rejected', 'expired', 'disposed']),
      };
      const allowed = decisionToExpected[latest.decision];
      if (allowed && !allowed.has(med.status)) {
        anomalies.push({
          rule: 'VERIFICATION_DECISION_MISMATCH',
          entity: `Verification:${latest._id}`,
          detail: `Latest Verification decision=${latest.decision} mismatches Medicine.status=${med.status}.`,
        });
      }
    }
    for (const m of pharmacistDecidedMeds) {
      if (!medIdsWithVerification.has(String(m._id))) {
        anomalies.push({
          rule: 'ORPHAN_VERIFIED_MEDICINE',
          entity: `Medicine:${m.medicineId || m._id}`,
          detail: `Medicine has pharmacist decision status "${m.status}" with no corresponding append-only Verification record.`,
        });
      }
    }

    // 15. Orphan storage files (GridFS + optional local uploads)
    const referencedStoredNames = new Set();
    const orgDocsRows = await Organization.find().select('documents.storedName').lean();
    for (const org of orgDocsRows) {
      for (const doc of org.documents || []) {
        if (doc.storedName) referencedStoredNames.add(doc.storedName);
      }
    }
    for (const med of allMeds) {
      for (const ph of med.photos || []) {
        if (ph.storedName) referencedStoredNames.add(ph.storedName);
      }
    }

    let orphanStorageFiles = 0;
    try {
      const bucket = getGridFSBucket();
      const gridFiles = await bucket.find({}).toArray();
      for (const gf of gridFiles) {
        if (!referencedStoredNames.has(gf.filename)) {
          orphanStorageFiles++;
          anomalies.push({
            rule: 'ORPHAN_STORAGE_FILE',
            entity: `GridFS:${gf.filename}`,
            detail: `GridFS object "${gf.filename}" (${gf.length} bytes) is unreferenced by any Organization or Medicine.`,
          });
        }
      }
    } catch {
      // Ignore GridFS listing failure only when bucket is absent/not applicable
    }

    if (checkLocalUploads && uploadsBaseDir && fs.existsSync(uploadsBaseDir)) {
      const scanSubdirs = ['org-docs', 'medicine-photos'];
      const walkFiles = (dir) => {
        if (!fs.existsSync(dir)) return [];
        const out = [];
        for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
          const p = path.join(dir, ent.name);
          if (ent.isDirectory()) out.push(...walkFiles(p));
          else if (ent.name !== '.gitkeep') out.push(p);
        }
        return out;
      };
      for (const sub of scanSubdirs) {
        for (const filePath of walkFiles(path.join(uploadsBaseDir, sub))) {
          const base = path.basename(filePath);
          if (!referencedStoredNames.has(base)) {
            orphanStorageFiles++;
            anomalies.push({
              rule: 'ORPHAN_STORAGE_FILE',
              entity: `LocalFile:${path.relative(uploadsBaseDir, filePath).replace(/\\/g, '/')}`,
              detail: `Local upload "${base}" is unreferenced by any Organization or Medicine.`,
            });
          }
        }
      }
    }

    // 16. Orphan / stalled OutboxEvent rows older than 1 day
    const outboxCutoff = new Date(now.getTime() - 24 * 60 * 60 * 1000);
    const orphanOutbox = await OutboxEvent.find({
      status: { $in: ['pending', 'processing', 'failed'] },
      createdAt: { $lt: outboxCutoff },
    })
      .select('_id type dedupKey status createdAt')
      .lean();
    for (const ob of orphanOutbox) {
      anomalies.push({
        rule: 'ORPHAN_OUTBOX_EVENT',
        entity: `OutboxEvent:${ob.dedupKey || ob._id}`,
        detail: `Outbox row (${ob.type}, status=${ob.status}) older than 24h createdAt=${ob.createdAt?.toISOString()}.`,
      });
    }

    // 17. Idempotency keys stuck in_progress older than 10 minutes
    const idempCutoff = new Date(now.getTime() - 10 * 60 * 1000);
    const stuckIdemp = await IdempotencyRecord.find({
      status: 'in_progress',
      createdAt: { $lt: idempCutoff },
    })
      .select('_id key route createdAt')
      .lean();
    for (const rec of stuckIdemp) {
      anomalies.push({
        rule: 'STUCK_IDEMPOTENCY_KEY',
        entity: `IdempotencyRecord:${rec.key || rec._id}`,
        detail: `Idempotency key for ${rec.route} stuck in_progress since ${rec.createdAt?.toISOString()}.`,
      });
    }

    return {
      ok: anomalies.length === 0,
      checked: {
        donations: donations.length,
        medicines: allMeds.length,
        claims: claims.length,
        transfers: allTransfers.length,
        custodyChains: medIdsWithCustody.length,
        inventoryLots: lots.length,
        inventoryMovements: allMovements.length,
        pickups: pickups.length,
        disposalRecords: disposalRecords.length,
        pushSubscriptions: pushSubs.length,
        nameAliases: aliases.length,
        orgStats: orgStatsRows.length,
        anomalyAlerts: alerts.length,
        verifications: allVerifications.length,
        orphanOutbox: orphanOutbox.length,
        stuckIdempotency: stuckIdemp.length,
        orphanStorageFiles,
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
  runConsistencyCheck({ repair: process.argv.includes('--repair') })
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

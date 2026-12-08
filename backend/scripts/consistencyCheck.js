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
import { verifyChain } from '../src/services/custody.service.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, '../.env') });

export async function runConsistencyCheck({ uri } = {}) {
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
    const allMeds = await Medicine.find().select('_id medicineId donationId').lean();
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

    return {
      ok: anomalies.length === 0,
      checked: {
        donations: donations.length,
        medicines: allMeds.length,
        claims: claims.length,
        transfers: await Transfer.countDocuments(),
        custodyChains: medIdsWithCustody.length,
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

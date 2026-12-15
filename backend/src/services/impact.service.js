import { DateTime } from 'luxon';
import Transfer from '../models/Transfer.js';
import Organization from '../models/Organization.js';
import Donation from '../models/Donation.js';
import Medicine from '../models/Medicine.js';
import Verification from '../models/Verification.js';
import InventoryMovement from '../models/InventoryMovement.js';
import DisposalRecord from '../models/DisposalRecord.js';
import {
  DONATION_STATUS,
  INVENTORY_MOVEMENT_TYPES,
  MEDICINE_STATUS,
  ORG_STATUS,
  REJECTION_SOURCES,
  TRANSFER_ITEM_STATUS,
  TRANSFER_STATUS,
} from '../config/constants.js';
import { TIMEZONE } from '../utils/dates.js';
import { sanitizeCsvCell } from './report.service.js';

export const IMPACT_CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes
export const IMPACT_MIN_CITY_CONTRIBUTORS = 3;
export const IMPACT_MIN_HANDOVERS_FOR_AVG_DAYS = 5;

const impactCache = new Map();

export const clearImpactCache = () => {
  impactCache.clear();
};

const toIstMonthKey = (date) => {
  if (!date) return null;
  const dt = DateTime.fromJSDate(new Date(date), { zone: TIMEZONE });
  if (!dt.isValid) return null;
  return dt.toFormat('yyyy-MM');
};

const formatIstMonthLabel = (monthKey) => {
  const dt = DateTime.fromFormat(monthKey, 'yyyy-MM', { zone: TIMEZONE });
  return dt.isValid ? dt.toFormat('MMM yyyy') : monthKey;
};

const normalizeCityKey = (value) => {
  if (typeof value !== 'string') return '';
  return value.trim().toLowerCase();
};

/**
 * Compute strictly real, privacy-safe public impact aggregates.
 * Never returns personal names, emails, phones, reference codes, coordinates,
 * rupee valuations, or small-cell (<3) city/organization breakdowns.
 */
export const computePublicImpactMetrics = async ({ months = 12, now = new Date() } = {}) => {
  const requestedMonths = Math.max(1, Math.min(36, Number(months) || 12));

  const [
    completedTransfers,
    receivedUnitTransfers,
    receiptRejectedTransfers,
    verifiedOrganizations,
    verifiedOrgCities,
    donationCities,
    rejectedMedicines,
    verifications,
    dispensedMovements,
    reversalMovements,
    disposalRecords,
  ] = await Promise.all([
    Transfer.find({ status: TRANSFER_STATUS.COMPLETED })
      .select('donationId completedAt')
      .lean(),
    Transfer.find({
      status: { $ne: TRANSFER_STATUS.CANCELLED },
      'items.status': TRANSFER_ITEM_STATUS.RECEIVED,
    })
      .select('completedAt updatedAt items.status items.receivedQuantity items.receivedAt items.snapshot.quantity')
      .lean(),
    Transfer.find({
      'items.status': TRANSFER_ITEM_STATUS.REJECTED,
    })
      .select('updatedAt completedAt items.medicineId items.status items.receivedAt')
      .lean(),
    Organization.countDocuments({ verificationStatus: ORG_STATUS.VERIFIED }),
    Organization.find({ verificationStatus: ORG_STATUS.VERIFIED }).select('city').lean(),
    Donation.find({ status: { $ne: DONATION_STATUS.DRAFT } })
      .select('pickupAddress.city')
      .lean(),
    Medicine.find({
      status: MEDICINE_STATUS.REJECTED,
      rejectionSource: { $ne: REJECTION_SOURCES.DONOR_CANCELLED },
    })
      .select('_id rejectionSource screening.status screening.checkedAt updatedAt createdAt')
      .lean(),
    Verification.find({}).select('verifiedAt createdAt').lean(),
    InventoryMovement.find({ type: INVENTORY_MOVEMENT_TYPES.DISPENSED })
      .select('_id organizationId quantity at')
      .lean(),
    InventoryMovement.find({
      type: INVENTORY_MOVEMENT_TYPES.REVERSAL,
      reversalOfId: { $ne: null },
    })
      .select('reversalOfId')
      .lean(),
    DisposalRecord.find({}).select('declaredAt').lean(),
  ]);

  // 1. Completed handovers + average days submit -> handover (>= 5 handovers threshold)
  const completedHandovers = completedTransfers.length;
  let averageDaysSubmitToHandover = null;
  if (completedHandovers >= IMPACT_MIN_HANDOVERS_FOR_AVG_DAYS) {
    const donationIds = completedTransfers.map((t) => t.donationId).filter(Boolean);
    const donations = donationIds.length
      ? await Donation.find({ _id: { $in: donationIds } }).select('submittedAt createdAt').lean()
      : [];
    const donationMap = new Map(donations.map((d) => [String(d._id), d]));

    let totalDays = 0;
    let validSamples = 0;
    for (const tr of completedTransfers) {
      if (!tr.completedAt || !tr.donationId) continue;
      const don = donationMap.get(String(tr.donationId));
      const startAt = don?.submittedAt || don?.createdAt;
      if (!startAt) continue;
      const diffMs = new Date(tr.completedAt).getTime() - new Date(startAt).getTime();
      const diffDays = Math.max(0, diffMs / (1000 * 60 * 60 * 24));
      totalDays += diffDays;
      validSamples += 1;
    }
    if (validSamples >= IMPACT_MIN_HANDOVERS_FOR_AVG_DAYS) {
      averageDaysSubmitToHandover = Number((totalDays / validSamples).toFixed(1));
    }
  }

  // 2. Cities covered (only count cities with >= 3 contributing records)
  const cityCounts = new Map();
  for (const org of verifiedOrgCities) {
    const key = normalizeCityKey(org.city);
    if (!key) continue;
    cityCounts.set(key, (cityCounts.get(key) || 0) + 1);
  }
  for (const don of donationCities) {
    const key = normalizeCityKey(don.pickupAddress?.city);
    if (!key) continue;
    cityCounts.set(key, (cityCounts.get(key) || 0) + 1);
  }
  let citiesCovered = 0;
  for (const count of cityCounts.values()) {
    if (count >= IMPACT_MIN_CITY_CONTRIBUTORS) {
      citiesCovered += 1;
    }
  }

  // 3. Monthly IST accumulator map
  const monthBuckets = new Map();
  const ensureMonthBucket = (monthKey) => {
    if (!monthKey) return null;
    if (!monthBuckets.has(monthKey)) {
      monthBuckets.set(monthKey, {
        month: monthKey,
        label: formatIstMonthLabel(monthKey),
        completedHandovers: 0,
        medicinesTransferredUnits: 0,
        pharmacistVerifications: 0,
        itemsSafetyScreenedOut: 0,
        unitsDispensedReported: 0,
        disposalsSelfDeclared: 0,
      });
    }
    return monthBuckets.get(monthKey);
  };

  for (const tr of completedTransfers) {
    const mKey = toIstMonthKey(tr.completedAt);
    const bucket = ensureMonthBucket(mKey);
    if (bucket) bucket.completedHandovers += 1;
  }

  // 4. Transferred units (donor-declared quantities received by NGOs)
  let medicinesTransferredUnits = 0;
  for (const tr of receivedUnitTransfers) {
    for (const item of tr.items || []) {
      if (item.status !== TRANSFER_ITEM_STATUS.RECEIVED) continue;
      const qty = Number(item.receivedQuantity ?? item.snapshot?.quantity ?? 0);
      if (!Number.isFinite(qty) || qty <= 0) continue;
      medicinesTransferredUnits += qty;
      const mKey = toIstMonthKey(item.receivedAt || tr.completedAt || tr.updatedAt);
      const bucket = ensureMonthBucket(mKey);
      if (bucket) bucket.medicinesTransferredUnits += qty;
    }
  }

  // 5. Items stopped before reaching a patient (auto-screening + pharmacist + receipt rejections)
  const countedReceiptMedicineIds = new Set();
  const safetyBreakdown = {
    autoScreening: 0,
    pharmacist: 0,
    receiptRejection: 0,
  };

  for (const med of rejectedMedicines) {
    let counted = false;
    if (med.rejectionSource === REJECTION_SOURCES.AUTO_SCREENING) {
      safetyBreakdown.autoScreening += 1;
      counted = true;
    } else if (med.rejectionSource === REJECTION_SOURCES.PHARMACIST) {
      safetyBreakdown.pharmacist += 1;
      counted = true;
    } else if (med.rejectionSource === REJECTION_SOURCES.RECEIVING_ORG) {
      safetyBreakdown.receiptRejection += 1;
      countedReceiptMedicineIds.add(String(med._id));
      counted = true;
    } else if (med.screening?.status === 'rejected') {
      safetyBreakdown.autoScreening += 1;
      counted = true;
    }

    if (counted) {
      const mKey = toIstMonthKey(med.screening?.checkedAt || med.updatedAt || med.createdAt);
      const bucket = ensureMonthBucket(mKey);
      if (bucket) bucket.itemsSafetyScreenedOut += 1;
    }
  }

  // Include receipt-rejected Transfer items if their Medicine record did not already record receiving_org rejection
  for (const tr of receiptRejectedTransfers) {
    for (const item of tr.items || []) {
      if (item.status !== TRANSFER_ITEM_STATUS.REJECTED) continue;
      const medId = item.medicineId ? String(item.medicineId) : null;
      if (medId && countedReceiptMedicineIds.has(medId)) continue;
      if (medId) countedReceiptMedicineIds.add(medId);
      safetyBreakdown.receiptRejection += 1;
      const mKey = toIstMonthKey(item.receivedAt || tr.completedAt || tr.updatedAt);
      const bucket = ensureMonthBucket(mKey);
      if (bucket) bucket.itemsSafetyScreenedOut += 1;
    }
  }

  const itemsSafetyScreenedOut =
    safetyBreakdown.autoScreening + safetyBreakdown.pharmacist + safetyBreakdown.receiptRejection;

  // 6. Pharmacist verifications
  const pharmacistVerifications = verifications.length;
  for (const ver of verifications) {
    const mKey = toIstMonthKey(ver.verifiedAt || ver.createdAt);
    const bucket = ensureMonthBucket(mKey);
    if (bucket) bucket.pharmacistVerifications += 1;
  }

  // 7. Units dispensed reported by organizations (net after reversals, self-reported)
  const reversedIds = new Set(
    reversalMovements.map((r) => String(r.reversalOfId)).filter(Boolean)
  );
  let unitsDispensedReportedByOrganizations = 0;
  const reportingOrgSet = new Set();
  for (const mv of dispensedMovements) {
    if (reversedIds.has(String(mv._id))) continue;
    const qty = Number(mv.quantity || 0);
    if (!Number.isFinite(qty) || qty <= 0) continue;
    unitsDispensedReportedByOrganizations += qty;
    if (mv.organizationId) {
      reportingOrgSet.add(String(mv.organizationId));
    }
    const mKey = toIstMonthKey(mv.at);
    const bucket = ensureMonthBucket(mKey);
    if (bucket) bucket.unitsDispensedReported += qty;
  }

  // 8. Disposals self-declared
  const disposalsSelfDeclared = disposalRecords.length;
  for (const dsp of disposalRecords) {
    const mKey = toIstMonthKey(dsp.declaredAt);
    const bucket = ensureMonthBucket(mKey);
    if (bucket) bucket.disposalsSelfDeclared += 1;
  }

  // 9. Zero-fill monthly series between first real activity and now (IST), bounded by requestedMonths
  const allMonthKeys = Array.from(monthBuckets.keys()).sort();
  const monthly = [];
  if (allMonthKeys.length > 0) {
    const earliestDt = DateTime.fromFormat(allMonthKeys[0], 'yyyy-MM', { zone: TIMEZONE }).startOf(
      'month'
    );
    const currentDt = DateTime.fromJSDate(new Date(now), { zone: TIMEZONE }).startOf('month');
    const windowStartDt = currentDt.minus({ months: requestedMonths - 1 });
    const startDt = earliestDt > windowStartDt ? earliestDt : windowStartDt;

    if (startDt.isValid && currentDt.isValid && startDt <= currentDt) {
      let cursor = startDt;
      while (cursor <= currentDt) {
        const key = cursor.toFormat('yyyy-MM');
        const existing = monthBuckets.get(key);
        monthly.push(
          existing || {
            month: key,
            label: cursor.toFormat('MMM yyyy'),
            completedHandovers: 0,
            medicinesTransferredUnits: 0,
            pharmacistVerifications: 0,
            itemsSafetyScreenedOut: 0,
            unitsDispensedReported: 0,
            disposalsSelfDeclared: 0,
          }
        );
        cursor = cursor.plus({ months: 1 });
      }
    }
  }

  const isZeroState =
    completedHandovers === 0 &&
    medicinesTransferredUnits === 0 &&
    verifiedOrganizations === 0 &&
    citiesCovered === 0 &&
    itemsSafetyScreenedOut === 0 &&
    pharmacistVerifications === 0 &&
    unitsDispensedReportedByOrganizations === 0 &&
    disposalsSelfDeclared === 0;

  return {
    completedHandovers,
    medicinesTransferredUnits,
    verifiedOrganizations,
    citiesCovered,
    itemsSafetyScreenedOut,
    safetyBreakdown,
    pharmacistVerifications,
    averageDaysSubmitToHandover,
    unitsDispensedReportedByOrganizations,
    dispensingReportingOrganizations:
      reportingOrgSet.size >= IMPACT_MIN_CITY_CONTRIBUTORS ? reportingOrgSet.size : null,
    disposalsSelfDeclared,
    monthly,
    monthsRequested: requestedMonths,
    isZeroState,
    thresholds: {
      minCityContributors: IMPACT_MIN_CITY_CONTRIBUTORS,
      minHandoversForAvgDays: IMPACT_MIN_HANDOVERS_FOR_AVG_DAYS,
    },
    disclosures: {
      unitsLabel: 'units as declared by donors',
      dispensingLabel: 'self-reported by verified organizations',
      disposalsLabel: 'self-declared disposals',
    },
    generatedAt: new Date(now).toISOString(),
  };
};

export const getPublicImpactMetrics = async ({
  months = 12,
  now = new Date(),
  bypassCache = false,
} = {}) => {
  const normalizedMonths = Math.max(1, Math.min(36, Number(months) || 12));
  const cacheKey = `impact:${normalizedMonths}`;
  const currentTs = new Date(now).getTime();

  if (!bypassCache) {
    const cached = impactCache.get(cacheKey);
    if (cached && cached.expiresAt > currentTs) {
      return cached.data;
    }
  }

  const data = await computePublicImpactMetrics({ months: normalizedMonths, now });
  impactCache.set(cacheKey, {
    data,
    expiresAt: currentTs + IMPACT_CACHE_TTL_MS,
  });
  return data;
};

/**
 * Render injection-safe CSV of public impact aggregates and monthly IST series.
 */
export const formatImpactCsv = (impact) => {
  const lines = [];
  lines.push(['Section', 'Metric / Month (IST)', 'Value', 'Notes'].map(sanitizeCsvCell).join(','));

  const summaryRows = [
    ['Summary', 'Completed Handovers', impact.completedHandovers, 'Transfers with completed handover'],
    [
      'Summary',
      'Medicines Transferred Units',
      impact.medicinesTransferredUnits,
      'Units as declared by donors',
    ],
    ['Summary', 'Verified Organizations', impact.verifiedOrganizations, 'Active verified NGOs & clinics'],
    [
      'Summary',
      'Cities Covered',
      impact.citiesCovered,
      `Only cities with at least ${IMPACT_MIN_CITY_CONTRIBUTORS} contributing records`,
    ],
    [
      'Summary',
      'Items Safety Screened Out',
      impact.itemsSafetyScreenedOut,
      'Stopped by auto-screening, pharmacist review, or receipt verification',
    ],
    ['Summary', 'Pharmacist Verifications', impact.pharmacistVerifications, 'Pharmacist review decisions'],
    [
      'Summary',
      'Average Days Submit to Handover',
      impact.averageDaysSubmitToHandover === null
        ? 'Insufficient data (<5 completed handovers)'
        : impact.averageDaysSubmitToHandover,
      'Calculated once 5+ handovers are completed',
    ],
    [
      'Summary',
      'Units Dispensed (Organizations)',
      impact.unitsDispensedReportedByOrganizations,
      'Self-reported by participating organizations',
    ],
    ['Summary', 'Disposals Self-Declared', impact.disposalsSelfDeclared, 'Self-declared disposal logs'],
    ['Metadata', 'Generated At (UTC)', impact.generatedAt, 'No names, codes, or coordinates included'],
  ];

  for (const row of summaryRows) {
    lines.push(row.map(sanitizeCsvCell).join(','));
  }

  lines.push('');
  lines.push(
    [
      'Month (IST)',
      'Completed Handovers',
      'Medicines Transferred Units (Donor-Declared)',
      'Pharmacist Verifications',
      'Items Safety Screened Out',
      'Units Dispensed (Self-Reported)',
      'Disposals Self-Declared',
    ]
      .map(sanitizeCsvCell)
      .join(',')
  );

  for (const m of impact.monthly || []) {
    lines.push(
      [
        m.month,
        m.completedHandovers,
        m.medicinesTransferredUnits,
        m.pharmacistVerifications,
        m.itemsSafetyScreenedOut,
        m.unitsDispensedReported,
        m.disposalsSelfDeclared,
      ]
        .map(sanitizeCsvCell)
        .join(',')
    );
  }

  return `\uFEFF${lines.join('\n')}`;
};

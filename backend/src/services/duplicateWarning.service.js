import mongoose from 'mongoose';
import Donation from '../models/Donation.js';
import Medicine from '../models/Medicine.js';
import { DONATION_STATUS } from '../config/constants.js';
import env from '../config/env.js';
import { normalizeName, similarity, resolveName } from '../utils/medicineNames.js';
import { getMergedAliasMap } from './nameAlias.service.js';
import { runAssistiveHint } from '../utils/assistFailSafe.js';
import logger from '../utils/logger.js';

const MAX_BATCH_LEN = 60;
const TWELVE_MONTHS_MS = 365 * 24 * 60 * 60 * 1000;

/**
 * Normalizes a batch number: uppercase, trims, removes spaces and hyphens.
 */
export function normalizeBatchNumber(raw = '') {
  return String(raw || '')
    .slice(0, MAX_BATCH_LEN)
    .toUpperCase()
    .replace(/[\s-]+/g, '')
    .trim();
}

/**
 * Fast Levenshtein edit distance for short uppercase batch strings.
 */
export function batchEditDistance(a = '', b = '') {
  const s1 = String(a).slice(0, MAX_BATCH_LEN);
  const s2 = String(b).slice(0, MAX_BATCH_LEN);
  if (s1 === s2) return 0;
  const m = s1.length;
  const n = s2.length;
  if (m === 0) return n;
  if (n === 0) return m;
  if (Math.abs(m - n) > 2) return Math.abs(m - n);

  let prev = new Array(n + 1);
  let curr = new Array(n + 1);
  for (let j = 0; j <= n; j++) prev[j] = j;

  for (let i = 1; i <= m; i++) {
    curr[0] = i;
    for (let j = 1; j <= n; j++) {
      const cost = s1[i - 1] === s2[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    const tmp = prev;
    prev = curr;
    curr = tmp;
  }
  return prev[n];
}

/**
 * Extracts canonical "YYYY-MM" expiry month from Date or "YYYY-MM[-DD]" string.
 */
export function toExpiryMonthKey(input) {
  if (!input) return '';
  if (typeof input === 'string') {
    const trimmed = input.trim();
    const ym = trimmed.match(/^(\d{4})-(\d{2})/);
    if (ym) return `${ym[1]}-${ym[2]}`;
    const mmyyyy = trimmed.match(/^(\d{2})\/(\d{4})$/);
    if (mmyyyy) return `${mmyyyy[2]}-${mmyyyy[1]}`;
  }
  const dt = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(dt.getTime())) return '';
  // Format in Asia/Kolkata offset (+05:30) so month boundaries stay aligned with expiry service
  const ist = new Date(dt.getTime() + 330 * 60 * 1000);
  const y = ist.getUTCFullYear();
  const m = String(ist.getUTCMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

const LEVEL_RANK = {
  exact: 3,
  likely: 2,
  similar: 1,
};

/**
 * Pure comparison of one incoming item against a historical candidate medicine record.
 * Returns `{ level, batchSimilarity }` or null when no duplicate/near-duplicate signal triggers.
 */
export function classifyDuplicatePair(incoming = {}, candidate = {}, aliasMap = null) {
  const inNameNorm = normalizeName(incoming.name || '');
  const candNameNorm = candidate.medicineKey || normalizeName(candidate.name || '');
  const inBatch = normalizeBatchNumber(incoming.batchNumber || '');
  const candBatch = normalizeBatchNumber(candidate.batchNumber || '');
  const inExpiry = toExpiryMonthKey(incoming.expiry || incoming.expiryDate);
  const candExpiry = toExpiryMonthKey(candidate.expiryDate || candidate.expiry);

  if (!inNameNorm || !inBatch || !inExpiry) return null;
  if (!candNameNorm || !candBatch || !candExpiry) return null;

  const sameNameExact =
    inNameNorm === candNameNorm ||
    String(incoming.name || '').toLowerCase().trim() ===
      String(candidate.name || '').toLowerCase().trim();

  const batchExact = inBatch === candBatch;
  const batchDist = batchExact ? 0 : batchEditDistance(inBatch, candBatch);
  const batchVerySimilar = !batchExact && inBatch.length >= 3 && candBatch.length >= 3 && batchDist <= 1;
  const sameExpiryMonth = inExpiry === candExpiry;

  // Fast exit: if neither batch nor expiry month overlaps (or not exact/very similar batch), skip expensive fuzzy name similarity
  if (!batchExact && !(batchVerySimilar && sameExpiryMonth)) {
    return null;
  }

  const sameGenericCurated = (() => {
    if (sameNameExact || !aliasMap) return false;
    const inRes = resolveName(incoming.name || '', aliasMap);
    const candGen =
      candidate.genericKey ||
      resolveName(candidate.name || '', aliasMap)?.genericKey ||
      null;
    const inGen = inRes && inRes.matchedBy !== 'fuzzy' ? inRes.genericKey : null;
    return Boolean(inGen && candGen && inGen === candGen);
  })();

  const nameFuzzyHigh = !sameNameExact && similarity(inNameNorm, candNameNorm) >= 0.88;
  const batchSimilarity = batchExact ? 'exact' : batchVerySimilar ? 'very_similar' : 'different';

  // Exact duplicate: same normalized name, same normalized batch, and same expiry month
  if (sameNameExact && batchExact && sameExpiryMonth) {
    return { level: 'exact', batchSimilarity };
  }

  // Likely duplicate:
  // - exact name + very similar batch (dist <= 1) + same expiry month
  // - exact name + exact batch (different expiry month)
  // - curated/fuzzy-equivalent name + exact batch + same expiry month
  if (
    (sameNameExact && batchVerySimilar && sameExpiryMonth) ||
    (sameNameExact && batchExact && !sameExpiryMonth) ||
    ((sameGenericCurated || nameFuzzyHigh) && batchExact && sameExpiryMonth)
  ) {
    return { level: 'likely', batchSimilarity };
  }

  // Similar near-duplicate:
  // - equivalent/fuzzy name + very similar batch + same expiry month
  // - exact batch + same expiry month (e.g., typo/variant name on same strip)
  // - curated/fuzzy name + exact batch
  if (
    ((sameGenericCurated || nameFuzzyHigh) && batchVerySimilar && sameExpiryMonth) ||
    (batchExact && sameExpiryMonth) ||
    ((sameGenericCurated || nameFuzzyHigh) && batchExact)
  ) {
    return { level: 'similar', batchSimilarity };
  }

  return null;
}

/**
 * Compares candidate items against the logged-in donor's OWN non-cancelled medicines
 * submitted/created in the last 12 months. Uses expiry-month + batch bucketing for O(1)-like speed
 * even with 2,000+ historical donor items.
 * Never returns other donors' records. Never logs medicine names.
 */
export async function checkDonorDuplicates({
  donorId,
  items = [],
  excludeDonationId = null,
}) {
  const emptyResults = items.map((_, index) => ({
    index,
    level: null,
    messageKey: null,
    matchedDonationId: null,
    matchedDonationCode: null,
    matchedStatus: null,
    matchedMedicineName: null,
    batchSimilarity: null,
  }));

  if (!donorId || !Array.isArray(items) || items.length === 0) {
    return { matches: emptyResults, hasDuplicates: false };
  }

  return runAssistiveHint(
    async () => {
      const twelveMonthsAgo = new Date(Date.now() - TWELVE_MONTHS_MS);
      const donationFilter = {
        donorId,
        status: { $ne: DONATION_STATUS.CANCELLED },
        createdAt: { $gte: twelveMonthsAgo },
      };
      if (excludeDonationId && mongoose.Types.ObjectId.isValid(excludeDonationId)) {
        donationFilter._id = { $ne: new mongoose.Types.ObjectId(excludeDonationId) };
      }

      const [donorDonations, donorMedicines, aliasMap] = await Promise.all([
        Donation.find(donationFilter).select('_id donationCode status createdAt').lean(),
        Medicine.find({
          donorId,
          createdAt: { $gte: twelveMonthsAgo },
          ...(excludeDonationId && mongoose.Types.ObjectId.isValid(excludeDonationId)
            ? { donationId: { $ne: new mongoose.Types.ObjectId(excludeDonationId) } }
            : {}),
        })
          .select('donationId name medicineKey genericKey batchNumber expiryDate')
          .lean(),
        getMergedAliasMap(),
      ]);

      const donationMap = new Map();
      for (const d of donorDonations) {
        donationMap.set(String(d._id), {
          donationId: String(d._id),
          donationCode: d.donationCode || null,
          status: d.status,
        });
      }

      // Partition active non-cancelled medicines by expiryMonth AND normalized name for fast lookup at 2,000+ items
      const byExpiryMonth = new Map();
      const byNameKey = new Map();

      for (const m of donorMedicines) {
        const donInfo = donationMap.get(String(m.donationId));
        if (!donInfo) continue; // Cancelled or >12 months old donation ignored

        const enriched = { ...m, _donInfo: donInfo };
        const monthKey = toExpiryMonthKey(m.expiryDate);
        if (monthKey) {
          if (!byExpiryMonth.has(monthKey)) byExpiryMonth.set(monthKey, []);
          byExpiryMonth.get(monthKey).push(enriched);
        }
        const nameKey = m.medicineKey || normalizeName(m.name || '');
        if (nameKey) {
          if (!byNameKey.has(nameKey)) byNameKey.set(nameKey, []);
          byNameKey.get(nameKey).push(enriched);
        }
      }

      const matches = items.map((item, index) => {
        const monthKey = toExpiryMonthKey(item.expiry);
        const nameKey = normalizeName(item.name || '');

        // Candidate shortlist combines expiry month bucket + normalized name bucket (fast even at 2,000+ items)
        const poolSet = new Set();
        for (const c of byExpiryMonth.get(monthKey) || []) poolSet.add(c);
        for (const c of byNameKey.get(nameKey) || []) poolSet.add(c);

        // If shortlist lacks generic/fuzzy candidates, only scan remaining records when total < 2,500 is still small;
        // fallback check over curated generic sibling keys first
        if (nameKey && aliasMap.has(nameKey)) {
          const gen = aliasMap.get(nameKey)?.genericKey;
          if (gen) {
            for (const entry of aliasMap.values()) {
              if (entry.genericKey === gen) {
                for (const c of byNameKey.get(entry.aliasKey) || []) poolSet.add(c);
                for (const c of byNameKey.get(entry.canonicalKey) || []) poolSet.add(c);
              }
            }
          }
        }

        let bestMatch = null;
        for (const cand of poolSet) {
          const classified = classifyDuplicatePair(item, cand, aliasMap);
          if (!classified) continue;

          if (!bestMatch || LEVEL_RANK[classified.level] > LEVEL_RANK[bestMatch.level]) {
            bestMatch = {
              index,
              level: classified.level,
              messageKey: `wizard.step1.duplicateWarning.${classified.level}`,
              matchedDonationId: cand._donInfo.donationId,
              matchedDonationCode: cand._donInfo.donationCode,
              matchedStatus: cand._donInfo.status,
              matchedMedicineName: cand.name,
              batchSimilarity: classified.batchSimilarity,
            };
          }
          if (bestMatch.level === 'exact') break;
        }

        return (
          bestMatch || {
            index,
            level: null,
            messageKey: null,
            matchedDonationId: null,
            matchedDonationCode: null,
            matchedStatus: null,
            matchedMedicineName: null,
            batchSimilarity: null,
          }
        );
      });

      return {
        matches,
        hasDuplicates: matches.some((m) => m.level !== null),
      };
    },
    {
      fallback: { matches: emptyResults, hasDuplicates: false },
      label: 'duplicate_check',
      logger,
    }
  );
}

export default {
  normalizeBatchNumber,
  batchEditDistance,
  toExpiryMonthKey,
  classifyDuplicatePair,
  checkDonorDuplicates,
};

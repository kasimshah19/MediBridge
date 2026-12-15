import Claim from '../models/Claim.js';
import Transfer from '../models/Transfer.js';
import Organization from '../models/Organization.js';
import OrgStats from '../models/OrgStats.js';
import env from '../config/env.js';
import {
  CLAIM_INITIATOR,
  CLAIM_STATUS,
  ORG_STATUS,
  TRANSFER_STATUS,
} from '../config/constants.js';

export function computeMedian(values = []) {
  const nums = (values || []).filter((n) => typeof n === 'number' && Number.isFinite(n));
  if (nums.length === 0) return null;
  nums.sort((a, b) => a - b);
  const mid = Math.floor(nums.length / 2);
  const raw =
    nums.length % 2 === 1 ? nums[mid] : (nums[mid - 1] + nums[mid]) / 2;
  return Math.round(raw * 10) / 10;
}

/**
 * Recomputes pre-aggregated 180-day NGO responsiveness & handover stats cleanly from indexed queries
 * and persists idempotently into `orgstats`.
 */
export async function computeStatsForOrgIds(
  orgIds = [],
  { windowDays = env.MATCH_STATS_WINDOW_DAYS || 180, now = new Date() } = {}
) {
  const ids = Array.from(
    new Set((orgIds || []).map((id) => String(id)).filter(Boolean))
  );
  if (ids.length === 0) return [];

  const since = new Date(now.getTime() - Math.max(1, windowDays) * 86400 * 1000);
  const windowLabel = `${windowDays}d`;

  const [claims, transfers] = await Promise.all([
    Claim.find({
      organizationId: { $in: ids },
      initiatedBy: CLAIM_INITIATOR.DONOR,
      createdAt: { $gte: since, $lte: now },
    })
      .select('organizationId status createdAt respondedAt updatedAt')
      .lean(),
    Transfer.find({
      organizationId: { $in: ids },
      status: {
        $in: [
          TRANSFER_STATUS.COMPLETED,
          TRANSFER_STATUS.PARTIALLY_COMPLETED,
          TRANSFER_STATUS.CANCELLED,
        ],
      },
      createdAt: { $gte: since, $lte: now },
    })
      .select('organizationId status')
      .lean(),
  ]);

  const claimsByOrg = new Map(ids.map((id) => [id, []]));
  for (const c of claims) {
    const k = String(c.organizationId);
    if (claimsByOrg.has(k)) claimsByOrg.get(k).push(c);
  }

  const transfersByOrg = new Map(ids.map((id) => [id, []]));
  for (const tr of transfers) {
    const k = String(tr.organizationId);
    if (transfersByOrg.has(k)) transfersByOrg.get(k).push(tr);
  }

  const docs = [];
  const bulkOps = [];

  for (const id of ids) {
    const orgClaims = claimsByOrg.get(id) || [];
    const orgTransfers = transfersByOrg.get(id) || [];

    const claimsReceived = orgClaims.length;
    let claimsAccepted = 0;
    let claimsDeclined = 0;
    let claimsExpiredNoResponse = 0;
    const responseHoursList = [];

    for (const c of orgClaims) {
      if (
        c.status === CLAIM_STATUS.ACCEPTED ||
        c.status === CLAIM_STATUS.COMPLETED
      ) {
        claimsAccepted++;
        const end = c.respondedAt || c.updatedAt;
        if (end) {
          const hrs = Math.max(0, (new Date(end).getTime() - new Date(c.createdAt).getTime()) / 3600000);
          responseHoursList.push(hrs);
        }
      } else if (c.status === CLAIM_STATUS.DECLINED) {
        claimsDeclined++;
        const end = c.respondedAt || c.updatedAt;
        if (end) {
          const hrs = Math.max(0, (new Date(end).getTime() - new Date(c.createdAt).getTime()) / 3600000);
          responseHoursList.push(hrs);
        }
      } else if (c.status === CLAIM_STATUS.EXPIRED) {
        claimsExpiredNoResponse++;
      }
    }

    const medianResponseHours = computeMedian(responseHoursList);

    const terminalTransfers = orgTransfers.length;
    const fulfilledTransfers = orgTransfers.filter(
      (t) =>
        t.status === TRANSFER_STATUS.COMPLETED ||
        t.status === TRANSFER_STATUS.PARTIALLY_COMPLETED
    ).length;
    const handoverCompletionRate =
      terminalTransfers > 0
        ? Math.round((fulfilledTransfers / terminalTransfers) * 1000) / 1000
        : null;

    const payload = {
      organizationId: id,
      window: windowLabel,
      claimsReceived,
      claimsAccepted,
      claimsDeclined,
      claimsExpiredNoResponse,
      medianResponseHours,
      handoverCompletionRate,
      updatedAt: now,
    };
    docs.push(payload);
    bulkOps.push({
      updateOne: {
        filter: { organizationId: id },
        update: { $set: payload },
        upsert: true,
      },
    });
  }

  if (bulkOps.length > 0) {
    await OrgStats.bulkWrite(bulkOps, { ordered: false });
  }

  return docs;
}

/**
 * Returns a Map<string, OrgStats> using precomputed records,
 * lazily refreshing ONLY missing or stale (> staleHours) organizations.
 */
export async function getOrgStatsMap(
  orgIds = [],
  {
    staleHours = env.MATCH_STATS_STALE_HOURS ?? 6,
    now = new Date(),
  } = {}
) {
  const ids = Array.from(
    new Set((orgIds || []).map((id) => String(id)).filter(Boolean))
  );
  const resultMap = new Map();
  if (ids.length === 0) return resultMap;

  const staleCutoff = new Date(now.getTime() - Math.max(1, staleHours) * 3600 * 1000);
  const existing = await OrgStats.find({ organizationId: { $in: ids } }).lean();

  const existingById = new Map(existing.map((doc) => [String(doc.organizationId), doc]));
  const toRefresh = [];

  for (const id of ids) {
    const doc = existingById.get(id);
    if (!doc || !doc.updatedAt || new Date(doc.updatedAt) < staleCutoff) {
      toRefresh.push(id);
    } else {
      resultMap.set(id, doc);
    }
  }

  if (toRefresh.length > 0) {
    const refreshedDocs = await computeStatsForOrgIds(toRefresh, { now });
    for (const doc of refreshedDocs) {
      resultMap.set(String(doc.organizationId), doc);
    }
  }

  return resultMap;
}

/**
 * Refreshes precomputed stats for all verified organizations (called by hourly maintenance job).
 */
export async function refreshAllVerifiedOrgStats({
  now = new Date(),
  dryRun = false,
} = {}) {
  const orgs = await Organization.find({ verificationStatus: ORG_STATUS.VERIFIED })
    .select('_id')
    .lean();
  const orgIds = orgs.map((o) => String(o._id));

  if (dryRun || orgIds.length === 0) {
    return { orgsChecked: orgIds.length, refreshed: 0 };
  }

  const updated = await computeStatsForOrgIds(orgIds, { now });
  return { orgsChecked: orgIds.length, refreshed: updated.length };
}

export default {
  computeMedian,
  computeStatsForOrgIds,
  getOrgStatsMap,
  refreshAllVerifiedOrgStats,
};

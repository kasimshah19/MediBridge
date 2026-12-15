import fs from 'node:fs';
import mongoose from 'mongoose';
import NameAlias from '../models/NameAlias.js';
import Medicine from '../models/Medicine.js';
import Request from '../models/Request.js';
import AuditLog from '../models/AuditLog.js';
import ApiError from '../utils/ApiError.js';
import {
  normalizeName,
  similarity,
  resolveName,
  FUZZY_DID_YOU_MEAN_THRESHOLD,
} from '../utils/medicineNames.js';
import { runAssistiveHint } from '../utils/assistFailSafe.js';
import { sanitizeCsvCell } from './report.service.js';
import { recordAuditLog } from './audit.service.js';
import { AUDIT_ACTIONS } from '../config/constants.js';
import logger from '../utils/logger.js';

const CURATED_ENTRIES = (() => {
  try {
    const raw = fs.readFileSync(new URL('../data/brandGenericMap.json', import.meta.url), 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (err) {
    logger.warn({ reason: err?.message || 'load_failed' }, 'Could not load brandGenericMap.json');
    return [];
  }
})();

const CACHE_TTL_MS = 60 * 1000;
let cachedMap = null;
let cacheExpiresAt = 0;

/**
 * Invalidates the in-memory merged alias map cache (called after admin mutations).
 */
export function invalidateAliasCache() {
  cachedMap = null;
  cacheExpiresAt = 0;
}

/**
 * Builds an alias Map purely from the curated JSON file (sync safe).
 */
export function getCuratedAliasMapSync() {
  const map = new Map();
  for (const item of CURATED_ENTRIES) {
    const aliasKey = normalizeName(item.aliasKey || '') || String(item.aliasKey || '').toLowerCase().trim();
    if (!aliasKey) continue;
    map.set(aliasKey, {
      aliasKey,
      canonicalKey: normalizeName(item.canonicalKey || '') || aliasKey,
      genericKey: item.genericKey ? normalizeName(item.genericKey) || String(item.genericKey).toLowerCase().trim() : null,
      displayName: String(item.displayName || aliasKey).trim(),
      source: 'curated_file',
      status: 'active',
    });
  }
  return map;
}

/**
 * Loads active curated file + DB aliases merged into one Map<aliasKey, entry>.
 * Active DB entries add/override curated entries; inactive DB entries suppress matching curated entries.
 */
export async function getMergedAliasMap({ forceReload = false } = {}) {
  const now = Date.now();
  if (!forceReload && cachedMap && now < cacheExpiresAt) {
    return cachedMap;
  }

  const merged = getCuratedAliasMapSync();

  const hasLiveMongoDb =
    mongoose.connection.readyState === 1 && Boolean(mongoose.connection?.db);

  if (hasLiveMongoDb) {
    try {
      const dbRows = await NameAlias.find({})
        .select('aliasKey canonicalKey genericKey displayName source status')
        .lean();

      for (const row of dbRows) {
        const aliasKey = normalizeName(row.aliasKey || '') || String(row.aliasKey || '').toLowerCase().trim();
        if (!aliasKey) continue;
        if (row.status === 'inactive') {
          merged.delete(aliasKey);
          continue;
        }
        merged.set(aliasKey, {
          aliasKey,
          canonicalKey: normalizeName(row.canonicalKey || '') || aliasKey,
          genericKey: row.genericKey ? normalizeName(row.genericKey) || String(row.genericKey).toLowerCase().trim() : null,
          displayName: String(row.displayName || aliasKey).trim(),
          source: row.source || 'admin',
          status: 'active',
        });
      }
    } catch (err) {
      logger.warn({ reason: err?.name || 'alias_load_failed' }, 'Using curated alias map fallback');
    }
  }

  cachedMap = merged;
  cacheExpiresAt = now + CACHE_TTL_MS;
  return merged;
}

/**
 * Computes conservative { medicineKey, genericKey } fields for Medicine or Request documents.
 * Uses only exact/curated/admin-approved alias resolution — never auto-merges fuzzy guesses.
 */
export function computeKeysForItem({ name = '', genericName = '' } = {}, aliasMap = null) {
  const map = aliasMap || getCuratedAliasMapSync();
  const normName = normalizeName(name);
  const normGeneric = normalizeName(genericName);

  const entry = normName ? map.get(normName) : null;
  const medicineKey = (entry && entry.status !== 'inactive' ? entry.canonicalKey : normName) || '';

  let genericKey = null;
  if (entry && entry.status !== 'inactive' && entry.genericKey) {
    genericKey = entry.genericKey;
  } else if (normGeneric) {
    const gEntry = map.get(normGeneric);
    genericKey = (gEntry && gEntry.status !== 'inactive' && gEntry.genericKey) || normGeneric;
  }

  return {
    medicineKey,
    genericKey: genericKey || null,
  };
}

/**
 * Resolves a medicine query with cached curated + DB alias map and optional extra candidates,
 * guarded by runAssistiveHint timeout/error safety.
 */
export async function resolveMedicineWithAliases(raw, { knownEntries = [] } = {}) {
  const fallback = {
    canonicalKey: normalizeName(raw),
    displayName: String(raw || '').trim(),
    genericKey: null,
    matchedBy: 'exact',
    confidence: raw ? 1 : 0,
    didYouMean: null,
  };

  return runAssistiveHint(
    async () => {
      const aliasMap = await getMergedAliasMap();
      return resolveName(raw, aliasMap, { knownEntries });
    },
    { fallback, label: 'name_resolve', logger }
  );
}

/**
 * Finds all curated/admin alias keys that share the same genericKey (active ingredient)
 * as the given name or genericKey.
 */
export function getRelatedGenericTerms(rawOrKey, aliasMap) {
  const norm = normalizeName(rawOrKey);
  if (!norm || !aliasMap) {
    return { genericKey: null, siblingKeys: [], genericLabel: null };
  }

  const direct = aliasMap.get(norm);
  let targetGeneric = direct?.genericKey || null;

  if (!targetGeneric) {
    // Maybe the query itself IS a genericKey (e.g. "paracetamol")
    for (const entry of aliasMap.values()) {
      if (entry.genericKey === norm) {
        targetGeneric = norm;
        break;
      }
    }
  }

  if (!targetGeneric) {
    return { genericKey: null, siblingKeys: [], genericLabel: null };
  }

  const siblingSet = new Set([targetGeneric]);
  let genericLabel = targetGeneric.charAt(0).toUpperCase() + targetGeneric.slice(1);

  for (const entry of aliasMap.values()) {
    if (entry.genericKey === targetGeneric) {
      siblingSet.add(entry.aliasKey);
      siblingSet.add(entry.canonicalKey);
      if (entry.aliasKey === targetGeneric && entry.displayName) {
        genericLabel = entry.displayName;
      }
    }
  }

  return {
    genericKey: targetGeneric,
    siblingKeys: Array.from(siblingSet),
    genericLabel,
  };
}

/**
 * Builds bounded smart search expansion (indexed prefix keys + generic siblings + <=200 fuzzy candidates)
 * for NGO Find Medicines, Donor My Donations, Pharmacist Verification Queue, and Admin lists.
 */
export async function expandSmartSearch(rawQuery = '', candidatePool = []) {
  const trimmed = String(rawQuery || '').trim();
  const norm = normalizeName(trimmed);
  if (!norm) {
    return {
      normQuery: '',
      expandedKeys: [],
      similarTerms: [],
      didYouMean: null,
      matchedViaGeneric: null,
      includingSimilarNames: false,
    };
  }

  const aliasMap = await getMergedAliasMap();
  const { genericKey, siblingKeys, genericLabel } = getRelatedGenericTerms(trimmed, aliasMap);

  const expandedSet = new Set([norm]);
  const similarSet = new Set();

  for (const s of siblingKeys) {
    expandedSet.add(s);
    if (s !== norm) similarSet.add(s);
  }

  // Cap candidate fuzzy pool to 200 distinct entries for fast, bounded execution
  const cappedPool = Array.isArray(candidatePool) ? candidatePool.slice(0, 200) : [];
  let bestDidYouMean = null;
  let bestDymScore = 0;

  for (const cand of cappedPool) {
    const rawLabel = typeof cand === 'string' ? cand : cand?.name || cand?.medicineName || '';
    const candNorm = normalizeName(rawLabel);
    if (!candNorm || candNorm === norm) continue;

    if (candNorm.startsWith(norm) || norm.startsWith(candNorm)) {
      expandedSet.add(candNorm);
      continue;
    }

    const sim = similarity(norm, candNorm);
    if (sim >= 0.88) {
      expandedSet.add(candNorm);
      similarSet.add(candNorm);
    } else if (sim >= FUZZY_DID_YOU_MEAN_THRESHOLD && sim > bestDymScore) {
      bestDymScore = sim;
      bestDidYouMean = {
        canonicalKey: candNorm,
        displayName: String(rawLabel).trim(),
        genericKey: null,
        confidence: Number(sim.toFixed(3)),
      };
    }
  }

  // Also check aliasMap keys if no candidate pool did-you-mean was found
  if (!bestDidYouMean) {
    const res = resolveName(trimmed, aliasMap);
    if (res.didYouMean) {
      bestDidYouMean = res.didYouMean;
    }
  }

  return {
    normQuery: norm,
    expandedKeys: Array.from(expandedSet),
    similarTerms: Array.from(similarSet),
    didYouMean: bestDidYouMean,
    matchedViaGeneric: genericKey ? genericLabel : null,
    includingSimilarNames: similarSet.size > 0,
  };
}

/**
 * Shared smart-search builder for Medicine/Request collections across all roles.
 * Produces indexed prefix/key filters (`medicineKey` / `genericKey` / `nameNormalized` prefix regex)
 * plus capped fuzzy matches and metadata `{ includingSimilarNames, didYouMean, matchedViaGeneric }`.
 */
export async function buildSmartMedicineQuery(rawSearch = '', candidateNames = []) {
  const trimmed = String(rawSearch || '').trim();
  const escaped = trimmed.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const literalRegex = escaped ? new RegExp(escaped, 'i') : null;

  const expansion = await runAssistiveHint(
    () => expandSmartSearch(trimmed, candidateNames),
    {
      fallback: {
        normQuery: normalizeName(trimmed),
        expandedKeys: [normalizeName(trimmed)].filter(Boolean),
        similarTerms: [],
        didYouMean: null,
        matchedViaGeneric: null,
        includingSimilarNames: false,
      },
      label: 'smart_search_expand',
      logger,
    }
  );

  const prefixNorm = expansion.normQuery || '';
  const prefixRegex = prefixNorm
    ? new RegExp(`^${prefixNorm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'i')
    : null;

  return {
    trimmed,
    literalRegex,
    prefixRegex,
    normQuery: prefixNorm,
    expandedKeys: expansion.expandedKeys,
    similarTerms: expansion.similarTerms,
    didYouMean: expansion.didYouMean,
    matchedViaGeneric: expansion.matchedViaGeneric,
    includingSimilarNames: expansion.includingSimilarNames,
    matchesItem(item) {
      if (!trimmed) return true;
      const name = String(item?.name || item?.medicineName || '');
      const genericName = String(item?.genericName || '');
      if (literalRegex && (literalRegex.test(name) || literalRegex.test(genericName))) {
        return true;
      }
      const keys = [
        item?.medicineKey,
        item?.genericKey,
        item?.nameNormalized,
        item?.medicineNameLower,
        normalizeName(name),
        genericName ? normalizeName(genericName) : '',
      ].filter(Boolean);

      for (const k of keys) {
        if (expansion.expandedKeys.includes(k)) return true;
        if (prefixNorm && k.startsWith(prefixNorm)) return true;
      }
      return false;
    },
  };
}

/**
 * Fetches capped (max 200) distinct candidate medicine names + keys for smart fuzzy lookup.
 */
export async function getCappedMedicineCandidatePool(extraMatch = {}) {
  const rows = await Medicine.aggregate([
    { $match: extraMatch },
    {
      $group: {
        _id: { $ifNull: ['$medicineKey', '$nameLower'] },
        name: { $first: '$name' },
      },
    },
    { $limit: 200 },
  ]);
  return rows.map((r) => r.name || r._id).filter(Boolean);
}

/**
 * Builds indexed MongoDB query conditions for Medicine (`medicineKey`, `genericKey`, `nameNormalized`)
 * using anchored prefix regex (IXSCAN-compatible) + $in expanded keys.
 */
export function buildIndexedMedicineMatchOr(smartQuery) {
  const or = [];
  if (smartQuery.expandedKeys.length > 0) {
    or.push({ medicineKey: { $in: smartQuery.expandedKeys } });
    or.push({ genericKey: { $in: smartQuery.expandedKeys } });
    or.push({ nameNormalized: { $in: smartQuery.expandedKeys } });
  }
  if (smartQuery.prefixRegex) {
    or.push({ medicineKey: smartQuery.prefixRegex });
    or.push({ genericKey: smartQuery.prefixRegex });
    or.push({ nameNormalized: smartQuery.prefixRegex });
  }
  if (smartQuery.literalRegex) {
    or.push({ name: smartQuery.literalRegex });
    or.push({ genericName: smartQuery.literalRegex });
  }
  return or;
}

/**
 * Admin: list NameAlias entries with search/status/source filtering and pagination.
 */
export async function listNameAliases({
  search = '',
  status = 'all',
  source = 'all',
  page = 1,
  limit = 20,
} = {}) {
  const query = {};
  if (status && status !== 'all') query.status = status;
  if (source && source !== 'all') query.source = source;

  if (search && String(search).trim()) {
    const escaped = String(search).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(escaped, 'i');
    query.$or = [
      { aliasKey: regex },
      { canonicalKey: regex },
      { genericKey: regex },
      { displayName: regex },
    ];
  }

  const pageNum = Math.max(1, parseInt(page, 10) || 1);
  const limitNum = Math.min(100, Math.max(1, parseInt(limit, 10) || 20));
  const skip = (pageNum - 1) * limitNum;

  const [aliases, total, activeCount, inactiveCount] = await Promise.all([
    NameAlias.find(query)
      .sort({ updatedAt: -1, aliasKey: 1 })
      .skip(skip)
      .limit(limitNum)
      .lean(),
    NameAlias.countDocuments(query),
    NameAlias.countDocuments({ status: 'active' }),
    NameAlias.countDocuments({ status: 'inactive' }),
  ]);

  return {
    aliases,
    curatedDefaultsCount: CURATED_ENTRIES.length,
    counts: {
      active: activeCount,
      inactive: inactiveCount,
      all: activeCount + inactiveCount,
    },
    pagination: {
      page: pageNum,
      limit: limitNum,
      total,
      totalPages: Math.max(1, Math.ceil(total / limitNum)),
    },
  };
}

/**
 * Admin: creates a curated/admin alias mapping (note required, no PII).
 */
export async function createNameAlias({
  aliasKey,
  canonicalKey,
  genericKey = null,
  displayName,
  source = 'admin',
  note,
  userId,
  req = null,
}) {
  const normAlias = normalizeName(aliasKey || '') || String(aliasKey || '').toLowerCase().trim();
  const normCanonical =
    normalizeName(canonicalKey || aliasKey || '') || String(canonicalKey || aliasKey || '').toLowerCase().trim();
  const normGeneric = genericKey
    ? normalizeName(genericKey) || String(genericKey).toLowerCase().trim()
    : null;

  if (!normAlias) {
    throw new ApiError(400, 'Alias key is required and must contain valid letters or numbers.');
  }

  const trimmedNote = String(note || '').trim();
  if (trimmedNote.length < 3) {
    throw new ApiError(400, 'A review note (at least 3 characters) is required when creating a medicine alias.');
  }

  const existing = await NameAlias.findOne({ aliasKey: normAlias });
  if (existing) {
    throw new ApiError(409, `An alias for "${normAlias}" already exists.`);
  }

  const created = await NameAlias.create({
    aliasKey: normAlias,
    canonicalKey: normCanonical,
    genericKey: normGeneric,
    displayName: String(displayName || canonicalKey || aliasKey).trim(),
    source,
    status: 'active',
    note: trimmedNote,
    createdBy: userId,
    updatedBy: userId,
  });

  invalidateAliasCache();

  await recordAuditLog({
    userId,
    action: AUDIT_ACTIONS.NAME_ALIAS_CREATED,
    req,
    meta: {
      aliasId: created._id,
      aliasKey: created.aliasKey,
      canonicalKey: created.canonicalKey,
      genericKey: created.genericKey,
      note: trimmedNote,
    },
  });

  return created.toObject();
}

/**
 * Admin: updates an existing alias mapping (note required).
 */
export async function updateNameAlias({
  id,
  canonicalKey,
  genericKey,
  displayName,
  status,
  note,
  userId,
  req = null,
}) {
  const existing = await NameAlias.findById(id);
  if (!existing) {
    throw new ApiError(404, 'Medicine name alias not found.');
  }

  const trimmedNote = String(note || '').trim();
  if (trimmedNote.length < 3) {
    throw new ApiError(400, 'A review note (at least 3 characters) is required when updating a medicine alias.');
  }

  if (canonicalKey !== undefined) {
    const normCanonical = normalizeName(canonicalKey) || String(canonicalKey).toLowerCase().trim();
    if (!normCanonical) throw new ApiError(400, 'Canonical key cannot be empty.');
    existing.canonicalKey = normCanonical;
  }
  if (genericKey !== undefined) {
    existing.genericKey = genericKey
      ? normalizeName(genericKey) || String(genericKey).toLowerCase().trim()
      : null;
  }
  if (displayName !== undefined && String(displayName).trim()) {
    existing.displayName = String(displayName).trim();
  }
  if (status && ['active', 'inactive'].includes(status)) {
    existing.status = status;
  }
  existing.note = trimmedNote;
  existing.updatedBy = userId;

  await existing.save();
  invalidateAliasCache();

  await recordAuditLog({
    userId,
    action: AUDIT_ACTIONS.NAME_ALIAS_UPDATED,
    req,
    meta: {
      aliasId: existing._id,
      aliasKey: existing.aliasKey,
      canonicalKey: existing.canonicalKey,
      genericKey: existing.genericKey,
      status: existing.status,
      note: trimmedNote,
    },
  });

  return existing.toObject();
}

/**
 * Admin: enables or disables an alias mapping (note required).
 */
export async function toggleNameAliasStatus({ id, status, note, userId, req = null }) {
  if (!['active', 'inactive'].includes(status)) {
    throw new ApiError(400, 'Status must be "active" or "inactive".');
  }
  const existing = await NameAlias.findById(id);
  if (!existing) {
    throw new ApiError(404, 'Medicine name alias not found.');
  }

  const trimmedNote = String(note || '').trim();
  if (trimmedNote.length < 3) {
    throw new ApiError(400, 'A review note (at least 3 characters) is required to change alias status.');
  }

  existing.status = status;
  existing.note = trimmedNote;
  existing.updatedBy = userId;
  await existing.save();
  invalidateAliasCache();

  await recordAuditLog({
    userId,
    action: AUDIT_ACTIONS.NAME_ALIAS_TOGGLED,
    req,
    meta: {
      aliasId: existing._id,
      aliasKey: existing.aliasKey,
      status: existing.status,
      note: trimmedNote,
    },
  });

  return existing.toObject();
}

/**
 * Admin worklist: aggregates frequency counts of unmapped medicine/requirement names.
 * Counts only — strictly NO user/donor/org IDs or PII.
 */
export async function getUnmappedNamesWorklist({ limit = 50 } = {}) {
  const cappedLimit = Math.min(100, Math.max(1, parseInt(limit, 10) || 50));
  const aliasMap = await getMergedAliasMap();

  const [medAgg, reqAgg] = await Promise.all([
    Medicine.aggregate([
      {
        $match: {
          $or: [{ genericKey: null }, { genericKey: '' }, { genericKey: { $exists: false } }],
        },
      },
      {
        $group: {
          _id: { $ifNull: ['$medicineKey', { $ifNull: ['$nameNormalized', '$nameLower'] }] },
          sampleName: { $first: '$name' },
          count: { $sum: 1 },
        },
      },
      { $sort: { count: -1 } },
      { $limit: 150 },
    ]),
    Request.aggregate([
      {
        $match: {
          $or: [{ genericKey: null }, { genericKey: '' }, { genericKey: { $exists: false } }],
        },
      },
      {
        $group: {
          _id: { $ifNull: ['$medicineKey', '$medicineNameLower'] },
          sampleName: { $first: '$medicineName' },
          count: { $sum: 1 },
        },
      },
      { $sort: { count: -1 } },
      { $limit: 150 },
    ]),
  ]);

  const bucket = new Map();

  for (const row of medAgg) {
    const key = normalizeName(row._id || row.sampleName);
    if (!key || aliasMap.has(key)) continue;
    if (!bucket.has(key)) {
      bucket.set(key, {
        nameKey: key,
        sampleName: row.sampleName || key,
        count: 0,
        medicineCount: 0,
        requestCount: 0,
      });
    }
    const entry = bucket.get(key);
    entry.count += row.count;
    entry.medicineCount += row.count;
  }

  for (const row of reqAgg) {
    const key = normalizeName(row._id || row.sampleName);
    if (!key || aliasMap.has(key)) continue;
    if (!bucket.has(key)) {
      bucket.set(key, {
        nameKey: key,
        sampleName: row.sampleName || key,
        count: 0,
        medicineCount: 0,
        requestCount: 0,
      });
    }
    const entry = bucket.get(key);
    entry.count += row.count;
    entry.requestCount += row.count;
  }

  return Array.from(bucket.values())
    .sort((a, b) => b.count - a.count || a.nameKey.localeCompare(b.nameKey))
    .slice(0, cappedLimit);
}

/**
 * Admin: returns Recent NameAlias audit logs (without IP/user-agent PII).
 */
export async function getNameAliasAuditLogs({ limit = 30 } = {}) {
  const logs = await AuditLog.find({
    action: {
      $in: [
        AUDIT_ACTIONS.NAME_ALIAS_CREATED,
        AUDIT_ACTIONS.NAME_ALIAS_UPDATED,
        AUDIT_ACTIONS.NAME_ALIAS_TOGGLED,
        AUDIT_ACTIONS.NAME_ALIAS_EXPORTED,
      ],
    },
  })
    .populate('userId', 'name role')
    .sort({ createdAt: -1 })
    .limit(Math.min(100, Math.max(1, parseInt(limit, 10) || 30)))
    .lean();

  return logs.map((log) => ({
    _id: log._id,
    action: log.action,
    actorName: log.userId?.name || 'Admin',
    meta: log.meta || {},
    createdAt: log.createdAt,
  }));
}

/**
 * Streams/builds injection-safe CSV of all active/inactive DB + curated aliases.
 */
export async function buildNameAliasesCsv({ userId, req = null } = {}) {
  const dbRows = await NameAlias.find({}).sort({ aliasKey: 1 }).lean();
  const seenKeys = new Set();
  const rows = [];

  for (const r of dbRows) {
    seenKeys.add(r.aliasKey);
    rows.push([
      r.aliasKey,
      r.canonicalKey,
      r.genericKey || '',
      r.displayName,
      r.source,
      r.status,
      r.note || '',
    ]);
  }

  for (const c of CURATED_ENTRIES) {
    const key = normalizeName(c.aliasKey || '') || String(c.aliasKey || '').toLowerCase().trim();
    if (!key || seenKeys.has(key)) continue;
    rows.push([
      key,
      c.canonicalKey || key,
      c.genericKey || '',
      c.displayName || key,
      'curated_file',
      'active',
      'Curated starter reference map',
    ]);
  }

  const headers = ['Alias Key', 'Canonical Key', 'Generic Key', 'Display Name', 'Source', 'Status', 'Note'];
  const lines = [
    headers.map(sanitizeCsvCell).join(','),
    ...rows.map((row) => row.map(sanitizeCsvCell).join(',')),
  ];

  await recordAuditLog({
    userId,
    action: AUDIT_ACTIONS.NAME_ALIAS_EXPORTED,
    req,
    meta: { rowCount: rows.length },
  });

  return '\uFEFF' + lines.join('\n');
}

export default {
  invalidateAliasCache,
  getCuratedAliasMapSync,
  getMergedAliasMap,
  computeKeysForItem,
  resolveMedicineWithAliases,
  getRelatedGenericTerms,
  expandSmartSearch,
  buildSmartMedicineQuery,
  getCappedMedicineCandidatePool,
  buildIndexedMedicineMatchOr,
  listNameAliases,
  createNameAlias,
  updateNameAlias,
  toggleNameAliasStatus,
  getUnmappedNamesWorklist,
  getNameAliasAuditLogs,
  buildNameAliasesCsv,
};

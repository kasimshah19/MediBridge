// AUTO-GENERATED MIRROR from backend/src/utils/medicineNames.js — DO NOT EDIT DIRECTLY
/**
 * Pure, dependency-free medicine name normalization, strength extraction,
 * similarity scoring (Jaro-Winkler + Levenshtein + token-set), and alias resolution.
 *
 * SINGLE SOURCE OF TRUTH: backend/src/utils/medicineNames.js
 * Mirrored to frontend/src/utils/medicineNames.js via `npm --prefix frontend run sync:medicine-names`.
 */

const MAX_INPUT_LEN = 200;
const MAX_FUZZY_LEN = 120;

const DOSAGE_FORM_WORDS_BASE = [
  'tablet',
  'tablets',
  'tab',
  'tabs',
  'capsule',
  'capsules',
  'cap',
  'caps',
  'syrup',
  'syp',
  'suspension',
  'susp',
  'injection',
  'injections',
  'inj',
  'drop',
  'drops',
  'vial',
  'vials',
  'pill',
  'pills',
  'ointment',
  'oint',
  'cream',
  'gel',
  'lotion',
  'powder',
  'sachet',
  'sachets',
  'spray',
  'inhaler',
  'ip',
  'bp',
  'usp',
];

const DEVANAGARI_DIGITS = {
  '०': '0',
  '१': '1',
  '२': '2',
  '३': '3',
  '४': '4',
  '५': '5',
  '६': '6',
  '७': '7',
  '८': '8',
  '९': '9',
};

function toAsciiDigits(str) {
  return String(str).replace(/[०-९]/g, (d) => DEVANAGARI_DIGITS[d] || d);
}

/**
 * Strips combining Latin diacritical marks while keeping Devanagari matras intact.
 */
function stripLatinDiacritics(str) {
  return String(str)
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .normalize('NFC');
}

function clampString(raw) {
  if (typeof raw !== 'string') return '';
  let out = '';
  const limit = Math.min(raw.length, MAX_INPUT_LEN);
  for (let i = 0; i < limit; i++) {
    const code = raw.charCodeAt(i);
    out += code < 32 || code === 127 ? ' ' : raw[i];
  }
  return out;
}

/**
 * Extracts first recognizable dosage strength from a medicine label/name, if any.
 * Returns normalized string such as "500mg", "5ml", "10%", or null.
 *
 * @param {string} raw
 * @returns {string|null}
 */
export function extractStrength(raw = '') {
  const input = stripLatinDiacritics(toAsciiDigits(clampString(raw)));
  if (!input.trim()) return null;

  // Ratio strengths first (e.g. 500mg/125mg or 100mg/5ml)
  const ratioMatch = input.match(
    /\b(\d+(?:\.\d+)?)\s*(mg|mcg|ug|gm|g|ml|l|iu)\s*\/\s*(\d+(?:\.\d+)?)\s*(mg|mcg|ug|gm|g|ml|l|iu)?\b/i
  );
  if (ratioMatch) {
    const [, v1, u1, v2, u2] = ratioMatch;
    return `${v1}${u1.toLowerCase()}/${v2}${(u2 || '').toLowerCase()}`;
  }

  // Standard unit or percentage strength (note: % doesn't use trailing \b)
  const pctMatch = input.match(/\b(\d+(?:\.\d+)?)\s*%/);
  const unitMatch = input.match(
    /\b(\d+(?:\.\d+)?)\s*(mg|mcg|ug|gm|g|ml|l|iu|kcal|meq)\b/i
  );

  if (unitMatch && (!pctMatch || unitMatch.index <= pctMatch.index)) {
    return `${unitMatch[1]}${unitMatch[2].toLowerCase()}`;
  }
  if (pctMatch) {
    return `${pctMatch[1]}%`;
  }
  return null;
}

/**
 * Normalizes a medicine name by:
 * - lowercasing & converting Devanagari digits to ASCII digits
 * - stripping Latin diacritics (preserving Devanagari matras) & punctuation/emojis
 * - removing strengths/units (500mg, 650 mg, 5ml, 10%, 500mg/5ml)
 * - removing configured dosage-form words (and optionally "forte" when stripForte=true)
 * - collapsing whitespace
 *
 * @param {string} raw
 * @param {{ stripForte?: boolean, extraStopWords?: string[] }} [options]
 * @returns {string}
 */
export function normalizeName(raw = '', options = {}) {
  const clamped = clampString(raw);
  if (!clamped.trim()) return '';

  const { stripForte = false, extraStopWords = [], keepWords = [] } = options || {};

  let str = stripLatinDiacritics(toAsciiDigits(clamped)).toLowerCase();

  // Remove strengths with units (including ratio strengths like 500mg/125mg or 500mg/5ml)
  str = str.replace(
    /\b\d+(?:\.\d+)?\s*(?:mg|mcg|ug|gm|g|ml|l|iu|kcal|meq)(?:\s*\/\s*\d+(?:\.\d+)?\s*(?:mg|mcg|ug|gm|g|ml|l|iu)?)?\b/gi,
    ' '
  );
  // Remove percentage strengths (e.g. 10%)
  str = str.replace(/\b\d+(?:\.\d+)?\s*%/g, ' ');

  // Replace punctuation, symbols, and emojis with spaces while keeping Unicode letters, combining matras & numbers
  str = str.replace(/[^\p{L}\p{M}\p{N}\s]/gu, ' ');

  const stopWords = new Set(DOSAGE_FORM_WORDS_BASE);
  if (stripForte) stopWords.add('forte');
  if (Array.isArray(extraStopWords)) {
    for (const w of extraStopWords) {
      if (typeof w === 'string' && w.trim()) {
        stopWords.add(w.trim().toLowerCase());
      }
    }
  }
  if (Array.isArray(keepWords)) {
    for (const w of keepWords) {
      if (typeof w === 'string' && w.trim()) {
        stopWords.delete(w.trim().toLowerCase());
      }
    }
  }

  const tokens = str
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length > 0 && !stopWords.has(t));

  return tokens.join(' ').trim();
}

/**
 * Jaro-Winkler similarity between two strings (0..1).
 */
export function jaroWinklerSimilarity(a = '', b = '') {
  const s1 = String(a).slice(0, MAX_FUZZY_LEN);
  const s2 = String(b).slice(0, MAX_FUZZY_LEN);
  const len1 = s1.length;
  const len2 = s2.length;

  if (len1 === 0 && len2 === 0) return 1;
  if (len1 === 0 || len2 === 0) return 0;
  if (s1 === s2) return 1;

  const matchDistance = Math.max(0, Math.floor(Math.max(len1, len2) / 2) - 1);
  const s1Matches = new Array(len1).fill(false);
  const s2Matches = new Array(len2).fill(false);

  let matches = 0;
  for (let i = 0; i < len1; i++) {
    const start = Math.max(0, i - matchDistance);
    const end = Math.min(i + matchDistance + 1, len2);
    for (let j = start; j < end; j++) {
      if (s2Matches[j] || s1[i] !== s2[j]) continue;
      s1Matches[i] = true;
      s2Matches[j] = true;
      matches++;
      break;
    }
  }

  if (matches === 0) return 0;

  let transpositions = 0;
  let k = 0;
  for (let i = 0; i < len1; i++) {
    if (!s1Matches[i]) continue;
    while (!s2Matches[k]) k++;
    if (s1[i] !== s2[k]) transpositions++;
    k++;
  }

  const m = matches;
  const jaro = (m / len1 + m / len2 + (m - transpositions / 2) / m) / 3;

  let prefix = 0;
  const maxPrefix = Math.min(4, len1, len2);
  for (let i = 0; i < maxPrefix; i++) {
    if (s1[i] === s2[i]) prefix++;
    else break;
  }

  return jaro + prefix * 0.1 * (1 - jaro);
}

/**
 * Normalized Levenshtein similarity ratio (0..1).
 */
export function levenshteinSimilarity(a = '', b = '') {
  const s1 = String(a).slice(0, MAX_FUZZY_LEN);
  const s2 = String(b).slice(0, MAX_FUZZY_LEN);
  const len1 = s1.length;
  const len2 = s2.length;

  if (len1 === 0 && len2 === 0) return 1;
  if (len1 === 0 || len2 === 0) return 0;
  if (s1 === s2) return 1;

  let prev = new Array(len2 + 1);
  let curr = new Array(len2 + 1);
  for (let j = 0; j <= len2; j++) prev[j] = j;

  for (let i = 1; i <= len1; i++) {
    curr[0] = i;
    const ch1 = s1[i - 1];
    for (let j = 1; j <= len2; j++) {
      const cost = ch1 === s2[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    const tmp = prev;
    prev = curr;
    curr = tmp;
  }

  const dist = prev[len2];
  return 1 - dist / Math.max(len1, len2);
}

/**
 * Similarity score (0..1) combining normalized Jaro-Winkler and normalized Levenshtein
 * alongside sorted token-set matching so reordered multi-word generics still score high.
 *
 * @param {string} a
 * @param {string} b
 * @returns {number}
 */
export function similarity(a = '', b = '') {
  const na = normalizeName(a);
  const nb = normalizeName(b);
  if (!na || !nb) return 0;
  if (na === nb) return 1;

  const direct = Math.max(jaroWinklerSimilarity(na, nb), levenshteinSimilarity(na, nb));

  const tokensA = Array.from(new Set(na.split(/\s+/).filter(Boolean))).sort();
  const tokensB = Array.from(new Set(nb.split(/\s+/).filter(Boolean))).sort();

  const sortedA = tokensA.join(' ');
  const sortedB = tokensB.join(' ');
  if (sortedA === sortedB) return 1;

  const sortedScore = Math.max(
    jaroWinklerSimilarity(sortedA, sortedB),
    levenshteinSimilarity(sortedA, sortedB)
  );

  // Token-set partial boost only when intersection covers at least half of each token set
  const setA = new Set(tokensA);
  const setB = new Set(tokensB);
  let sharedCount = 0;
  for (const tok of setA) {
    if (setB.has(tok)) sharedCount++;
  }
  let tokenOverlapScore = 0;
  if (sharedCount > 0) {
    const overlapRatio = (2 * sharedCount) / (setA.size + setB.size);
    if (overlapRatio >= 0.5) {
      tokenOverlapScore = overlapRatio;
    }
  }

  return Number(Math.min(1, Math.max(direct, sortedScore, tokenOverlapScore)).toFixed(4));
}

function getLookupEntry(aliasMap, key) {
  if (!aliasMap || !key) return null;
  if (aliasMap instanceof Map) {
    return aliasMap.get(key) || null;
  }
  if (Object.prototype.hasOwnProperty.call(aliasMap, key)) {
    return aliasMap[key];
  }
  return null;
}

function getAllLookupEntries(aliasMap) {
  if (!aliasMap) return [];
  if (aliasMap instanceof Map) {
    return Array.from(aliasMap.entries());
  }
  return Object.entries(aliasMap);
}

export const FUZZY_AUTO_THRESHOLD = 0.88;
export const FUZZY_DID_YOU_MEAN_THRESHOLD = 0.80;

/**
 * Resolves a medicine name using a merged curated/admin alias map and conservative fuzzy thresholds.
 * - Exact / brand_map / admin alias hits return confidence 1.
 * - Fuzzy matches >= 0.88 resolve with matchedBy: "fuzzy".
 * - Fuzzy matches in [0.80, 0.88) NEVER auto-merge; instead populate `didYouMean`.
 * - Matches < 0.80 keep raw normalized canonicalKey.
 *
 * @param {string} raw
 * @param {Map<string, object>|Record<string, object>} [aliasMap]
 * @param {{ knownEntries?: Array<{ canonicalKey: string, displayName: string, genericKey?: string|null }>, stripForte?: boolean }} [options]
 * @returns {{
 *   canonicalKey: string,
 *   displayName: string,
 *   genericKey: string|null,
 *   matchedBy: 'exact'|'alias'|'brand_map'|'fuzzy',
 *   confidence: number,
 *   didYouMean?: { canonicalKey: string, displayName: string, genericKey: string|null, confidence: number } | null
 * }}
 */
export function resolveName(raw = '', aliasMap = {}, options = {}) {
  const trimmedRaw = clampString(raw).trim();
  const norm = normalizeName(trimmedRaw, options);

  if (!norm) {
    return {
      canonicalKey: '',
      displayName: trimmedRaw,
      genericKey: null,
      matchedBy: 'exact',
      confidence: 0,
      didYouMean: null,
    };
  }

  const exactEntry = getLookupEntry(aliasMap, norm);
  if (exactEntry && exactEntry.status !== 'inactive') {
    const src = exactEntry.source || 'admin';
    const matchedBy =
      src === 'curated_file' || src === 'brand_map' ? 'brand_map' : 'alias';
    return {
      canonicalKey: exactEntry.canonicalKey || norm,
      displayName: exactEntry.displayName || trimmedRaw,
      genericKey: exactEntry.genericKey ?? null,
      matchedBy,
      confidence: 1,
      didYouMean: null,
    };
  }

  // Gather candidate targets from aliasMap + optional knownEntries
  const candidates = [];
  for (const [aliasKey, entry] of getAllLookupEntries(aliasMap)) {
    if (!entry || entry.status === 'inactive') continue;
    candidates.push({
      compareKey: aliasKey,
      canonicalKey: entry.canonicalKey || aliasKey,
      displayName: entry.displayName || entry.canonicalKey || aliasKey,
      genericKey: entry.genericKey ?? null,
    });
    if (entry.canonicalKey && entry.canonicalKey !== aliasKey) {
      candidates.push({
        compareKey: entry.canonicalKey,
        canonicalKey: entry.canonicalKey,
        displayName: entry.displayName || entry.canonicalKey,
        genericKey: entry.genericKey ?? null,
      });
    }
  }

  if (Array.isArray(options?.knownEntries)) {
    for (const entry of options.knownEntries) {
      if (!entry?.canonicalKey) continue;
      candidates.push({
        compareKey: normalizeName(entry.canonicalKey, options) || entry.canonicalKey,
        canonicalKey: entry.canonicalKey,
        displayName: entry.displayName || entry.canonicalKey,
        genericKey: entry.genericKey ?? null,
      });
    }
  }

  let bestCandidate = null;
  let bestScore = 0;

  for (const cand of candidates) {
    if (!cand.compareKey) continue;
    // Skip very short tokens (<3 chars) for fuzzy comparison to avoid false positives
    if (cand.compareKey.length < 3 || norm.length < 3) continue;
    const score = similarity(norm, cand.compareKey);
    if (score > bestScore) {
      bestScore = score;
      bestCandidate = cand;
    }
  }

  const roundedConfidence = Number(bestScore.toFixed(3));

  if (bestCandidate && bestScore >= FUZZY_AUTO_THRESHOLD) {
    return {
      canonicalKey: bestCandidate.canonicalKey,
      displayName: bestCandidate.displayName,
      genericKey: bestCandidate.genericKey ?? null,
      matchedBy: 'fuzzy',
      confidence: roundedConfidence,
      didYouMean: null,
    };
  }

  if (bestCandidate && bestScore >= FUZZY_DID_YOU_MEAN_THRESHOLD) {
    return {
      canonicalKey: norm,
      displayName: trimmedRaw,
      genericKey: null,
      matchedBy: 'exact',
      confidence: 1,
      didYouMean: {
        canonicalKey: bestCandidate.canonicalKey,
        displayName: bestCandidate.displayName,
        genericKey: bestCandidate.genericKey ?? null,
        confidence: roundedConfidence,
      },
    };
  }

  return {
    canonicalKey: norm,
    displayName: trimmedRaw,
    genericKey: null,
    matchedBy: 'exact',
    confidence: 1,
    didYouMean: null,
  };
}

export default {
  normalizeName,
  extractStrength,
  similarity,
  jaroWinklerSimilarity,
  levenshteinSimilarity,
  resolveName,
  FUZZY_AUTO_THRESHOLD,
  FUZZY_DID_YOU_MEAN_THRESHOLD,
};

// AUTO-GENERATED MIRROR from backend/src/utils/therapeuticCategories.js — DO NOT EDIT DIRECTLY
/**
 * Pure, dependency-free therapeutic category helpers (broad classes only; zero indications or doses).
 *
 * SINGLE SOURCE OF TRUTH: backend/src/utils/therapeuticCategories.js
 * Mirrored to frontend/src/utils/therapeuticCategories.js via `npm --prefix frontend run sync:medicine-names`.
 */
import { normalizeName, resolveName } from './medicineNames.js';

export const THERAPEUTIC_CATEGORIES = {
  ANALGESIC_ANTIPYRETIC: 'analgesic_antipyretic',
  ANTIBIOTIC: 'antibiotic',
  ANTACID_GASTRO: 'antacid_gastro',
  ANTIHISTAMINE_ALLERGY: 'antihistamine_allergy',
  ANTIDIABETIC: 'antidiabetic',
  ANTIHYPERTENSIVE: 'antihypertensive',
  VITAMIN_SUPPLEMENT: 'vitamin_supplement',
  OTHER: 'other',
};

export const THERAPEUTIC_CATEGORY_ARRAY = Object.values(THERAPEUTIC_CATEGORIES);

export const CATEGORY_SOURCES = {
  SUGGESTED: 'suggested',
  MANUAL: 'manual',
};

export const CATEGORY_SOURCE_ARRAY = Object.values(CATEGORY_SOURCES);

/**
 * Validates and normalizes a category key against the fixed allowed list.
 * Unknown or empty values return null.
 *
 * @param {string|null|undefined} raw
 * @returns {string|null}
 */
export function normalizeTherapeuticCategory(raw) {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed) return null;
  return THERAPEUTIC_CATEGORY_ARRAY.includes(trimmed) ? trimmed : null;
}

/**
 * Builds a normalized Map<genericKey, category> from static therapeuticClasses JSON.
 *
 * @param {{ generics?: Record<string, string> }} classData
 * @returns {Map<string, string>}
 */
export function buildGenericCategoryMap(classData) {
  const map = new Map();
  const entries = classData?.generics && typeof classData.generics === 'object' ? classData.generics : {};
  for (const [rawKey, rawCat] of Object.entries(entries)) {
    const key = normalizeName(rawKey) || String(rawKey).trim().toLowerCase();
    const cat = normalizeTherapeuticCategory(rawCat);
    if (key && cat && cat !== THERAPEUTIC_CATEGORIES.OTHER) {
      map.set(key, cat);
    }
  }
  return map;
}

/**
 * Suggests a broad therapeutic category strictly from static unambiguous mappings.
 * Unknown entries always return null (never guesses 'other' or fuzzy-guesses clinical classes).
 *
 * @param {{ name?: string, genericName?: string, genericKey?: string }} item
 * @param {{ genericCategoryMap?: Map<string, string>, aliasMap?: Map|Array|Object }} [options]
 * @returns {{ category: string, sourceGenericKey: string, matchedBy: string } | null}
 */
export function suggestCategoryFromMap(item = {}, { genericCategoryMap, aliasMap } = {}) {
  if (!item || !(genericCategoryMap instanceof Map) || genericCategoryMap.size === 0) {
    return null;
  }

  const lookupGeneric = (candidateRaw, matchedBy) => {
    const norm = normalizeName(candidateRaw || '');
    if (!norm) return null;
    if (genericCategoryMap.has(norm)) {
      return {
        category: genericCategoryMap.get(norm),
        sourceGenericKey: norm,
        matchedBy,
      };
    }
    return null;
  };

  // 1. Pre-resolved genericKey (e.g. from DB / alias resolution)
  if (item.genericKey) {
    const hit = lookupGeneric(item.genericKey, 'generic_key');
    if (hit) return hit;
  }

  // 2. Explicit genericName field (direct normalized match or deterministic alias lookup)
  if (item.genericName) {
    const direct = lookupGeneric(item.genericName, 'generic_name');
    if (direct) return direct;

    if (aliasMap) {
      const resolvedGen = resolveName(item.genericName, aliasMap);
      if (
        resolvedGen?.genericKey &&
        resolvedGen.matchedBy !== 'fuzzy'
      ) {
        const hit = lookupGeneric(resolvedGen.genericKey, 'alias_generic');
        if (hit) return hit;
      }
    }
  }

  // 3. Brand/medicine name field (direct generic token OR deterministic brand->generic alias; never fuzzy!)
  if (item.name) {
    const candidates = [String(item.name)];
    // Handle common bare strength numbers like "Telma 40", "Allegra 120", "Glycomet 500"
    const strippedBareStrength = String(item.name).trim().replace(/\s+\d+(?:\.\d+)?$/, '');
    if (strippedBareStrength && strippedBareStrength !== String(item.name).trim()) {
      candidates.push(strippedBareStrength);
    }

    for (const cand of candidates) {
      const directName = lookupGeneric(cand, 'name_generic');
      if (directName) return directName;

      if (aliasMap) {
        const resolvedName = resolveName(cand, aliasMap);
        if (
          resolvedName?.genericKey &&
          (resolvedName.matchedBy === 'brand_map' || resolvedName.matchedBy === 'alias')
        ) {
          const hit = lookupGeneric(resolvedName.genericKey, 'brand_map');
          if (hit) return hit;
        }
      }
    }
  }

  return null;
}

import fs from 'node:fs';
import {
  buildGenericCategoryMap,
  suggestCategoryFromMap,
  normalizeTherapeuticCategory,
  THERAPEUTIC_CATEGORIES,
  THERAPEUTIC_CATEGORY_ARRAY,
  CATEGORY_SOURCES,
  CATEGORY_SOURCE_ARRAY,
} from '../utils/therapeuticCategories.js';
import { getMergedAliasMap } from './nameAlias.service.js';
import logger from '../utils/logger.js';

const STATIC_CLASS_DATA = (() => {
  try {
    const raw = fs.readFileSync(new URL('../data/therapeuticClasses.json', import.meta.url), 'utf8');
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : { categories: [], generics: {} };
  } catch (err) {
    logger.warn({ reason: err?.message || 'load_failed' }, 'Could not load therapeuticClasses.json');
    return { categories: [], generics: {} };
  }
})();

const GENERIC_CATEGORY_MAP = buildGenericCategoryMap(STATIC_CLASS_DATA);

export function getStaticTherapeuticClassData() {
  return STATIC_CLASS_DATA;
}

export function getGenericCategoryMap() {
  return GENERIC_CATEGORY_MAP;
}

/**
 * Looks up a broad therapeutic category suggestion for a medicine item using curated static tables
 * and active alias mappings (never fuzzy guesses, never alters screening or approvals).
 *
 * @param {{ name?: string, genericName?: string, genericKey?: string }} item
 * @param {Map|null} [aliasMap]
 */
export async function suggestCategoryForItem(item = {}, aliasMap = null) {
  const effectiveAliasMap = aliasMap || (await getMergedAliasMap());
  return suggestCategoryFromMap(item, {
    genericCategoryMap: GENERIC_CATEGORY_MAP,
    aliasMap: effectiveAliasMap,
  });
}

/**
 * Pure synchronous lookup using an already loaded aliasMap.
 */
export function suggestCategorySync(item = {}, aliasMap = null) {
  return suggestCategoryFromMap(item, {
    genericCategoryMap: GENERIC_CATEGORY_MAP,
    aliasMap,
  });
}

export {
  THERAPEUTIC_CATEGORIES,
  THERAPEUTIC_CATEGORY_ARRAY,
  CATEGORY_SOURCES,
  CATEGORY_SOURCE_ARRAY,
  normalizeTherapeuticCategory,
};

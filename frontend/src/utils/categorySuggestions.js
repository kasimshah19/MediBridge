import therapeuticClassesData from '../data/therapeuticClasses.json';
import curatedBrandGenericMap from '../data/brandGenericMap.json';
import {
  buildGenericCategoryMap,
  suggestCategoryFromMap,
  normalizeTherapeuticCategory,
  THERAPEUTIC_CATEGORIES,
  THERAPEUTIC_CATEGORY_ARRAY,
  CATEGORY_SOURCES,
  CATEGORY_SOURCE_ARRAY,
} from './therapeuticCategories.js';
import { normalizeName } from './medicineNames.js';

const GENERIC_CATEGORY_MAP = buildGenericCategoryMap(therapeuticClassesData);

const CURATED_ALIAS_MAP = (() => {
  const map = new Map();
  if (Array.isArray(curatedBrandGenericMap)) {
    for (const entry of curatedBrandGenericMap) {
      const aliasKey = normalizeName(entry?.aliasKey || '');
      if (!aliasKey) continue;
      map.set(aliasKey, {
        aliasKey,
        canonicalKey: normalizeName(entry.canonicalKey || '') || aliasKey,
        genericKey: entry.genericKey ? normalizeName(entry.genericKey) : null,
        displayName: entry.displayName || entry.aliasKey,
        source: 'curated_file',
        status: 'active',
      });
    }
  }
  return map;
})();

/**
 * Synchronous, zero-network therapeutic class suggestion for Donor DonateWizard & OCR Apply step.
 * Unknown items always return null (never guesses 'other').
 *
 * @param {{ name?: string, genericName?: string, genericKey?: string }} item
 * @returns {{ category: string, sourceGenericKey: string, matchedBy: string } | null}
 */
export function suggestCategoryClient(item = {}) {
  return suggestCategoryFromMap(item, {
    genericCategoryMap: GENERIC_CATEGORY_MAP,
    aliasMap: CURATED_ALIAS_MAP,
  });
}

export {
  THERAPEUTIC_CATEGORIES,
  THERAPEUTIC_CATEGORY_ARRAY,
  CATEGORY_SOURCES,
  CATEGORY_SOURCE_ARRAY,
  normalizeTherapeuticCategory,
};

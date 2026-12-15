/**
 * Deterministic, pure rule-based + keyword/fuzzy help intent matcher (NO LLM, NO external calls).
 * Strictly enforces emergency ("Call 112") and medical-advice guardrails first, then ranks
 * role-eligible intents using normalized substring + similarity() from medicineNames.js.
 */
import { similarity } from './medicineNames.js';

export const HELP_MATCH_THRESHOLD = 0.72;
export const HELP_MAX_INPUT_LEN = 200;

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

/**
 * Lowercases, clamps to 200 chars, converts Devanagari digits to ASCII,
 * preserves Latin + Devanagari script, and strips punctuation.
 *
 * @param {string} raw
 * @returns {string}
 */
export function normalizeHelpText(raw = '') {
  if (typeof raw !== 'string') return '';
  const clamped = raw.slice(0, HELP_MAX_INPUT_LEN).replace(/[०-९]/g, (d) => DEVANAGARI_DIGITS[d] || d);
  return clamped
    .normalize('NFC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenizeHelp(normStr) {
  if (!normStr) return [];
  return normStr.split(' ').filter((w) => w.length >= 2);
}

function checkKeywordList(normQuery, queryTokens, keywordList = []) {
  for (const rawKw of keywordList) {
    const kw = normalizeHelpText(rawKw);
    if (!kw) continue;
    if (normQuery.includes(kw)) {
      return { matched: true, keyword: rawKw };
    }
    if (kw.length >= 6) {
      if (similarity(normQuery, kw) >= 0.88) {
        return { matched: true, keyword: rawKw };
      }
      for (const tok of queryTokens) {
        if (tok.length >= 5 && similarity(tok, kw) >= 0.88) {
          return { matched: true, keyword: rawKw };
        }
      }
    }
  }
  return { matched: false, keyword: null };
}

function collectLocalizedStrings(mapObj) {
  if (!mapObj || typeof mapObj !== 'object') return [];
  const all = [];
  for (const lang of ['en', 'hi', 'mr']) {
    if (Array.isArray(mapObj[lang])) {
      all.push(...mapObj[lang]);
    }
  }
  return all;
}

function scoreIntent(normQuery, queryTokens, intent) {
  const keywords = collectLocalizedStrings(intent.keywords);
  const examples = collectLocalizedStrings(intent.examples);

  let bestScore = 0;

  // 1. Direct keyword/phrase match + fuzzy token match against multi-language keywords
  let kwHits = 0;
  for (const rawKw of keywords) {
    const kw = normalizeHelpText(rawKw);
    if (!kw) continue;
    const isShortAscii = /^[a-z0-9]{1,3}$/.test(kw);
    const matchedSub = isShortAscii
      ? queryTokens.includes(kw)
      : normQuery.includes(kw);
    if (matchedSub) {
      kwHits += 1;
      const wordBonus = kw.includes(' ') ? 0.16 : 0.08;
      bestScore = Math.max(bestScore, Math.min(0.95, 0.74 + wordBonus));
    } else if (kw.length >= 5 && !kw.includes(' ')) {
      for (const tok of queryTokens) {
        if (tok.length >= 4) {
          const s = similarity(tok, kw);
          if (s >= 0.82) {
            bestScore = Math.max(bestScore, s * 0.9);
          }
        }
      }
    }
  }
  if (kwHits >= 2) {
    bestScore = Math.max(bestScore, Math.min(0.98, 0.82 + kwHits * 0.05));
  }

  // 2. Example phrasing similarity (Jaro-Winkler + Levenshtein + token-set from medicineNames.js)
  for (const rawEx of examples) {
    const ex = normalizeHelpText(rawEx);
    if (!ex) continue;
    if (normQuery === ex) {
      bestScore = Math.max(bestScore, 0.99);
      continue;
    }
    const sim = similarity(normQuery, ex);
    if (sim >= 0.72 && sim > bestScore) {
      bestScore = sim;
    }
    // Check token-overlap ratio ignoring filler words
    const exTokens = tokenizeHelp(ex).filter((t) => t.length >= 3);
    if (exTokens.length > 0 && queryTokens.length > 0) {
      let overlap = 0;
      for (const qt of queryTokens) {
        if (qt.length < 3) continue;
        if (exTokens.some((et) => et === qt || (qt.length >= 5 && et.length >= 5 && similarity(qt, et) >= 0.86))) {
          overlap += 1;
        }
      }
      const overlapScore = overlap / Math.max(1, Math.min(exTokens.length, queryTokens.length + 1));
      if (overlap >= 2) {
        bestScore = Math.max(bestScore, Math.min(0.92, 0.52 + overlapScore * 0.45));
      }
    }
  }

  return Number(bestScore.toFixed(4));
}

/**
 * Pure deterministic matcher returning `{ intent, category, confidence, topSuggestions }`.
 * Never alters platform state and never logs or persists query text.
 *
 * @param {{ text: string, role?: string, language?: string, intentsData: object }} params
 */
export function matchHelpIntent({
  text = '',
  role = 'donor',
  language = 'en',
  intentsData,
} = {}) {
  const normQuery = normalizeHelpText(text);
  const queryTokens = tokenizeHelp(normQuery);
  const lang = ['en', 'hi', 'mr'].includes(language) ? language : 'en';

  const safeData = intentsData && typeof intentsData === 'object' ? intentsData : {};
  const intents = Array.isArray(safeData.intents) ? safeData.intents : [];
  const roleEligible = intents.filter(
    (it) => !Array.isArray(it.roles) || it.roles.includes(role)
  );

  // Build top 3 role FAQ suggestions for any fallback / browse list
  const faqCandidates = roleEligible
    .filter((it) => it.kind === 'faq')
    .map((it) => ({
      intentId: it.id,
      title: it.title?.[lang] || it.title?.en || it.id,
      score: normQuery ? scoreIntent(normQuery, queryTokens, it) : 0,
    }))
    .sort((a, b) => b.score - a.score);

  if (!normQuery) {
    return {
      intent: 'unknown',
      category: 'fallback',
      confidence: 0,
      topSuggestions: faqCandidates.slice(0, 3).map(({ intentId, title }) => ({ intentId, title })),
    };
  }

  // 1. Emergency safety guardrail (ALWAYS evaluated first)
  const emergencyHit = checkKeywordList(normQuery, queryTokens, safeData.emergencyKeywords);
  if (emergencyHit.matched) {
    return {
      intent: 'safety_emergency',
      category: 'safety',
      confidence: 1,
      topSuggestions: [],
    };
  }

  // 2. Medical / dosage / diagnosis / legal redirect guardrail (SECOND priority)
  const medicalHit = checkKeywordList(normQuery, queryTokens, safeData.medicalKeywords);
  if (medicalHit.matched) {
    return {
      intent: 'safety_medical_redirect',
      category: 'safety',
      confidence: 1,
      topSuggestions: [],
    };
  }

  // 3. Rank role-eligible intents (dynamic status/rejection + FAQ)
  const scored = roleEligible
    .map((it) => ({
      item: it,
      score: scoreIntent(normQuery, queryTokens, it),
    }))
    .sort((a, b) => b.score - a.score);

  const top = scored[0];
  if (!top || top.score < HELP_MATCH_THRESHOLD) {
    return {
      intent: 'unknown',
      category: 'fallback',
      confidence: top?.score || 0,
      topSuggestions: faqCandidates.slice(0, 3).map(({ intentId, title }) => ({ intentId, title })),
    };
  }

  return {
    intent: top.item.id,
    category: top.item.kind,
    confidence: top.score,
    topSuggestions: faqCandidates
      .filter((c) => c.intentId !== top.item.id)
      .slice(0, 3)
      .map(({ intentId, title }) => ({ intentId, title })),
  };
}

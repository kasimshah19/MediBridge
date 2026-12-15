import commonGenericNames from '../../data/commonGenericNames.json';
import devanagariKeywords from '../../data/devanagariLabelKeywords.json';

const DEVANAGARI_SCRIPT_REGEX = /[\u0900-\u097F]/;

/**
 * Normalizes Devanagari digits (०-९, U+0966..U+096F) to ASCII 0-9 before date/batch parsing.
 */
export function normalizeDevanagariDigits(text) {
  if (!text || typeof text !== 'string') return '';
  return text.replace(/[\u0966-\u096F]/g, (ch) =>
    String.fromCharCode(ch.charCodeAt(0) - 0x0966 + 48)
  );
}

function escapeRegexLiteral(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildDevanagariPhraseRegex(list = []) {
  const sorted = [...(Array.isArray(list) ? list : [])]
    .filter(Boolean)
    .sort((a, b) => b.length - a.length)
    .map(escapeRegexLiteral);
  if (sorted.length === 0) return null;
  return new RegExp(`(?:${sorted.join('|')})`, 'g');
}

const DEV_EXPIRY_RE = buildDevanagariPhraseRegex(devanagariKeywords.expiryLabels);
const DEV_MFG_RE = buildDevanagariPhraseRegex(devanagariKeywords.mfgLabels);
const DEV_BATCH_RE = buildDevanagariPhraseRegex(devanagariKeywords.batchLabels);
const DEV_MFR_RE = buildDevanagariPhraseRegex(devanagariKeywords.manufacturerLabels);
const DEV_PRICE_RE = buildDevanagariPhraseRegex(devanagariKeywords.priceLabels);
const DEV_DOSAGE_MAP = Object.entries(devanagariKeywords.dosageForms || {}).map(([form, words]) => ({
  replacement:
    form === 'tablet'
      ? ' Tablets '
      : form === 'capsule'
        ? ' Capsules '
        : form === 'syrup'
          ? ' Syrup '
          : form === 'ointment'
            ? ' Ointment '
            : form === 'drops'
              ? ' Drops '
              : form === 'powder'
                ? ' Powder '
                : form === 'injection'
                  ? ' Injection '
                  : ` ${form} `,
  re: buildDevanagariPhraseRegex(words),
}));

/**
 * Translates verified Hindi/Marathi packaging keywords & Devanagari numerals into canonical parsing tokens
 * while preserving untouched ASCII/English text cleanly.
 */
export function normalizeDevanagariLabelLine(line = '') {
  const digitsFixed = normalizeDevanagariDigits(line);
  if (!DEVANAGARI_SCRIPT_REGEX.test(digitsFixed)) {
    return digitsFixed;
  }

  let out = digitsFixed;
  if (DEV_PRICE_RE) out = out.replace(DEV_PRICE_RE, ' MRP ');
  if (DEV_EXPIRY_RE) out = out.replace(DEV_EXPIRY_RE, ' EXP. DATE: ');
  if (DEV_MFG_RE) out = out.replace(DEV_MFG_RE, ' MFG. DATE: ');
  if (DEV_BATCH_RE) out = out.replace(DEV_BATCH_RE, ' BATCH NO.: ');
  if (DEV_MFR_RE) out = out.replace(DEV_MFR_RE, ' Manufactured by: ');
  for (const entry of DEV_DOSAGE_MAP) {
    if (entry.re) out = out.replace(entry.re, entry.replacement);
  }
  out = out
    .replace(/(?:मिलीग्राम|मि\.?\s*ग्रा\.?)/g, ' mg ')
    .replace(/(?:मि\.?\s*ली\.?|मिलीलीटर|मिली)/g, ' ml ')
    .replace(/:\s*[:.]+/g, ': ')
    .replace(/\s+/g, ' ')
    .trim();
  return out;
}

const MONTHS_SHORT = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

const MONTH_NAME_MAP = {
  jan: 1, january: 1,
  feb: 2, february: 2,
  mar: 3, march: 3,
  apr: 4, april: 4,
  may: 5,
  jun: 6, june: 6,
  jul: 7, july: 7,
  aug: 8, august: 8,
  sep: 9, sept: 9, september: 9,
  oct: 10, october: 10,
  nov: 11, november: 11,
  dec: 12, december: 12,
};

const EXPIRY_LABEL_SOURCE =
  '(?:EXPIRY\\s+DATE|EXP\\.?\\s*DATE|EXP\\.?\\s*DT\\.?|EXPIRES|EXPIRY|USE\\s+BEFORE|USE\\s+BY|BEST\\s+BEFORE|EXP\\.?)';
const MFG_LABEL_SOURCE =
  '(?:DATE\\s+OF\\s+MFG\\.?|DATE\\s+OF\\s+MANUFACTURE|MANUFACTURED(?:\\s+ON)?(?!\\s+(?:BY|IN|FOR))|MANUF\\.?|MFG\\.?\\s*DATE|MFD\\.?\\s*DATE|MFG\\.?\\s*DT\\.?|MFG\\.?|MFD\\.?|DOM)';
const BATCH_LABEL_SOURCE =
  '(?:BATCH\\s+N[O0]\\.?|BATCH\\s+NUMBER|BATCH\\s+CODE|BATCH\\s+ID|BATCH\\s*:?|B[./\\-]?\\s*N[O0]\\.?|B\\.?\\s*N[O0]\\.?|BAT\\.?\\s*N[O0]\\.?|LOT\\.?\\s*N[O0]\\.?|LOT\\s+NUMBER|LOT\\s*:?|B#)';

const PRICE_LINE_REGEX = /\b(?:M\.?\s*R\.?\s*P\.?|MRP|RS\.?|INR|INCL\.?\s*OF\s*ALL\s*TAXES|₹)\b/i;

const REJECT_BATCH_WORDS = new Set([
  'EXP', 'EXPIRY', 'DATE', 'MFG', 'MFD', 'MANUF', 'DOM', 'MRP', 'RS', 'INR',
  'USE', 'BEFORE', 'BEST', 'LOT', 'BATCH', 'NO', 'N0', 'CODE', 'ID', 'NUMBER',
  'TABLET', 'TABLETS', 'CAPSULE', 'CAPSULES', 'STRIP', 'STRIPS', 'FOR', 'PER',
  'ALL', 'TAXES', 'PACK', 'UNIT', 'UNITS', 'DATEOFMFG', 'EXPIRYDATE', 'LIC',
  'REG', 'DL', 'INDIA', 'LTD', 'PVT', 'PHARMA', 'RETAIL', 'PRICE', 'MAX',
]);

const GENERIC_NAMES_INDEX = (Array.isArray(commonGenericNames) ? commonGenericNames : []).map(
  (name) => ({
    canonical: name,
    lower: name.toLowerCase(),
  })
);

/**
 * Pure bounded Levenshtein edit distance for OCR keyword & generic spelling checks.
 */
export function levenshteinDistance(a, b) {
  if (a === b) return 0;
  const s1 = String(a || '');
  const s2 = String(b || '');
  const m = s1.length;
  const n = s2.length;
  if (m === 0) return n;
  if (n === 0) return m;

  let prev = new Array(n + 1);
  let curr = new Array(n + 1);
  for (let j = 0; j <= n; j++) prev[j] = j;

  for (let i = 1; i <= m; i++) {
    curr[0] = i;
    const ch1 = s1.charCodeAt(i - 1);
    for (let j = 1; j <= n; j++) {
      const cost = ch1 === s2.charCodeAt(j - 1) ? 0 : 1;
      curr[j] = Math.min(curr[j - 1] + 1, prev[j] + 1, prev[j - 1] + cost);
    }
    const tmp = prev;
    prev = curr;
    curr = tmp;
  }
  return prev[n];
}

const KNOWN_LABEL_WORDS = [
  'Manufactured',
  'Marketed',
  'Composition',
  'Contains',
  'Tablets',
  'Capsules',
  'Suspension',
  'Ointment',
  'Injection',
  'Prescription',
  'Refrigerator',
  'Schedule',
];

/**
 * Repairs single-character OCR typos on KNOWN structural labels only (never touching medicine brand names).
 */
export function normalizeKnownLabelKeywords(text) {
  if (!text || typeof text !== 'string') return '';
  return text.replace(/\b[A-Za-z01|]{5,15}\b/g, (word) => {
    const cleanWord = word
      .replace(/[0]/g, 'o')
      .replace(/[1|]/g, 'l')
      .toLowerCase();

    for (const target of KNOWN_LABEL_WORDS) {
      const targetLower = target.toLowerCase();
      if (cleanWord === targetLower) return target;
      if (
        Math.abs(cleanWord.length - targetLower.length) <= 1 &&
        cleanWord.slice(0, 2) === targetLower.slice(0, 2) &&
        levenshteinDistance(cleanWord, targetLower) <= 1
      ) {
        return target;
      }
    }
    return word;
  });
}

export function getConfidenceBand(score) {
  if (score >= 0.8) return 'high';
  if (score >= 0.5) return 'medium';
  return 'low';
}

export function formatMonthYearDisplay(yyyyMm) {
  if (!yyyyMm || !/^\d{4}-\d{2}$/.test(yyyyMm)) return '';
  const [y, m] = yyyyMm.split('-').map(Number);
  if (m < 1 || m > 12) return '';
  return `${MONTHS_SHORT[m - 1]} ${y}`;
}

/**
 * Normalize common OCR digit confusions ONLY within numeric date tokens (never touching alpha month words).
 */
export function normalizeNumericDateFragment(token) {
  if (!token || typeof token !== 'string') return '';
  return token
    .replace(/[Oo]/g, '0')
    .replace(/[Il|]/g, '1')
    .replace(/[Ss]/g, '5')
    .replace(/B/g, '8');
}

function expandYear(yearStr) {
  const digits = normalizeNumericDateFragment(yearStr);
  if (!/^\d{2,4}$/.test(digits)) return null;
  if (digits.length === 4) {
    return parseInt(digits, 10);
  }
  if (digits.length === 2) {
    const yy = parseInt(digits, 10);
    return yy <= 79 ? 2000 + yy : 1900 + yy;
  }
  return null;
}

export function isPlausibleDateForRole(year, month, role, referenceYear = new Date().getFullYear()) {
  if (!Number.isInteger(month) || month < 1 || month > 12) return false;
  if (!Number.isInteger(year)) return false;
  if (role === 'expiry') {
    return year >= referenceYear - 1 && year <= referenceYear + 8;
  }
  if (role === 'manufacturing') {
    return year >= referenceYear - 8 && year <= referenceYear;
  }
  return year >= referenceYear - 8 && year <= referenceYear + 8;
}

function scoreDateCandidate({ hasLabel, fullYear, wordConfidence = 0.78, plausible = true }) {
  const labelScore = hasLabel ? 0.5 : 0.2;
  const formatScore = fullYear ? 0.22 : 0.16;
  const ocrScore = Math.max(0.05, Math.min(1, wordConfidence)) * 0.18;
  const plausibilityScore = plausible ? 0.09 : 0;
  return Math.min(0.99, Math.max(0.1, Number((labelScore + formatScore + ocrScore + plausibilityScore).toFixed(2))));
}

function parseDateExpression(expr, { hasLabel = false, allowCompact = false } = {}) {
  const raw = expr.trim();
  if (!raw) return null;

  const monthNameMatch = raw.match(
    /^([A-Za-z]{3,9})[\s.,\-/'’]+([0-9OoIlSsB]{2,4})$/i
  );
  if (monthNameMatch) {
    const mNum = MONTH_NAME_MAP[monthNameMatch[1].toLowerCase()];
    const year = expandYear(monthNameMatch[2]);
    if (mNum && year) {
      return {
        value: `${year}-${String(mNum).padStart(2, '0')}`,
        year,
        month: mNum,
        fullYear: normalizeNumericDateFragment(monthNameMatch[2]).length === 4,
        raw,
      };
    }
  }

  const dmyMatch = raw.match(
    /^([0-9OoIlSsB]{1,2})[./-]([0-9OoIlSsB]{1,2})[./-]([0-9OoIlSsB]{2,4})$/
  );
  if (dmyMatch) {
    const d = parseInt(normalizeNumericDateFragment(dmyMatch[1]), 10);
    const m = parseInt(normalizeNumericDateFragment(dmyMatch[2]), 10);
    const yStr = normalizeNumericDateFragment(dmyMatch[3]);
    const year = expandYear(yStr);
    if (d >= 1 && d <= 31 && m >= 1 && m <= 12 && year) {
      return {
        value: `${year}-${String(m).padStart(2, '0')}`,
        year,
        month: m,
        fullYear: yStr.length === 4,
        raw,
      };
    }
  }

  const ymMatch = raw.match(/^([0-9OoIlSsB]{4})[./-]([0-9OoIlSsB]{1,2})$/);
  if (ymMatch) {
    const year = expandYear(ymMatch[1]);
    const m = parseInt(normalizeNumericDateFragment(ymMatch[2]), 10);
    if (year && m >= 1 && m <= 12) {
      return {
        value: `${year}-${String(m).padStart(2, '0')}`,
        year,
        month: m,
        fullYear: true,
        raw,
      };
    }
  }

  const myMatch = raw.match(
    /^([0-9OoIlSsB]{1,2})[./\s-]+([0-9OoIlSsB]{2,4})$/
  );
  if (myMatch) {
    const mStr = normalizeNumericDateFragment(myMatch[1]);
    const yStr = normalizeNumericDateFragment(myMatch[2]);
    const m = parseInt(mStr, 10);
    const year = expandYear(yStr);
    if (m >= 1 && m <= 12 && year && (yStr.length === 4 || (yStr.length === 2 && (hasLabel || /[./-]/.test(raw))))) {
      return {
        value: `${year}-${String(m).padStart(2, '0')}`,
        year,
        month: m,
        fullYear: yStr.length === 4,
        raw,
      };
    }
  }

  if (allowCompact) {
    const compact = normalizeNumericDateFragment(raw);
    if (/^\d{4}$/.test(compact)) {
      const m = parseInt(compact.slice(0, 2), 10);
      const year = expandYear(compact.slice(2, 4));
      if (m >= 1 && m <= 12 && year) {
        return {
          value: `${year}-${String(m).padStart(2, '0')}`,
          year,
          month: m,
          fullYear: false,
          raw,
        };
      }
    }
    if (/^\d{6}$/.test(compact)) {
      const m = parseInt(compact.slice(0, 2), 10);
      const year = expandYear(compact.slice(2, 6));
      if (m >= 1 && m <= 12 && year) {
        return {
          value: `${year}-${String(m).padStart(2, '0')}`,
          year,
          month: m,
          fullYear: true,
          raw,
        };
      }
    }
  }

  return null;
}

const DATE_FRAGMENT_REGEX =
  /\b(?:(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s*[.,/'’ -]*\s*[0-9OoIlSsB]{2,4}|[0-9OoIlSsB]{1,2}[./-][0-9OoIlSsB]{1,2}[./-][0-9OoIlSsB]{2,4}|[0-9OoIlSsB]{4}[./-][0-9OoIlSsB]{1,2}|[0-9OoIlSsB]{1,2}[./\s-][0-9OoIlSsB]{2,4})\b/gi;

function isTokenADateOrPrice(token, fullLine = '', { strictNumericDatesOnly = false } = {}) {
  const upper = token.toUpperCase();
  if (/^\d+\.\d{1,2}$/.test(token)) return true;
  if (PRICE_LINE_REGEX.test(upper)) return true;
  const idx = fullLine.toUpperCase().indexOf(upper);
  if (idx > 0) {
    const before = fullLine.slice(Math.max(0, idx - 18), idx);
    if (/(?:M\.?\s*R\.?\s*P\.?|MRP|RS\.?|INR|₹)\s*[:.]?\s*$/i.test(before)) {
      return true;
    }
  }
  if (/^\d{1,2}[./-]\d{2,4}$/.test(token) || /^\d{1,2}[./-]\d{1,2}[./-]\d{2,4}$/.test(token)) {
    return true;
  }
  // Never confuse alphanumeric batch codes (e.g. I1-2025, S2-24) with dates unless purely numeric or month-name
  if (strictNumericDatesOnly) {
    return /^(?:JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)[./\-\s]?\d{2,4}$/i.test(upper);
  }
  if (parseDateExpression(token, { hasLabel: false })) return true;
  return false;
}

function cleanBatchCandidateToken(rawToken) {
  if (!rawToken || typeof rawToken !== 'string') return null;
  const trimmed = rawToken.replace(/^[:.\-\s#|*[\]()]+/, '').replace(/[,;.:)\]}'"`|*]+$/g, '').trim();
  if (!trimmed) return null;
  const upper = trimmed.toUpperCase();
  const alnumOnly = upper.replace(/[^A-Z0-9]/g, '');
  if (alnumOnly.length < 3 || alnumOnly.length > 15) return null;
  if (REJECT_BATCH_WORDS.has(alnumOnly) || REJECT_BATCH_WORDS.has(upper)) return null;
  if (!/\d/.test(alnumOnly) && !/^[A-Z]{4,}$/.test(alnumOnly)) return null;
  return upper;
}

function generateBatchAlternatives(batchVal) {
  const alts = [];
  if (!batchVal) return alts;
  if (/[O0]/.test(batchVal)) {
    const swapO0 = batchVal.replace(/[O0]/g, (ch) => (ch === 'O' ? '0' : 'O'));
    if (swapO0 !== batchVal && cleanBatchCandidateToken(swapO0)) {
      alts.push(swapO0);
    }
  }
  if (/[I1]/.test(batchVal)) {
    const swapI1 = batchVal.replace(/[I1]/g, (ch) => (ch === 'I' ? '1' : 'I'));
    if (swapI1 !== batchVal && cleanBatchCandidateToken(swapI1)) {
      alts.push(swapI1);
    }
  }
  return Array.from(new Set(alts)).slice(0, 2);
}

/**
 * Normalizes raw OCR input (plain text string or `{ text, lines }` with optional confidence & bbox).
 */
function normalizeInput(input) {
  if (!input) return { rawText: '', lines: [] };
  if (typeof input === 'string') {
    const lines = input
      .split(/\r?\n/)
      .map((line) => ({ text: line, confidence: 0.78, height: null, bbox: null }));
    return { rawText: input, lines };
  }
  if (typeof input === 'object') {
    const rawText = typeof input.text === 'string' ? input.text : '';
    const lines =
      Array.isArray(input.lines) && input.lines.length > 0
        ? input.lines.map((l) => {
            const h =
              typeof l.height === 'number'
                ? l.height
                : l.bbox && typeof l.bbox.y1 === 'number' && typeof l.bbox.y0 === 'number'
                  ? Math.max(0, l.bbox.y1 - l.bbox.y0)
                  : null;
            return {
              text: typeof l.text === 'string' ? l.text : '',
              confidence:
                typeof l.confidence === 'number'
                  ? l.confidence > 1
                    ? l.confidence / 100
                    : l.confidence
                  : 0.78,
              height: h,
              bbox: l.bbox || null,
            };
          })
        : rawText.split(/\r?\n/).map((line) => ({
            text: line,
            confidence: 0.78,
            height: null,
            bbox: null,
          }));
    return { rawText, lines };
  }
  return { rawText: '', lines: [] };
}

function createFieldAccumulator() {
  return [];
}

function buildFieldOutput(list, { valueNormalizer, maxConfidence = 0.99 } = {}) {
  const map = new Map();
  for (const item of list) {
    if (item === null || item === undefined || item.value === null || item.value === undefined || item.value === '') {
      continue;
    }
    const cappedItem =
      typeof item.confidence === 'number' && item.confidence > maxConfidence
        ? { ...item, confidence: maxConfidence }
        : item;
    const key = valueNormalizer
      ? valueNormalizer(cappedItem.value)
      : typeof cappedItem.value === 'object'
        ? JSON.stringify(cappedItem.value)
        : String(cappedItem.value).trim().toLowerCase();

    const existing = map.get(key);
    if (
      !existing ||
      cappedItem.confidence > existing.confidence ||
      (cappedItem.confidence === existing.confidence && cappedItem.source === 'label' && existing.source !== 'label')
    ) {
      map.set(key, cappedItem);
    }
  }
  const sorted = Array.from(map.values())
    .sort((a, b) => b.confidence - a.confidence)
    .map((c) => ({ ...c, band: getConfidenceBand(c.confidence) }));

  return {
    candidates: sorted,
    best: sorted[0] || null,
  };
}

/**
 * Matches a single ingredient string against commonGenericNames.json using bounded edit distance <= 2.
 * Returns { name, correctedFromList }.
 */
export function matchGenericFromList(ingredient) {
  const cleaned = String(ingredient || '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return { name: '', correctedFromList: false };

  const lower = cleaned.toLowerCase();
  const exact = GENERIC_NAMES_INDEX.find((entry) => entry.lower === lower);
  if (exact) {
    return { name: exact.canonical, correctedFromList: false };
  }

  // Only attempt fuzzy spelling correction on tokens of meaningful length
  if (lower.length < 5) {
    return { name: cleaned, correctedFromList: false };
  }

  let bestDist = Infinity;
  let bestMatches = [];
  const maxAllowed = lower.length >= 8 ? 2 : 1;

  for (const entry of GENERIC_NAMES_INDEX) {
    if (Math.abs(entry.lower.length - lower.length) > maxAllowed) continue;
    const dist = levenshteinDistance(lower, entry.lower);
    if (dist <= maxAllowed) {
      if (dist < bestDist) {
        bestDist = dist;
        bestMatches = [entry.canonical];
      } else if (dist === bestDist) {
        bestMatches.push(entry.canonical);
      }
    }
  }

  if (bestMatches.length === 1 && bestDist >= 1) {
    return { name: bestMatches[0], correctedFromList: true };
  }

  return { name: cleaned, correctedFromList: false };
}

function cleanSingleGenericIngredient(segment) {
  if (!segment) return null;
  let text = segment
    .replace(/\b(?:eq\.?|equivalent)\s+to\s+(?:elemental\s+)?/gi, 'EQ_SPLIT ')
    .trim();
  if (text.includes('EQ_SPLIT ')) {
    const afterEq = text.split('EQ_SPLIT ').pop();
    if (afterEq && afterEq.trim().length >= 3) {
      text = afterEq.trim();
    } else {
      text = text.replace('EQ_SPLIT ', '').trim();
    }
  }

  text = text
    .replace(/\b\d+(?:\.\d+)?\s*(?:mg|mcg|ug|gm|g|ml|iu|%)(?:\s*\/\s*(?:\d+(?:\.\d+)?\s*)?(?:ml|g))?(?=\s|$|[,.;)/])/gi, ' ')
    .replace(/\b(?:I\.?P\.?|B\.?P\.?|U\.?S\.?P\.?|Ph\.?Eur\.?|NF|INN|USP|BP|IP)\b/g, ' ')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\b(?:q\.?\s*s\.?|excipients|colour|color|flavour|flavor|base|preservative|vehicle|purified water|titanium dioxide|sunset yellow|tartrazine|w\/w|w\/v|v\/v)\b.*$/i, '')
    .replace(/[:.;,\-–•*/]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  // Strip leading bullets/numbers/labels
  text = text.replace(/^(?:contains|composition|active|ingredients?|each)\b\s*/i, '').trim();
  if (!text || text.length < 3 || /^\d+$/.test(text)) return null;
  if (PRICE_LINE_REGEX.test(text)) return null;

  const words = text.split(/\s+/).slice(0, 3);
  const candidate = words.join(' ').trim();
  if (candidate.length < 3 || /^(?:qs|ml|mg|ip|bp|usp|tablet|tablets|capsule|capsules|syrup)$/i.test(candidate)) {
    return null;
  }

  const matched = matchGenericFromList(candidate);
  // Title-case non-dictionary names cleanly
  const formatted =
    matched.name === candidate && candidate === candidate.toUpperCase()
      ? candidate
          .toLowerCase()
          .replace(/\b\w/g, (c) => c.toUpperCase())
      : matched.name;

  return {
    name: formatted,
    correctedFromList: matched.correctedFromList,
  };
}

const STRENGTH_REGEX = /\b(\d+(?:\.\d+)?)\s*(mg|mcg|ug|gm|g|ml|iu|%)(?:\s*\/\s*(\d+(?:\.\d+)?\s*(?:ml|5\s*ml|g)))?(?=\s|$|[,.;)/])/gi;

function normalizeStrengthFormat(num, unit, per = null) {
  const normUnit =
    unit.toLowerCase() === 'iu'
      ? 'IU'
      : unit.toLowerCase() === 'gm'
        ? 'g'
        : unit.toLowerCase();
  if (per) {
    const cleanPer = per.replace(/\s+/g, ' ').toLowerCase();
    return `${num} ${normUnit}/${cleanPer}`;
  }
  return `${num} ${normUnit}`;
}

const NAME_EXCLUDE_LINE_REGEX =
  /\b(?:M\.?\s*R\.?\s*P\.?|MRP|RS\.?|INR|INCL\.?\s*OF\s*ALL\s*TAXES|BATCH|LOT\s+NO|B\.?\s*NO|MFG|MFD|EXPIRY|EXPIRES|USE\s+BEFORE|BEST\s+BEFORE|EXP\.?\s*DT|EACH\b.*\bCONTAINS|COMPOSITION|DOSAGE|DIRECTIONS\s+FOR\s+USE|STORE\s+(?:IN|AT|BELOW|PROTECTED)|KEEP\s+OUT\s+OF\s+REACH|WARNING|CAUTION|SCHEDULE\s+[GHX]|TO\s+BE\s+SOLD\s+BY\s+RETAIL|REGISTERED\s+MEDICAL|MFD\.?\s*BY|MANUFACTURED|MARKETED|MKTD\.?\s*BY|LIC\.?\s*NO|M\.?L\.?\s*NO|REGD\.?|PLOT\s+NO|INDUSTRIAL\s+AREA|G\.?I\.?D\.?C\.?|M\.?I\.?D\.?C\.?|ROAD|SECTOR|TOLL\s*FREE|HELPLINE|WWW\.|HTTP|EMAIL|FOR\s+EXTERNAL\s+USE|SHAKE\s+WELL)\b|₹|@/i;

const ADDRESS_OR_PHONE_REGEX =
  /(?:\b[6-9]\d{9}\b|\b\d{3,4}[-\s]\d{6,8}\b|\b\d{6}\b|\b(?:Plot|Road|Rd\.?|Street|St\.?|Lane|Nagar|Colony|Vihar|Sector|Phase|Block|Industrial|Estate|GIDC|MIDC|Area|Dist\.?|District|Tal\.?|Taluka|Maharashtra|Gujarat|Himachal|Uttarakhand|Delhi|Mumbai|Pune|Ahmedabad|Hyderabad|Bengaluru|Bangalore|Chennai|Kolkata|Baddi|Solan|Haridwar|India)\b)/i;

const DOSAGE_LINE_REGEX =
  /\b(?:Tablets?|Tabs?|Capsules?|Caps?|Syrup|Oral\s+Suspension|Suspension|Oral\s+Solution|Elixir|Ointment|Cream|Gel|Lotion|Eye\s+Drops|Ear\s+Drops|Nasal\s+Drops|Drops|Inhaler|Rotahaler|Powder|Sachet|Injection|Inj\.?|I\.?P\.?|B\.?P\.?|U\.?S\.?P\.?)\b/i;

const PACKAGING_ONLY_LINE_REGEX =
  /^\s*(?:1\s*[x×*]\s*\d+|\d+\s*(?:Tablets?|Tabs?|Capsules?|Caps?|ml|g|gm|Sachets?|Vials?|Ampoules?)|Strip\s+of\s+\d+|Net\s+(?:Wt\.?|Vol\.?|Content)s?.*)\s*$/i;

const MANUFACTURER_STOP_REGEX =
  /\b(?:Plot|Road|Rd\.?|Street|St\.?|Lane|Sector|Phase|Block|Industrial|Estate|G\.?I\.?D\.?C\.?|M\.?I\.?D\.?C\.?|Area|Dist\.?|District|Tal\.?|Taluka|At\s+Post|P\.?O\.?|Pin|Pincode|Lic\.?|M\.?\s*L\.?|Regd\.?|Reg\.?|Tel\.?|Ph\.?|Fax|Email|www|Mumbai|New\s+Delhi|Delhi|Pune|Ahmedabad|Vadodara|Surat|Hyderabad|Bengaluru|Bangalore|Chennai|Kolkata|Baddi|Solan|Haridwar|Panchkula|Jaipur|Indore|Chandigarh|Sikkim|Goa|Gujarat|Maharashtra|Himachal|Uttarakhand|M\.?\s*R\.?\s*P|Batch|Exp|Mfg)\b/i;

const MFG_COMPANY_SUFFIX_REGEX =
  /\b(?:Ltd\.?|Limited|Pvt\.?|Private|Pharma(?:ceuticals)?|Laborator(?:y|ies)|Labs?|Healthcare|Health\s+Care|Remedies|Lifesciences|Life\s+Sciences|Formulations|Biotech|Medtech|Chemicals|Surgicals|India)\b/i;

function cleanManufacturerText(rawSegment) {
  if (!rawSegment) return null;
  let seg = rawSegment
    .replace(/^[:.\-\s]+/, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!seg || PRICE_LINE_REGEX.test(seg.slice(0, 12))) return null;

  // Truncate at first address keyword, street number, pin code, phone number, or parenthesis with address
  const stopMatches = [];
  const kwMatch = seg.match(MANUFACTURER_STOP_REGEX);
  if (kwMatch && kwMatch.index > 0) stopMatches.push(kwMatch.index);

  // Stop at comma followed by digits / street address (preserve ", Pvt. Ltd." etc.)
  const commaDigit = seg.match(/,\s*(?:\d|No\.|Survey|Vill|Near|Opp)/i);
  if (commaDigit && commaDigit.index > 0) stopMatches.push(commaDigit.index);

  // Stop at inline street numbers (digits >= 1 followed by word/hyphen after at least 4 letters)
  const digitAddr = seg.match(/(?:^|\s)\d{1,5}(?:\/\d+)?[A-Za-z]?(?:,|\s|$)/);
  if (digitAddr && digitAddr.index >= 4) stopMatches.push(digitAddr.index);

  if (stopMatches.length > 0) {
    seg = seg.slice(0, Math.min(...stopMatches)).trim();
  }

  seg = seg.replace(/[,.;:-]+$/, '').trim();
  if (seg.length < 3 || /^\d+$/.test(seg) || PRICE_LINE_REGEX.test(seg)) return null;
  if (/\b[6-9]\d{9}\b/.test(seg)) return null;

  // Reject single short stop-words
  const words = seg.split(/\s+/);
  if (words.length === 1 && words[0].length < 4 && !MFG_COMPANY_SUFFIX_REGEX.test(seg)) {
    return null;
  }

  return seg;
}

function splitNameAndStrength(rawLine) {
  const cleaned = rawLine
    .replace(/[®™©]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return { name: '', strength: null };

  // Find explicit strength with unit (e.g. "500 mg", "650mg", "100 ml", "0.5%")
  const match = cleaned.match(
    /\b(\d+(?:\.\d+)?)\s*(mg|mcg|ug|gm|g|ml|iu|%)(?:\s*\/\s*(\d+(?:\.\d+)?\s*(?:ml|5\s*ml|g)))?(?=\s|$|[,.;)/])/i
  );

  let strength = null;
  let withoutStrength = cleaned;
  if (match) {
    strength = normalizeStrengthFormat(match[1], match[2], match[3] || null);
    withoutStrength = `${cleaned.slice(0, match.index)} ${cleaned.slice(match.index + match[0].length)}`;
  }

  // Strip trailing dosage form & pharmacopoeia markers from medicine name
  const strippedName = withoutStrength
    .replace(
      /\b(?:Film\s+Coated|Uncoated|Enteric\s+Coated|Sustained\s+Release|Extended\s+Release|Dispersible|Chewable|Oral|Topical|Ophthalmic|Nasal|Sterile)?\s*(?:Tablets?|Tabs?|Capsules?|Caps?|Syrup|Suspension|Solution|Elixir|Ointment|Cream|Gel|Lotion|Eye\s+Drops|Ear\s+Drops|Nasal\s+Drops|Drops|Inhaler|Rotahaler|Powder|Sachet|Injection|Inj\.?)\s*(?:I\.?P\.?|B\.?P\.?|U\.?S\.?P\.?)?\b.*$/i,
      ''
    )
    .replace(/\b(?:I\.?P\.?|B\.?P\.?|U\.?S\.?P\.?)\b/g, '')
    .replace(/[,.;:\-/]+$/, '')
    .replace(/\s+/g, ' ')
    .trim();

  return {
    name: strippedName,
    strength,
  };
}

/**
 * Pure offline OCR parser for Indian medicine strips, boxes, bottles, tubes & multi-line scans.
 * Never throws; always returns structured `{ candidates, best }` objects for every field.
 */
export function parseMedicineText(input, options = {}) {
  const referenceYear = options.referenceYear || new Date().getFullYear();
  const labelLanguage = options.labelLanguage || 'eng';

  const emptyResult = () => ({
    name: { candidates: [], best: null },
    strength: { candidates: [], best: null },
    genericName: { candidates: [], best: null },
    manufacturer: { candidates: [], best: null },
    medicineType: { candidates: [], best: null },
    unitsPerPack: { candidates: [], best: null },
    suggestedUnit: { candidates: [], best: null },
    storageCondition: { candidates: [], best: null },
    prescriptionOnly: { candidates: [], best: null, restrictedWarning: null },
    expiry: { candidates: [], best: null },
    manufacturing: { candidates: [], best: null },
    batch: { candidates: [], best: null },
    warnings: [],
  });

  try {
    const { rawText, lines } = normalizeInput(input);
    const hasDevanagariInput =
      DEVANAGARI_SCRIPT_REGEX.test(rawText) || (labelLanguage && labelLanguage !== 'eng');
    const maxConfCap = hasDevanagariInput ? 0.74 : 0.99;
    const cleanedLines = lines.map((l) => {
      const collapsed = (l.text || '').replace(/\s+/g, ' ').trim();
      const devNorm = normalizeDevanagariLabelLine(collapsed);
      return {
        text: collapsed,
        normText: normalizeKnownLabelKeywords(devNorm),
        confidence: l.confidence ?? 0.78,
        height: l.height ?? null,
      };
    });

    const nonZeroHeights = cleanedLines
      .map((l) => l.height)
      .filter((h) => typeof h === 'number' && h > 0)
      .sort((a, b) => a - b);
    const medianHeight =
      nonZeroHeights.length > 0
        ? nonZeroHeights[Math.floor(nonZeroHeights.length / 2)]
        : null;

    const expiryCandidates = createFieldAccumulator();
    const mfgCandidates = createFieldAccumulator();
    const batchCandidates = createFieldAccumulator();
    const unlabeledDates = [];

    const nameCandidates = createFieldAccumulator();
    const strengthCandidates = createFieldAccumulator();
    const genericCandidates = createFieldAccumulator();
    const manufacturerCandidates = createFieldAccumulator();
    const typeCandidates = createFieldAccumulator();
    const unitsPerPackCandidates = createFieldAccumulator();
    const storageCandidates = createFieldAccumulator();
    const rxCandidates = createFieldAccumulator();
    let restrictedWarning = null;

    const expRegex = new RegExp(
      `\\b(${EXPIRY_LABEL_SOURCE}|E(?=\\s*[:.\\-]?\\s*(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec|[0-9OoIlSsB]{1,2}[./\\-])))\\b\\s*[:.\\-]?\\s*([^\\n]+)?`,
      'gi'
    );
    const mfgRegex = new RegExp(
      `\\b(${MFG_LABEL_SOURCE})\\b\\s*[:.\\-]?\\s*([^\\n]+)?`,
      'gi'
    );

    const mfrCompanyRegex =
      /\b(?:Manufactured\s+in\s+India\s+by|Mfd\.?\s+in\s+India\s+by|Manufactured\s+by|Manufactured\s+for|Mfd\.?\s*by|Mfg\.?\s*&\s*Mktd\.?\s*by|Mfg\.?\s*by|Marketed\s+by|Mktd\.?\s*by)\b\s*[:.-]?\s*(.*)$/i;

    for (let i = 0; i < cleanedLines.length; i++) {
      const { text: line, normText, confidence: lineConf, height } = cleanedLines[i];
      if (!line) continue;

      // 1. EXP / MFG Date extraction
      const labelEvents = [];
      expRegex.lastIndex = 0;
      let m;
      while ((m = expRegex.exec(normText)) !== null) {
        labelEvents.push({ role: 'expiry', index: m.index, endOfLabel: m.index + m[1].length });
      }
      mfgRegex.lastIndex = 0;
      while ((m = mfgRegex.exec(normText)) !== null) {
        // Skip "Mfg. Lic. No."
        const following = normText.slice(m.index + m[1].length);
        if (/^\s*\.?\s*(?:Lic|L\.?\s*No|by)/i.test(following)) continue;
        labelEvents.push({ role: 'manufacturing', index: m.index, endOfLabel: m.index + m[1].length });
      }
      labelEvents.sort((a, b) => a.index - b.index);

      for (let eIdx = 0; eIdx < labelEvents.length; eIdx++) {
        const ev = labelEvents[eIdx];
        const nextLabelStart = eIdx + 1 < labelEvents.length ? labelEvents[eIdx + 1].index : normText.length;
        let segment = normText.slice(ev.endOfLabel, nextLabelStart).replace(/^[:.\-\s]+/, '').trim();
        if (!segment && i + 1 < cleanedLines.length) {
          segment = cleanedLines[i + 1].normText;
        }
        if (segment) {
          let parsed = null;
          const fragMatches = segment.match(DATE_FRAGMENT_REGEX) || [];
          for (const frag of fragMatches) {
            const p = parseDateExpression(frag, { hasLabel: true, allowCompact: false });
            if (p && isPlausibleDateForRole(p.year, p.month, ev.role, referenceYear)) {
              parsed = p;
              break;
            }
          }
          if (!parsed) {
            const compactMatch = segment.match(/^([0-9OoIlSsB]{4}|[0-9OoIlSsB]{6})\b/);
            if (compactMatch) {
              const p = parseDateExpression(compactMatch[1], { hasLabel: true, allowCompact: true });
              if (p && isPlausibleDateForRole(p.year, p.month, ev.role, referenceYear)) {
                parsed = p;
              }
            }
          }
          if (parsed) {
            const candidate = {
              value: parsed.value,
              display: formatMonthYearDisplay(parsed.value),
              raw: parsed.raw,
              confidence: scoreDateCandidate({
                hasLabel: true,
                fullYear: parsed.fullYear,
                wordConfidence: lineConf,
                plausible: true,
              }),
              source: 'label',
            };
            if (ev.role === 'expiry') expiryCandidates.push(candidate);
            else mfgCandidates.push(candidate);
          }
        }
      }

      if (!PRICE_LINE_REGEX.test(normText) && labelEvents.length === 0) {
        const fragments = normText.match(DATE_FRAGMENT_REGEX) || [];
        for (const frag of fragments) {
          const parsed = parseDateExpression(frag, { hasLabel: false, allowCompact: false });
          if (parsed && isPlausibleDateForRole(parsed.year, parsed.month, 'any', referenceYear)) {
            unlabeledDates.push({ ...parsed, lineConf });
          }
        }
      }

      // 2. BATCH Number extraction (with OCR noise resilience: B.N0., Lot. No., skipped separators & 2-token split recovery)
      if (!/\b(?:Mfg\.?\s*Lic|Lic\.?\s*No|M\.?L\.?\s*No|Reg\.?\s*No|DL\.?\s*No)\b/i.test(normText)) {
        const batchLabelRegex = new RegExp(`\\b(${BATCH_LABEL_SOURCE})`, 'gi');
        let bm;
        while ((bm = batchLabelRegex.exec(normText)) !== null) {
          let after = normText
            .slice(bm.index + bm[1].length)
            .replace(/^[:.,\-\s#|*]+/, '')
            .replace(/^(?:N[O0]\.?|CODE|ID|NUMBER)\b[:.,\-\s#|*]*/i, '')
            .trim();

          const nextFieldMatch = after.match(
            new RegExp(`\\b(?:${MFG_LABEL_SOURCE}|${EXPIRY_LABEL_SOURCE}|M\\.?\\s*R\\.?\\s*P|MRP|RS\\.?|INR|₹)`, 'i')
          );
          if (nextFieldMatch) {
            after = after.slice(0, nextFieldMatch.index).trim();
          }

          if (!after && i + 1 < cleanedLines.length) {
            const nextLine = cleanedLines[i + 1].normText;
            if (!PRICE_LINE_REGEX.test(nextLine)) {
              after = nextLine;
            }
          }

          if (after) {
            const tokens = after.split(/\s+/).filter(Boolean);
            let chosenRaw = '';
            let cleaned = null;

            // Try combining split prefix + numeric tail (e.g. "B.No. XY 1234") first if token[0] is short alpha & token[1] digits
            if (
              tokens.length >= 2 &&
              /^[A-Za-z]{1,3}$/.test(tokens[0]) &&
              !/^(?:NO|N0|ID|IN|AT)$/i.test(tokens[0]) &&
              /^\d{3,8}[A-Za-z]?$/.test(tokens[1])
            ) {
              const joined = cleanBatchCandidateToken(`${tokens[0]}${tokens[1]}`);
              if (joined && !isTokenADateOrPrice(joined, line, { strictNumericDatesOnly: true })) {
                chosenRaw = `${tokens[0]} ${tokens[1]}`;
                cleaned = joined;
              }
            }

            if (!cleaned) {
              for (let tIdx = 0; tIdx < Math.min(3, tokens.length); tIdx++) {
                const candidateTok = tokens[tIdx];
                if (/^(?:-|—|\||\/|:|#|\.|,|NO\.?|N0\.?|CODE|ID)$/i.test(candidateTok)) {
                  continue;
                }
                const c = cleanBatchCandidateToken(candidateTok);
                if (c && !isTokenADateOrPrice(c, line, { strictNumericDatesOnly: true })) {
                  chosenRaw = candidateTok;
                  cleaned = c;
                  break;
                }
              }
            }

            if (cleaned) {
              const conf = Math.min(
                0.98,
                Number((0.58 + Math.min(1, lineConf) * 0.25 + (/\d/.test(cleaned) ? 0.13 : 0.05)).toFixed(2))
              );
              batchCandidates.push({
                value: cleaned,
                raw: chosenRaw,
                confidence: conf,
                source: 'label',
              });

              const alts = generateBatchAlternatives(cleaned);
              for (const alt of alts) {
                if (!isTokenADateOrPrice(alt, line, { strictNumericDatesOnly: true })) {
                  batchCandidates.push({
                    value: alt,
                    raw: `${chosenRaw} (alt)`,
                    confidence: Number(Math.max(0.45, conf - 0.15).toFixed(2)),
                    source: 'alt',
                  });
                }
              }
            }
          }
        }
      }

      // 3. Strength extraction (exclude MRP / dates / temperature lines)
      if (!PRICE_LINE_REGEX.test(normText) && !/\b(?:Store|below|refrigerat|°C)\b/i.test(normText)) {
        STRENGTH_REGEX.lastIndex = 0;
        let sm;
        while ((sm = STRENGTH_REGEX.exec(normText)) !== null) {
          // Skip pack weights / volumes that belong strictly to pack size (e.g. "100 ml", "60 ml") when preceded by bottle/pack
          const unitLower = sm[2].toLowerCase();
          const numVal = Number(sm[1]);
          const valStr = normalizeStrengthFormat(sm[1], sm[2], sm[3] || null);
          const beforeStr = normText.slice(0, sm.index).trim();
          const isPackVolLine =
            unitLower === 'ml' &&
            !sm[3] &&
            numVal >= 15 &&
            !/\bcontains\b|\bper\b|\bstrength\b/i.test(normText) &&
            /^\s*(?:Net\s+Vol\.?:?|Syrup|Oral\s+Solution|Elixir|Suspension)?\s*$/i.test(beforeStr);
          if (isPackVolLine) continue;
          if (/^\s*each\b/i.test(beforeStr) && sm[1] === '5' && unitLower === 'ml') continue;

          const hasMedKeyword = /\b(?:mg|mcg|iu)\b/i.test(sm[2]);
          const conf = Math.min(
            0.94,
            Number(((hasMedKeyword ? 0.72 : 0.6) + lineConf * 0.2).toFixed(2))
          );
          strengthCandidates.push({
            value: valStr,
            raw: sm[0],
            confidence: conf,
            source: 'strength',
          });
        }
      }

      // 4. Generic composition extraction ("Each tablet contains:", "Composition:", "Contains:")
      const compMatch = normText.match(
        /(?:Each\s+(?:[\w\s\-/()]{0,40}?)\s*(?:tablet|capsule|caplet|5\s*ml|ml|gm|g|drop|puff|sachet)\s+contains|Composition|Contains|Active\s+Ingredients?)\s*[:.-]?\s*(.*)$/i
      );
      if (compMatch) {
        let compBlock = compMatch[1] || '';
        for (let nextIdx = i + 1; nextIdx < Math.min(cleanedLines.length, i + 4); nextIdx++) {
          const nxt = cleanedLines[nextIdx].normText;
          if (
            !nxt ||
            PACKAGING_ONLY_LINE_REGEX.test(nxt) ||
            /\b(?:Excipients|Colour|Color|Dosage|Store|Protect\s+from|Mfd|Manufactured|Marketed|Warning|Schedule|Rx\b|To\s+be\s+sold|B\.?\s*N[o0]|Exp|M\.?\s*R\.?\s*P|\d+\s*['’]s)\b/i.test(nxt)
          ) {
            break;
          }
          // Continue only when previous text ended with continuation punctuation or next line explicitly specifies strength
          const continuesList = /[:+,]$|\bcontains$/i.test(compBlock.trim());
          const hasNextStrength = new RegExp(STRENGTH_REGEX.source, 'i').test(nxt);
          if (!continuesList && !hasNextStrength) {
            break;
          }
          compBlock = `${compBlock} , ${nxt}`;
        }

        const rawSegments = compBlock
          .split(/\s*(?:\+|,|&|\band\b)\s*/i)
          .map((s) => s.trim())
          .filter(Boolean);

        const extractedGenerics = [];
        let anyCorrected = false;
        for (const seg of rawSegments) {
          const parsedIng = cleanSingleGenericIngredient(seg);
          if (parsedIng && !extractedGenerics.some((g) => g.toLowerCase() === parsedIng.name.toLowerCase())) {
            extractedGenerics.push(parsedIng.name);
            if (parsedIng.correctedFromList) anyCorrected = true;
          }
          if (extractedGenerics.length >= 3) break;
        }

        if (extractedGenerics.length > 0) {
          const joined = extractedGenerics.join(' + ');
          genericCandidates.push({
            value: joined,
            raw: compBlock.slice(0, 140),
            confidence: Math.min(0.95, Number((0.72 + lineConf * 0.22).toFixed(2))),
            source: 'composition',
            ...(anyCorrected ? { correctedFromList: true } : {}),
          });
        }
      }

      // 5. Manufacturer extraction (Manufactured by > Marketed by)
      const mfrMatch = normText.match(mfrCompanyRegex);
      if (mfrMatch) {
        const labelPart = normText.slice(0, mfrMatch.index + mfrMatch[0].length - (mfrMatch[1]?.length || 0));
        const isManufactured = /Manufactured|Mfd|Mfg/i.test(labelPart) && !/Marketed\s+by/i.test(labelPart);
        let segment = (mfrMatch[1] || '').trim();
        if (!segment && i + 1 < cleanedLines.length) {
          segment = cleanedLines[i + 1].text;
        } else if (
          segment &&
          !MFG_COMPANY_SUFFIX_REGEX.test(segment) &&
          i + 1 < cleanedLines.length &&
          MFG_COMPANY_SUFFIX_REGEX.test(cleanedLines[i + 1].text) &&
          !ADDRESS_OR_PHONE_REGEX.test(cleanedLines[i + 1].text.split(/\s+/)[0])
        ) {
          segment = `${segment} ${cleanedLines[i + 1].text}`;
        }
        const mfrClean = cleanManufacturerText(segment);
        if (mfrClean) {
          const base = isManufactured ? 0.72 : 0.58;
          const suffixBonus = MFG_COMPANY_SUFFIX_REGEX.test(mfrClean) ? 0.08 : 0;
          manufacturerCandidates.push({
            value: mfrClean,
            raw: segment.slice(0, 120),
            confidence: Math.min(0.95, Number((base + suffixBonus + lineConf * 0.14).toFixed(2))),
            source: isManufactured ? 'manufactured_by' : 'marketed_by',
          });
        }
      }

      // 6. Medicine dosage form classification (exact MEDICINE_TYPE enum)
      const isCompositionOnlyLine = /^\s*Each\b.*\bcontains\b/i.test(normText);
      const formBoost = isCompositionOnlyLine ? 0 : 0.1;
      const typeRules = [
        { type: 'drops', re: /\b(?:Eye\s+Drops|Ear\s+Drops|Nasal\s+Drops|Ophthalmic\s+Drops|Drops)\b/i },
        { type: 'ointment', re: /\b(?:Ointment|Cream|Topical\s+Gel|Gel|Lotion|Liniment)\b/i },
        { type: 'syrup', re: /\b(?:Syrup|Oral\s+Suspension|Suspension|Oral\s+Solution|Elixir)\b/i },
        { type: 'inhaler', re: /\b(?:Inhaler|Rotahaler|Respicap|Rota\s*cap|MDI)\b/i },
        { type: 'injection', re: /\b(?:Injection|Injectable|Inj\.?|Vial|Ampoule|Infusion)\b/i },
        { type: 'powder', re: /\b(?:Powder|Sachet|Granules)\b/i },
        { type: 'capsule', re: /\b(?:Capsules?|Caps\.?|Softgel)\b/i },
        { type: 'tablet', re: /\b(?:Tablets?|Tabs\.?|Caplets?)\b/i },
        { type: 'other', re: /\b(?:Lozenges?|Suppositor(?:y|ies)|Transdermal\s+Patch|Mouthwash|Nasal\s+Spray)\b/i },
      ];
      for (const rule of typeRules) {
        const tm = normText.match(rule.re);
        if (tm) {
          // Guard "gel" inside "Silica gel" desiccant or "softgel"
          if (rule.type === 'ointment' && /\bsilica\s+gel\b|\bsoftgel\b/i.test(normText)) continue;
          typeCandidates.push({
            value: rule.type,
            raw: tm[0],
            confidence: Math.min(0.95, Number((0.64 + formBoost + lineConf * 0.18).toFixed(2))),
            source: 'keyword',
          });
        }
      }

      // 7. Units per pack extraction ("10 Tablets", "Strip of 15", "15's", "30 capsules", "100 ml", "60 ml")
      if (!PRICE_LINE_REGEX.test(normText) || /\b\d+\s*(?:Tablets?|Capsules?|ml)\b/i.test(normText)) {
        const isEachLine = /^\s*Each\b/i.test(normText);
        if (!isEachLine) {
          // Count patterns: "Strip of 15", "1 x 15 Tablets", "10 Tablets", "30 capsules", "15's"
          const stripOfMatch = normText.match(/\bStrip\s+of\s+(\d{1,3})\b/i);
          if (stripOfMatch) {
            const cnt = parseInt(stripOfMatch[1], 10);
            if (cnt >= 2 && cnt <= 500) {
              unitsPerPackCandidates.push({
                value: cnt,
                unit: 'tablets',
                raw: stripOfMatch[0],
                confidence: Math.min(0.92, Number((0.72 + lineConf * 0.18).toFixed(2))),
                source: 'pack_count',
              });
            }
          }

          const countFormMatch = normText.match(
            /\b(?:1\s*[x×*]\s*)?(\d{1,3})\s*(Tablets?|Tabs?|Capsules?|Caps?)\b/i
          );
          if (countFormMatch) {
            const cnt = parseInt(countFormMatch[1], 10);
            const formWord = countFormMatch[2].toLowerCase();
            if (cnt >= 2 && cnt <= 500) {
              unitsPerPackCandidates.push({
                value: cnt,
                unit: formWord.startsWith('cap') ? 'capsules' : 'tablets',
                raw: countFormMatch[0],
                confidence: Math.min(0.94, Number((0.74 + lineConf * 0.18).toFixed(2))),
                source: 'pack_count',
              });
            }
          }

          const apostropheMatch = normText.match(/\b(\d{1,3})\s*['’]s\b/i);
          if (apostropheMatch) {
            const cnt = parseInt(apostropheMatch[1], 10);
            if (cnt >= 2 && cnt <= 500) {
              unitsPerPackCandidates.push({
                value: cnt,
                unit: 'tablets',
                raw: apostropheMatch[0],
                confidence: Math.min(0.88, Number((0.68 + lineConf * 0.18).toFixed(2))),
                source: 'pack_count',
              });
            }
          }

          // Volume bottles: "100 ml", "60 ml" -> unit "bottle"
          const mlMatch = normText.match(/\b(\d{2,4})\s*ml\b/i);
          if (mlMatch && !/\bmg\s*\/\s*\d+\s*ml\b/i.test(normText)) {
            const vol = parseInt(mlMatch[1], 10);
            if (vol >= 5 && vol <= 2000) {
              unitsPerPackCandidates.push({
                value: vol,
                unit: 'bottle',
                raw: mlMatch[0],
                confidence: Math.min(0.9, Number((0.7 + lineConf * 0.18).toFixed(2))),
                source: 'volume_bottle',
              });
            }
          }
        }
      }

      // 8. Storage Condition ("refrigerated" / "room_temperature" only — never exposed_heat_or_moisture)
      if (
        /\b(?:Store\s+in\s+(?:a\s+)?refrigerator|Refrigerate|Cold\s*Chain)\b/i.test(normText) ||
        /\b2\s*(?:°\s*C|C|°)?\s*(?:to|-|–)\s*8\s*(?:°\s*C|C|°)?\b/i.test(line)
      ) {
        storageCandidates.push({
          value: 'refrigerated',
          raw: line,
          confidence: Math.min(0.95, Number((0.78 + lineConf * 0.16).toFixed(2))),
          source: 'storage_label',
        });
      } else if (
        /\b(?:Store\s+below\s+(?:25|30)\s*(?:°\s*C|C|°)?|Cool(?:,|\s+and)?\s+dry\s+place|Protect\s+from\s+(?:light|moisture|sunlight)|Room\s+temperature)\b/i.test(
          normText
        )
      ) {
        storageCandidates.push({
          value: 'room_temperature',
          raw: line,
          confidence: Math.min(0.92, Number((0.72 + lineConf * 0.18).toFixed(2))),
          source: 'storage_label',
        });
      }

      // 9. Prescription / Schedule Warnings
      if (
        /\b(?:Rx|Schedule\s+H1?|Schedule\s+G|Schedule\s+X|NRx|Registered\s+Medical\s+Practitioner|prescription\s+of\s+a\s+Registered\s+Medical\s+Practitioner)\b/i.test(
          normText
        )
      ) {
        rxCandidates.push({
          value: true,
          raw: line,
          confidence: Math.min(0.95, Number((0.76 + lineConf * 0.18).toFixed(2))),
          source: 'rx_label',
        });
      }
      if (/\b(?:Schedule\s+X|NRx|Narcotic|Psychotropic)\b/i.test(normText)) {
        restrictedWarning = 'This looks like a restricted medicine and will not be accepted';
      }

      // 10. Medicine Brand Name extraction
      if (
        !NAME_EXCLUDE_LINE_REGEX.test(normText) &&
        !ADDRESS_OR_PHONE_REGEX.test(line) &&
        !PRICE_LINE_REGEX.test(normText) &&
        !PACKAGING_ONLY_LINE_REGEX.test(line) &&
        !/^\s*\d+[\d\s.\-/]*$/.test(line) &&
        line.length >= 2 &&
        line.length <= 75
      ) {
        const nextNorm = i + 1 < cleanedLines.length ? cleanedLines[i + 1].normText : '';
        const isAboveDosage = Boolean(
          nextNorm &&
            DOSAGE_LINE_REGEX.test(nextNorm) &&
            !PACKAGING_ONLY_LINE_REGEX.test(nextNorm) &&
            !/^Each\b/i.test(nextNorm)
        );
        const hasStrengthInline = new RegExp(STRENGTH_REGEX.source, 'i').test(line);
        const hasDosageSuffix = DOSAGE_LINE_REGEX.test(line);
        const isGenericComboLine = /\+/.test(line);
        const isProminent =
          medianHeight !== null && typeof height === 'number' && height >= medianHeight * 1.15;

        const { name: splitName } = splitNameAndStrength(line);
        if (
          splitName &&
          splitName.length >= 2 &&
          /[A-Za-z]{2,}/.test(splitName) &&
          !DOSAGE_LINE_REGEX.test(splitName) &&
          !MFG_COMPANY_SUFFIX_REGEX.test(splitName) &&
          !/^(?:IP|BP|USP|RX|LOT|MRP)$/i.test(splitName) &&
          !isGenericComboLine
        ) {
          let score = 0.44 + Math.min(1, lineConf) * 0.18;
          if (isProminent) score += 0.18;
          if (isAboveDosage) score += 0.14;
          if (hasStrengthInline && !hasDosageSuffix) score += 0.08;
          if (i === 0) score += 0.22;
          else if (i <= 2 && !hasDosageSuffix) score += 0.04;
          // Subtitle lines like "Paracetamol Tablets IP 650 mg" under a header rank lower than the header brand
          if (i > 0 && hasDosageSuffix) score -= 0.1;

          const sourceTag = isProminent
            ? 'prominent_line'
            : isAboveDosage
              ? 'above_dosage'
              : hasStrengthInline
                ? 'with_strength'
                : 'header_line';

          nameCandidates.push({
            value: splitName,
            raw: line,
            confidence: Math.min(0.97, Math.max(0.25, Number(score.toFixed(2)))),
            source: sourceTag,
          });
        }
      }
    }

    // Fallback generic extraction from pharmacopoeia dosage subheaders like "Paracetamol Tablets IP 650 mg"
    if (genericCandidates.length === 0) {
      for (const { text: line, normText, confidence: lineConf } of cleanedLines) {
        if (!line || !DOSAGE_LINE_REGEX.test(normText)) continue;
        const { name: basePart } = splitNameAndStrength(normText);
        if (!basePart) continue;
        const segments = basePart.split(/\s*(?:\+|,|&)\s*/).slice(0, 3);
        const matchedNames = [];
        for (const seg of segments) {
          const exact = GENERIC_NAMES_INDEX.find((e) => e.lower === seg.trim().toLowerCase());
          if (exact && !matchedNames.includes(exact.canonical)) {
            matchedNames.push(exact.canonical);
          }
        }
        if (matchedNames.length > 0) {
          genericCandidates.push({
            value: matchedNames.join(' + '),
            raw: line,
            confidence: Math.min(0.9, Number((0.68 + lineConf * 0.18).toFixed(2))),
            source: 'subheader_match',
          });
          break;
        }
      }
    }

    // 11. Unlabeled dates fallback (earliest -> MFG, latest -> EXP)
    if (unlabeledDates.length >= 2 && expiryCandidates.length === 0) {
      const sorted = [...unlabeledDates].sort((a, b) => a.value.localeCompare(b.value));
      const earliest = sorted[0];
      const latest = sorted[sorted.length - 1];

      if (isPlausibleDateForRole(latest.year, latest.month, 'expiry', referenceYear)) {
        expiryCandidates.push({
          value: latest.value,
          display: formatMonthYearDisplay(latest.value),
          raw: latest.raw,
          confidence: scoreDateCandidate({
            hasLabel: false,
            fullYear: latest.fullYear,
            wordConfidence: latest.lineConf,
          }),
          source: 'guess',
        });
      }
      if (
        mfgCandidates.length === 0 &&
        earliest.value !== latest.value &&
        isPlausibleDateForRole(earliest.year, earliest.month, 'manufacturing', referenceYear)
      ) {
        mfgCandidates.push({
          value: earliest.value,
          display: formatMonthYearDisplay(earliest.value),
          raw: earliest.raw,
          confidence: scoreDateCandidate({
            hasLabel: false,
            fullYear: earliest.fullYear,
            wordConfidence: earliest.lineConf,
          }),
          source: 'guess',
        });
      }
    } else if (unlabeledDates.length === 1 && expiryCandidates.length === 0) {
      const single = unlabeledDates[0];
      if (isPlausibleDateForRole(single.year, single.month, 'expiry', referenceYear)) {
        expiryCandidates.push({
          value: single.value,
          display: formatMonthYearDisplay(single.value),
          raw: single.raw,
          confidence: Math.min(
            0.49,
            scoreDateCandidate({
              hasLabel: false,
              fullYear: single.fullYear,
              wordConfidence: single.lineConf,
            })
          ),
          source: 'guess',
        });
      }
    }

    // Do not invent a brand name on completely non-medicine text lacking any packaging signal
    const hasAnyMedicineSignal =
      expiryCandidates.length > 0 ||
      mfgCandidates.length > 0 ||
      batchCandidates.length > 0 ||
      strengthCandidates.length > 0 ||
      genericCandidates.length > 0 ||
      manufacturerCandidates.length > 0 ||
      typeCandidates.length > 0 ||
      unitsPerPackCandidates.length > 0 ||
      storageCandidates.length > 0 ||
      rxCandidates.length > 0 ||
      unlabeledDates.length > 0;

    const nameField = hasAnyMedicineSignal
      ? buildFieldOutput(nameCandidates, { maxConfidence: maxConfCap })
      : { candidates: [], best: null };
    const strengthField = buildFieldOutput(strengthCandidates, { maxConfidence: maxConfCap });
    const genericField = buildFieldOutput(genericCandidates, { maxConfidence: maxConfCap });
    const manufacturerField = buildFieldOutput(manufacturerCandidates, { maxConfidence: maxConfCap });
    const medicineTypeField = buildFieldOutput(typeCandidates, { maxConfidence: maxConfCap });
    const unitsPerPackField = buildFieldOutput(unitsPerPackCandidates, {
      valueNormalizer: (v) => String(v),
      maxConfidence: maxConfCap,
    });
    const storageField = buildFieldOutput(storageCandidates, { maxConfidence: maxConfCap });
    const rxField = {
      ...buildFieldOutput(rxCandidates, {
        valueNormalizer: (v) => String(v),
        maxConfidence: maxConfCap,
      }),
      restrictedWarning,
    };
    const expiryField = buildFieldOutput(expiryCandidates, { maxConfidence: maxConfCap });
    const mfgField = buildFieldOutput(mfgCandidates, { maxConfidence: maxConfCap });
    const batchField = buildFieldOutput(batchCandidates, { maxConfidence: maxConfCap });

    // Derive suggestedUnit (medium confidence suggestion only) from medicineType + unitsPerPack
    const suggestedUnitCandidates = [];
    const bestType = medicineTypeField.best?.value || null;
    const bestPackUnit = unitsPerPackField.best?.unit || null;
    if (bestType === 'tablet' || bestType === 'capsule' || bestPackUnit === 'tablets' || bestPackUnit === 'capsules') {
      suggestedUnitCandidates.push({
        value: 'strip',
        raw: medicineTypeField.best?.raw || unitsPerPackField.best?.raw || 'strip',
        confidence: 0.68,
        source: 'derived',
      });
    } else if (bestType === 'syrup' || bestType === 'drops' || bestPackUnit === 'bottle') {
      suggestedUnitCandidates.push({
        value: 'bottle',
        raw: medicineTypeField.best?.raw || unitsPerPackField.best?.raw || 'bottle',
        confidence: 0.68,
        source: 'derived',
      });
    } else if (bestType === 'ointment') {
      suggestedUnitCandidates.push({
        value: 'tube',
        raw: medicineTypeField.best?.raw || 'tube',
        confidence: 0.68,
        source: 'derived',
      });
    } else if (bestType === 'injection') {
      suggestedUnitCandidates.push({
        value: 'vial',
        raw: medicineTypeField.best?.raw || 'vial',
        confidence: 0.68,
        source: 'derived',
      });
    }
    const suggestedUnitField = buildFieldOutput(suggestedUnitCandidates, {
      maxConfidence: maxConfCap,
    });

    const warnings = [];
    if (hasDevanagariInput) {
      warnings.push(
        'Hindi/Marathi OCR reading (low/medium confidence — please verify every field against the label).'
      );
    }
    if (!rawText.trim() || (expiryField.candidates.length === 0 && batchField.candidates.length === 0 && nameField.candidates.length === 0)) {
      warnings.push('No date or batch found');
    } else {
      if (expiryField.candidates.length === 0) warnings.push('Expiry date not detected');
      if (batchField.candidates.length === 0) warnings.push('Batch number not detected');
      if (expiryField.best?.source === 'guess') {
        warnings.push('Expiry date had no label — guessed from detected dates, please verify carefully.');
      }
    }
    if (restrictedWarning) {
      warnings.push(restrictedWarning);
    }

    return {
      name: nameField,
      strength: strengthField,
      genericName: genericField,
      manufacturer: manufacturerField,
      medicineType: medicineTypeField,
      unitsPerPack: unitsPerPackField,
      suggestedUnit: suggestedUnitField,
      storageCondition: storageField,
      prescriptionOnly: rxField,
      expiry: expiryField,
      manufacturing: mfgField,
      batch: batchField,
      warnings,
      ...(hasDevanagariInput
        ? { labelLanguage, verifyNotice: 'low_medium_verify' }
        : { labelLanguage }),
    };
  } catch {
    return emptyResult();
  }
}

const MERGEABLE_FIELDS = [
  'name',
  'strength',
  'genericName',
  'manufacturer',
  'medicineType',
  'unitsPerPack',
  'suggestedUnit',
  'storageCondition',
  'prescriptionOnly',
  'expiry',
  'manufacturing',
  'batch',
];

/**
 * Pure multi-pass / multi-photo merge.
 * Keeps all candidates, tracks photo provenance (`photoIndices`), boosts confidence when >=2 distinct photos agree,
 * and elects the highest-confidence candidate as `best`.
 */
export function mergeParsedMedicineResults(entries = []) {
  const buckets = Object.fromEntries(MERGEABLE_FIELDS.map((f) => [f, []]));
  const rawChunks = [];
  const allWarnings = new Set();
  let restrictedWarning = null;
  let verifyNotice = null;
  let mergedLabelLang = 'eng';

  (Array.isArray(entries) ? entries : []).forEach((entry, idx) => {
    const parsed = entry?.parsed || entry;
    if (!parsed || typeof parsed !== 'object') return;
    if (parsed.verifyNotice === 'low_medium_verify') verifyNotice = 'low_medium_verify';
    if (parsed.labelLanguage && parsed.labelLanguage !== 'eng') mergedLabelLang = parsed.labelLanguage;
    const photoIdx = entry?.photoIndex ?? idx;
    const photoLabel = entry?.photoLabel || `Photo ${photoIdx + 1}`;
    const photoThumb = entry?.thumbnailUrl || null;

    if (typeof entry?.rawText === 'string' && entry.rawText.trim()) {
      rawChunks.push(entry.rawText.trim());
    }
    if (parsed.prescriptionOnly?.restrictedWarning) {
      restrictedWarning = parsed.prescriptionOnly.restrictedWarning;
    }
    if (Array.isArray(parsed.warnings)) {
      for (const w of parsed.warnings) {
        if (
          w !== 'No date or batch found' &&
          w !== 'Expiry date not detected' &&
          w !== 'Batch number not detected'
        ) {
          allWarnings.add(w);
        }
      }
    }

    for (const field of MERGEABLE_FIELDS) {
      const cands = parsed[field]?.candidates;
      if (Array.isArray(cands)) {
        for (const c of cands) {
          buckets[field].push({
            ...c,
            photoIndex: c.photoIndex ?? photoIdx,
            photoLabel: c.photoLabel || photoLabel,
            thumbnailUrl: c.thumbnailUrl || photoThumb,
          });
        }
      }
    }
  });

  const mergedParsed = {};
  for (const field of MERGEABLE_FIELDS) {
    const map = new Map();
    for (const item of buckets[field]) {
      const normKey =
        typeof item.value === 'object' && item.value !== null
          ? JSON.stringify(item.value)
          : String(item.value).trim().toLowerCase();
      const existing = map.get(normKey);
      if (!existing) {
        map.set(normKey, {
          ...item,
          photoIndices: [item.photoIndex],
          photoLabels: [item.photoLabel],
        });
      } else {
        const photoIndices = Array.from(new Set([...existing.photoIndices, item.photoIndex]));
        const photoLabels = Array.from(new Set([...existing.photoLabels, item.photoLabel]));
        const bestCand = item.confidence > existing.confidence ? item : existing;
        const multiPhotoAgree = photoIndices.length >= 2;
        const boostedConf = multiPhotoAgree
          ? Math.min(0.99, Number((Math.max(existing.confidence, item.confidence) + 0.12).toFixed(2)))
          : Math.max(existing.confidence, item.confidence);

        map.set(normKey, {
          ...bestCand,
          confidence: boostedConf,
          photoIndices,
          photoLabels,
          agreedAcrossPhotos: multiPhotoAgree,
        });
      }
    }

    const maxAllowed = verifyNotice === 'low_medium_verify' ? 0.74 : 0.99;
    const sorted = Array.from(map.values())
      .map((c) => ({ ...c, confidence: Math.min(maxAllowed, c.confidence) }))
      .sort((a, b) => b.confidence - a.confidence)
      .map((c) => ({ ...c, band: getConfidenceBand(c.confidence) }));

    mergedParsed[field] = {
      candidates: sorted,
      best: sorted[0] || null,
      ...(field === 'prescriptionOnly' ? { restrictedWarning } : {}),
    };
  }

  const finalWarnings = Array.from(allWarnings);
  if (
    mergedParsed.expiry.candidates.length === 0 &&
    mergedParsed.batch.candidates.length === 0 &&
    mergedParsed.name.candidates.length === 0
  ) {
    finalWarnings.push('No date or batch found');
  } else {
    if (mergedParsed.expiry.candidates.length === 0) finalWarnings.push('Expiry date not detected');
    if (mergedParsed.batch.candidates.length === 0) finalWarnings.push('Batch number not detected');
  }
  mergedParsed.warnings = finalWarnings;
  mergedParsed.labelLanguage = mergedLabelLang;
  if (verifyNotice) mergedParsed.verifyNotice = verifyNotice;

  return {
    rawText: Array.from(new Set(rawChunks)).join('\n---\n'),
    parsed: mergedParsed,
  };
}

export default {
  parseMedicineText,
  mergeParsedMedicineResults,
  matchGenericFromList,
  levenshteinDistance,
  normalizeKnownLabelKeywords,
  normalizeDevanagariDigits,
  normalizeDevanagariLabelLine,
  getConfidenceBand,
  formatMonthYearDisplay,
  normalizeNumericDateFragment,
  isPlausibleDateForRole,
};

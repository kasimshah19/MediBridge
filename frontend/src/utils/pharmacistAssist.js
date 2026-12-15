import { normalizeName, similarity } from './medicineNames';

export const COMPARE_STATUS = {
  MATCH: 'match',
  MISMATCH: 'mismatch',
  NOT_FOUND: 'not_found',
  UNCLEAR: 'unclear',
};

const PACKAGING_UNIT_SYNONYMS = {
  strip: ['strip', 'strips', 'blister'],
  box: ['box', 'carton', 'pack'],
  bottle: ['bottle', 'bottles', 'syrup', 'suspension', 'solution', 'drop', 'drops'],
  tube: ['tube', 'ointment', 'cream', 'gel'],
  pack: ['pack', 'sachet', 'pouch', 'strip'],
  vial: ['vial', 'ampoule', 'injection', 'inj'],
};

const DOSAGE_TYPE_KEYWORDS = [
  { type: 'syrup', regex: /\b(syrup|suspension|elixir|oral\s+solution|oral\s+liquid)\b/i },
  { type: 'injection', regex: /\b(injection|injectable|inj\.?|intravenous|i\.?v\.?|intramuscular|i\.?m\.?|ampoule|infusion)\b/i },
  { type: 'drops', regex: /\b(eye\s+drops|ear\s+drops|nasal\s+drops|oral\s+drops|drops)\b/i },
  { type: 'ointment', regex: /\b(ointment|topical\s+cream|cream|gel|lotion)\b/i },
  { type: 'inhaler', regex: /\b(inhaler|rotahaler|metered\s+dose|respicap|nasal\s+spray)\b/i },
  { type: 'capsule', regex: /\b(capsules?|caps?)\b/i },
  { type: 'tablet', regex: /\b(tablets?|tabs?)\b/i },
  { type: 'powder', regex: /\b(powder|sachet|granules)\b/i },
];

const PACKAGING_WORD_REGEX =
  /\b(blister|strip|strips|bottle|bottles|box|carton|tube|vial|ampoule|sachet|pack|sealed|tamper[\s-]*evident)\b/gi;

const RESTRICTED_RULES = [
  {
    id: 'controlled',
    regex: /\b(schedule\s*x|narcotic|psychotropic|habit[\s-]*forming|ndps|controlled\s+substance)\b/i,
    isReflectedInForm: () => false, // Always flag controlled / Schedule X reminders for pharmacist review
  },
  {
    id: 'rx',
    regex: /\b(schedule\s*h1?|rx\s*only|prescription\s+only|registered\s+medical\s+practitioner)\b/i,
    isReflectedInForm: (item) => Boolean(item?.isPrescriptionOnly),
  },
  {
    id: 'cold_chain',
    regex: /\b(2\s*[°º]?\s*c\s*(?:to|[-–])\s*8\s*[°º]?\s*c|refrigerat\w*|cold\s*chain|store\s+between\s+2(?:\s*[°º]?\s*c)?(?:\s*(?:and|to|[-–])\s*8(?:\s*[°º]?\s*c)?)?|do\s+not\s+freeze|keep\s+in\s+fridge)\b/i,
    isReflectedInForm: (item) => item?.storageCondition === 'refrigerated',
  },
  {
    id: 'injection',
    regex: /\b(injection|injectable|intravenous|i\.?v\.?\s*use|intramuscular|i\.?m\.?\s*use|subcutaneous|ampoule|infusion)\b/i,
    isReflectedInForm: (item) => item?.medicineType === 'injection',
  },
];

function normalizeBatch(val = '') {
  return String(val || '')
    .toUpperCase()
    .replace(/[\s-]+/g, '')
    .trim();
}

function normalizeYearMonth(val = '') {
  if (!val) return '';
  const str = String(val).trim();
  const isoMatch = str.match(/^(\d{4})-(\d{2})/);
  if (isoMatch) return `${isoMatch[1]}-${isoMatch[2]}`;
  const d = new Date(str);
  if (!Number.isNaN(d.getTime())) {
    const year = d.getUTCFullYear();
    const month = String(d.getUTCMonth() + 1).padStart(2, '0');
    return `${year}-${month}`;
  }
  return '';
}

function normalizeManufacturer(val = '') {
  return String(val || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\b(pvt|private|ltd|limited|llp|inc|corp|pharmaceuticals?|pharma|laboratories|labs|india|healthcare|mfd|by|marketed)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function isZeroOhPair(a, b) {
  const ua = String(a || '').toUpperCase();
  const ub = String(b || '').toUpperCase();
  return (ua === 'O' && ub === '0') || (ua === '0' && ub === 'O');
}

function isOneEyePair(a, b) {
  const pair = `${a}|${b}`;
  return (
    pair === 'I|1' ||
    pair === '1|I' ||
    pair === 'l|1' ||
    pair === '1|l' ||
    pair === 'I|l' ||
    pair === 'l|I'
  );
}

export function detectConfusionPair(a, b) {
  if (isZeroOhPair(a, b)) return 'O/0';
  if (isOneEyePair(a, b)) return 'I/1';
  return null;
}

/**
 * Character-level alignment & diff between two short field strings.
 * Marks differing positions and detects visual OCR confusion pairs (`O/0`, `I/1`).
 */
export function computeCharDiff(formStr = '', photoStr = '') {
  const a = String(formStr || '').trim().slice(0, 120);
  const b = String(photoStr || '').trim().slice(0, 120);
  const m = a.length;
  const n = b.length;

  // LCS dynamic programming table
  const dp = Array.from({ length: m + 1 }, () => new Uint16Array(n + 1));
  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      if (a[i].toUpperCase() === b[j].toUpperCase()) {
        dp[i][j] = 1 + dp[i + 1][j + 1];
      } else {
        dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
  }

  const formTokens = [];
  const photoTokens = [];
  const confusionSet = new Set();
  let hasNonConfusionDiff = false;

  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (a[i].toUpperCase() === b[j].toUpperCase()) {
      formTokens.push({ char: a[i], status: 'same', isConfusion: false });
      photoTokens.push({ char: b[j], status: 'same', isConfusion: false });
      i++;
      j++;
    } else if (dp[i + 1][j] === dp[i][j + 1]) {
      // Paired single-character substitution
      const pairLabel = detectConfusionPair(a[i], b[j]);
      if (pairLabel) {
        confusionSet.add(pairLabel);
      } else {
        hasNonConfusionDiff = true;
      }
      formTokens.push({ char: a[i], status: 'changed', isConfusion: Boolean(pairLabel) });
      photoTokens.push({ char: b[j], status: 'changed', isConfusion: Boolean(pairLabel) });
      i++;
      j++;
    } else if (dp[i + 1][j] > dp[i][j + 1]) {
      hasNonConfusionDiff = true;
      formTokens.push({ char: a[i], status: 'changed', isConfusion: false });
      i++;
    } else {
      hasNonConfusionDiff = true;
      photoTokens.push({ char: b[j], status: 'changed', isConfusion: false });
      j++;
    }
  }
  while (i < m) {
    hasNonConfusionDiff = true;
    formTokens.push({ char: a[i], status: 'changed', isConfusion: false });
    i++;
  }
  while (j < n) {
    hasNonConfusionDiff = true;
    photoTokens.push({ char: b[j], status: 'changed', isConfusion: false });
    j++;
  }

  const confusionPairs = Array.from(confusionSet);
  const hasConfusion = confusionPairs.length > 0;

  return {
    formTokens,
    photoTokens,
    hasConfusion,
    confusionPairs,
    onlyConfusionDiffers: hasConfusion && !hasNonConfusionDiff,
  };
}

function getBandFromField(fieldObj) {
  const best = fieldObj?.best;
  if (!best) return null;
  if (best.band) return best.band;
  const conf = Number(best.confidence || 0);
  if (conf >= 0.8) return 'high';
  if (conf >= 0.5) return 'medium';
  return 'low';
}

function resolveFieldStatus({
  formValue,
  photoValue,
  band,
  isMatchFn,
  allowDiff = true,
}) {
  const hasForm = Boolean(String(formValue || '').trim());
  const hasPhoto = Boolean(String(photoValue || '').trim());

  if (!hasPhoto) {
    return { status: COMPARE_STATUS.NOT_FOUND, diff: null };
  }
  if (band === 'low') {
    return { status: COMPARE_STATUS.UNCLEAR, diff: null };
  }
  if (!hasForm) {
    return {
      status: COMPARE_STATUS.MISMATCH,
      diff: allowDiff ? computeCharDiff('', photoValue) : null,
    };
  }
  if (isMatchFn(formValue, photoValue)) {
    return { status: COMPARE_STATUS.MATCH, diff: null };
  }
  return {
    status: COMPARE_STATUS.MISMATCH,
    diff: allowDiff ? computeCharDiff(formValue, photoValue) : null,
  };
}

function extractDetectedDosageWords(rawText = '', ocrMedicineTypeField = null) {
  const words = [];
  const bestType = ocrMedicineTypeField?.best?.value || '';
  const bestBand = getBandFromField(ocrMedicineTypeField);
  if (bestType) {
    words.push({ type: bestType, matchedText: bestType, band: bestBand || 'medium' });
  }
  const text = String(rawText || '');
  for (const rule of DOSAGE_TYPE_KEYWORDS) {
    const m = text.match(rule.regex);
    if (m && !words.some((w) => w.type === rule.type)) {
      words.push({ type: rule.type, matchedText: m[0], band: 'medium' });
    }
  }
  return words;
}

function extractPackagingWords(rawText = '', fields = {}) {
  const detected = new Set();
  const unitVal = fields.suggestedUnit?.best?.value;
  if (unitVal) detected.add(String(unitVal).toLowerCase());
  const matches = String(rawText || '').match(PACKAGING_WORD_REGEX) || [];
  for (const token of matches) {
    detected.add(token.toLowerCase());
  }
  return Array.from(detected);
}

/**
 * Pure photo-vs-form comparison engine (zero DOM/network side effects).
 * Returns field rows, summary counts, and rules-based "Things to double check" hints.
 */
export function compareMedicineFormWithOcr(item = {}, mergedOcr = {}) {
  const fields = mergedOcr?.fields || {};
  const rawText = String(mergedOcr?.rawText || '');

  // 1. Batch number
  const formBatch = String(item.batchNumber || '').trim();
  const photoBatch = String(fields.batch?.best?.value || mergedOcr.batchNumber || '').trim();
  const batchBand = getBandFromField(fields.batch) || (mergedOcr.batchConfidence >= 0.8 ? 'high' : mergedOcr.batchConfidence >= 0.5 ? 'medium' : photoBatch ? 'low' : null);
  const batchCheck = resolveFieldStatus({
    formValue: formBatch,
    photoValue: photoBatch,
    band: batchBand,
    isMatchFn: (a, b) => normalizeBatch(a) === normalizeBatch(b),
  });

  // 2. Expiry date (YYYY-MM)
  const formExpiry = normalizeYearMonth(item.expiryDate);
  const photoExpiry = normalizeYearMonth(fields.expiry?.best?.value || mergedOcr.expiryDate || '');
  const expiryBand = getBandFromField(fields.expiry) || (mergedOcr.expiryConfidence >= 0.8 ? 'high' : mergedOcr.expiryConfidence >= 0.5 ? 'medium' : photoExpiry ? 'low' : null);
  const expiryCheck = resolveFieldStatus({
    formValue: formExpiry,
    photoValue: photoExpiry,
    band: expiryBand,
    isMatchFn: (a, b) => normalizeYearMonth(a) === normalizeYearMonth(b),
  });

  // 3. Manufacturing date (optional YYYY-MM)
  const formMfg = normalizeYearMonth(item.manufacturingDate);
  const photoMfg = normalizeYearMonth(
    fields.manufacturing?.best?.value || mergedOcr.manufacturingDate || ''
  );
  const mfgBand =
    getBandFromField(fields.manufacturing) ||
    (mergedOcr.mfgConfidence >= 0.8
      ? 'high'
      : mergedOcr.mfgConfidence >= 0.5
        ? 'medium'
        : photoMfg
          ? 'low'
          : null);
  const mfgCheck =
    !formMfg && !photoMfg
      ? { status: COMPARE_STATUS.NOT_FOUND, diff: null }
      : resolveFieldStatus({
          formValue: formMfg,
          photoValue: photoMfg,
          band: mfgBand,
          isMatchFn: (a, b) => normalizeYearMonth(a) === normalizeYearMonth(b),
        });

  // 4. Medicine name (normalized comparison via Part 1 library)
  const formName = String(item.name || '').trim();
  const rawPhotoName = String(fields.name?.best?.value || '').trim();
  const photoStrength = String(fields.strength?.best?.value || '').trim();
  const photoName =
    rawPhotoName && photoStrength && !rawPhotoName.toLowerCase().includes(photoStrength.toLowerCase())
      ? `${rawPhotoName} ${photoStrength}`
      : rawPhotoName;
  const nameBand = getBandFromField(fields.name);
  const nameCheck = resolveFieldStatus({
    formValue: formName,
    photoValue: photoName,
    band: nameBand,
    isMatchFn: (a, b) => {
      const na = normalizeName(a);
      const nb = normalizeName(b);
      if (!na || !nb) return false;
      return na === nb || similarity(na, nb) >= 0.88;
    },
  });

  // 5. Manufacturer
  const formMfgName = String(item.manufacturer || '').trim();
  const photoMfgName = String(fields.manufacturer?.best?.value || '').trim();
  const mfgNameBand = getBandFromField(fields.manufacturer);
  const mfgNameCheck =
    !formMfgName && !photoMfgName
      ? { status: COMPARE_STATUS.NOT_FOUND, diff: null }
      : resolveFieldStatus({
          formValue: formMfgName,
          photoValue: photoMfgName,
          band: mfgNameBand,
          isMatchFn: (a, b) => {
            const na = normalizeManufacturer(a);
            const nb = normalizeManufacturer(b);
            if (!na || !nb) return false;
            return na === nb || similarity(na, nb) >= 0.85;
          },
        });

  // 6. Medicine type (tablet/syrup/injection/etc.)
  const formType = String(item.medicineType || '').trim().toLowerCase();
  const detectedTypes = extractDetectedDosageWords(rawText, fields.medicineType);
  const primaryPhotoType = detectedTypes[0] || null;
  const typeBand = getBandFromField(fields.medicineType) || primaryPhotoType?.band || null;
  const photoTypeVal = primaryPhotoType?.type || '';
  const typeCheck = resolveFieldStatus({
    formValue: formType,
    photoValue: photoTypeVal,
    band: typeBand,
    isMatchFn: (a, b) => {
      if (a === b) return true;
      // If any detected dosage word in rawText matches form type cleanly, don't flag false mismatch when photo shows e.g. both "tablet" & generic
      return detectedTypes.some((entry) => entry.type === a);
    },
    allowDiff: false,
  });

  // 7. Packaging words
  const formPackaging = [item.packagingCondition, item.unit].filter(Boolean).join(' / ');
  const packWords = extractPackagingWords(rawText, fields);
  const photoPackText = packWords.join(', ');
  const unitBand = getBandFromField(fields.suggestedUnit) || (packWords.length > 0 ? 'medium' : null);
  const formUnit = String(item.unit || '').trim().toLowerCase();
  const expectedUnitTokens = PACKAGING_UNIT_SYNONYMS[formUnit] || [formUnit];
  let packagingStatus = COMPARE_STATUS.NOT_FOUND;
  if (packWords.length > 0) {
    if (unitBand === 'low') {
      packagingStatus = COMPARE_STATUS.UNCLEAR;
    } else if (packWords.some((w) => expectedUnitTokens.includes(w))) {
      packagingStatus = COMPARE_STATUS.MATCH;
    } else {
      const strongOtherUnits = Object.entries(PACKAGING_UNIT_SYNONYMS)
        .filter(([unitKey]) => unitKey !== formUnit)
        .some(([, tokens]) => packWords.some((w) => tokens.includes(w)));
      packagingStatus = strongOtherUnits ? COMPARE_STATUS.MISMATCH : COMPARE_STATUS.MATCH;
    }
  }

  const rows = [
    {
      key: 'batch',
      formValue: formBatch,
      photoValue: photoBatch,
      band: batchBand,
      confidence: fields.batch?.best?.confidence ?? mergedOcr.batchConfidence ?? 0,
      photoIndices: fields.batch?.best?.photoIndices || [],
      status: batchCheck.status,
      diff: batchCheck.diff,
    },
    {
      key: 'expiry',
      formValue: formExpiry,
      photoValue: photoExpiry,
      band: expiryBand,
      confidence: fields.expiry?.best?.confidence ?? mergedOcr.expiryConfidence ?? 0,
      photoIndices: fields.expiry?.best?.photoIndices || [],
      status: expiryCheck.status,
      diff: expiryCheck.diff,
    },
    {
      key: 'manufacturing',
      formValue: formMfg,
      photoValue: photoMfg,
      band: mfgBand,
      confidence: fields.manufacturing?.best?.confidence ?? mergedOcr.mfgConfidence ?? 0,
      photoIndices: fields.manufacturing?.best?.photoIndices || [],
      status: mfgCheck.status,
      diff: mfgCheck.diff,
    },
    {
      key: 'name',
      formValue: formName,
      photoValue: photoName,
      band: nameBand,
      confidence: fields.name?.best?.confidence ?? 0,
      photoIndices: fields.name?.best?.photoIndices || [],
      status: nameCheck.status,
      diff: nameCheck.diff,
    },
    {
      key: 'manufacturer',
      formValue: formMfgName,
      photoValue: photoMfgName,
      band: mfgNameBand,
      confidence: fields.manufacturer?.best?.confidence ?? 0,
      photoIndices: fields.manufacturer?.best?.photoIndices || [],
      status: mfgNameCheck.status,
      diff: mfgNameCheck.diff,
    },
    {
      key: 'medicineType',
      formValue: formType,
      photoValue: photoTypeVal,
      band: typeBand,
      confidence: fields.medicineType?.best?.confidence ?? (photoTypeVal ? 0.65 : 0),
      photoIndices: fields.medicineType?.best?.photoIndices || [],
      status: typeCheck.status,
      diff: null,
    },
    {
      key: 'packagingWords',
      formValue: formPackaging,
      photoValue: photoPackText,
      band: unitBand,
      confidence: fields.suggestedUnit?.best?.confidence ?? (packWords.length ? 0.65 : 0),
      photoIndices: fields.suggestedUnit?.best?.photoIndices || [],
      status: packagingStatus,
      diff: null,
    },
  ];

  const summary = {
    matchCount: rows.filter((r) => r.status === COMPARE_STATUS.MATCH).length,
    mismatchCount: rows.filter((r) => r.status === COMPARE_STATUS.MISMATCH).length,
    notFoundCount: rows.filter((r) => r.status === COMPARE_STATUS.NOT_FOUND).length,
    unclearCount: rows.filter((r) => r.status === COMPARE_STATUS.UNCLEAR).length,
  };

  const doubleCheckHints = buildDoubleCheckHints(item, mergedOcr, rows, {
    detectedTypes,
    rawText,
  });

  return {
    rows,
    summary,
    doubleCheckHints,
  };
}

/**
 * Rules-based "Things to double check" advisory hints for pharmacists.
 * Never alters checklist toggles or verification decisions.
 */
export function buildDoubleCheckHints(
  item = {},
  mergedOcr = {},
  rows = [],
  context = {}
) {
  const hints = [];
  const rawText = String(context.rawText ?? mergedOcr?.rawText ?? '');
  const fields = mergedOcr?.fields || {};
  const byKey = Object.fromEntries((rows || []).map((r) => [r.key, r]));

  // Rule 1: Form batch vs photo batch mismatch (at medium/high confidence)
  const batchRow = byKey.batch;
  if (batchRow?.status === COMPARE_STATUS.MISMATCH) {
    hints.push({
      id: 'batch_differs',
      severity: 'warn',
      hasConfusion: Boolean(batchRow.diff?.hasConfusion),
      confusionPairs: batchRow.diff?.confusionPairs || [],
      formValue: batchRow.formValue || '—',
      photoValue: batchRow.photoValue || '—',
    });
  }

  // Rule 2: Expiry year differs (at medium/high confidence)
  const expiryRow = byKey.expiry;
  if (expiryRow?.status === COMPARE_STATUS.MISMATCH && expiryRow.formValue && expiryRow.photoValue) {
    const formYear = expiryRow.formValue.slice(0, 4);
    const photoYear = expiryRow.photoValue.slice(0, 4);
    if (formYear !== photoYear) {
      hints.push({
        id: 'expiry_year_differs',
        severity: 'warn',
        formYear,
        photoYear,
      });
    }
  }

  // Rule 3: Medicine name differs after Part 1 normalization
  const nameRow = byKey.name;
  if (nameRow?.status === COMPARE_STATUS.MISMATCH && nameRow.formValue && nameRow.photoValue) {
    hints.push({
      id: 'name_differs_normalized',
      severity: 'warn',
      formValue: nameRow.formValue,
      photoValue: nameRow.photoValue,
    });
  }

  // Rule 4: Medicine type vs explicit dosage words on photo
  const formType = String(item.medicineType || '').trim().toLowerCase();
  const detectedTypes =
    context.detectedTypes || extractDetectedDosageWords(rawText, fields.medicineType);
  const contradictingType = detectedTypes.find(
    (entry) => formType && entry.type !== formType && entry.band !== 'low'
  );
  if (contradictingType) {
    hints.push({
      id: 'type_word_contradiction',
      severity: 'warn',
      formType,
      photoWord: contradictingType.matchedText,
    });
  }

  // Rule 5: Restricted keywords detected in OCR text not reflected in form
  const matchedKeywords = [];
  for (const rule of RESTRICTED_RULES) {
    const match = rawText.match(rule.regex);
    if (match && !rule.isReflectedInForm(item)) {
      matchedKeywords.push(match[0]);
    }
  }
  if (matchedKeywords.length > 0) {
    hints.push({
      id: 'restricted_keywords_unflagged',
      severity: 'warn',
      keywords: matchedKeywords.join(', '),
    });
  }

  return hints;
}

/**
 * Summarizes Part 3 server-flagged photo quality warnings for this medicine item.
 */
export function summarizeItemPhotoQuality(photos = []) {
  const list = Array.isArray(photos) ? photos : [];
  const flaggedCount = list.filter(
    (p) => Array.isArray(p?.qualityFlags) && p.qualityFlags.length > 0
  ).length;
  const uniqueFlags = Array.from(
    new Set(
      list.flatMap((p) => (Array.isArray(p?.qualityFlags) ? p.qualityFlags : []))
    )
  );
  return {
    totalPhotos: list.length,
    flaggedCount,
    uniqueFlags,
  };
}

export default {
  COMPARE_STATUS,
  detectConfusionPair,
  computeCharDiff,
  compareMedicineFormWithOcr,
  buildDoubleCheckHints,
  summarizeItemPhotoQuality,
};

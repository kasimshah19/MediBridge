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
  '(?:DATE\\s+OF\\s+MFG\\.?|DATE\\s+OF\\s+MANUFACTURE|MANUFACTURED|MANUF\\.?|MFG\\.?\\s*DATE|MFD\\.?\\s*DATE|MFG\\.?\\s*DT\\.?|MFG\\.?|MFD\\.?|DOM)';
const BATCH_LABEL_SOURCE =
  '(?:BATCH\\s+NO\\.?|BATCH\\s+NUMBER|BATCH\\s*:?|B\\.?\\s*NO\\.?|B\\/NO\\.?|LOT\\s+NO\\.?|LOT\\s*:?|B#)';

const PRICE_LINE_REGEX = /\b(?:M\.?\s*R\.?\s*P\.?|MRP|RS\.?|INR|INCL\.?\s*OF\s*ALL\s*TAXES|₹)\b/i;

const REJECT_BATCH_WORDS = new Set([
  'EXP', 'EXPIRY', 'DATE', 'MFG', 'MFD', 'MANUF', 'DOM', 'MRP', 'RS', 'INR',
  'USE', 'BEFORE', 'BEST', 'LOT', 'BATCH', 'NO', 'TABLET', 'TABLETS',
  'CAPSULE', 'CAPSULES', 'STRIP', 'STRIPS', 'FOR', 'PER', 'ALL', 'TAXES',
  'PACK', 'UNIT', 'UNITS', 'DATEOFMFG', 'EXPIRYDATE',
]);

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
 * Normalize common OCR digit confusions ONLY within numeric digit tokens (never touching alpha month words).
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
  const labelScore = hasLabel ? 0.50 : 0.20;
  const formatScore = fullYear ? 0.22 : 0.16;
  const ocrScore = Math.max(0.05, Math.min(1, wordConfidence)) * 0.18;
  const plausibilityScore = plausible ? 0.09 : 0;
  const total = Math.min(0.99, Math.max(0.1, Number((labelScore + formatScore + ocrScore + plausibilityScore).toFixed(2))));
  return total;
}

function parseDateExpression(expr, { hasLabel = false, allowCompact = false } = {}) {
  const raw = expr.trim();
  if (!raw) return null;

  // 1. Month name + Year: AUG 2027, AUG-27, AUG.2027, AUGUST 2027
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

  // 2. DD/MM/YYYY or DD-MM-YY -> reduce to YYYY-MM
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

  // 3. YYYY/MM or YYYY-MM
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

  // 4. MM/YYYY, MM-YYYY, MM.YYYY, MM/YY, MM YYYY
  const myMatch = raw.match(
    /^([0-9OoIlSsB]{1,2})[./\s-]+([0-9OoIlSsB]{2,4})$/
  );
  if (myMatch) {
    const mStr = normalizeNumericDateFragment(myMatch[1]);
    const yStr = normalizeNumericDateFragment(myMatch[2]);
    // Avoid confusing "45 50" price decimal or >2 digit first part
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

  // 5. Compact 4-digit MMYY or 6-digit MMYYYY ONLY when explicitly after EXP/MFG label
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

// Combined regex matching plausible date substrings in text
const DATE_FRAGMENT_REGEX =
  /\b(?:(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s*[.,/'’ -]*\s*[0-9OoIlSsB]{2,4}|[0-9OoIlSsB]{1,2}[./-][0-9OoIlSsB]{1,2}[./-][0-9OoIlSsB]{2,4}|[0-9OoIlSsB]{4}[./-][0-9OoIlSsB]{1,2}|[0-9OoIlSsB]{1,2}[./\s-][0-9OoIlSsB]{2,4})\b/gi;

function isTokenADateOrPrice(token, fullLine = '') {
  const upper = token.toUpperCase();
  if (/^\d+\.\d{1,2}$/.test(token)) return true; // decimal price e.g. 45.50
  if (PRICE_LINE_REGEX.test(upper)) return true;
  // Exclude if right after MRP / Rs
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
  if (parseDateExpression(token, { hasLabel: false })) return true;
  return false;
}

function cleanBatchCandidateToken(rawToken) {
  if (!rawToken || typeof rawToken !== 'string') return null;
  const trimmed = rawToken.replace(/^[:.\-\s#]+/, '').replace(/[,;.:)\]}'"`]+$/g, '').trim();
  if (!trimmed) return null;
  const upper = trimmed.toUpperCase();
  const alnumOnly = upper.replace(/[^A-Z0-9]/g, '');
  if (alnumOnly.length < 3 || alnumOnly.length > 15) return null;
  if (REJECT_BATCH_WORDS.has(alnumOnly) || REJECT_BATCH_WORDS.has(upper)) return null;
  // Must contain at least one digit OR be >= 4 pure letters
  if (!/\d/.test(alnumOnly) && !/^[A-Z]{4,}$/.test(alnumOnly)) return null;
  return upper;
}

function generateBatchAlternatives(batchVal) {
  const alts = [];
  if (!batchVal) return alts;
  // Only generate plausible O<->0 or I<->1 variant when ambiguous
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

function normalizeInput(input) {
  if (!input) return { rawText: '', lines: [] };
  if (typeof input === 'string') {
    const lines = input
      .split(/\r?\n/)
      .map((line) => ({ text: line, confidence: 0.78 }));
    return { rawText: input, lines };
  }
  if (typeof input === 'object') {
    const rawText = typeof input.text === 'string' ? input.text : '';
    const lines = Array.isArray(input.lines) && input.lines.length > 0
      ? input.lines.map((l) => ({
          text: typeof l.text === 'string' ? l.text : '',
          confidence:
            typeof l.confidence === 'number'
              ? l.confidence > 1
                ? l.confidence / 100
                : l.confidence
              : 0.78,
        }))
      : rawText.split(/\r?\n/).map((line) => ({ text: line, confidence: 0.78 }));
    return { rawText, lines };
  }
  return { rawText: '', lines: [] };
}

function dedupeAndSortCandidates(list) {
  const map = new Map();
  for (const item of list) {
    const existing = map.get(item.value);
    if (
      !existing ||
      item.confidence > existing.confidence ||
      (item.confidence === existing.confidence && item.source === 'label' && existing.source !== 'label')
    ) {
      map.set(item.value, item);
    }
  }
  return Array.from(map.values())
    .sort((a, b) => b.confidence - a.confidence)
    .map((c) => ({ ...c, band: getConfidenceBand(c.confidence) }));
}

/**
 * Pure offline OCR parser for Indian medicine strips, boxes, and vials.
 * Never throws; returns empty candidate sets + clear warning on unrecognized text.
 */
export function parseMedicineText(input, options = {}) {
  const referenceYear = options.referenceYear || new Date().getFullYear();

  try {
    const { rawText, lines } = normalizeInput(input);
    const cleanedLines = lines.map((l) => ({
      text: (l.text || '').replace(/\s+/g, ' ').trim(),
      confidence: l.confidence ?? 0.78,
    }));

    const expiryCandidates = [];
    const mfgCandidates = [];
    const unlabeledDates = [];
    const batchCandidates = [];

    const expRegex = new RegExp(
      `\\b(${EXPIRY_LABEL_SOURCE}|E(?=\\s*[:.\\-]?\\s*(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec|[0-9OoIlSsB]{1,2}[./\\-])))\\b\\s*[:.\\-]?\\s*([^\\n]+)?`,
      'gi'
    );
    const mfgRegex = new RegExp(
      `\\b(${MFG_LABEL_SOURCE})\\b\\s*[:.\\-]?\\s*([^\\n]+)?`,
      'gi'
    );

    // 1. Scan lines for labeled EXP / MFG dates (same-line and next-line support)
    for (let i = 0; i < cleanedLines.length; i++) {
      const { text: line, confidence: lineConf } = cleanedLines[i];
      if (!line) continue;

      // Tokenize labels on this line in order so "MFG 08/2024 EXP 07/2027" never collides
      const labelEvents = [];
      expRegex.lastIndex = 0;
      let m;
      while ((m = expRegex.exec(line)) !== null) {
        labelEvents.push({ role: 'expiry', index: m.index, endOfLabel: m.index + m[1].length });
      }
      mfgRegex.lastIndex = 0;
      while ((m = mfgRegex.exec(line)) !== null) {
        labelEvents.push({ role: 'manufacturing', index: m.index, endOfLabel: m.index + m[1].length });
      }
      labelEvents.sort((a, b) => a.index - b.index);

      for (let eIdx = 0; eIdx < labelEvents.length; eIdx++) {
        const ev = labelEvents[eIdx];
        const nextLabelStart = eIdx + 1 < labelEvents.length ? labelEvents[eIdx + 1].index : line.length;
        let segment = line.slice(ev.endOfLabel, nextLabelStart).replace(/^[:.\-\s]+/, '').trim();

        // Check next line if segment after label has no date
        if (!segment && i + 1 < cleanedLines.length) {
          segment = cleanedLines[i + 1].text;
        }

        if (segment) {
          let parsed = null;
          // Try explicit date fragments inside segment first
          const fragMatches = segment.match(DATE_FRAGMENT_REGEX) || [];
          for (const frag of fragMatches) {
            const p = parseDateExpression(frag, { hasLabel: true, allowCompact: false });
            if (p && isPlausibleDateForRole(p.year, p.month, ev.role, referenceYear)) {
              parsed = p;
              break;
            }
          }
          // Fallback: compact MMYY or MMYYYY immediately following EXP/MFG label (e.g. EXP 0827)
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

      // Collect any unlabeled dates on non-price lines (excluding segments already matched by labels)
      if (!PRICE_LINE_REGEX.test(line) && labelEvents.length === 0) {
        const fragments = line.match(DATE_FRAGMENT_REGEX) || [];
        for (const frag of fragments) {
          const parsed = parseDateExpression(frag, { hasLabel: false, allowCompact: false });
          if (parsed && isPlausibleDateForRole(parsed.year, parsed.month, 'any', referenceYear)) {
            unlabeledDates.push({
              ...parsed,
              lineConf,
            });
          }
        }
      }

      // 2. Extract BATCH numbers
      const batchLabelRegex = new RegExp(`\\b(${BATCH_LABEL_SOURCE})`, 'gi');
      let bm;
      while ((bm = batchLabelRegex.exec(line)) !== null) {
        let after = line.slice(bm.index + bm[1].length).replace(/^[:.\-\s]+/, '').trim();

        // Stop before next known label (Mfg/Exp/MRP) on the same line
        const nextFieldMatch = after.match(
          new RegExp(`\\b(?:${MFG_LABEL_SOURCE}|${EXPIRY_LABEL_SOURCE}|M\\.?\\s*R\\.?\\s*P|MRP|RS\\.?|₹)`, 'i')
        );
        if (nextFieldMatch) {
          after = after.slice(0, nextFieldMatch.index).trim();
        }

        // Next-line batch fallback when label sits alone on its line
        if (!after && i + 1 < cleanedLines.length) {
          const nextLine = cleanedLines[i + 1].text;
          if (!PRICE_LINE_REGEX.test(nextLine)) {
            after = nextLine;
          }
        }

        if (after) {
          const tokens = after.split(/\s+/);
          const firstRaw = tokens[0] || '';
          const cleaned = cleanBatchCandidateToken(firstRaw);
          if (cleaned && !isTokenADateOrPrice(cleaned, line)) {
            const conf = Math.min(0.98, Number((0.55 + Math.min(1, lineConf) * 0.25 + (/\d/.test(cleaned) ? 0.14 : 0.06)).toFixed(2)));
            batchCandidates.push({
              value: cleaned,
              raw: firstRaw,
              confidence: conf,
              source: 'label',
            });

            // Offer character-swap alternative candidates (never force overwrite primary)
            const alts = generateBatchAlternatives(cleaned);
            for (const alt of alts) {
              if (!isTokenADateOrPrice(alt, line)) {
                batchCandidates.push({
                  value: alt,
                  raw: `${firstRaw} (alt)`,
                  confidence: Number(Math.max(0.45, conf - 0.15).toFixed(2)),
                  source: 'alt',
                });
              }
            }
          }
        }
      }
    }

    // 3. Assign unlabeled dates if labeled dates were not found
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

    const expiryList = dedupeAndSortCandidates(expiryCandidates);
    const mfgList = dedupeAndSortCandidates(mfgCandidates);
    const batchList = dedupeAndSortCandidates(batchCandidates);

    const warnings = [];
    if (!rawText.trim() || (expiryList.length === 0 && mfgList.length === 0 && batchList.length === 0)) {
      warnings.push('No date or batch found');
    } else {
      if (expiryList.length === 0) warnings.push('Expiry date not detected');
      if (batchList.length === 0) warnings.push('Batch number not detected');
      if (expiryList[0]?.source === 'guess') {
        warnings.push('Expiry date had no label — guessed from detected dates, please verify carefully.');
      }
    }

    return {
      expiry: { candidates: expiryList, best: expiryList[0] || null },
      manufacturing: { candidates: mfgList, best: mfgList[0] || null },
      batch: { candidates: batchList, best: batchList[0] || null },
      warnings,
    };
  } catch {
    return {
      expiry: { candidates: [], best: null },
      manufacturing: { candidates: [], best: null },
      batch: { candidates: [], best: null },
      warnings: ['No date or batch found'],
    };
  }
}

export default parseMedicineText;

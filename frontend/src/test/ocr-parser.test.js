import { describe, it, expect } from 'vitest';
import {
  parseMedicineText,
  mergeParsedMedicineResults,
  matchGenericFromList,
  levenshteinDistance,
  normalizeKnownLabelKeywords,
  formatMonthYearDisplay,
  getConfidenceBand,
  normalizeNumericDateFragment,
  isPlausibleDateForRole,
} from '../utils/ocr/parseMedicineText';
import {
  OCR_FIXTURE_REFERENCE_DATE,
  OCR_SAMPLE_FIXTURES,
  OCR_EXTENDED_FIXTURES,
} from '../utils/ocr/sampleFixtures';

describe('parseMedicineText - 32 legacy + 42 extended Indian packaging fixtures', () => {
  it('contains 30+ base fixtures and 40+ extended full-form fixtures', () => {
    expect(OCR_SAMPLE_FIXTURES.length).toBeGreaterThanOrEqual(30);
    expect(OCR_EXTENDED_FIXTURES.length).toBeGreaterThanOrEqual(40);
  });

  it.each(OCR_SAMPLE_FIXTURES)(
    '[Base $id] $name',
    ({ text, expected }) => {
      const result = parseMedicineText(text, {
        referenceYear: OCR_FIXTURE_REFERENCE_DATE.getUTCFullYear(),
      });

      if ('expiry' in expected) {
        expect(result.expiry?.best?.value ?? null).toBe(expected.expiry);
      }
      if ('batch' in expected) {
        expect(result.batch?.best?.value ?? null).toBe(expected.batch);
      }
      if ('manufacturing' in expected) {
        expect(result.manufacturing?.best?.value ?? null).toBe(expected.manufacturing);
      }
      if ('altBatch' in expected) {
        expect(result.batch.candidates.map((c) => c.value)).toContain(expected.altBatch);
      }
    }
  );

  it.each(OCR_EXTENDED_FIXTURES)(
    '[Ext $id] $name',
    ({ text, linesInput, expected }) => {
      const result = parseMedicineText(linesInput || text, {
        referenceYear: OCR_FIXTURE_REFERENCE_DATE.getUTCFullYear(),
      });

      if ('name' in expected) {
        expect(result.name?.best?.value ?? null).toBe(expected.name);
      }
      if ('strength' in expected) {
        expect(result.strength?.best?.value ?? null).toBe(expected.strength);
      }
      if ('genericName' in expected) {
        expect(result.genericName?.best?.value ?? null).toBe(expected.genericName);
      }
      if ('correctedFromList' in expected) {
        expect(Boolean(result.genericName?.best?.correctedFromList)).toBe(expected.correctedFromList);
      }
      if ('manufacturer' in expected) {
        expect(result.manufacturer?.best?.value ?? null).toBe(expected.manufacturer);
      }
      if ('medicineType' in expected) {
        expect(result.medicineType?.best?.value ?? null).toBe(expected.medicineType);
      }
      if ('unitsPerPack' in expected) {
        expect(result.unitsPerPack?.best?.value ?? null).toBe(expected.unitsPerPack);
      }
      if ('suggestedUnit' in expected) {
        expect(result.suggestedUnit?.best?.value ?? null).toBe(expected.suggestedUnit);
      }
      if ('storageCondition' in expected) {
        expect(result.storageCondition?.best?.value ?? null).toBe(expected.storageCondition);
        expect(result.storageCondition?.best?.value).not.toBe('exposed_heat_or_moisture');
      }
      if ('prescriptionOnly' in expected) {
        expect(Boolean(result.prescriptionOnly?.best?.value)).toBe(expected.prescriptionOnly);
      }
      if ('restrictedWarning' in expected) {
        expect(result.prescriptionOnly?.restrictedWarning).toBe(expected.restrictedWarning);
      }
      if ('batch' in expected) {
        expect(result.batch?.best?.value ?? null).toBe(expected.batch);
      }
      if ('expiry' in expected) {
        expect(result.expiry?.best?.value ?? null).toBe(expected.expiry);
      }
      if ('manufacturing' in expected) {
        expect(result.manufacturing?.best?.value ?? null).toBe(expected.manufacturing);
      }
    }
  );
});

describe('parseMedicineText - helpers, multi-photo merge, fuzzy matching & edge cases', () => {
  it('merges box front + strip back photos, preserves candidates, and boosts agreeing field confidence', () => {
    const front = parseMedicineText(
      'Dolo 650\nParacetamol Tablets IP 650 mg\nMfd. by: Micro Labs Ltd\n15 Tablets',
      { referenceYear: 2026 }
    );
    const back = parseMedicineText(
      'Dolo 650\nB.No. XY1234\nMFG 08/2025\nEXP 07/2027\nM.R.P. Rs. 30.00',
      { referenceYear: 2026 }
    );

    const singleNameConf = front.name.best.confidence;
    const merged = mergeParsedMedicineResults([
      { rawText: 'front', parsed: front, photoIndex: 0, photoLabel: 'Photo 1' },
      { rawText: 'back', parsed: back, photoIndex: 1, photoLabel: 'Photo 2' },
    ]);

    expect(merged.parsed.name.best.value).toBe('Dolo 650');
    expect(merged.parsed.name.best.confidence).toBeGreaterThan(singleNameConf);
    expect(merged.parsed.name.best.agreedAcrossPhotos).toBe(true);
    expect(merged.parsed.name.best.photoLabels).toEqual(['Photo 1', 'Photo 2']);
    expect(merged.parsed.genericName.best.value).toBe('Paracetamol');
    expect(merged.parsed.manufacturer.best.value).toBe('Micro Labs Ltd');
    expect(merged.parsed.batch.best.value).toBe('XY1234');
    expect(merged.parsed.expiry.best.value).toBe('2027-07');
    expect(merged.parsed.manufacturing.best.value).toBe('2025-08');
  });

  it('repairs noisy keywords (edit distance <= 1) while never mutating brand names', () => {
    expect(normalizeKnownLabelKeywords('TabIets Manufacturd Compositon')).toContain('Tablets');
    expect(normalizeKnownLabelKeywords('TabIets Manufacturd Compositon')).toContain('Manufactured');
    expect(normalizeKnownLabelKeywords('TabIets Manufacturd Compositon')).toContain('Composition');
    // Unrecognized brand names stay untouched
    expect(normalizeKnownLabelKeywords('Zithrox 500')).toBe('Zithrox 500');
  });

  it('matches commonGenericNames.json with unambiguous edit distance <= 2 and marks correctedFromList', () => {
    expect(matchGenericFromList('Paracetamol')).toEqual({
      name: 'Paracetamol',
      correctedFromList: false,
    });
    expect(matchGenericFromList('Paracetamo1')).toEqual({
      name: 'Paracetamol',
      correctedFromList: true,
    });
    expect(matchGenericFromList('Azithromycm')).toEqual({
      name: 'Azithromycin',
      correctedFromList: true,
    });
    expect(levenshteinDistance('kitten', 'sitting')).toBe(3);
  });

  it('normalizes OCR lookalike letters in numeric dates cleanly', () => {
    expect(normalizeNumericDateFragment('O8/2O27')).toBe('08/2027');
    expect(normalizeNumericDateFragment('I2/2026')).toBe('12/2026');
    expect(normalizeNumericDateFragment('OS-28')).toBe('05-28');
    expect(normalizeNumericDateFragment('B/27')).toBe('8/27');
  });

  it('enforces plausibility year bounds for expiry and manufacturing dates', () => {
    const refYear = 2026;
    expect(isPlausibleDateForRole(2025, 1, 'expiry', refYear)).toBe(true);
    expect(isPlausibleDateForRole(2034, 12, 'expiry', refYear)).toBe(true);
    expect(isPlausibleDateForRole(2042, 6, 'expiry', refYear)).toBe(false);
    expect(isPlausibleDateForRole(1998, 5, 'expiry', refYear)).toBe(false);

    expect(isPlausibleDateForRole(2026, 6, 'manufacturing', refYear)).toBe(true);
    expect(isPlausibleDateForRole(2018, 1, 'manufacturing', refYear)).toBe(true);
    expect(isPlausibleDateForRole(2028, 1, 'manufacturing', refYear)).toBe(false);
  });

  it('never throws or invents values on null, non-strings, or punctuation garbage', () => {
    for (const bad of [null, undefined, 12345, '', '   ', '!!! ??? ### ---', 'Lorem ipsum']) {
      const res = parseMedicineText(bad, { referenceYear: 2026 });
      expect(res.expiry.best).toBeNull();
      expect(res.batch.best).toBeNull();
      expect(res.manufacturing.best).toBeNull();
      expect(res.manufacturer.best).toBeNull();
      expect(res.medicineType.best).toBeNull();
    }
  });

  it('formats YYYY-MM strings and maps confidence bands accurately', () => {
    expect(formatMonthYearDisplay('2027-08')).toBe('Aug 2027');
    expect(formatMonthYearDisplay('')).toBe('');
    expect(getConfidenceBand(0.85)).toBe('high');
    expect(getConfidenceBand(0.8)).toBe('high');
    expect(getConfidenceBand(0.62)).toBe('medium');
    expect(getConfidenceBand(0.25)).toBe('low');
  });
});

import { describe, it, expect } from 'vitest';
import {
  parseMedicineText,
  formatMonthYearDisplay,
  getConfidenceBand,
  normalizeNumericDateFragment,
  isPlausibleDateForRole,
} from '../utils/ocr/parseMedicineText';
import {
  OCR_FIXTURE_REFERENCE_DATE,
  OCR_SAMPLE_FIXTURES,
} from '../utils/ocr/sampleFixtures';

describe('parseMedicineText - 32+ Indian medicine strip fixtures', () => {
  it('contains at least 30 distinct fixtures', () => {
    expect(OCR_SAMPLE_FIXTURES.length).toBeGreaterThanOrEqual(30);
  });

  it.each(OCR_SAMPLE_FIXTURES)(
    '[$id] $description',
    ({ text, expected }) => {
      const result = parseMedicineText(text, {
        referenceDate: OCR_FIXTURE_REFERENCE_DATE,
      });

      if ('expiryDate' in expected) {
        expect(result.expiry?.best?.value ?? null).toBe(expected.expiryDate);
      }
      if ('batchNumber' in expected) {
        expect(result.batch?.best?.value ?? null).toBe(expected.batchNumber);
      }
      if ('manufacturingDate' in expected) {
        expect(result.manufacturing?.best?.value ?? null).toBe(expected.manufacturingDate);
      }
    }
  );
});

describe('parseMedicineText - helpers, normalization & edge cases', () => {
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

  it('generates alternative batch candidates when O/0 or I/1 lookalikes appear', () => {
    const res = parseMedicineText('B.NO: BO123\nEXP: 08/2028', {
      referenceDate: OCR_FIXTURE_REFERENCE_DATE,
    });
    const values = res.batch.candidates.map((c) => c.value);
    expect(values.length).toBeGreaterThanOrEqual(2);
    expect(values).toContain('B0123');
    expect(values).toContain('BO123');
  });

  it('never picks MRP prices or helpline numbers as batch numbers or dates', () => {
    const res = parseMedicineText('M.R.P. Rs. 145.50 INCL OF ALL TAXES\nTolFree 1800-22-9999', {
      referenceDate: OCR_FIXTURE_REFERENCE_DATE,
    });
    expect(res.batch.best).toBeNull();
    expect(res.expiry.best).toBeNull();
  });

  it('returns null best fields cleanly on empty or garbage input without crashing', () => {
    for (const bad of ['', '   ', '!!! ??? ### ---', 'Lorem ipsum dolor sit amet']) {
      const res = parseMedicineText(bad, { referenceDate: OCR_FIXTURE_REFERENCE_DATE });
      expect(res.expiry.best).toBeNull();
      expect(res.batch.best).toBeNull();
      expect(res.manufacturing.best).toBeNull();
    }
  });

  it('formats YYYY-MM strings to display labels cleanly', () => {
    expect(formatMonthYearDisplay('2027-08')).toBe('Aug 2027');
    expect(formatMonthYearDisplay('')).toBe('');
  });

  it('maps numerical confidences to accurate confidence bands', () => {
    expect(getConfidenceBand(0.85)).toBe('high');
    expect(getConfidenceBand(0.8)).toBe('high');
    expect(getConfidenceBand(0.62)).toBe('medium');
    expect(getConfidenceBand(0.25)).toBe('low');
  });
});

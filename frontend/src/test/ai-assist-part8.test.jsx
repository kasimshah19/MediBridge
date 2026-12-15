import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import i18n from '../i18n';
import {
  normalizeDevanagariDigits,
  normalizeDevanagariLabelLine,
  parseMedicineText,
  mergeParsedMedicineResults,
} from '../utils/ocr/parseMedicineText';
import { runOnDeviceOcr, terminateOcrWorker } from '../utils/ocr/tesseractEngine';
import OcrScanPanel from '../components/ocr/OcrScanPanel';
import OcrResultCard from '../components/ocr/OcrResultCard';

const mockCreateWorker = vi.fn();
const mockConfigState = {
  config: {
    ocr: { engines: ['device'] },
    features: {
      labelLang: true,
      imageQuality: false,
    },
  },
  loading: false,
};

vi.mock('tesseract.js', () => ({
  createWorker: (...args) => mockCreateWorker(...args),
}));

vi.mock('../utils/ocr/preprocess', async (importOriginal) => {
  const actual = await importOriginal();
  const fakeCanvas = { width: 100, height: 40 };
  return {
    ...actual,
    prepareOcrVariants: vi.fn().mockResolvedValue({
      grayscaleCanvas: fakeCanvas,
      rawGrayscaleCanvas: fakeCanvas,
      binarizedCanvas: fakeCanvas,
      invertedCanvas: fakeCanvas,
    }),
    rotateCanvas90: vi.fn().mockResolvedValue(fakeCanvas),
  };
});

vi.mock('../hooks/usePublicConfig', () => ({
  default: () => mockConfigState,
  usePublicConfig: () => mockConfigState,
  useFeatureEnabled: (key) => ({
    enabled: mockConfigState.config?.features?.[key] !== false,
    loading: false,
  }),
}));

const REF_YEAR = 2026;

const DEVANAGARI_MIXED_FIXTURES = [
  {
    id: 1,
    desc: 'Hindi expiry + batch with Devanagari digits',
    text: 'समाप्ति तिथि: १२/२०२८\nबैच नं.: AB1234',
    expected: { expiry: '2028-12', batch: 'AB1234' },
  },
  {
    id: 2,
    desc: 'Marathi कालबाह्य दिनांक + बॅच नंबर',
    text: 'कालबाह्य दिनांक: ०८/२०२७\nबॅच नंबर: MH2025',
    expected: { expiry: '2027-08', batch: 'MH2025' },
  },
  {
    id: 3,
    desc: 'Hindi अंतिम तिथि + निर्माण तिथि + बैच संख्या',
    text: 'निर्माण तिथि: ०४/२०२६\nअंतिम तिथि: ०३/२०२९\nबैच संख्या: KL908',
    expected: { manufacturing: '2026-04', expiry: '2029-03', batch: 'KL908' },
  },
  {
    id: 4,
    desc: 'Marathi अंतिम मुदत + तयार दिनांक + बॅच क्रमांक',
    text: 'तयार दिनांक: १०/२०२५\nअंतिम मुदत: ११/२०२७\nबॅच क्रमांक: PK456',
    expected: { manufacturing: '2025-10', expiry: '2027-11', batch: 'PK456' },
  },
  {
    id: 5,
    desc: 'Hindi उपयोग से पहले + बैच क्र.',
    text: 'उपयोग से पहले: ०६/२०२८\nबैच क्र.: DOLO65',
    expected: { expiry: '2028-06', batch: 'DOLO65' },
  },
  {
    id: 6,
    desc: 'Hindi manufacturer + tablets pack count + expiry',
    text: 'निर्माता: सिप्ला लि.\n१० टैबलेट्स\nबैच नं.: CIP789\nसमाप्ति: ०९/२०२८',
    expected: { manufacturer: 'सिप्ला लि', medicineType: 'tablet', unitsPerPack: 10, expiry: '2028-09', batch: 'CIP789' },
  },
  {
    id: 7,
    desc: 'Marathi उत्पादक + syrup volume + expiry',
    text: 'उत्पादक: सन फार्मा\n६० मिली सिरप\nबॅच: SN321\nकालबाह्य दिनांक: ०७/२०२८',
    expected: { manufacturer: 'सन फार्मा', medicineType: 'syrup', expiry: '2028-07', batch: 'SN321' },
  },
  {
    id: 8,
    desc: 'Mixed Paracetamol 500mg + Marathi टॅबलेट + अंतिम तारीख',
    text: 'Paracetamol ५०० मिलीग्राम\n१५ टॅबलेट\nबैच: PM500\nअंतिम तारीख: ०१/२०२९',
    expected: { strength: '500 mg', medicineType: 'tablet', unitsPerPack: 15, expiry: '2029-01', batch: 'PM500' },
  },
  {
    id: 9,
    desc: 'Hindi capsules + उत्पादन तिथि',
    text: '२० कैप्सूल\nउत्पादन तिथि: ०२/२०२६\nसमाप्ति दिनांक: ०५/२०२८\nलॉट नं: LOT99',
    expected: { medicineType: 'capsule', unitsPerPack: 20, manufacturing: '2026-02', expiry: '2028-05', batch: 'LOT99' },
  },
  {
    id: 10,
    desc: 'Hindi price exclusion MRP guard',
    text: 'अधिकतम खुदरा मूल्य: ₹ ९५.००\nबैच नं: RT442\nसमाप्ति तिथि: १०/२०२८',
    expected: { expiry: '2028-10', batch: 'RT442' },
  },
  {
    id: 11,
    desc: 'Marathi ointment मलहम + printed price guard',
    text: 'मुद्रित मूल्य: रु. ८०.००\n२०g मलहम\nबॅच नं.: OIN12\nकालबाह्य तारीख: ०४/२०२८',
    expected: { medicineType: 'ointment', expiry: '2028-04', batch: 'OIN12' },
  },
  {
    id: 12,
    desc: 'Hindi eye drops आई ड्रॉप्स',
    text: '१० मिली आई ड्रॉप्स\nबैच: ED204\nसमाप्ति: १२/२०२७',
    expected: { medicineType: 'drops', expiry: '2027-12', batch: 'ED204' },
  },
  {
    id: 13,
    desc: 'Hindi powder पाउडर / चूर्ण',
    text: 'ओआरएस पाउडर ५ ग्राम\nबैच नं: ORS88\nअंतिम तिथि: ०८/२०२८',
    expected: { medicineType: 'powder', expiry: '2028-08', batch: 'ORS88' },
  },
  {
    id: 14,
    desc: 'Hindi injection इंजेक्शन',
    text: 'इंजेक्शन २ मिली\nबैच: INJ404\nसमाप्ति तिथि: ०३/२०२८',
    expected: { medicineType: 'injection', expiry: '2028-03', batch: 'INJ404' },
  },
  {
    id: 15,
    desc: 'Mixed Devanagari date slash + two-digit year',
    text: 'बैच नं: MIX55\nनिर्मित ०५/२५\nसमाप्ति ०४/२८',
    expected: { batch: 'MIX55', expiry: '2028-04' },
  },
  {
    id: 16,
    desc: 'Marathi गोळ्या + strength + batch + expiry',
    text: 'Metformin ५०० mg\n१४ गोळ्या\nबॅच क्र: MET50\nकालबाह्य दिनांक: ०९/२०२८',
    expected: { strength: '500 mg', medicineType: 'tablet', expiry: '2028-09', batch: 'MET50' },
  },
];

describe('AI Assist Pack Part 8: Hindi & Marathi Label Language Support', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    await terminateOcrWorker();
    mockConfigState.config.features.labelLang = true;
    await i18n.changeLanguage('en');
  });

  it('normalizes Devanagari numerals (०-९ -> 0-9) and self-hosts hin/mar traineddata + Vercel & PWA rules', () => {
    expect(normalizeDevanagariDigits('०१२३४५६७८९')).toBe('0123456789');
    expect(normalizeDevanagariDigits('बैच: AB१२३, १२/२०२८')).toBe('बैच: AB123, 12/2028');
    expect(normalizeDevanagariLabelLine('कालबाह्य दिनांक: ०८/२०२७')).toContain('EXP. DATE: 08/2027');

    // Verify self-hosted traineddata assets & vercel.json + sw.js caching configuration
    const ocrDir = path.resolve(__dirname, '../../public/ocr');
    expect(fs.existsSync(path.join(ocrDir, 'eng.traineddata.gz'))).toBe(true);
    expect(fs.existsSync(path.join(ocrDir, 'hin.traineddata.gz'))).toBe(true);
    expect(fs.existsSync(path.join(ocrDir, 'mar.traineddata.gz'))).toBe(true);
    expect(fs.existsSync(path.join(ocrDir, 'languages.json'))).toBe(true);

    const vercelRaw = fs.readFileSync(path.resolve(__dirname, '../../vercel.json'), 'utf8');
    expect(vercelRaw).toContain('traineddata\\\\.gz');
    expect(vercelRaw).toContain('languages\\\\.json');

    const swRaw = fs.readFileSync(path.resolve(__dirname, '../sw.js'), 'utf8');
    expect(swRaw).toContain("url.pathname.startsWith('/ocr/')");
  });

  it.each(DEVANAGARI_MIXED_FIXTURES)(
    'parses fixture #$id ($desc) and caps Hindi/Marathi confidence cleanly at <= medium',
    ({ text, expected }) => {
      const result = parseMedicineText(text, {
        referenceYear: REF_YEAR,
        labelLanguage: 'eng+hin',
      });

      expect(result.verifyNotice).toBe('low_medium_verify');
      expect(result.warnings.some((w) => /low\/medium confidence/i.test(w))).toBe(true);

      for (const [k, expVal] of Object.entries(expected)) {
        const best = result[k]?.best;
        expect(best?.value).toBe(expVal);
        expect(best?.band).not.toBe('high');
        expect(best?.confidence).toBeLessThanOrEqual(0.75);
      }

      // Even multi-photo agreement stays capped <= medium for Hindi/Marathi reads
      const merged = mergeParsedMedicineResults([
        { rawText: text, parsed: result, photoIndex: 0, photoLabel: 'Photo 1' },
        { rawText: text, parsed: result, photoIndex: 1, photoLabel: 'Photo 2' },
      ]);
      expect(merged.parsed.expiry?.best?.band).not.toBe('high');
      expect(merged.parsed.verifyNotice).toBe('low_medium_verify');
    }
  );

  it('loads eng only by default from same origin, loads hin/mar lazily only when selected, and renders UI notices & flags', async () => {
    const fakeRecognize = vi.fn().mockResolvedValue({
      data: {
        text: 'समाप्ति तिथि: १२/२०२८\nबैच नं.: HN88',
        lines: [
          { text: 'समाप्ति तिथि: १२/२०२८', confidence: 82 },
          { text: 'बैच नं.: HN88', confidence: 82 },
        ],
      },
    });
    mockCreateWorker.mockResolvedValue({
      setParameters: vi.fn().mockResolvedValue(undefined),
      recognize: fakeRecognize,
      terminate: vi.fn().mockResolvedValue(undefined),
    });

    const dummyFile = new File(['abc'], 'label.png', { type: 'image/png' });

    // 1. Default run uses strictly 'eng' and same-origin langPath
    await runOnDeviceOcr(dummyFile, {});
    expect(mockCreateWorker).toHaveBeenCalledTimes(1);
    expect(mockCreateWorker.mock.calls[0][0]).toBe('eng');
    expect(mockCreateWorker.mock.calls[0][2].langPath).toMatch(/^http:\/\/localhost(?::\d+)?\/ocr$/);
    expect(mockCreateWorker.mock.calls[0][2].cacheMethod).toBe('write');

    // 2. Selecting Hindi triggers lazy load of 'eng+hin' strictly from same origin
    const hinOut = await runOnDeviceOcr(dummyFile, { labelLanguage: 'eng+hin' });
    expect(mockCreateWorker).toHaveBeenCalledTimes(2);
    expect(mockCreateWorker.mock.calls[1][0]).toBe('eng+hin');
    expect(mockCreateWorker.mock.calls[1][2].langPath).toMatch(/^http:\/\/localhost(?::\d+)?\/ocr$/);
    expect(hinOut.labelLanguage).toBe('eng+hin');
    expect(hinOut.parsed.expiry?.best?.band).toBe('medium');

    // 3. UI selector shows size, metered warning, honesty note & caps confidence on OcrResultCard
    const { unmount } = render(
      <I18nextProvider i18n={i18n}>
        <OcrScanPanel open={true} onClose={vi.fn()} onApply={vi.fn()} />
      </I18nextProvider>
    );

    const select = screen.getByTestId('ocr-label-language-select');
    expect(select).toHaveValue('eng');
    expect(screen.queryByTestId('ocr-lang-download-notice')).not.toBeInTheDocument();

    fireEvent.change(select, { target: { value: 'eng+mar' } });
    const notice = await screen.findByTestId('ocr-lang-download-notice');
    expect(notice).toHaveTextContent(/4\.7 MB/i);
    expect(notice).toHaveTextContent(/metered connections/i);
    expect(notice).toHaveTextContent(/IndexedDB/i);
    expect(notice).toHaveTextContent(/low\/medium confidence only/i);
    unmount();

    // OcrResultCard caps even 0.99 confidence candidates to 'low/medium, please verify' when eng+hin/mar
    render(
      <I18nextProvider i18n={i18n}>
        <OcrResultCard
          result={{
            labelLanguage: 'eng+hin',
            verifyNotice: 'low_medium_verify',
            fields: {
              expiry: { best: { value: '2028-12', confidence: 0.95, band: 'high' }, candidates: [] },
            },
          }}
          onApply={vi.fn()}
        />
      </I18nextProvider>
    );
    expect(screen.getByTestId('ocr-devanagari-honesty-banner')).toBeInTheDocument();
    expect(screen.getAllByTestId('ocr-confidence-low-medium-verify').length).toBeGreaterThanOrEqual(1);

    // 4. Feature flag off hides label language selector cleanly
    mockConfigState.config.features.labelLang = false;
    render(
      <I18nextProvider i18n={i18n}>
        <OcrScanPanel open={true} onClose={vi.fn()} onApply={vi.fn()} />
      </I18nextProvider>
    );
    await waitFor(() => {
      expect(screen.queryByTestId('ocr-label-language-select')).not.toBeInTheDocument();
    });
  });
});

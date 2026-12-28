// @vitest-environment node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { describe, it, expect } from 'vitest';
import { createWorker } from 'tesseract.js';
import { parseMedicineText, mergeParsedMedicineResults } from '../utils/ocr/parseMedicineText';
import {
  toGrayscaleRgba,
  stretchContrast,
  binarizeOtsu,
} from '../utils/ocr/preprocess';

const require = createRequire(import.meta.url);
let sharp;
try {
  sharp = require('sharp');
} catch {
  sharp = require('../../../backend/node_modules/sharp');
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ocrAssetsDir = path.resolve(__dirname, '../../public/ocr');
const refDate = new Date('2026-12-10T00:00:00Z');

async function buildSvgStripBuffer({
  width = 1100,
  height = 380,
  bg = '#ffffff',
  fg = '#0f172a',
  noiseOverlay = false,
  rotateDeg = 0,
  lines = [],
}) {
  const textEls = lines
    .map(
      (line, idx) =>
        `<text x="64" y="${120 + idx * 72}" font-family="DejaVu Sans, Arial, Helvetica, sans-serif" font-size="44" font-weight="bold" fill="${fg}">${line}</text>`
    )
    .join('\n');

  const noiseRect = noiseOverlay
    ? `<rect width="${width}" height="${height}" fill="rgba(120,120,120,0.12)" />`
    : '';

  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
      <rect width="100%" height="100%" fill="${bg}" />
      ${noiseRect}
      ${textEls}
    </svg>
  `;

  let pipeline = sharp(Buffer.from(svg));
  if (rotateDeg !== 0) {
    pipeline = pipeline.rotate(rotateDeg);
  }
  return pipeline.png().toBuffer();
}

describe('@ocr real Tesseract.js Node integration with synthetic packaging images', () => {
  it('extracts expiry and batch across 3 realistic synthetic strip variants and logs real accuracy', async () => {
    expect(fs.existsSync(path.join(ocrAssetsDir, 'eng.traineddata.gz'))).toBe(true);

    const cases = [
      {
        id: 'synthetic-clear-strip',
        expectedExpiry: '2028-08',
        expectedBatch: 'B240987',
        build: async () =>
          buildSvgStripBuffer({
            bg: '#ffffff',
            fg: '#111827',
            lines: ['MFG. DATE: 09/2025', 'EXP. DATE: 08/2028', 'B.NO.: B240987'],
          }),
        preprocessPng: async (buf) => buf,
      },
      {
        id: 'synthetic-rotated-noisy-strip',
        expectedExpiry: '2027-11',
        expectedBatch: 'GHT902',
        build: async () =>
          buildSvgStripBuffer({
            bg: '#e2e8f0',
            fg: '#1e293b',
            noiseOverlay: true,
            rotateDeg: 90,
            lines: ['M.R.P. Rs. 98.00', 'BATCH: GHT902', 'EXPIRY: 11/2027'],
          }),
        preprocessPng: async (buf) => {
          const { data, info } = await sharp(buf)
            .rotate(270)
            .ensureAlpha()
            .raw()
            .toBuffer({ resolveWithObject: true });
          const gray = toGrayscaleRgba(data);
          const stretched = stretchContrast(gray);
          const binarized = binarizeOtsu(stretched, false);
          return sharp(Buffer.from(binarized), {
            raw: { width: info.width, height: info.height, channels: 4 },
          })
            .png()
            .toBuffer();
        },
      },
      {
        id: 'synthetic-silver-on-dark-foil',
        expectedExpiry: '2029-05',
        expectedBatch: 'DLX7741',
        build: async () =>
          buildSvgStripBuffer({
            bg: '#1e293b',
            fg: '#e2e8f0',
            lines: ['B.NO: DLX7741', 'MFG: MAY 2025', 'EXP: MAY 2029'],
          }),
        preprocessPng: async (buf) => {
          const { data, info } = await sharp(buf)
            .ensureAlpha()
            .raw()
            .toBuffer({ resolveWithObject: true });
          const gray = toGrayscaleRgba(data);
          const stretched = stretchContrast(gray);
          const inverted = binarizeOtsu(stretched, true);
          return sharp(Buffer.from(inverted), {
            raw: { width: info.width, height: info.height, channels: 4 },
          })
            .png()
            .toBuffer();
        },
      },
    ];

    const worker = await createWorker('eng', 1, {
      langPath: ocrAssetsDir,
      cacheMethod: 'none',
      gzip: true,
    });

    const report = [];
    try {
      for (const tc of cases) {
        const rawPng = await tc.build();
        const processedPng = await tc.preprocessPng(rawPng);
        const res = await worker.recognize(processedPng);
        const text = res?.data?.text || '';
        const parsed = parseMedicineText(text, { referenceYear: refDate.getUTCFullYear() });
        const gotExpiry = parsed.expiry?.best?.value || null;
        const gotBatch = parsed.batch?.best?.value || null;
        const expiryMatched = gotExpiry === tc.expectedExpiry;
        const batchMatched = gotBatch === tc.expectedBatch;

        report.push({
          id: tc.id,
          expiryExpected: tc.expectedExpiry,
          expiryGot: gotExpiry,
          expiryMatched,
          batchExpected: tc.expectedBatch,
          batchGot: gotBatch,
          batchMatched,
        });
      }
    } finally {
      await worker.terminate();
    }

    const totalFields = report.length * 2;
    const matchedFields = report.reduce(
      (sum, row) => sum + (row.expiryMatched ? 1 : 0) + (row.batchMatched ? 1 : 0),
      0
    );
    console.info('[OCR Real Node Integration Report]', JSON.stringify({ report, matchedFields, totalFields }));

    expect(matchedFields).toBe(totalFields);
  }, 45000);

  it('reads synthetic box front + strip back + noisy variant via real Tesseract worker, merges across sides, and logs per-field accuracy', async () => {
    const worker = await createWorker('eng', 1, {
      langPath: ocrAssetsDir,
      cacheMethod: 'none',
      gzip: true,
    });

    try {
      const boxFrontBuf = await buildSvgStripBuffer({
        width: 1100,
        height: 460,
        bg: '#ffffff',
        fg: '#0f172a',
        lines: [
          'Dolo 650',
          'Paracetamol Tablets IP 650 mg',
          '15 Tablets',
          'Mfd. by: ABC Pharma Ltd',
        ],
      });

      const stripBackBuf = await buildSvgStripBuffer({
        width: 1100,
        height: 440,
        bg: '#ffffff',
        fg: '#111827',
        lines: [
          'B.No. XY1234',
          'MFG 08/2025',
          'EXP 07/2027',
          'M.R.P. Rs. 30.00',
        ],
      });

      const noisyBuf = await buildSvgStripBuffer({
        width: 1100,
        height: 440,
        bg: '#e2e8f0',
        fg: '#1e293b',
        noiseOverlay: true,
        lines: [
          'Azithral 500',
          'Composition: Azithromycin IP 500 mg',
          'B.No. AZ902',
          'EXP 10/2027',
        ],
      });

      const extract = async (buf, idx, label) => {
        const res = await worker.recognize(buf, {}, { blocks: true });
        const lines = [];
        for (const b of res?.data?.blocks || []) {
          for (const p of b.paragraphs || []) {
            for (const l of p.lines || []) {
              lines.push({ text: l.text || '', confidence: l.confidence, bbox: l.bbox || null });
            }
          }
        }
        const parsed = parseMedicineText(
          { text: res?.data?.text || '', lines },
          { referenceYear: refDate.getUTCFullYear() }
        );
        return { rawText: res?.data?.text || '', parsed, photoIndex: idx, photoLabel: label };
      };

      const frontRes = await extract(boxFrontBuf, 0, 'Photo 1');
      const backRes = await extract(stripBackBuf, 1, 'Photo 2');
      const noisyRes = await extract(noisyBuf, 0, 'Noisy Photo');

      const merged = mergeParsedMedicineResults([frontRes, backRes]);

      const checks = [
        { field: 'name', expected: 'Dolo 650', got: merged.parsed.name?.best?.value ?? null },
        { field: 'strength', expected: '650 mg', got: merged.parsed.strength?.best?.value ?? null },
        { field: 'genericName', expected: 'Paracetamol', got: merged.parsed.genericName?.best?.value ?? null },
        { field: 'manufacturer', expected: 'ABC Pharma Ltd', got: merged.parsed.manufacturer?.best?.value ?? null },
        { field: 'medicineType', expected: 'tablet', got: merged.parsed.medicineType?.best?.value ?? null },
        { field: 'unitsPerPack', expected: 15, got: merged.parsed.unitsPerPack?.best?.value ?? null },
        { field: 'batch', expected: 'XY1234', got: merged.parsed.batch?.best?.value ?? null },
        { field: 'expiry', expected: '2027-07', got: merged.parsed.expiry?.best?.value ?? null },
        { field: 'manufacturing', expected: '2025-08', got: merged.parsed.manufacturing?.best?.value ?? null },
      ];

      const noisyChecks = [
        { field: 'name', expected: 'Azithral 500', got: noisyRes.parsed.name?.best?.value ?? null },
        { field: 'genericName', expected: 'Azithromycin', got: noisyRes.parsed.genericName?.best?.value ?? null },
        { field: 'batch', expected: 'AZ902', got: noisyRes.parsed.batch?.best?.value ?? null },
        { field: 'expiry', expected: '2027-10', got: noisyRes.parsed.expiry?.best?.value ?? null },
      ];

      console.info(
        '[OCR Synthetic Box+Strip Per-Field Accuracy]',
        JSON.stringify({ cleanMerged: checks, noisySingle: noisyChecks })
      );

      for (const row of checks) {
        expect(row.got).toBe(row.expected);
      }
      expect(noisyRes.parsed.batch?.best?.value).toBe('AZ902');
      expect(noisyRes.parsed.expiry?.best?.value).toBe('2027-10');
    } finally {
      await worker.terminate();
    }
  }, 60000);
});

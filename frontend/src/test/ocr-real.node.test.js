// @vitest-environment node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { describe, it, expect } from 'vitest';
import { createWorker } from 'tesseract.js';
import { parseMedicineText } from '../utils/ocr/parseMedicineText';
import {
  toGrayscaleRgba,
  stretchContrast,
  binarizeOtsu,
} from '../utils/ocr/preprocess';

const require = createRequire(import.meta.url);
const sharp = require('../../../backend/node_modules/sharp');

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
});

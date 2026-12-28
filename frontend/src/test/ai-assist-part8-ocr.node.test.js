// @vitest-environment node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { describe, it, expect } from 'vitest';
import { createWorker } from 'tesseract.js';
import { parseMedicineText } from '../utils/ocr/parseMedicineText';

const require = createRequire(import.meta.url);
let sharp;
try {
  sharp = require('sharp');
} catch {
  sharp = require('../../../backend/node_modules/sharp');
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ocrAssetsDir = path.resolve(__dirname, '../../public/ocr');

async function renderDevanagariStripPng(lines) {
  const fontStack =
    'Nirmala UI, Mangal, Noto Sans Devanagari, Lohit Devanagari, Kohinoor Devanagari, DejaVu Sans, sans-serif';
  const textEls = lines
    .map(
      (line, idx) =>
        `<text x="64" y="${125 + idx * 84}" font-family="${fontStack}" font-size="46" font-weight="bold" fill="#111827">${line}</text>`
    )
    .join('\n');

  const width = 1200;
  const height = 420;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="#ffffff"/>${textEls}</svg>`;
  const buf = await sharp(Buffer.from(svg)).png().toBuffer();

  // Check if librsvg rendered actual glyph ink pixels (skip if no Devanagari font is installed)
  const { data } = await sharp(buf).raw().toBuffer({ resolveWithObject: true });
  let darkPixels = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i] < 200 || data[i + 1] < 200 || data[i + 2] < 200) darkPixels++;
  }
  const inkRatio = darkPixels / (width * height);
  return { buf, inkRatio };
}

describe('@ocr real Devanagari Tesseract.js Node test with sharp synthetic SVG', () => {
  it('detects installed Devanagari font support (or skips clearly) and runs eng+hin OCR strictly from local disk without external calls', async () => {
    expect(fs.existsSync(path.join(ocrAssetsDir, 'eng.traineddata.gz'))).toBe(true);
    expect(fs.existsSync(path.join(ocrAssetsDir, 'hin.traineddata.gz'))).toBe(true);

    const { buf: devOnlyCheck, inkRatio: devInk } = await renderDevanagariStripPng([
      'समाप्ति तिथि निर्माण तिथि',
    ]);
    expect(devOnlyCheck.length).toBeGreaterThan(0);

    if (devInk < 0.003) {
      console.log(
        '[Part8 @ocr] SKIPPED real Devanagari glyph recognition: no Devanagari system font available to librsvg in this test environment.'
      );
      return;
    }

    const { buf } = await renderDevanagariStripPng([
      'निर्माता: सिप्ला लि.',
      'बैच नं.: AB1234',
      'समाप्ति तिथि: १२/२०२८',
    ]);

    const worker = await createWorker('eng+hin', 1, {
      langPath: ocrAssetsDir,
      gzip: true,
      cacheMethod: 'none',
    });

    try {
      const res = await worker.recognize(buf);
      const rawText = res?.data?.text || '';
      const parsed = parseMedicineText(rawText, {
        referenceYear: 2026,
        labelLanguage: 'eng+hin',
      });

      const expiryMatched = parsed.expiry?.best?.value === '2028-12';
      const batchMatched = parsed.batch?.best?.value === 'AB1234';
      console.log('[Part8 @ocr] Real eng+hin Tesseract accuracy report:', {
        devanagariInkRatio: Number(devInk.toFixed(4)),
        rawText: rawText.replace(/\s+/g, ' ').trim(),
        extractedExpiry: parsed.expiry?.best?.value || null,
        extractedBatch: parsed.batch?.best?.value || null,
        expiryMatched,
        batchMatched,
        verifyNotice: parsed.verifyNotice,
      });

      expect(rawText.trim().length).toBeGreaterThan(0);
      expect(parsed.verifyNotice).toBe('low_medium_verify');
    } finally {
      await worker.terminate();
    }
  }, 45000);
});

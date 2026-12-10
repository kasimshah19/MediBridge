import { describe, it, expect } from 'vitest';
import {
  validateOcrImageFile,
  computeTargetDimensions,
  toGrayscaleRgba,
  stretchContrast,
  computeOtsuThreshold,
  binarizeOtsu,
  sharpenGrayscaleRgba,
} from '../utils/ocr/preprocess';

describe('preprocess image helpers', () => {
  it('validates file MIME types and 8 MB size cap', () => {
    const validFile = { size: 500_000, type: 'image/jpeg', name: 'strip.jpg' };
    expect(validateOcrImageFile(validFile).ok).toBe(true);

    const tooLarge = { size: 9 * 1024 * 1024, type: 'image/jpeg', name: 'huge.jpg' };
    expect(validateOcrImageFile(tooLarge).ok).toBe(false);

    const badMime = { size: 10_000, type: 'application/pdf', name: 'doc.pdf' };
    expect(validateOcrImageFile(badMime).ok).toBe(false);
  });

  it('scales dimensions down above 2400px and up below 1000px while preserving aspect ratio', () => {
    expect(computeTargetDimensions(4000, 3000)).toMatchObject({ width: 1600, height: 1200 });
    expect(computeTargetDimensions(400, 200)).toMatchObject({ width: 1600, height: 800 });
    expect(computeTargetDimensions(1600, 1200)).toMatchObject({ width: 1600, height: 1200 });
  });

  it('converts RGBA pixels cleanly to luminance grayscale', () => {
    // Pixel 0: pure red (255,0,0), Pixel 1: pure white (255,255,255)
    const rgba = new Uint8ClampedArray([255, 0, 0, 255, 255, 255, 255, 255]);
    const out = toGrayscaleRgba(rgba);
    expect(out[0]).toBe(out[1]);
    expect(out[0]).toBe(out[2]);
    expect(out[0]).toBeGreaterThan(50);
    expect(out[0]).toBeLessThan(100);
    expect(out[4]).toBe(255);
    expect(out[5]).toBe(255);
  });

  it('stretches low-contrast grayscale pixels and computes Otsu binarization + invert', () => {
    // Bimodal low-contrast band: ~70..85 vs ~155..170
    const pixels = new Uint8ClampedArray(100 * 4);
    for (let i = 0; i < 100; i++) {
      const val = i < 50 ? 70 + (i % 15) : 155 + (i % 15);
      pixels[i * 4] = val;
      pixels[i * 4 + 1] = val;
      pixels[i * 4 + 2] = val;
      pixels[i * 4 + 3] = 255;
    }

    const stretched = stretchContrast(pixels);
    expect(stretched[0]).toBeLessThan(20);
    expect(stretched[99 * 4]).toBeGreaterThan(220);

    const threshold = computeOtsuThreshold(stretched);
    expect(threshold).toBeGreaterThan(30);
    expect(threshold).toBeLessThan(230);

    const normal = binarizeOtsu(stretched, false);
    const inverted = binarizeOtsu(stretched, true);
    expect(normal[0]).toBe(0);
    expect(normal[99 * 4]).toBe(255);
    expect(inverted[0]).toBe(255);
    expect(inverted[99 * 4]).toBe(0);
  });

  it('applies unsharp convolution sharpen without crashing on edges', () => {
    const w = 4;
    const h = 4;
    const data = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < w * h; i++) {
      const v = i === 5 ? 200 : 100;
      data[i * 4] = v;
      data[i * 4 + 1] = v;
      data[i * 4 + 2] = v;
      data[i * 4 + 3] = 255;
    }
    const sharpened = sharpenGrayscaleRgba(data, w, h);
    expect(sharpened.length).toBe(data.length);
    expect(sharpened[5 * 4]).toBeGreaterThanOrEqual(200);
  });
});

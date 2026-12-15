import sharp from 'sharp';
import env from '../config/env.js';
import {
  IMAGE_QUALITY_THRESHOLDS,
  analyzeGrayscalePixels,
} from '../utils/imageQualityCore.js';
import { runAssistiveHint } from '../utils/assistFailSafe.js';
import logger from '../utils/logger.js';

/**
 * Analyzes an uploaded image buffer on the server using sharp + calibrated thresholds.
 * Computes coarse `qualityFlags` (informational only; never blocks or rejects uploads).
 */
export async function analyzeImageBufferQuality(buffer) {
  const fallback = { ok: true, issues: [], metrics: null, qualityFlags: [] };
  if (!env.FEATURE_IMAGE_QUALITY) {
    return fallback;
  }
  if (!buffer || !Buffer.isBuffer(buffer) || buffer.length === 0) {
    return fallback;
  }

  return runAssistiveHint(
    async () => {
      const meta = await sharp(buffer).rotate().metadata();
      const origW = meta?.width || 0;
      const origH = meta?.height || 0;
      if (!origW || !origH) return fallback;

      const maxSide = IMAGE_QUALITY_THRESHOLDS.analysisMaxSidePx;
      const { data, info } = await sharp(buffer)
        .rotate()
        .resize({ width: maxSide, height: maxSide, fit: 'inside', withoutEnlargement: true })
        .grayscale()
        .raw()
        .toBuffer({ resolveWithObject: true });

      const result = analyzeGrayscalePixels({
        grayPixels: data,
        width: info.width,
        height: info.height,
        originalWidth: origW,
        originalHeight: origH,
      });

      return {
        ...result,
        qualityFlags: result.issues.map((i) => i.code),
      };
    },
    { fallback, label: 'image_quality', logger }
  );
}

export default {
  analyzeImageBufferQuality,
};

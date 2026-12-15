import {
  IMAGE_QUALITY_THRESHOLDS,
  QUALITY_ISSUE_CODES,
  analyzeGrayscalePixels,
} from './imageQualityCore';

export { IMAGE_QUALITY_THRESHOLDS, QUALITY_ISSUE_CODES, analyzeGrayscalePixels };

/**
 * Converts RGBA pixel buffer to 1-byte per pixel ITU-R BT.601 grayscale luminance.
 */
export function rgbaToGrayArray(rgba, pixelCount) {
  const gray = new Uint8Array(pixelCount);
  for (let i = 0; i < pixelCount; i++) {
    const base = i * 4;
    gray[i] = Math.round(
      0.299 * rgba[base] + 0.587 * rgba[base + 1] + 0.114 * rgba[base + 2]
    );
  }
  return gray;
}

async function decodeAndDownscaleFile(file, maxSide = IMAGE_QUALITY_THRESHOLDS.analysisMaxSidePx) {
  // Prefer createImageBitmap + OffscreenCanvas so decoding & resizing run off the main thread
  if (
    typeof createImageBitmap === 'function' &&
    typeof OffscreenCanvas === 'function'
  ) {
    const bitmap = await createImageBitmap(file);
    try {
      const origW = bitmap.width;
      const origH = bitmap.height;
      const scale = Math.min(1, maxSide / Math.max(1, origW, origH));
      const targetW = Math.max(1, Math.round(origW * scale));
      const targetH = Math.max(1, Math.round(origH * scale));
      const canvas = new OffscreenCanvas(targetW, targetH);
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(bitmap, 0, 0, targetW, targetH);
      const imageData = ctx.getImageData(0, 0, targetW, targetH);
      return {
        rgba: imageData.data,
        width: targetW,
        height: targetH,
        originalWidth: origW,
        originalHeight: origH,
      };
    } finally {
      if (typeof bitmap.close === 'function') {
        bitmap.close();
      }
    }
  }

  // Fallback for environments lacking OffscreenCanvas
  if (typeof document !== 'undefined' && typeof Image !== 'undefined' && typeof URL !== 'undefined') {
    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('Image load failed'));
        el.src = url;
      });
      const origW = img.naturalWidth || img.width || 0;
      const origH = img.naturalHeight || img.height || 0;
      const scale = Math.min(1, maxSide / Math.max(1, origW, origH));
      const targetW = Math.max(1, Math.round(origW * scale));
      const targetH = Math.max(1, Math.round(origH * scale));
      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, targetW, targetH);
      const imageData = ctx.getImageData(0, 0, targetW, targetH);
      return {
        rgba: imageData.data,
        width: targetW,
        height: targetH,
        originalWidth: origW,
        originalHeight: origH,
      };
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  return null;
}

/**
 * Pure client-side image quality check (~640px downscale, off-main-thread when OffscreenCanvas is available).
 * Never blocks or throws — returns `{ ok: true, issues: [], metrics: null }` on decode unavailability/failure.
 *
 * @param {File|Blob} file
 * @returns {Promise<{ ok: boolean, issues: Array<{ code: string, severity: 'warn'|'info', message: string }>, metrics: object|null }>}
 */
export async function analyzeImageQuality(file) {
  const safeFallback = { ok: true, issues: [], metrics: null };
  if (!file) return safeFallback;

  try {
    const decoded = await decodeAndDownscaleFile(file);
    if (!decoded || !decoded.rgba || decoded.width < 3 || decoded.height < 3) {
      return safeFallback;
    }
    const grayPixels = rgbaToGrayArray(decoded.rgba, decoded.width * decoded.height);
    return analyzeGrayscalePixels({
      grayPixels,
      width: decoded.width,
      height: decoded.height,
      originalWidth: decoded.originalWidth,
      originalHeight: decoded.originalHeight,
    });
  } catch {
    return safeFallback;
  }
}

export default {
  IMAGE_QUALITY_THRESHOLDS,
  QUALITY_ISSUE_CODES,
  rgbaToGrayArray,
  analyzeGrayscalePixels,
  analyzeImageQuality,
};

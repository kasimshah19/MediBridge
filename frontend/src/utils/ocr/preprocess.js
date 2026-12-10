export const MAX_OCR_FILE_SIZE_BYTES = 8 * 1024 * 1024; // 8 MB
export const ALLOWED_OCR_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

/**
 * Validates file type and size before running client-side OCR.
 */
export function validateOcrImageFile(file) {
  if (!file) {
    return { ok: false, error: 'Please choose or capture an image first.' };
  }
  const type = (file.type || '').toLowerCase();
  const name = (file.name || '').toLowerCase();
  const extOk = /\.(jpe?g|png|webp)$/.test(name);
  if (!ALLOWED_OCR_MIME_TYPES.includes(type) && !extOk) {
    return {
      ok: false,
      error: 'Unsupported file format. Please select a JPG, PNG, or WebP photo.',
    };
  }
  if (typeof file.size === 'number' && file.size > MAX_OCR_FILE_SIZE_BYTES) {
    return {
      ok: false,
      error: 'Image is larger than 8 MB. Please choose a smaller photo or compress it.',
    };
  }
  return { ok: true };
}

/**
 * Calculates scaled target dimensions targeting ~1600px on long side (never above 2400px).
 */
export function computeTargetDimensions(width, height, targetLongSide = 1600, maxLongSide = 2400) {
  const w = Math.max(1, Math.round(width || 1));
  const h = Math.max(1, Math.round(height || 1));
  const longSide = Math.max(w, h);
  const clampedTarget = Math.min(targetLongSide, maxLongSide);
  let scale = clampedTarget / longSide;
  if (Math.round(longSide * scale) > maxLongSide) {
    scale = maxLongSide / longSide;
  }
  return {
    width: Math.max(1, Math.round(w * scale)),
    height: Math.max(1, Math.round(h * scale)),
    scale,
  };
}

/**
 * Pure RGBA luminance grayscale conversion.
 */
export function toGrayscaleRgba(rgba) {
  const out = new Uint8ClampedArray(rgba.length);
  for (let i = 0; i < rgba.length; i += 4) {
    const lum = Math.round(0.299 * rgba[i] + 0.587 * rgba[i + 1] + 0.114 * rgba[i + 2]);
    out[i] = lum;
    out[i + 1] = lum;
    out[i + 2] = lum;
    out[i + 3] = rgba[i + 3] ?? 255;
  }
  return out;
}

/**
 * Linear contrast stretch between 2nd and 98th percentile luminance values.
 */
export function stretchContrast(grayRgba) {
  const hist = new Uint32Array(256);
  const pixelCount = Math.floor(grayRgba.length / 4);
  for (let i = 0; i < grayRgba.length; i += 4) {
    hist[grayRgba[i]]++;
  }

  const lowTarget = Math.floor(pixelCount * 0.02);
  const highTarget = Math.ceil(pixelCount * 0.98);
  let acc = 0;
  let minVal = 0;
  let maxVal = 255;

  for (let b = 0; b < 256; b++) {
    acc += hist[b];
    if (acc >= lowTarget) {
      minVal = b;
      break;
    }
  }
  acc = 0;
  for (let b = 255; b >= 0; b--) {
    acc += hist[b];
    if (pixelCount - acc <= highTarget) {
      maxVal = b;
      break;
    }
  }

  const out = new Uint8ClampedArray(grayRgba.length);
  const span = Math.max(1, maxVal - minVal);
  for (let i = 0; i < grayRgba.length; i += 4) {
    const stretched = Math.min(255, Math.max(0, Math.round(((grayRgba[i] - minVal) * 255) / span)));
    out[i] = stretched;
    out[i + 1] = stretched;
    out[i + 2] = stretched;
    out[i + 3] = grayRgba[i + 3] ?? 255;
  }
  return out;
}

/**
 * Computes optimal global Otsu threshold [0..255] from a grayscale RGBA buffer.
 */
export function computeOtsuThreshold(grayRgba) {
  const hist = new Uint32Array(256);
  const total = Math.floor(grayRgba.length / 4);
  if (total === 0) return 128;

  let sum = 0;
  for (let i = 0; i < grayRgba.length; i += 4) {
    const v = grayRgba[i];
    hist[v]++;
    sum += v;
  }

  let sumB = 0;
  let wB = 0;
  let maxVar = -1;
  let threshold = 128;

  for (let t = 0; t < 256; t++) {
    wB += hist[t];
    if (wB === 0) continue;
    const wF = total - wB;
    if (wF === 0) break;

    sumB += t * hist[t];
    const mB = sumB / wB;
    const mF = (sum - sumB) / wF;
    const betweenVar = wB * wF * (mB - mF) * (mB - mF);
    if (betweenVar > maxVar) {
      maxVar = betweenVar;
      threshold = t;
    }
  }

  return threshold;
}

/**
 * Mild 3x3 sharpening filter on grayscale RGBA data.
 */
export function sharpenGrayscaleRgba(grayRgba, width, height) {
  const out = new Uint8ClampedArray(grayRgba);
  if (width < 3 || height < 3) return out;

  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const idx = (y * width + x) * 4;
      const top = grayRgba[((y - 1) * width + x) * 4];
      const left = grayRgba[(y * width + (x - 1)) * 4];
      const right = grayRgba[(y * width + (x + 1)) * 4];
      const bottom = grayRgba[((y + 1) * width + x) * 4];
      const center = grayRgba[idx];
      const val = Math.min(255, Math.max(0, Math.round(3 * center - 0.5 * (top + left + right + bottom))));
      out[idx] = val;
      out[idx + 1] = val;
      out[idx + 2] = val;
    }
  }
  return out;
}

/**
 * Binarizes grayscale RGBA using Otsu threshold; optionally inverts for light-on-dark foil text.
 */
export function binarizeOtsu(grayRgba, invert = false) {
  const thresh = computeOtsuThreshold(grayRgba);
  const out = new Uint8ClampedArray(grayRgba.length);
  for (let i = 0; i < grayRgba.length; i += 4) {
    let isWhite = grayRgba[i] > thresh;
    if (invert) isWhite = !isWhite;
    const v = isWhite ? 255 : 0;
    out[i] = v;
    out[i + 1] = v;
    out[i + 2] = v;
    out[i + 3] = 255;
  }
  return out;
}

function makeCanvas(width, height) {
  if (typeof OffscreenCanvas !== 'undefined') {
    return new OffscreenCanvas(width, height);
  }
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

async function canvasToTesseractInput(canvas) {
  if (typeof OffscreenCanvas !== 'undefined' && canvas instanceof OffscreenCanvas && typeof canvas.convertToBlob === 'function') {
    return canvas.convertToBlob({ type: 'image/png' });
  }
  return canvas;
}

function rgbaToCanvas(rgba, width, height) {
  const canvas = makeCanvas(width, height);
  const ctx = canvas.getContext('2d');
  const imgData = ctx.createImageData(width, height);
  imgData.data.set(rgba);
  ctx.putImageData(imgData, 0, 0);
  return canvas;
}

export async function rotateCanvas90(sourceCanvas) {
  const canvas = makeCanvas(sourceCanvas.height, sourceCanvas.width);
  const ctx = canvas.getContext('2d');
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate(Math.PI / 2);
  ctx.drawImage(sourceCanvas, -sourceCanvas.width / 2, -sourceCanvas.height / 2);
  return canvasToTesseractInput(canvas);
}

async function decodeImageSource(source) {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(source, { imageOrientation: 'from-image' });
      return {
        drawable: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        cleanup: () => bitmap.close?.(),
      };
    } catch {
      // Fallback below if browser rejects options object or non-bitmap mock
    }
  }

  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = typeof source === 'string' ? source : URL.createObjectURL(source);
    img.onload = () => {
      if (typeof source !== 'string') URL.revokeObjectURL(url);
      resolve({ drawable: img, width: img.naturalWidth || img.width, height: img.naturalHeight || img.height, cleanup: () => {} });
    };
    img.onerror = () => {
      if (typeof source !== 'string') URL.revokeObjectURL(url);
      reject(new Error('Could not decode image for OCR preprocessing.'));
    };
    img.src = url;
  });
}

/**
 * Loads an image (honoring EXIF orientation), applies optional normalized crop [0..1],
 * scales long side to ~1600px (<= 2400px), and returns grayscale, binarized, and inverted canvases.
 */
export async function prepareOcrVariants(source, options = {}) {
  const { crop = null, targetLongSide = 1600, maxLongSide = 2400 } = options;
  const decoded = await decodeImageSource(source);

  try {
    const srcW = decoded.width;
    const srcH = decoded.height;
    const sx = crop ? Math.max(0, Math.round(crop.x * srcW)) : 0;
    const sy = crop ? Math.max(0, Math.round(crop.y * srcH)) : 0;
    const sw = crop ? Math.max(8, Math.round(crop.width * srcW)) : srcW;
    const sh = crop ? Math.max(8, Math.round(crop.height * srcH)) : srcH;

    const target = computeTargetDimensions(sw, sh, targetLongSide, maxLongSide);
    const workCanvas = makeCanvas(target.width, target.height);
    const ctx = workCanvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(decoded.drawable, sx, sy, sw, sh, 0, 0, target.width, target.height);

    const rawPixels = ctx.getImageData(0, 0, target.width, target.height).data;
    const gray = toGrayscaleRgba(rawPixels);
    const stretched = stretchContrast(gray);
    const sharpened = sharpenGrayscaleRgba(stretched, target.width, target.height);
    const bin = binarizeOtsu(sharpened, false);
    const inv = binarizeOtsu(sharpened, true);

    const grayscaleCanvas = rgbaToCanvas(sharpened, target.width, target.height);
    const binarizedCanvas = rgbaToCanvas(bin, target.width, target.height);
    const invertedCanvas = rgbaToCanvas(inv, target.width, target.height);

    return {
      width: target.width,
      height: target.height,
      rawGrayscaleCanvas: grayscaleCanvas,
      grayscaleCanvas: await canvasToTesseractInput(grayscaleCanvas),
      binarizedCanvas: await canvasToTesseractInput(binarizedCanvas),
      invertedCanvas: await canvasToTesseractInput(invertedCanvas),
    };
  } finally {
    decoded.cleanup();
  }
}

export default prepareOcrVariants;

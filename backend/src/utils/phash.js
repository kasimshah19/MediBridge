import sharp from 'sharp';

const MIN_PHASH_DIMENSION = 16;
const MIN_LUMA_VARIANCE = 4;

const SENSITIVE_RISK_KEYS = new Set([
  'riskAssessment',
  'riskReview',
  'riskReviewHistory',
  'phash',
  'phashChunks',
]);

/**
 * Compute a 64-bit difference hash (dHash) from an image buffer using sharp.
 * Skips tiny (< 16x16) or near-blank/solid images (variance < 4) by returning null.
 * Returns { phash: 16-char hex string | null, phashChunks: string[] }.
 */
export const computeDHashFromBuffer = async (buffer) => {
  if (!buffer || !Buffer.isBuffer(buffer) || buffer.length === 0) {
    return { phash: null, phashChunks: [] };
  }

  try {
    const metadata = await sharp(buffer).rotate().metadata();
    if (
      !metadata?.width ||
      !metadata?.height ||
      metadata.width < MIN_PHASH_DIMENSION ||
      metadata.height < MIN_PHASH_DIMENSION
    ) {
      return { phash: null, phashChunks: [] };
    }

    const { data, info } = await sharp(buffer)
      .rotate()
      .grayscale()
      .resize(9, 8, { fit: 'fill' })
      .raw()
      .toBuffer({ resolveWithObject: true });

    if (!data || data.length < 72 || info.width !== 9 || info.height !== 8) {
      return { phash: null, phashChunks: [] };
    }

    // Check luminance variance across the 72 pixels to skip flat/blank images.
    let sum = 0;
    for (let i = 0; i < data.length; i += 1) {
      sum += data[i];
    }
    const mean = sum / data.length;
    let sqDiffSum = 0;
    for (let i = 0; i < data.length; i += 1) {
      const diff = data[i] - mean;
      sqDiffSum += diff * diff;
    }
    const variance = sqDiffSum / data.length;
    if (variance < MIN_LUMA_VARIANCE) {
      return { phash: null, phashChunks: [] };
    }

    // 8 rows * 8 horizontal gradient comparisons = 64 bits
    let hashBigInt = 0n;
    for (let y = 0; y < 8; y += 1) {
      const rowOffset = y * 9;
      for (let x = 0; x < 8; x += 1) {
        const left = data[rowOffset + x];
        const right = data[rowOffset + x + 1];
        hashBigInt = (hashBigInt << 1n) | (left > right ? 1n : 0n);
      }
    }

    const phash = hashBigInt.toString(16).padStart(16, '0');
    const phashChunks = [
      phash.slice(0, 4),
      phash.slice(4, 8),
      phash.slice(8, 12),
      phash.slice(12, 16),
    ];

    return { phash, phashChunks };
  } catch {
    return { phash: null, phashChunks: [] };
  }
};

/**
 * Compute Hamming distance between two 16-char hexadecimal 64-bit hashes.
 */
export const hammingDistance = (hexA, hexB) => {
  if (
    typeof hexA !== 'string' ||
    typeof hexB !== 'string' ||
    hexA.length !== 16 ||
    hexB.length !== 16
  ) {
    return Infinity;
  }

  let xor = BigInt(`0x${hexA}`) ^ BigInt(`0x${hexB}`);
  let distance = 0;
  while (xor > 0n) {
    xor &= xor - 1n;
    distance += 1;
  }
  return distance;
};

/**
 * Defense-in-depth sanitizer removing riskAssessment, riskReview,
 * riskReviewHistory, phash, and phashChunks recursively from API payloads.
 */
export const stripRiskAndHashFields = (value, converted = false) => {
  if (value === null || value === undefined || typeof value !== 'object') {
    return value;
  }
  if (value instanceof Date || Buffer.isBuffer(value) || ArrayBuffer.isView(value)) {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((entry) => stripRiskAndHashFields(entry, false));
  }
  if (value._bsontype === 'ObjectId' || typeof value.toHexString === 'function') {
    return value;
  }
  if (!converted && typeof value.toObject === 'function') {
    return stripRiskAndHashFields(value.toObject(), true);
  }

  const sanitized = {};
  for (const [key, val] of Object.entries(value)) {
    if (SENSITIVE_RISK_KEYS.has(key)) {
      continue;
    }
    if (typeof val === 'function') {
      continue;
    }
    sanitized[key] = stripRiskAndHashFields(val, false);
  }
  return sanitized;
};

export default {
  computeDHashFromBuffer,
  hammingDistance,
  stripRiskAndHashFields,
};

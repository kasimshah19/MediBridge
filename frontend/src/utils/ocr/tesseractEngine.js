import { prepareOcrVariants, rotateCanvas90 } from './preprocess';
import { parseMedicineText, getConfidenceBand } from './parseMedicineText';

const OCR_TIMEOUT_MS = 40000;
const CHAR_WHITELIST = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789./:- ';

let sharedWorker = null;
let sharedProgressCb = null;

function formatWorkerStatus(msg) {
  const status = msg?.status || '';
  const pct = typeof msg?.progress === 'number' ? Math.round(msg.progress * 100) : null;
  if (/loading tesseract core|initializing|loading language/i.test(status)) {
    return {
      status,
      progress: pct ?? 15,
      label: pct !== null ? `Loading reader... ${pct}%` : 'Loading reader...',
    };
  }
  if (/recognizing/i.test(status)) {
    return {
      status,
      progress: pct ?? 50,
      label: pct !== null ? `Reading text... ${pct}%` : 'Reading text...',
    };
  }
  return {
    status: status || 'working',
    progress: pct ?? 10,
    label: status ? `${status}${pct !== null ? ` ${pct}%` : ''}` : 'Preparing image...',
  };
}

export async function terminateOcrWorker() {
  if (sharedWorker) {
    try {
      await sharedWorker.terminate();
    } catch {
      // Ignore cleanup errors
    }
    sharedWorker = null;
  }
}

let swRegistrationPromise = null;

async function ensureOcrServiceWorker() {
  if (
    typeof window === 'undefined' ||
    !('serviceWorker' in navigator) ||
    !window.isSecureContext
  ) {
    return;
  }
  if (!swRegistrationPromise) {
    swRegistrationPromise = navigator.serviceWorker
      .register('/ocr-sw.js', { scope: '/' })
      .then(async () => {
        await Promise.race([
          navigator.serviceWorker.ready,
          new Promise((resolve) => setTimeout(resolve, 1500)),
        ]);
        if (!navigator.serviceWorker.controller) {
          await new Promise((resolve) => {
            const timer = setTimeout(resolve, 600);
            navigator.serviceWorker.addEventListener(
              'controllerchange',
              () => {
                clearTimeout(timer);
                resolve();
              },
              { once: true }
            );
          });
        }
      })
      .catch(() => {});
  }
  await swRegistrationPromise;
}

async function getOrCreateWorker(onProgress) {
  sharedProgressCb = onProgress || null;
  if (sharedWorker) return sharedWorker;

  await ensureOcrServiceWorker();

  const { createWorker } = await import('tesseract.js');
  const origin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'http://localhost';

  sharedWorker = await createWorker('eng', 1, {
    workerPath: `${origin}/ocr/worker.min.js`,
    corePath: `${origin}/ocr`,
    langPath: `${origin}/ocr`,
    gzip: true,
    cacheMethod: 'write',
    logger: (m) => {
      if (sharedProgressCb) {
        sharedProgressCb(formatWorkerStatus(m));
      }
    },
  });

  return sharedWorker;
}

function mergeParsedResults(results) {
  const expiryAll = [];
  const mfgAll = [];
  const batchAll = [];
  const rawChunks = [];

  for (const r of results) {
    if (r.rawText?.trim()) rawChunks.push(r.rawText.trim());
    if (r.parsed?.expiry?.candidates) expiryAll.push(...r.parsed.expiry.candidates);
    if (r.parsed?.manufacturing?.candidates) mfgAll.push(...r.parsed.manufacturing.candidates);
    if (r.parsed?.batch?.candidates) batchAll.push(...r.parsed.batch.candidates);
  }

  const dedupe = (list) => {
    const map = new Map();
    for (const item of list) {
      const existing = map.get(item.value);
      if (!existing || item.confidence > existing.confidence) {
        map.set(item.value, item);
      }
    }
    return Array.from(map.values())
      .sort((a, b) => b.confidence - a.confidence)
      .map((c) => ({ ...c, band: getConfidenceBand(c.confidence) }));
  };

  const expiryCands = dedupe(expiryAll);
  const mfgCands = dedupe(mfgAll);
  const batchCands = dedupe(batchAll);
  const warnings = [];
  if (expiryCands.length === 0 && mfgCands.length === 0 && batchCands.length === 0) {
    warnings.push('No date or batch found');
  } else {
    if (expiryCands.length === 0) warnings.push('Expiry date not detected');
    if (batchCands.length === 0) warnings.push('Batch number not detected');
  }

  return {
    rawText: Array.from(new Set(rawChunks)).join('\n---\n'),
    parsed: {
      expiry: { candidates: expiryCands, best: expiryCands[0] || null },
      manufacturing: { candidates: mfgCands, best: mfgCands[0] || null },
      batch: { candidates: batchCands, best: batchCands[0] || null },
      warnings,
    },
  };
}

function extractLinesFromTesseractResult(data) {
  const lines = Array.isArray(data?.lines)
    ? data.lines.map((l) => ({ text: l.text || '', confidence: l.confidence }))
    : undefined;
  return { text: data?.text || '', lines };
}

/**
 * Runs sequential multi-pass on-device OCR with timeout, cancel support, and single reusable worker.
 */
export async function runOnDeviceOcr(file, options = {}) {
  const { crop = null, onProgress = null, signal = null, timeoutMs = OCR_TIMEOUT_MS } = options;

  let cancelled = false;
  let timedOut = false;

  const abortHandler = () => {
    cancelled = true;
    terminateOcrWorker();
  };

  if (signal?.aborted) {
    throw Object.assign(new Error('Scan cancelled by user.'), { code: 'OCR_CANCELLED' });
  }
  signal?.addEventListener('abort', abortHandler, { once: true });

  const timeoutHandle = setTimeout(() => {
    timedOut = true;
    terminateOcrWorker();
  }, timeoutMs);

  try {
    onProgress?.({ status: 'preparing', progress: 5, label: 'Preparing photo...' });
    const variants = await prepareOcrVariants(file, { crop });
    if (cancelled) throw Object.assign(new Error('Scan cancelled.'), { code: 'OCR_CANCELLED' });

    const worker = await getOrCreateWorker(onProgress);
    if (cancelled) throw Object.assign(new Error('Scan cancelled.'), { code: 'OCR_CANCELLED' });

    const passOutputs = [];
    const runPass = async (canvas, psm, whitelist = '') => {
      if (cancelled || timedOut) return null;
      await worker.setParameters({
        tessedit_pageseg_mode: String(psm),
        tessedit_char_whitelist: whitelist,
      });
      const res = await worker.recognize(canvas);
      const normalized = extractLinesFromTesseractResult(res?.data);
      const parsed = parseMedicineText(normalized);
      passOutputs.push({ rawText: normalized.text, parsed });
      return parsed;
    };

    // Pass 1: Enhanced grayscale with sparse text PSM 11
    const p1 = await runPass(variants.grayscaleCanvas, 11, '');
    const bothHigh =
      p1?.expiry?.best?.band === 'high' && p1?.batch?.best?.band === 'high';

    // Pass 2: Binarized Otsu + character whitelist focused on batch/date codes (PSM 6)
    if (!bothHigh && !cancelled && !timedOut) {
      const p2 = await runPass(variants.binarizedCanvas, 6, CHAR_WHITELIST);
      const merged12 = mergeParsedResults(passOutputs).parsed;

      // Pass 3: Inverted binarized for light foil-embossed text on dark backgrounds
      if (
        (!merged12.expiry.best || !merged12.batch.best) &&
        !cancelled &&
        !timedOut
      ) {
        await runPass(variants.invertedCanvas, 11, '');
      }

      const merged123 = mergeParsedResults(passOutputs).parsed;
      // Pass 4: 90-degree rotated grayscale retry if confidence is still very low or empty
      if (
        ((!merged123.expiry.best && !merged123.batch.best) ||
          ((merged123.expiry.best?.confidence || 0) < 0.5 &&
            (merged123.batch.best?.confidence || 0) < 0.5)) &&
        !cancelled &&
        !timedOut &&
        p2 !== null
      ) {
        const rotated = await rotateCanvas90(
          variants.rawGrayscaleCanvas || variants.grayscaleCanvas
        );
        await runPass(rotated, 11, '');
      }
    }

    if (timedOut) {
      throw Object.assign(
        new Error('Reading took too long (40s timeout). Try cropping closer to the batch and expiry area or entering manually.'),
        { code: 'OCR_TIMEOUT' }
      );
    }
    if (cancelled) {
      throw Object.assign(new Error('Scan cancelled.'), { code: 'OCR_CANCELLED' });
    }

    const merged = mergeParsedResults(passOutputs);
    return {
      engine: 'device',
      rawText: merged.rawText,
      parsed: merged.parsed,
      passesRun: passOutputs.length,
    };
  } catch (err) {
    if (timedOut || err?.code === 'OCR_TIMEOUT') {
      throw Object.assign(
        new Error('Reading took too long (40s timeout). Try cropping closer or enter the details manually.'),
        { code: 'OCR_TIMEOUT' }
      );
    }
    if (cancelled || err?.code === 'OCR_CANCELLED') {
      throw Object.assign(new Error('Scan cancelled.'), { code: 'OCR_CANCELLED' });
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      throw Object.assign(
        new Error('Offline reader files could not be loaded. Reconnect once to cache the reader, or enter details manually.'),
        { code: 'OCR_OFFLINE_UNCACHED' }
      );
    }
    throw err;
  } finally {
    clearTimeout(timeoutHandle);
    signal?.removeEventListener('abort', abortHandler);
    sharedProgressCb = null;
  }
}

export default {
  runOnDeviceOcr,
  terminateOcrWorker,
};

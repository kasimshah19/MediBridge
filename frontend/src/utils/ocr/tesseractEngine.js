import { prepareOcrVariants, rotateCanvas90 } from './preprocess';
import {
  parseMedicineText,
  mergeParsedMedicineResults,
} from './parseMedicineText';

const OCR_TIMEOUT_MS = 40000;
const CHAR_WHITELIST = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789./:- ';

export const SUPPORTED_OCR_LABEL_LANGUAGES = ['eng', 'eng+hin', 'eng+mar'];
export const OCR_LANGUAGE_PACKS = {
  eng: { code: 'eng', extraLang: null, extraMb: '0 MB', totalMb: '2.8 MB' },
  'eng+hin': { code: 'eng+hin', extraLang: 'hin', extraMb: '1.3 MB', totalMb: '4.1 MB' },
  'eng+mar': { code: 'eng+mar', extraLang: 'mar', extraMb: '1.9 MB', totalMb: '4.7 MB' },
};

let sharedWorker = null;
let sharedWorkerLang = 'eng';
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
    sharedWorkerLang = 'eng';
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
  // If the primary MediBridge PWA service worker (/sw.js) already controls or is registered on '/',
  // do not replace it with the legacy /ocr-sw.js because /sw.js caches /ocr/* with CacheFirst.
  try {
    const existingReg = await navigator.serviceWorker.getRegistration('/');
    if (existingReg || navigator.serviceWorker.controller) {
      return;
    }
  } catch {
    // ignore lookup error and fall back gracefully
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

async function getOrCreateWorker(onProgress, labelLanguage = 'eng') {
  const resolvedLang = SUPPORTED_OCR_LABEL_LANGUAGES.includes(labelLanguage)
    ? labelLanguage
    : 'eng';
  sharedProgressCb = onProgress || null;
  if (sharedWorker && sharedWorkerLang === resolvedLang) return sharedWorker;
  if (sharedWorker && sharedWorkerLang !== resolvedLang) {
    await terminateOcrWorker();
  }

  await ensureOcrServiceWorker();

  const { createWorker } = await import('tesseract.js');
  const origin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'http://localhost';

  sharedWorker = await createWorker(resolvedLang, 1, {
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
  sharedWorkerLang = resolvedLang;

  return sharedWorker;
}

function mergeParsedResults(results) {
  return mergeParsedMedicineResults(
    results.map((r) => ({
      ...r,
      photoIndex: 0,
      photoLabel: 'Photo 1',
    }))
  );
}

function extractLinesFromTesseractResult(data) {
  let lines;
  if (Array.isArray(data?.lines) && data.lines.length > 0) {
    lines = data.lines.map((l) => ({
      text: l.text || '',
      confidence: l.confidence,
      bbox: l.bbox || null,
    }));
  } else if (Array.isArray(data?.blocks) && data.blocks.length > 0) {
    const collected = [];
    for (const block of data.blocks) {
      for (const para of block.paragraphs || []) {
        for (const line of para.lines || []) {
          collected.push({
            text: line.text || '',
            confidence: line.confidence,
            bbox: line.bbox || null,
          });
        }
      }
    }
    if (collected.length > 0) lines = collected;
  }
  return { text: data?.text || '', lines };
}

/**
 * Runs sequential multi-pass on-device OCR with timeout, cancel support, and single reusable worker.
 */
export async function runOnDeviceOcr(file, options = {}) {
  const {
    crop = null,
    onProgress = null,
    signal = null,
    timeoutMs = OCR_TIMEOUT_MS,
    labelLanguage = 'eng',
  } = options;
  const resolvedLang = SUPPORTED_OCR_LABEL_LANGUAGES.includes(labelLanguage)
    ? labelLanguage
    : 'eng';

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

    const worker = await getOrCreateWorker(onProgress, resolvedLang);
    if (cancelled) throw Object.assign(new Error('Scan cancelled.'), { code: 'OCR_CANCELLED' });

    const passOutputs = [];
    const runPass = async (canvas, psm, whitelist = '') => {
      if (cancelled || timedOut) return null;
      await worker.setParameters({
        tessedit_pageseg_mode: String(psm),
        tessedit_char_whitelist: whitelist,
      });
      const res = await worker.recognize(canvas, {}, { blocks: true });
      const normalized = extractLinesFromTesseractResult(res?.data);
      const parsed = parseMedicineText(normalized, { labelLanguage: resolvedLang });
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
      labelLanguage: resolvedLang,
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

/**
 * Runs sequential OCR across 1..3 packaging photos reusing one worker and merging results.
 */
export async function runMultiPhotoOnDeviceOcr(photoItems = [], options = {}) {
  const list = Array.isArray(photoItems) ? photoItems.slice(0, 3) : [];
  if (list.length === 0) return null;
  const {
    onProgress = null,
    signal = null,
    timeoutMs = OCR_TIMEOUT_MS,
    labelLanguage = 'eng',
  } = options;
  const resolvedLang = SUPPORTED_OCR_LABEL_LANGUAGES.includes(labelLanguage)
    ? labelLanguage
    : 'eng';

  const perPhotoOutputs = [];
  for (let i = 0; i < list.length; i++) {
    if (signal?.aborted) {
      throw Object.assign(new Error('Scan cancelled by user.'), { code: 'OCR_CANCELLED' });
    }
    const entry = list[i];
    const file = entry?.file || entry;
    const crop = entry?.crop || null;
    const total = list.length;
    const photoLabel = total > 1 ? `Reading photo ${i + 1} of ${total}...` : null;

    const single = await runOnDeviceOcr(file, {
      crop,
      signal,
      timeoutMs,
      labelLanguage: resolvedLang,
      onProgress: (info) => {
        if (!onProgress) return;
        const innerPct = Number(info?.progress ?? 0);
        const overallPct = Math.round(((i + innerPct / 100) / total) * 100);
        onProgress({
          ...info,
          progress: overallPct,
          label: photoLabel ? `${photoLabel} (${innerPct}%)` : info?.label,
          photoIndex: i,
          totalPhotos: total,
        });
      },
    });

    perPhotoOutputs.push({
      rawText: single.rawText,
      parsed: single.parsed,
      photoIndex: i,
      photoLabel: entry?.label || `Photo ${i + 1}`,
      thumbnailUrl: entry?.thumbnailUrl || null,
    });
  }

  const merged = mergeParsedMedicineResults(perPhotoOutputs);
  return {
    engine: 'device',
    labelLanguage: resolvedLang,
    rawText: merged.rawText,
    parsed: merged.parsed,
    photoCount: perPhotoOutputs.length,
    perPhotoOutputs,
  };
}

export default {
  runOnDeviceOcr,
  runMultiPhotoOnDeviceOcr,
  terminateOcrWorker,
};

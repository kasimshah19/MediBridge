import { useCallback, useEffect, useRef, useState } from 'react';
import { getAvailableEngines, getEngineById } from '../utils/ocr/engines';
import { terminateOcrWorker } from '../utils/ocr/tesseractEngine';
import { mergeParsedMedicineResults } from '../utils/ocr/parseMedicineText';

const EMPTY_FIELD = { candidates: [], best: null };

function normalizeFields(parsed = {}) {
  return {
    name: parsed.name || EMPTY_FIELD,
    strength: parsed.strength || EMPTY_FIELD,
    genericName: parsed.genericName || EMPTY_FIELD,
    manufacturer: parsed.manufacturer || EMPTY_FIELD,
    medicineType: parsed.medicineType || EMPTY_FIELD,
    unitsPerPack: parsed.unitsPerPack || EMPTY_FIELD,
    suggestedUnit: parsed.suggestedUnit || EMPTY_FIELD,
    storageCondition: parsed.storageCondition || EMPTY_FIELD,
    prescriptionOnly: parsed.prescriptionOnly || { ...EMPTY_FIELD, restrictedWarning: null },
    expiry: parsed.expiry || EMPTY_FIELD,
    manufacturing: parsed.manufacturing || EMPTY_FIELD,
    batch: parsed.batch || EMPTY_FIELD,
  };
}

export function formatOcrEngineResult(ocrOutput, engineId = 'device', photoThumbs = []) {
  const parsed = ocrOutput?.parsed || {};
  const fields = normalizeFields(parsed);

  const expiryBest = fields.expiry.best;
  const mfgBest = fields.manufacturing.best;
  const batchBest = fields.batch.best;
  const warningsList = Array.isArray(parsed.warnings) ? parsed.warnings : [];

  const confidenceScores = Object.values(fields)
    .map((f) => f?.best?.confidence ?? 0)
    .filter((c) => c > 0);
  const topBand =
    expiryBest?.band ||
    batchBest?.band ||
    fields.name.best?.band ||
    (confidenceScores[0] >= 0.8 ? 'high' : confidenceScores[0] >= 0.5 ? 'medium' : 'low');

  return {
    // Full structured fields map (each `{ candidates, best }`)
    fields,
    // Legacy flat convenience properties kept for backwards compatibility
    expiryDate: expiryBest?.value || null,
    expiryConfidence: expiryBest?.confidence ?? 0,
    manufacturingDate: mfgBest?.value || null,
    mfgConfidence: mfgBest?.confidence ?? 0,
    batchNumber: batchBest?.value || null,
    batchCandidates: (fields.batch.candidates || []).map((c) => c.value),
    batchConfidence: batchBest?.confidence ?? 0,
    confidence: topBand,
    restrictedWarning: fields.prescriptionOnly?.restrictedWarning || null,
    notes: warningsList.length > 0 ? warningsList.join(' ') : null,
    rawText: ocrOutput?.rawText || '',
    photoThumbs,
    engine: engineId,
    labelLanguage: parsed.labelLanguage || ocrOutput?.labelLanguage || 'eng',
    verifyNotice:
      parsed.verifyNotice ||
      ((parsed.labelLanguage || ocrOutput?.labelLanguage || 'eng') !== 'eng'
        ? 'low_medium_verify'
        : null),
  };
}

/**
 * Manages OCR engine lookup, worker lifecycle, progress tracking, cancellation,
 * single & multi-photo scans, and parsed suggestion adaptation without leaving leaked workers behind.
 */
export function useOcrEngine(config = {}) {
  const abortControllerRef = useRef(null);
  const availableEngines = getAvailableEngines(config);
  const [selectedEngineId, setSelectedEngineId] = useState(
    availableEngines[0]?.id || 'device'
  );
  const [labelLanguage, setLabelLanguage] = useState('eng');
  const [scanning, setScanning] = useState(false);
  const [progressInfo, setProgressInfo] = useState({ pct: 0, label: '' });
  const [errorMessage, setErrorMessage] = useState('');
  const [scanResult, setScanResult] = useState(null);

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
      terminateOcrWorker().catch(() => {});
    };
  }, []);

  const cancelScan = useCallback(async () => {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    await terminateOcrWorker().catch(() => {});
    setScanning(false);
    setProgressInfo({ pct: 0, label: '' });
  }, []);

  const reset = useCallback(async () => {
    await cancelScan();
    setErrorMessage('');
    setScanResult(null);
  }, [cancelScan]);

  const runScan = useCallback(
    async (fileOrItems, { crop = null, maxPhotos = 3, labelLanguage: overrideLang = null } = {}) => {
      const effectiveLabelLang = overrideLang || labelLanguage || 'eng';
      const limit = Math.max(1, Math.min(6, Number(maxPhotos) || 3));
      const items = Array.isArray(fileOrItems)
        ? fileOrItems.filter((x) => Boolean(x?.file || x)).slice(0, limit)
        : fileOrItems
          ? [{ file: fileOrItems, crop, label: 'Photo 1', thumbnailUrl: null }]
          : [];

      if (items.length === 0) return null;

      const engine = getEngineById(selectedEngineId);
      setErrorMessage('');
      setScanResult(null);
      setScanning(true);
      setProgressInfo({
        pct: 10,
        label: items.length > 1 ? `Reading photo 1 of ${items.length}...` : 'Loading reader...',
      });

      const controller = new AbortController();
      abortControllerRef.current = controller;

      try {
        let ocrOutput;
        if (items.length === 1) {
          const single = items[0];
          const res = await engine.run(single.file || single, {
            crop: single.crop ?? crop,
            signal: controller.signal,
            labelLanguage: effectiveLabelLang,
            onProgress: ({ progress, label }) => {
              const pct = Math.max(5, Math.min(99, Math.round(progress || 0)));
              setProgressInfo({
                pct,
                label: label || `Reading text... ${pct}%`,
              });
            },
          });
          // Tag single-photo candidates with Photo 1 metadata cleanly
          ocrOutput = mergeParsedMedicineResults([
            {
              rawText: res?.rawText || '',
              parsed: res?.parsed || {},
              photoIndex: 0,
              photoLabel: single.label || 'Photo 1',
              thumbnailUrl: single.thumbnailUrl || null,
            },
          ]);
        } else {
          // Sequential multi-photo OCR using engine.runMultiPhoto or sequentially falling back to engine.run
          const perPhotoOutputs = [];
          for (let i = 0; i < items.length; i++) {
            if (controller.signal.aborted) {
              throw Object.assign(new Error('Scan cancelled by user.'), { code: 'OCR_CANCELLED' });
            }
            const entry = items[i];
            const total = items.length;
            setProgressInfo({
              pct: Math.max(5, Math.round((i / total) * 100)),
              label: `Reading photo ${i + 1} of ${total}...`,
            });
            const res = await engine.run(entry.file || entry, {
              crop: entry.crop || null,
              signal: controller.signal,
              labelLanguage: effectiveLabelLang,
              onProgress: ({ progress }) => {
                const inner = Number(progress || 0);
                const overall = Math.max(5, Math.min(99, Math.round(((i + inner / 100) / total) * 100)));
                setProgressInfo({
                  pct: overall,
                  label: `Reading photo ${i + 1} of ${total}... ${Math.round(inner)}%`,
                });
              },
            });
            perPhotoOutputs.push({
              rawText: res?.rawText || '',
              parsed: res?.parsed || {},
              photoIndex: i,
              photoLabel: entry.label || `Photo ${i + 1}`,
              thumbnailUrl: entry.thumbnailUrl || null,
            });
          }
          ocrOutput = mergeParsedMedicineResults(perPhotoOutputs);
        }

        const photoThumbs = items.map((item, idx) => ({
          label: item.label || `Photo ${idx + 1}`,
          thumbnailUrl: item.thumbnailUrl || null,
        }));
        const formatted = formatOcrEngineResult(ocrOutput, engine.id, photoThumbs);
        setScanResult(formatted);
        return formatted;
      } catch (err) {
        if (err?.code === 'OCR_CANCELLED' || err?.name === 'AbortError') {
          return null;
        }
        setErrorMessage(
          err?.message ||
            'Could not read the photo clearly on this device. Try cropping around the date and batch or enter details manually.'
        );
        return null;
      } finally {
        setScanning(false);
        abortControllerRef.current = null;
      }
    },
    [selectedEngineId, labelLanguage]
  );

  return {
    availableEngines,
    selectedEngineId,
    setSelectedEngineId,
    labelLanguage,
    setLabelLanguage,
    scanning,
    progressInfo,
    errorMessage,
    setErrorMessage,
    scanResult,
    setScanResult,
    runScan,
    cancelScan,
    reset,
  };
}

export default useOcrEngine;

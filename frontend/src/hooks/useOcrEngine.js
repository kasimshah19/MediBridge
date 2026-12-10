import { useCallback, useEffect, useRef, useState } from 'react';
import { getAvailableEngines, getEngineById } from '../utils/ocr/engines';
import { terminateOcrWorker } from '../utils/ocr/tesseractEngine';

/**
 * Manages OCR engine lookup, worker lifecycle, progress tracking, cancellation,
 * and parsed suggestion adaptation without leaving leaked workers behind.
 */
export function useOcrEngine(config = {}) {
  const abortControllerRef = useRef(null);
  const availableEngines = getAvailableEngines(config);
  const [selectedEngineId, setSelectedEngineId] = useState(
    availableEngines[0]?.id || 'device'
  );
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
    async (file, { crop = null } = {}) => {
      if (!file) return null;
      const engine = getEngineById(selectedEngineId);
      setErrorMessage('');
      setScanResult(null);
      setScanning(true);
      setProgressInfo({ pct: 10, label: 'Loading reader...' });

      const controller = new AbortController();
      abortControllerRef.current = controller;

      try {
        const ocrOutput = await engine.run(file, {
          crop,
          signal: controller.signal,
          onProgress: ({ progress, label }) => {
            const pct = Math.max(5, Math.min(99, Math.round(progress || 0)));
            setProgressInfo({
              pct,
              label: label || `Reading text... ${pct}%`,
            });
          },
        });

        const parsed = ocrOutput?.parsed || {};
        const expiryBest = parsed.expiry?.best || null;
        const mfgBest = parsed.manufacturing?.best || null;
        const batchBest = parsed.batch?.best || null;
        const warningsList = Array.isArray(parsed.warnings) ? parsed.warnings : [];

        const formatted = {
          expiryDate: expiryBest?.value || null,
          expiryConfidence: expiryBest?.confidence ?? 0,
          manufacturingDate: mfgBest?.value || null,
          mfgConfidence: mfgBest?.confidence ?? 0,
          batchNumber: batchBest?.value || null,
          batchCandidates: (parsed.batch?.candidates || []).map((c) => c.value),
          batchConfidence: batchBest?.confidence ?? 0,
          confidence: expiryBest?.band || batchBest?.band || 'low',
          notes: warningsList.length > 0 ? warningsList.join(' ') : null,
          rawText: ocrOutput?.rawText || '',
          engine: engine.id,
        };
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
    [selectedEngineId]
  );

  return {
    availableEngines,
    selectedEngineId,
    setSelectedEngineId,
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

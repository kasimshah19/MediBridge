import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Camera,
  Image as ImageIcon,
  ScanText,
  Sparkles,
  XCircle,
  AlertCircle,
  Lightbulb,
} from 'lucide-react';
import Modal from '../ui/Modal';
import Button from '../ui/Button';
import Spinner from '../ui/Spinner';
import CropBox from './CropBox';
import EngineNote from './EngineNote';
import OcrResultCard from './OcrResultCard';
import { validateOcrImageFile } from '../../utils/ocr/preprocess';
import { runOnDeviceOcr, terminateOcrWorker } from '../../utils/ocr/tesseractEngine';
import { scanMedicineWithGemini } from '../../api/ocr.api';

/**
 * Scanner modal supporting on-device Tesseract OCR (default, 100% free & local)
 * and optional explicitly-consented Gemini Cloud Vision when configured by the server.
 */
export default function OcrScanPanel({
  open,
  onClose,
  onApply,
  existingValues = {},
  config = {},
  initialFile = null,
  allowAttachAsMedicinePhoto = true,
  itemLabel = 'medicine packaging',
}) {
  const cameraInputRef = useRef(null);
  const galleryInputRef = useRef(null);
  const abortControllerRef = useRef(null);

  const [selectedFile, setSelectedFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [cropRect, setCropRect] = useState(null);
  const [useAsMedicinePhoto, setUseAsMedicinePhoto] = useState(allowAttachAsMedicinePhoto);
  const [engine, setEngine] = useState('device');
  const [geminiConsent, setGeminiConsent] = useState(false);

  const [scanning, setScanning] = useState(false);
  const [progressInfo, setProgressInfo] = useState({ pct: 0, label: '' });
  const [errorMessage, setErrorMessage] = useState('');
  const [cameraFallbackNotice, setCameraFallbackNotice] = useState('');
  const [scanResult, setScanResult] = useState(null);

  const geminiAvailable = Boolean(config?.ocr?.geminiAvailable);
  const saveData =
    typeof navigator !== 'undefined' && Boolean(navigator.connection?.saveData);

  // Clean up object URLs and worker on unmount / close
  useEffect(() => {
    if (!open) {
      abortControllerRef.current?.abort();
      abortControllerRef.current = null;
      terminateOcrWorker().catch(() => {});
      setScanning(false);
      setErrorMessage('');
      setScanResult(null);
      setCameraFallbackNotice('');
      setCropRect(null);
      setEngine('device');
      setGeminiConsent(false);
    }
  }, [open]);

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
      terminateOcrWorker().catch(() => {});
    };
  }, []);

  // Load initialFile when opened from Step 2 uploaded photo thumbnail
  useEffect(() => {
    if (!open) return;
    if (initialFile) {
      const check = validateOcrImageFile(initialFile);
      if (!check.ok) {
        setErrorMessage(check.error);
        return;
      }
      setSelectedFile(initialFile);
      setUseAsMedicinePhoto(false);
      setCropRect(null);
      setScanResult(null);
      setErrorMessage('');
    } else {
      setSelectedFile(null);
      setUseAsMedicinePhoto(allowAttachAsMedicinePhoto);
    }
  }, [open, initialFile, allowAttachAsMedicinePhoto]);

  // Create and revoke preview object URL
  useEffect(() => {
    if (!selectedFile) {
      setPreviewUrl('');
      return undefined;
    }
    const url = URL.createObjectURL(selectedFile);
    setPreviewUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [selectedFile]);

  const handleFileChosen = (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const validation = validateOcrImageFile(file);
    if (!validation.ok) {
      setErrorMessage(validation.error);
      return;
    }

    setErrorMessage('');
    setCameraFallbackNotice('');
    setScanResult(null);
    setCropRect(null);
    setSelectedFile(file);
    setUseAsMedicinePhoto(allowAttachAsMedicinePhoto);
  };

  const handleOpenCamera = async () => {
    setCameraFallbackNotice('');
    if (typeof navigator !== 'undefined' && navigator.permissions?.query) {
      try {
        const perm = await navigator.permissions.query({ name: 'camera' });
        if (perm?.state === 'denied') {
          setCameraFallbackNotice(
            'Camera permission was denied in your browser. Please use "Choose from gallery" instead.'
          );
          return;
        }
      } catch {
        // Ignore permissions query not supported for camera
      }
    }
    cameraInputRef.current?.click();
  };

  const handleCancelScan = async () => {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    await terminateOcrWorker().catch(() => {});
    setScanning(false);
    setProgressInfo({ pct: 0, label: '' });
  };

  const startDeviceScan = async (fileToScan = selectedFile) => {
    if (!fileToScan) return;
    setErrorMessage('');
    setScanResult(null);
    setScanning(true);
    setProgressInfo({ pct: 10, label: 'Loading reader...' });

    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      const ocrOutput = await runOnDeviceOcr(fileToScan, {
        crop: cropRect,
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

      setScanResult({
        expiryDate: expiryBest?.value || null,
        expiryConfidence: expiryBest?.confidence ?? 0,
        manufacturingDate: mfgBest?.value || null,
        batchNumber: batchBest?.value || null,
        batchCandidates: (parsed.batch?.candidates || []).map((c) => c.value),
        batchConfidence: batchBest?.confidence ?? 0,
        confidence: expiryBest?.band || batchBest?.band || 'low',
        notes: warningsList.length > 0 ? warningsList.join(' ') : null,
        rawText: ocrOutput?.rawText || '',
        engine: 'device',
      });
    } catch (err) {
      if (err?.name === 'AbortError' || err?.message === 'OCR_CANCELLED') {
        return;
      }
      setErrorMessage(
        err?.message ||
          'Could not read the photo cleanly on this device. Try cropping around the date/batch or enter manually.'
      );
    } finally {
      setScanning(false);
      abortControllerRef.current = null;
    }
  };

  const startGeminiScan = async () => {
    if (!selectedFile || !geminiConsent) return;
    setErrorMessage('');
    setScanResult(null);
    setScanning(true);
    setProgressInfo({ pct: 45, label: 'Sending stripped preview to Cloud Vision...' });

    try {
      const response = await scanMedicineWithGemini(selectedFile, true);
      const data = response?.data || {};
      setScanResult({
        expiryDate: data.expiryDate || null,
        manufacturingDate: data.manufacturingDate || null,
        batchNumber: data.batchNumber || null,
        batchCandidates: data.batchNumber ? [data.batchNumber] : [],
        confidence: data.confidence || 'medium',
        notes: data.notes || null,
        rawText: '',
        engine: 'gemini',
      });
    } catch (err) {
      const serverMsg =
        err?.response?.data?.message ||
        'Cloud vision could not process this photo right now.';
      setErrorMessage(
        `${serverMsg} Switching back to the free on-device reader is recommended.`
      );
    } finally {
      setScanning(false);
    }
  };

  const handleRunScan = () => {
    if (engine === 'gemini') {
      startGeminiScan();
    } else {
      startDeviceScan(selectedFile);
    }
  };

  const handleApplySuggestion = (suggestion) => {
    onApply({
      expiryDate: suggestion.expiryDate || null,
      manufacturingDate: suggestion.manufacturingDate || null,
      batchNumber: suggestion.batchNumber || null,
      engine: suggestion.engine || engine,
      attachFile:
        allowAttachAsMedicinePhoto && useAsMedicinePhoto ? selectedFile : null,
    });
    onClose();
  };

  return (
    <Modal
      isOpen={open}
      onClose={() => {
        handleCancelScan();
        onClose();
      }}
      title={`Scan packaging details (${itemLabel})`}
      maxWidth="max-w-2xl"
    >
      <div className="space-y-4">
        {/* Helpful tips box */}
        <div className="p-3 rounded-xl bg-teal-50/70 border border-teal-200 text-xs text-teal-900 flex items-start gap-2.5">
          <Lightbulb size={16} className="text-teal-700 mt-0.5 flex-shrink-0" />
          <div className="space-y-0.5">
            <p className="font-semibold">Tips for clear reading:</p>
            <p className="text-teal-800">
              Hold the phone steady, good light, fill the frame with the printed batch and expiry area. Flat surfaces read better than curved ones.
            </p>
          </div>
        </div>

        {/* File / Camera Controls */}
        {!initialFile && (
          <div className="flex flex-wrap items-center gap-2.5">
            <input
              ref={cameraInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              capture="environment"
              onChange={handleFileChosen}
              className="hidden"
              data-testid="ocr-camera-input"
            />
            <input
              ref={galleryInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={handleFileChosen}
              className="hidden"
              data-testid="ocr-gallery-input"
            />

            <Button
              type="button"
              variant="outline"
              onClick={handleOpenCamera}
              disabled={scanning}
              className="min-h-[44px]"
            >
              <Camera size={16} />
              Take photo
            </Button>

            <Button
              type="button"
              variant="outline"
              onClick={() => galleryInputRef.current?.click()}
              disabled={scanning}
              className="min-h-[44px]"
            >
              <ImageIcon size={16} />
              Choose from gallery
            </Button>
          </div>
        )}

        {cameraFallbackNotice && (
          <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-2">
            <AlertCircle size={15} className="text-amber-700 mt-0.5 flex-shrink-0" />
            <span>{cameraFallbackNotice}</span>
          </div>
        )}

        {/* Engine Switcher (Only when Gemini is configured on backend) */}
        {geminiAvailable && selectedFile && (
          <div className="p-3 rounded-xl border border-slate-200 bg-slate-50 space-y-2.5 text-xs">
            <p className="font-semibold text-slate-800">Choose reading engine:</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <label
                className={`flex items-start gap-2 p-2.5 rounded-lg border cursor-pointer ${
                  engine === 'device'
                    ? 'bg-white border-teal-600 ring-1 ring-teal-600'
                    : 'bg-white border-slate-200'
                }`}
              >
                <input
                  type="radio"
                  name="ocr-engine"
                  value="device"
                  checked={engine === 'device'}
                  onChange={() => {
                    setEngine('device');
                    setErrorMessage('');
                  }}
                  disabled={scanning}
                  className="mt-0.5 text-teal-700"
                />
                <div>
                  <span className="font-semibold text-slate-900 block">
                    On-device reader (Free)
                  </span>
                  <span className="text-slate-500 text-[11px]">
                    Default. Photo never leaves your phone or computer.
                  </span>
                </div>
              </label>

              <label
                className={`flex items-start gap-2 p-2.5 rounded-lg border cursor-pointer ${
                  engine === 'gemini'
                    ? 'bg-white border-teal-600 ring-1 ring-teal-600'
                    : 'bg-white border-slate-200'
                }`}
              >
                <input
                  type="radio"
                  name="ocr-engine"
                  value="gemini"
                  checked={engine === 'gemini'}
                  onChange={() => {
                    setEngine('gemini');
                    setGeminiConsent(false);
                    setErrorMessage('');
                  }}
                  disabled={scanning}
                  className="mt-0.5 text-teal-700"
                />
                <div>
                  <span className="font-semibold text-slate-900 flex items-center gap-1">
                    <Sparkles size={12} className="text-sky-600" />
                    Use Gemini (more accurate)
                  </span>
                  <span className="text-slate-500 text-[11px]">
                    Optional for faint foil stamps. Daily cap applies.
                  </span>
                </div>
              </label>
            </div>

            {engine === 'gemini' && (
              <label className="flex items-start gap-2 p-2.5 rounded-lg bg-white border border-sky-200 text-[11px] text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={geminiConsent}
                  onChange={(e) => setGeminiConsent(e.target.checked)}
                  disabled={scanning}
                  className="mt-0.5 rounded border-slate-300 text-teal-700"
                />
                <span>
                  My photo will be sent to Google&apos;s Gemini service to read the text. Do not include people or personal information in the photo.{' '}
                  <Link
                    to="/privacy"
                    target="_blank"
                    rel="noreferrer"
                    className="text-teal-700 underline font-medium"
                  >
                    Read privacy details
                  </Link>
                </span>
              </label>
            )}
          </div>
        )}

        {/* Selected image + crop tool */}
        {selectedFile && previewUrl && (
          <div className="space-y-3">
            <CropBox imageSrc={previewUrl} cropRect={cropRect} onChange={setCropRect} />

            {allowAttachAsMedicinePhoto && (
              <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={useAsMedicinePhoto}
                  onChange={(e) => setUseAsMedicinePhoto(e.target.checked)}
                  disabled={scanning}
                  className="rounded border-slate-300 text-teal-700 focus:ring-teal-600"
                />
                <span>Also use this photo as the medicine photo in Step 2</span>
              </label>
            )}

            {/* Scan / Cancel controls */}
            {!scanning ? (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Button
                  type="button"
                  onClick={handleRunScan}
                  disabled={engine === 'gemini' && !geminiConsent}
                  className="min-h-[44px]"
                >
                  <ScanText size={16} />
                  {engine === 'gemini'
                    ? 'Read with Gemini'
                    : scanResult
                      ? 'Scan again'
                      : 'Read text'}
                </Button>

                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={onClose}
                >
                  Cancel
                </Button>
              </div>
            ) : (
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-medium text-slate-800 flex items-center gap-2">
                    <Spinner size="sm" />
                    {progressInfo.label || 'Reading text...'}
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={handleCancelScan}
                    className="text-rose-700 border-rose-200 hover:bg-rose-50"
                  >
                    <XCircle size={14} />
                    Cancel
                  </Button>
                </div>
                <div className="w-full h-2 rounded-full bg-slate-200 overflow-hidden">
                  <div
                    className="h-full bg-teal-700 transition-all duration-200"
                    style={{ width: `${progressInfo.pct || 15}%` }}
                  />
                </div>
              </div>
            )}
          </div>
        )}

        {/* Errors & Automatic fallback suggestion */}
        {errorMessage && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 space-y-2">
            <div className="flex items-start gap-2">
              <AlertCircle size={15} className="text-rose-600 mt-0.5 flex-shrink-0" />
              <span>{errorMessage}</span>
            </div>
            {engine === 'gemini' && selectedFile && !scanning && (
              <div className="pl-6">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setEngine('device');
                    setErrorMessage('');
                    startDeviceScan(selectedFile);
                  }}
                >
                  Use free on-device reader instead
                </Button>
              </div>
            )}
          </div>
        )}

        {/* OCR Result card */}
        {scanResult && !scanning && (
          <OcrResultCard
            result={scanResult}
            existingValues={existingValues}
            onApply={handleApplySuggestion}
            onRetry={() => {
              setScanResult(null);
              handleRunScan();
            }}
            onEnterManually={() => {
              setScanResult(null);
              onClose();
            }}
          />
        )}

        {/* Honest accuracy & privacy footer */}
        <EngineNote engine={engine} saveData={saveData} />
      </div>
    </Modal>
  );
}

import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Camera,
  Image as ImageIcon,
  ScanText,
  XCircle,
  AlertCircle,
  Lightbulb,
  Plus,
  Trash2,
} from 'lucide-react';
import Modal from '../ui/Modal';
import Button from '../ui/Button';
import Spinner from '../ui/Spinner';
import CropBox from './CropBox';
import EngineNote from './EngineNote';
import OcrResultCard from './OcrResultCard';
import ImageQualityNotice from '../donations/ImageQualityNotice';
import { validateOcrImageFile } from '../../utils/ocr/preprocess';
import { analyzeImageQuality } from '../../utils/imageQuality';
import { useFeatureEnabled } from '../../hooks/usePublicConfig';
import { useOcrEngine } from '../../hooks/useOcrEngine';

const MAX_SCAN_PHOTOS = 3;
const OCR_LANGUAGE_PACK_INFO = {
  eng: { code: 'eng', extraMb: '0 MB', totalMb: '2.8 MB' },
  'eng+hin': { code: 'eng+hin', extraMb: '1.3 MB', totalMb: '4.1 MB' },
  'eng+mar': { code: 'eng+mar', extraMb: '1.9 MB', totalMb: '4.7 MB' },
};

/**
 * On-device packaging photo scanner modal powered strictly by Tesseract.js Web Worker OCR.
 * Supports up to 3 packaging sides (e.g., box front + strip back) merged sequentially.
 */
export default function OcrScanPanel({
  open,
  onClose,
  onApply,
  existingValues = {},
  config = {},
  initialFile = null,
  initialFiles = null,
  allowAttachAsMedicinePhoto = true,
  itemLabel = '',
}) {
  const { t } = useTranslation('donor');
  const resolvedItemLabel = itemLabel || t('ocr.scanPanel.defaultItemLabel');
  const cameraInputRef = useRef(null);
  const galleryInputRef = useRef(null);
  const appendSideRef = useRef(false);

  const [photoQueue, setPhotoQueue] = useState([]); // [{ id, file, url, crop, label }]
  const [activeIndex, setActiveIndex] = useState(0);
  const [useAsMedicinePhoto, setUseAsMedicinePhoto] = useState(allowAttachAsMedicinePhoto);
  const [cameraFallbackNotice, setCameraFallbackNotice] = useState('');
  const { enabled: imageQualityEnabled } = useFeatureEnabled('imageQuality');
  const { enabled: labelLangEnabled } = useFeatureEnabled('labelLang');
  const { enabled: categoriesEnabled } = useFeatureEnabled('categories');
  const [qualityById, setQualityById] = useState({});
  const [dismissedQualityById, setDismissedQualityById] = useState({});

  useEffect(() => {
    if (!open) {
      setQualityById({});
      setDismissedQualityById({});
    }
  }, [open]);

  useEffect(() => {
    if (!imageQualityEnabled || photoQueue.length === 0) return;
    let cancelled = false;
    for (const entry of photoQueue) {
      if (!entry?.id || !entry?.file || entry.id in qualityById) continue;
      analyzeImageQuality(entry.file).then((res) => {
        if (cancelled) return;
        setQualityById((prev) => (entry.id in prev ? prev : { ...prev, [entry.id]: res }));
      });
    }
    return () => {
      cancelled = true;
    };
  }, [photoQueue, imageQualityEnabled, qualityById]);

  const {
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
  } = useOcrEngine(config);

  const conn = typeof navigator !== 'undefined' ? navigator.connection : null;
  const saveData = Boolean(conn?.saveData);
  const isSlowConnection =
    conn?.effectiveType === 'slow-2g' || conn?.effectiveType === '2g';

  // Revoke any created object URLs cleanly on unmount/reset
  const photoQueueRef = useRef([]);
  photoQueueRef.current = photoQueue;

  useEffect(() => {
    return () => {
      photoQueueRef.current.forEach((p) => {
        if (p?.url) URL.revokeObjectURL(p.url);
      });
    };
  }, []);

  // Reset panel state cleanly & terminate active worker when closed
  useEffect(() => {
    if (!open) {
      reset();
      setCameraFallbackNotice('');
      setPhotoQueue((prev) => {
        prev.forEach((p) => {
          if (p?.url) URL.revokeObjectURL(p.url);
        });
        return [];
      });
      setActiveIndex(0);
    }
  }, [open, reset]);

  // Load initialFile / initialFiles when launched from Step 2 photo thumbnails
  useEffect(() => {
    if (!open) return;

    const incoming = Array.isArray(initialFiles) && initialFiles.length > 0
      ? initialFiles.slice(0, MAX_SCAN_PHOTOS)
      : initialFile
        ? [initialFile]
        : [];

    if (incoming.length > 0) {
      const entries = [];
      for (let i = 0; i < incoming.length; i++) {
        const f = incoming[i]?.file || incoming[i];
        const check = validateOcrImageFile(f);
        if (!check.ok) {
          setErrorMessage(check.error);
          return;
        }
        entries.push({
          id: `init_${Date.now()}_${i}`,
          file: f,
          url: URL.createObjectURL(f),
          crop: null,
          label: incoming[i]?.label || t('ocr.scanPanel.photoLabel', { num: i + 1 }),
        });
      }
      setPhotoQueue((prev) => {
        prev.forEach((p) => p?.url && URL.revokeObjectURL(p.url));
        return entries;
      });
      setActiveIndex(0);
      setUseAsMedicinePhoto(false);
      setScanResult(null);
      setErrorMessage('');
    } else {
      setPhotoQueue((prev) => {
        prev.forEach((p) => p?.url && URL.revokeObjectURL(p.url));
        return [];
      });
      setActiveIndex(0);
      setUseAsMedicinePhoto(allowAttachAsMedicinePhoto);
    }
  }, [open, initialFile, initialFiles, allowAttachAsMedicinePhoto, setErrorMessage, setScanResult]);

  const handleFileChosen = (e) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;

    const file = files[0];
    const validation = validateOcrImageFile(file);
    if (!validation.ok) {
      setErrorMessage(validation.error);
      return;
    }

    setErrorMessage('');
    setCameraFallbackNotice('');
    setScanResult(null);

    if (appendSideRef.current && photoQueue.length > 0 && photoQueue.length < MAX_SCAN_PHOTOS) {
      const nextIdx = photoQueue.length;
      const newEntry = {
        id: `side_${Date.now()}_${nextIdx}`,
        file,
        url: URL.createObjectURL(file),
        crop: null,
        label: t('ocr.scanPanel.photoLabel', { num: nextIdx + 1 }),
      };
      setPhotoQueue((prev) => [...prev, newEntry]);
      setActiveIndex(nextIdx);
    } else {
      const firstEntry = {
        id: `main_${Date.now()}`,
        file,
        url: URL.createObjectURL(file),
        crop: null,
        label: t('ocr.scanPanel.photoLabel', { num: 1 }),
      };
      setPhotoQueue((prev) => {
        prev.forEach((p) => p?.url && URL.revokeObjectURL(p.url));
        return [firstEntry];
      });
      setActiveIndex(0);
      setUseAsMedicinePhoto(allowAttachAsMedicinePhoto);
    }
    appendSideRef.current = false;
  };

  const handleTriggerAddSide = () => {
    if (photoQueue.length >= MAX_SCAN_PHOTOS) return;
    appendSideRef.current = true;
    galleryInputRef.current?.click();
  };

  const handleRemoveSide = (idx) => {
    setScanResult(null);
    setPhotoQueue((prev) => {
      const target = prev[idx];
      if (target?.url) URL.revokeObjectURL(target.url);
      const next = prev
        .filter((_, i) => i !== idx)
        .map((p, newIdx) => ({ ...p, label: t('ocr.scanPanel.photoLabel', { num: newIdx + 1 }) }));
      setActiveIndex((cur) => Math.max(0, Math.min(cur, next.length - 1)));
      return next;
    });
  };

  const handleCropChange = (newCrop) => {
    setPhotoQueue((prev) =>
      prev.map((p, idx) => (idx === activeIndex ? { ...p, crop: newCrop } : p))
    );
  };

  const handleOpenCamera = async () => {
    appendSideRef.current = false;
    setCameraFallbackNotice('');
    if (typeof navigator !== 'undefined' && navigator.permissions?.query) {
      try {
        const perm = await navigator.permissions.query({ name: 'camera' });
        if (perm?.state === 'denied') {
          setCameraFallbackNotice(t('ocr.scanPanel.cameraDenied'));
          return;
        }
      } catch {
        // Ignore browsers that do not support camera query
      }
    }
    cameraInputRef.current?.click();
  };

  const effectiveLabelLanguage = labelLangEnabled ? labelLanguage : 'eng';
  const langPack = OCR_LANGUAGE_PACK_INFO[effectiveLabelLanguage] || OCR_LANGUAGE_PACK_INFO.eng;

  const handleRunScan = () => {
    if (photoQueue.length === 0) return;
    runScan(
      photoQueue.map((p) => ({
        file: p.file,
        crop: p.crop,
        label: p.label,
        thumbnailUrl: p.url,
      })),
      { labelLanguage: effectiveLabelLanguage }
    );
  };

  const handleApplySuggestion = (suggestion) => {
    const filesToAttach =
      allowAttachAsMedicinePhoto && useAsMedicinePhoto
        ? photoQueue.map((p) => p.file).filter(Boolean)
        : [];
    onApply({
      ...suggestion,
      attachFile: filesToAttach[0] || null,
      attachFiles: filesToAttach,
    });
    onClose();
  };

  const activePhoto = photoQueue[activeIndex] || null;

  return (
    <Modal
      isOpen={open}
      onClose={onClose}
      title={t('ocr.scanPanel.modalTitle', { item: resolvedItemLabel })}
      size="lg"
    >
      <div className="space-y-4">
        <EngineNote
          engines={availableEngines}
          selectedEngineId={selectedEngineId}
          onSelectEngine={setSelectedEngineId}
        />

        {labelLangEnabled && (
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="ocr-label-language-select"
                className="text-xs font-semibold text-slate-700"
              >
                {t('ocr.scanPanel.labelLanguageTitle')}
              </label>
              <select
                id="ocr-label-language-select"
                data-testid="ocr-label-language-select"
                value={effectiveLabelLanguage}
                onChange={(e) => setLabelLanguage(e.target.value)}
                disabled={scanning}
                className="text-xs rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-slate-800"
              >
                <option value="eng">{t('ocr.scanPanel.langOptions.eng')}</option>
                <option value="eng+hin">{t('ocr.scanPanel.langOptions.eng+hin')}</option>
                <option value="eng+mar">{t('ocr.scanPanel.langOptions.eng+mar')}</option>
              </select>
            </div>
            {effectiveLabelLanguage !== 'eng' && (
              <div
                data-testid="ocr-lang-download-notice"
                className="rounded-lg bg-amber-50 border border-amber-200 p-2.5 text-[11px] text-amber-950 space-y-1 leading-relaxed"
              >
                <p>
                  {t('ocr.scanPanel.langDownloadNotice', {
                    extraSize: langPack.extraMb,
                    totalSize: langPack.totalMb,
                  })}
                </p>
                <p className="font-medium text-amber-900">
                  {t('ocr.scanPanel.langMeteredWarning')}
                </p>
                <p className="text-amber-800">{t('ocr.scanPanel.langHonestyNote')}</p>
              </div>
            )}
          </div>
        )}

        {(saveData || isSlowConnection) && (
          <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900">
            {t('ocr.scanPanel.bandwidthWarn')}
          </div>
        )}

        {/* Hidden file inputs */}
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

        {/* Capture buttons */}
        {!initialFile && !(Array.isArray(initialFiles) && initialFiles.length > 0) && (
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="primary"
              size="sm"
              onClick={handleOpenCamera}
              disabled={scanning}
              className="min-h-[44px]"
            >
              <Camera size={15} />
              {t('ocr.scanPanel.takePhoto')}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                appendSideRef.current = false;
                galleryInputRef.current?.click();
              }}
              disabled={scanning}
              className="min-h-[44px]"
            >
              <ImageIcon size={15} />
              {t('ocr.scanPanel.chooseGallery')}
            </Button>
            {photoQueue.length >= 1 && photoQueue.length < MAX_SCAN_PHOTOS && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleTriggerAddSide}
                disabled={scanning}
                className="min-h-[44px] border-teal-600 text-teal-800 hover:bg-teal-50"
              >
                <Plus size={15} />
                {t('ocr.scanPanel.addSide', { count: photoQueue.length, max: MAX_SCAN_PHOTOS })}
              </Button>
            )}
          </div>
        )}

        {cameraFallbackNotice && (
          <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900">
            {cameraFallbackNotice}
          </div>
        )}

        {/* Tips */}
        <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-600 flex items-start gap-2">
          <Lightbulb size={15} className="text-teal-700 shrink-0 mt-0.5" />
          <span>
            <strong>{t('ocr.scanPanel.tipPrefix')}</strong> {t('ocr.scanPanel.tipBody')}
          </span>
        </div>

        {/* Multi-photo queue thumbnails */}
        {photoQueue.length > 0 && (
          <div className="flex flex-wrap items-center gap-2" aria-label={t('ocr.scanPanel.queuedAria')}>
            {photoQueue.map((entry, idx) => (
              <div
                key={entry.id}
                className={`relative flex items-center gap-2 pl-1.5 pr-2 py-1 rounded-xl border text-xs transition-colors ${
                  idx === activeIndex
                    ? 'border-teal-600 bg-teal-50 text-teal-900'
                    : 'border-slate-200 bg-white text-slate-700'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setActiveIndex(idx)}
                  className="flex items-center gap-2 text-left"
                >
                  <img
                    src={entry.url}
                    alt={entry.label}
                    className="w-9 h-7 object-cover rounded border border-slate-200"
                  />
                  <span className="font-medium">{entry.label}</span>
                </button>
                {photoQueue.length > 1 && !scanning && (
                  <button
                    type="button"
                    aria-label={t('ocr.scanPanel.removeAria', { label: entry.label })}
                    onClick={() => handleRemoveSide(idx)}
                    className="text-slate-400 hover:text-rose-600 p-0.5"
                  >
                    <Trash2 size={12} />
                  </button>
                )}
              </div>
            ))}
          </div>
        )}

        {/* Selected Photo Preview + Crop */}
        {activePhoto?.url && !scanResult && (
          <div className="space-y-3">
            <CropBox
              imageUrl={activePhoto.url}
              crop={activePhoto.crop}
              onChange={handleCropChange}
            />

            {allowAttachAsMedicinePhoto && (
              <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={useAsMedicinePhoto}
                  onChange={(e) => setUseAsMedicinePhoto(e.target.checked)}
                  className="rounded border-slate-300 text-teal-700 focus:ring-teal-600"
                />
                <span>
                  {photoQueue.length > 1
                    ? t('ocr.scanPanel.useAsPhotoMulti')
                    : t('ocr.scanPanel.useAsPhotoSingle')}
                </span>
              </label>
            )}

            {imageQualityEnabled &&
              activePhoto &&
              !dismissedQualityById[activePhoto.id] &&
              qualityById[activePhoto.id]?.issues?.length > 0 && (
                <ImageQualityNotice
                  issues={qualityById[activePhoto.id].issues}
                  isOcrContext
                  onRetake={() => handleRemoveSide(activeIndex)}
                  onUseAnyway={() =>
                    setDismissedQualityById((prev) => ({
                      ...prev,
                      [activePhoto.id]: true,
                    }))
                  }
                />
              )}

            {!scanning && (
              <div className="flex flex-wrap items-center justify-end gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={onClose}
                >
                  {t('ocr.scanPanel.enterManually')}
                </Button>
                <Button
                  type="button"
                  onClick={handleRunScan}
                  className="min-h-[44px]"
                >
                  <ScanText size={16} />
                  {photoQueue.length > 1
                    ? t('ocr.scanPanel.readAll', { count: photoQueue.length })
                    : t('ocr.scanPanel.readText')}
                </Button>
              </div>
            )}
          </div>
        )}

        {/* Active Scan Progress */}
        {scanning && (
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
            <div className="flex items-center justify-between text-xs font-medium text-slate-700">
              <span className="flex items-center gap-2">
                <Spinner size="sm" />
                {progressInfo.label || t('ocr.scanPanel.readingDefault')}
              </span>
              <span className="font-mono">{progressInfo.pct}%</span>
            </div>
            <div className="w-full h-2 rounded-full bg-slate-200 overflow-hidden">
              <div
                className="h-full bg-teal-600 transition-all duration-200"
                style={{ width: `${Math.max(8, progressInfo.pct)}%` }}
              />
            </div>
            <div className="flex justify-end">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={cancelScan}
              >
                <XCircle size={14} />
                {t('ocr.scanPanel.cancelScan')}
              </Button>
            </div>
          </div>
        )}

        {/* Scan Error State */}
        {errorMessage && (
          <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-900 space-y-2">
            <div className="flex items-start gap-2">
              <AlertCircle size={15} className="text-rose-600 shrink-0 mt-0.5" />
              <span>{errorMessage}</span>
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" size="sm" variant="outline" onClick={onClose}>
                {t('ocr.scanPanel.enterManually')}
              </Button>
            </div>
          </div>
        )}

        {/* Scan Result Verification Card */}
        {scanResult && !scanning && (
          <OcrResultCard
            result={scanResult}
            existingValues={existingValues}
            categoriesEnabled={categoriesEnabled}
            onApply={handleApplySuggestion}
            onRetry={() => {
              setScanResult(null);
              handleRunScan();
            }}
            canAddAnotherSide={photoQueue.length < MAX_SCAN_PHOTOS}
            onAddAnotherSide={() => {
              handleTriggerAddSide();
            }}
            onEnterManually={onClose}
          />
        )}
      </div>
    </Modal>
  );
}

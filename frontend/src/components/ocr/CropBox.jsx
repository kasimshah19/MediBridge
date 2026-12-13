import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Crop, Maximize2 } from 'lucide-react';

/**
 * Lightweight canvas crop selector allowing the donor to drag a rectangle around printed text,
 * with "Scan whole photo" as the default mode.
 */
export default function CropBox({ imageSrc, cropRect, onChange }) {
  const { t } = useTranslation('donor');
  const containerRef = useRef(null);
  const imgRef = useRef(null);
  const [cropMode, setCropMode] = useState(Boolean(cropRect));
  const [dragStart, setDragStart] = useState(null);
  const [naturalSize, setNaturalSize] = useState({ width: 0, height: 0 });

  useEffect(() => {
    setCropMode(Boolean(cropRect));
  }, [cropRect]);

  const toNormalizedCoords = (clientX, clientY) => {
    const el = containerRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    const x = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    const y = Math.min(1, Math.max(0, (clientY - rect.top) / rect.height));
    return { x, y };
  };

  const handlePointerDown = (e) => {
    if (!cropMode) return;
    const pt = toNormalizedCoords(e.clientX, e.clientY);
    if (!pt) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    setDragStart(pt);
    onChange({ x: pt.x, y: pt.y, width: 0.02, height: 0.02, normalized: true });
  };

  const handlePointerMove = (e) => {
    if (!cropMode || !dragStart) return;
    const pt = toNormalizedCoords(e.clientX, e.clientY);
    if (!pt) return;
    const x = Math.min(dragStart.x, pt.x);
    const y = Math.min(dragStart.y, pt.y);
    const width = Math.max(0.05, Math.abs(pt.x - dragStart.x));
    const height = Math.max(0.05, Math.abs(pt.y - dragStart.y));
    onChange({ x, y, width, height, normalized: true });
  };

  const handlePointerUp = () => {
    if (!dragStart) return;
    setDragStart(null);
  };

  const handleSelectWhole = () => {
    setCropMode(false);
    setDragStart(null);
    onChange(null);
  };

  const handleEnableCrop = () => {
    setCropMode(true);
    if (!cropRect) {
      onChange({ x: 0.1, y: 0.25, width: 0.8, height: 0.4, normalized: true });
    }
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex rounded-xl border border-slate-200 p-0.5 bg-slate-50">
          <button
            type="button"
            onClick={handleSelectWhole}
            className={`min-h-[44px] px-3 py-1.5 text-xs font-medium rounded-lg inline-flex items-center gap-1.5 transition-colors ${
              !cropMode
                ? 'bg-teal-700 text-white shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Maximize2 size={14} />
            {t('ocr.cropBox.scanWhole')}
          </button>
          <button
            type="button"
            onClick={handleEnableCrop}
            className={`min-h-[44px] px-3 py-1.5 text-xs font-medium rounded-lg inline-flex items-center gap-1.5 transition-colors ${
              cropMode
                ? 'bg-teal-700 text-white shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Crop size={14} />
            {t('ocr.cropBox.cropArea')}
          </button>
        </div>

        {naturalSize.width > 0 && (
          <span className="text-[11px] text-slate-500">
            {cropMode
              ? t('ocr.cropBox.dragHint')
              : t('ocr.cropBox.fullImage', { width: naturalSize.width, height: naturalSize.height })}
          </span>
        )}
      </div>

      {imageSrc && (
        <div
          ref={containerRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          className={`relative rounded-xl overflow-hidden border border-slate-200 bg-slate-900/5 select-none max-h-64 flex items-center justify-center ${
            cropMode ? 'cursor-crosshair touch-none' : ''
          }`}
        >
          <img
            ref={imgRef}
            src={imageSrc}
            alt={t('ocr.cropBox.previewAlt')}
            onLoad={(e) =>
              setNaturalSize({
                width: e.currentTarget.naturalWidth,
                height: e.currentTarget.naturalHeight,
              })
            }
            className="max-h-64 w-auto object-contain pointer-events-none select-none"
            draggable={false}
          />

          {cropMode && cropRect && (
            <div
              data-testid="ocr-crop-selection"
              className="absolute border-2 border-teal-500 bg-teal-500/15 shadow-[0_0_0_9999px_rgba(15,23,42,0.4)] pointer-events-none"
              style={{
                left: `${cropRect.x * 100}%`,
                top: `${cropRect.y * 100}%`,
                width: `${cropRect.width * 100}%`,
                height: `${cropRect.height * 100}%`,
              }}
            />
          )}
        </div>
      )}
    </div>
  );
}

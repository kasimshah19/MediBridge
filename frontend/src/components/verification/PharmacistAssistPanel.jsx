import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ScanText,
  Sparkles,
  AlertTriangle,
  CheckCircle2,
  HelpCircle,
  ZoomIn,
  XCircle,
  Info,
} from 'lucide-react';
import AssistHint from '../ui/AssistHint';
import Button from '../ui/Button';
import Spinner from '../ui/Spinner';
import { useFeatureEnabled } from '../../hooks/usePublicConfig';
import { useOcrEngine } from '../../hooks/useOcrEngine';
import { logVerificationAssistUsed } from '../../api/verification.api';
import {
  COMPARE_STATUS,
  compareMedicineFormWithOcr,
  summarizeItemPhotoQuality,
} from '../../utils/pharmacistAssist';
import { cn } from '../../utils/cn';

const MAX_ASSIST_PHOTOS = 4;

function StatusChip({ status, t }) {
  const styles = {
    [COMPARE_STATUS.MATCH]: 'bg-emerald-50 text-emerald-900 border-emerald-200',
    [COMPARE_STATUS.MISMATCH]: 'bg-rose-50 text-rose-900 border-rose-200',
    [COMPARE_STATUS.NOT_FOUND]: 'bg-slate-100 text-slate-700 border-slate-200',
    [COMPARE_STATUS.UNCLEAR]: 'bg-amber-50 text-amber-900 border-amber-200',
  };

  return (
    <span
      data-testid={`assist-status-${status}`}
      className={cn(
        'inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold border whitespace-nowrap',
        styles[status] || styles[COMPARE_STATUS.NOT_FOUND]
      )}
    >
      {t(`verification.assist.statuses.${status}`)}
    </span>
  );
}

function DiffTokens({ tokens = [], fallback }) {
  if (!Array.isArray(tokens) || tokens.length === 0) {
    return <span>{fallback || '—'}</span>;
  }

  return (
    <span className="font-mono break-all">
      {tokens.map((tok, idx) => (
        <span
          key={idx}
          className={cn(
            tok.status === 'changed' && tok.isConfusion
              ? 'bg-amber-200 text-amber-950 font-bold px-[1px] rounded underline decoration-dotted'
              : tok.status === 'changed'
                ? 'bg-rose-100 text-rose-900 font-bold px-[1px] rounded'
                : ''
          )}
        >
          {tok.char}
        </span>
      ))}
    </span>
  );
}

/**
 * Advisory on-device OCR comparison panel for pharmacists ("Compare form with photo").
 * Never starts automatically, never persists readings, and never modifies checklist or decision controls.
 */
export default function PharmacistAssistPanel({
  item,
  donationId,
  photoUrls = {},
  onZoomPhoto,
}) {
  const { t } = useTranslation('pharmacist');
  const { enabled: assistEnabled } = useFeatureEnabled('pharmacistAssist');
  const { enabled: imageQualityEnabled } = useFeatureEnabled('imageQuality');
  const { scanning, progressInfo, errorMessage, scanResult, runScan, cancelScan, reset } =
    useOcrEngine();
  const [hasRun, setHasRun] = useState(false);

  const photos = useMemo(
    () => (Array.isArray(item?.photos) ? item.photos.slice(0, MAX_ASSIST_PHOTOS) : []),
    [item?.photos]
  );

  const qualitySummary = useMemo(() => summarizeItemPhotoQuality(photos), [photos]);

  const prevItemIdRef = useRef(item?._id);

  const comparison = useMemo(() => {
    if (!assistEnabled || !hasRun || !scanResult) return null;
    return compareMedicineFormWithOcr(item, scanResult);
  }, [assistEnabled, hasRun, scanResult, item]);

  // Reset volatile in-memory comparison state only when inspected medicine changes
  useEffect(() => {
    if (prevItemIdRef.current !== item?._id) {
      prevItemIdRef.current = item?._id;
      setHasRun(false);
      Promise.resolve(reset?.()).catch(() => {});
    }
  }, [item?._id, reset]);

  if (!assistEnabled) {
    return null;
  }

  const handleReadPhotos = async () => {
    if (photos.length === 0 || scanning) return;

    // Resolve local in-memory File/Blob inputs from already-loaded object URLs without leaving origin
    const queue = [];
    for (let i = 0; i < photos.length; i++) {
      const photo = photos[i];
      const url = photoUrls[photo._id];
      let fileObj = null;

      if (url && typeof fetch === 'function') {
        try {
          const resp = await fetch(url);
          if (resp.ok) {
            const blob = await resp.blob();
            fileObj = new File([blob], photo.originalName || `photo-${i + 1}.jpg`, {
              type: blob.type || photo.mimeType || 'image/jpeg',
            });
          }
        } catch {
          // Graceful fallback if test environment passes symbolic blob URL
          fileObj = null;
        }
      }

      queue.push({
        file: fileObj || url || photo.originalName || `photo-${i + 1}`,
        label: t('verification.assist.photoNum', { num: i + 1 }),
        thumbnailUrl: url || null,
      });
    }

    setHasRun(false);
    const output = await runScan(queue, { maxPhotos: MAX_ASSIST_PHOTOS });
    if (output) {
      setHasRun(true);
      if (donationId) {
        logVerificationAssistUsed({
          donationId,
          photoCount: queue.length,
        }).catch(() => {});
      }
    }
  };

  return (
    <div
      data-testid="pharmacist-assist-panel"
      className="p-3.5 rounded-xl bg-teal-50/40 border border-teal-200/90 space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 flex-wrap">
          <Sparkles size={15} className="text-teal-700 shrink-0" aria-hidden="true" />
          <span className="text-xs font-semibold text-slate-900">
            {t('verification.assist.title')}
          </span>
          <AssistHint variant="hint" />
        </div>

        <div className="flex items-center gap-2">
          {scanning ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={cancelScan}
              className="min-h-[36px] text-xs"
            >
              <XCircle size={13} aria-hidden="true" />
              {t('verification.assist.cancelBtn')}
            </Button>
          ) : (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={handleReadPhotos}
              disabled={photos.length === 0}
              className="min-h-[36px] text-xs border-teal-600 text-teal-800 hover:bg-teal-50 bg-white"
            >
              <ScanText size={14} aria-hidden="true" />
              {hasRun ? t('verification.assist.rereadBtn') : t('verification.assist.readBtn')}
            </Button>
          )}
        </div>
      </div>

      <p className="text-[11px] text-slate-600 leading-relaxed">
        {t('verification.assist.deviceOnlyNote')}
      </p>

      {imageQualityEnabled && qualitySummary.flaggedCount > 0 && (
        <div
          data-testid="assist-quality-warning"
          className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-2 text-[11px] text-amber-950"
        >
          <AlertTriangle size={13} className="text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
          <span>
            {t('verification.assist.qualitySummary', {
              flagged: qualitySummary.flaggedCount,
              total: qualitySummary.totalPhotos,
              flags: qualitySummary.uniqueFlags
                .map((f) => t(`verification.itemCard.qualityFlags.${f}`, { defaultValue: f }))
                .join(', '),
            })}
          </span>
        </div>
      )}

      {scanning && (
        <div className="p-2.5 rounded-lg bg-white border border-teal-200 space-y-1.5">
          <div className="flex items-center justify-between text-[11px] font-medium text-slate-700">
            <span className="flex items-center gap-1.5">
              <Spinner size="sm" />
              {progressInfo.label || t('verification.assist.readingProgress')}
            </span>
            <span className="font-mono">{progressInfo.pct}%</span>
          </div>
          <div className="w-full h-1.5 rounded-full bg-slate-200 overflow-hidden">
            <div
              className="h-full bg-teal-600 transition-all duration-200"
              style={{ width: `${Math.max(8, progressInfo.pct)}%` }}
            />
          </div>
        </div>
      )}

      {errorMessage && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-2 text-xs text-rose-900">
          {errorMessage}
        </div>
      )}

      {comparison && !scanning && (
        <div className="space-y-3" data-testid="assist-results">
          {/* Top Summary Banner */}
          <div
            role="status"
            data-testid="assist-summary-banner"
            className={cn(
              'rounded-lg border px-3 py-2 text-xs font-medium flex flex-wrap items-center gap-2',
              comparison.summary.mismatchCount > 0
                ? 'bg-amber-50 border-amber-200 text-amber-950'
                : 'bg-emerald-50 border-emerald-200 text-emerald-950'
            )}
          >
            {comparison.summary.mismatchCount > 0 ? (
              <AlertTriangle size={14} className="text-amber-700 shrink-0" aria-hidden="true" />
            ) : (
              <CheckCircle2 size={14} className="text-emerald-700 shrink-0" aria-hidden="true" />
            )}
            <span>
              {t('verification.assist.summaryLine', {
                match: comparison.summary.matchCount,
                mismatch: comparison.summary.mismatchCount,
                notFound: comparison.summary.notFoundCount,
              })}
              {comparison.summary.unclearCount > 0
                ? ` · ${t('verification.assist.unclearCount', {
                    count: comparison.summary.unclearCount,
                  })}`
                : ''}
            </span>
          </div>

          {/* Things to double check */}
          <div className="rounded-lg border border-slate-200 bg-white p-2.5 space-y-2">
            <p className="text-xs font-semibold text-slate-900 flex items-center gap-1.5">
              <HelpCircle size={13} className="text-teal-700" aria-hidden="true" />
              {t('verification.assist.doubleCheckTitle')}
            </p>
            {comparison.doubleCheckHints.length > 0 ? (
              <ul className="space-y-1.5 text-xs" data-testid="assist-double-check-list">
                {comparison.doubleCheckHints.map((hint) => (
                  <li
                    key={hint.id}
                    className="flex items-start gap-2 rounded-md bg-amber-50/70 border border-amber-200/80 px-2.5 py-1.5 text-amber-950"
                  >
                    <AlertTriangle
                      size={13}
                      className="text-amber-700 shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                    <div className="flex-1 min-w-0">
                      <span className="font-medium leading-snug block">
                        {t(`verification.assist.hints.${hint.id}.title`, hint)}
                      </span>
                      {hint.hasConfusion && (
                        <span className="text-[11px] text-amber-900 font-semibold block">
                          {t('verification.assist.possibleConfusion', {
                            pairs: hint.confusionPairs.join(', '),
                          })}
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      title={t(`verification.assist.hints.${hint.id}.tooltip`, hint)}
                      aria-label={t(`verification.assist.hints.${hint.id}.tooltip`, hint)}
                      className="text-amber-800 hover:text-amber-950 shrink-0 mt-0.5 cursor-help focus:outline-none focus:ring-2 focus:ring-amber-500 rounded p-0.5"
                    >
                      <Info size={13} aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-[11px] text-slate-600">{t('verification.assist.noHints')}</p>
            )}
          </div>

          {/* Field-by-Field Comparison Table */}
          <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-slate-50 text-[11px] font-semibold text-slate-700 border-b border-slate-200">
                <tr>
                  <th scope="col" className="px-2.5 py-2">
                    {t('verification.assist.columns.field')}
                  </th>
                  <th scope="col" className="px-2.5 py-2">
                    {t('verification.assist.columns.formValue')}
                  </th>
                  <th scope="col" className="px-2.5 py-2">
                    {t('verification.assist.columns.photoReading')}
                  </th>
                  <th scope="col" className="px-2.5 py-2">
                    {t('verification.assist.columns.status')}
                  </th>
                  <th scope="col" className="px-2.5 py-2">
                    {t('verification.assist.columns.photo')}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {comparison.rows.map((row) => {
                  const sourceIdx = row.photoIndices?.[0] ?? 0;
                  const sourcePhoto = photos[sourceIdx];
                  const thumbUrl = sourcePhoto ? photoUrls[sourcePhoto._id] : null;
                  return (
                    <tr key={row.key} data-testid={`assist-row-${row.key}`}>
                      <td className="px-2.5 py-2 font-medium text-slate-800 whitespace-nowrap">
                        {t(`verification.assist.fields.${row.key}`)}
                      </td>
                      <td className="px-2.5 py-2 text-slate-700 break-words max-w-[140px]">
                        {row.status === COMPARE_STATUS.MISMATCH && row.diff ? (
                          <DiffTokens tokens={row.diff.formTokens} fallback={row.formValue} />
                        ) : (
                          <span>{row.formValue || '—'}</span>
                        )}
                      </td>
                      <td className="px-2.5 py-2 text-slate-800 break-words max-w-[160px]">
                        {row.status === COMPARE_STATUS.MISMATCH && row.diff ? (
                          <div className="space-y-0.5">
                            <DiffTokens tokens={row.diff.photoTokens} fallback={row.photoValue} />
                            {row.diff.hasConfusion && (
                              <span className="inline-block text-[10px] font-semibold px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 border border-amber-300">
                                {t('verification.assist.possibleConfusion', {
                                  pairs: row.diff.confusionPairs.join(', '),
                                })}
                              </span>
                            )}
                          </div>
                        ) : (
                          <span>{row.photoValue || '—'}</span>
                        )}
                      </td>
                      <td className="px-2.5 py-2">
                        <StatusChip status={row.status} t={t} />
                      </td>
                      <td className="px-2.5 py-2">
                        {thumbUrl && onZoomPhoto ? (
                          <button
                            type="button"
                            onClick={() => onZoomPhoto(thumbUrl)}
                            aria-label={t('verification.assist.zoomAria', {
                              field: t(`verification.assist.fields.${row.key}`),
                            })}
                            className="inline-flex items-center gap-1 rounded border border-slate-200 p-0.5 hover:border-teal-500 bg-slate-50 min-h-[28px]"
                          >
                            <img
                              src={thumbUrl}
                              alt=""
                              className="w-7 h-7 rounded object-cover"
                            />
                            <ZoomIn size={12} className="text-slate-600 mr-0.5" aria-hidden="true" />
                          </button>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

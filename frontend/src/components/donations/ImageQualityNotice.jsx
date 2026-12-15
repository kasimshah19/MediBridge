import { useTranslation } from 'react-i18next';
import { AlertTriangle, Camera, Check } from 'lucide-react';
import AssistHint from '../ui/AssistHint';
import Button from '../ui/Button';
import { useFeatureEnabled } from '../../hooks/usePublicConfig';
import { cn } from '../../utils/cn';

/**
 * Non-blocking image quality hint banner shown before OCR scan or photo upload.
 * Always provides "Retake" and "Use anyway" options; never blocks user action.
 */
export default function ImageQualityNotice({
  issues = [],
  onRetake,
  onUseAnyway,
  isOcrContext = false,
  className,
}) {
  const { t } = useTranslation('donor');
  const { enabled: imageQualityEnabled } = useFeatureEnabled('imageQuality');

  if (!imageQualityEnabled || !Array.isArray(issues) || issues.length === 0) {
    return null;
  }

  const hasBlur = issues.some((issue) => issue?.code === 'blurry');

  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="image-quality-notice"
      className={cn(
        'w-full max-w-full rounded-xl border border-amber-200 bg-amber-50/90 p-3 text-xs text-amber-950 space-y-2',
        className
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 font-semibold text-amber-900">
          <AlertTriangle size={14} className="text-amber-700 shrink-0" aria-hidden="true" />
          <span>{t('imageQuality.title')}</span>
        </div>
        <AssistHint variant="hint" />
      </div>

      {isOcrContext && hasBlur && (
        <p className="font-medium text-amber-900 leading-relaxed">
          {t('imageQuality.ocrUnreliable')}
        </p>
      )}

      <ul className="space-y-1 text-amber-900/90 list-disc pl-4">
        {issues.map((issue) => (
          <li key={issue.code} className="leading-relaxed">
            {t(`imageQuality.issues.${issue.code}`, {
              defaultValue: issue.message,
            })}
          </li>
        ))}
      </ul>

      {(onRetake || onUseAnyway) && (
        <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
          {onRetake && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={onRetake}
              className="min-h-[36px] border-amber-300 bg-white text-amber-900 hover:bg-amber-100"
            >
              <Camera size={13} aria-hidden="true" />
              {t('imageQuality.retakeBtn')}
            </Button>
          )}
          {onUseAnyway && (
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={onUseAnyway}
              className="min-h-[36px]"
            >
              <Check size={13} aria-hidden="true" />
              {t('imageQuality.useAnywayBtn')}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

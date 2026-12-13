import { useTranslation } from 'react-i18next';
import { Clock } from 'lucide-react';
import Card from '../ui/Card';

/**
 * Shown whenever data fails minimum-sample rules. Never renders invented forecast numbers.
 */
export default function EmptyInsufficientData({
  progress = null,
  title,
  description = null,
}) {
  const { t } = useTranslation('common');
  const have = progress?.have ?? 0;
  const need = progress?.need ?? 6;
  const unitKey = progress?.unit === 'weeks' ? 'weeks' : 'months';
  const unit = progress?.unit && !['months', 'weeks'].includes(progress.unit)
    ? progress.unit
    : t(`forecast.${unitKey}`);

  return (
    <Card className="p-6 sm:p-8 text-center space-y-3 border border-slate-200 bg-white">
      <div className="mx-auto w-11 h-11 rounded-2xl bg-slate-100 text-slate-600 flex items-center justify-center">
        <Clock size={22} aria-hidden="true" />
      </div>
      <div className="max-w-md mx-auto space-y-1.5">
        <h3 className="text-base font-medium text-slate-900">
          {title || t('forecast.insufficientTitle')}
        </h3>
        <p className="text-xs sm:text-sm text-slate-600">
          {description || t('forecast.insufficientDesc', { have, need, unit })}
        </p>
      </div>
    </Card>
  );
}

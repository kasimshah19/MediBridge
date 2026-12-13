import { useTranslation } from 'react-i18next';
import { Info } from 'lucide-react';

/**
 * Mandatory honesty disclaimer shown on every Demand Forecast screen.
 */
export default function ForecastNotice({ className = '' }) {
  const { t } = useTranslation('common');
  return (
    <div
      role="note"
      className={`rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs sm:text-sm text-slate-700 flex items-start gap-2.5 ${className}`}
    >
      <Info size={16} className="text-teal-700 shrink-0 mt-0.5" aria-hidden="true" />
      <span>{t('forecast.notice')}</span>
    </div>
  );
}

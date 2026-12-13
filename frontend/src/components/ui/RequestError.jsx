import { useTranslation } from 'react-i18next';
import { AlertCircle } from 'lucide-react';
import Button from './Button';

/** A failed request is neither an empty result nor a completed queue. */
export default function RequestError({ title, message, onRetry }) {
  const { t } = useTranslation('common');
  const displayTitle = title ?? t('requestError.title');
  const displayMessage = message ?? t('requestError.message');

  return (
    <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 space-y-3">
      <div className="flex items-start gap-3">
        <AlertCircle size={18} strokeWidth={1.5} className="text-red-700 shrink-0 mt-0.5" aria-hidden="true" />
        <div className="min-w-0">
          <h3 className="text-sm font-medium text-red-900">{displayTitle}</h3>
          <p className="text-sm text-red-800 mt-1">{displayMessage}</p>
        </div>
      </div>
      {onRetry && <Button type="button" variant="outline" size="sm" onClick={onRetry}>{t('actions.retry')}</Button>}
    </div>
  );
}

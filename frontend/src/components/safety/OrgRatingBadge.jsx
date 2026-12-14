import { useTranslation } from 'react-i18next';
import { Star } from 'lucide-react';
import { usePublicConfig } from '../../hooks/usePublicConfig';

/**
 * Displays organization public rating average only once minimum count (>= 3) is reached.
 */
export default function OrgRatingBadge({ ratingSummary, className = '' }) {
  const { t } = useTranslation('common');
  const { config } = usePublicConfig();
  const enabled = config?.features?.ratings !== false;

  if (!enabled) return null;

  const meetsMinimum = Boolean(ratingSummary?.meetsMinimum && ratingSummary?.avg != null);
  const count = Number(ratingSummary?.count || 0);

  if (!meetsMinimum) {
    return (
      <span
        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] bg-slate-100 text-slate-600 border border-slate-200 ${className}`}
      >
        <Star size={11} className="text-slate-400 shrink-0" aria-hidden="true" />
        <span>{t('ratings.notEnoughRatings')}</span>
      </span>
    );
  }

  return (
    <span
      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium bg-amber-50 text-amber-800 border border-amber-200 ${className}`}
    >
      <Star size={11} className="fill-amber-500 text-amber-500 shrink-0" aria-hidden="true" />
      <span className="tabular-nums">{Number(ratingSummary.avg).toFixed(1)}</span>
      <span className="text-amber-700/80 tabular-nums">
        ({t('ratings.ratingCount', { count })})
      </span>
    </span>
  );
}

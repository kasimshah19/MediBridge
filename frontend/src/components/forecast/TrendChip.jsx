import { useTranslation } from 'react-i18next';
import { Minus, TrendingDown, TrendingUp } from 'lucide-react';
import { cn } from '../../utils/cn';

const TRENDS = {
  rising: {
    icon: TrendingUp,
    classes: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  falling: {
    icon: TrendingDown,
    classes: 'bg-sky-50 text-sky-800 border-sky-200',
  },
  steady: {
    icon: Minus,
    classes: 'bg-slate-100 text-slate-700 border-slate-200',
  },
};

export default function TrendChip({ direction = 'steady', percentChange = null, className = '' }) {
  const { t } = useTranslation('common');
  const norm = TRENDS[direction] ? direction : 'steady';
  const meta = TRENDS[norm];
  const Icon = meta.icon;

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border text-xs font-medium whitespace-nowrap',
        meta.classes,
        className
      )}
    >
      <Icon size={13} aria-hidden="true" className="shrink-0" />
      <span>{t(`forecast.trend.${norm}`)}</span>
      {Number.isFinite(percentChange) && direction !== 'steady' && (
        <span className="font-mono text-[11px] opacity-85">
          ({percentChange > 0 ? `+${percentChange}` : percentChange}%)
        </span>
      )}
    </span>
  );
}

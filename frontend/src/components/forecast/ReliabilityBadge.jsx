import { useTranslation } from 'react-i18next';
import { AlertTriangle, CheckCircle2, Clock, ShieldAlert } from 'lucide-react';
import { cn } from '../../utils/cn';

const CONFIG = {
  good: {
    classes: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    icon: CheckCircle2,
  },
  medium: {
    classes: 'bg-teal-50 text-teal-800 border-teal-200',
    icon: CheckCircle2,
  },
  low: {
    classes: 'bg-amber-50 text-amber-800 border-amber-200',
    icon: AlertTriangle,
  },
  insufficient: {
    classes: 'bg-slate-100 text-slate-700 border-slate-200',
    icon: Clock,
  },
};

export default function ReliabilityBadge({ reliability = 'insufficient', intermittent = false, className = '' }) {
  const { t } = useTranslation('common');
  const norm = CONFIG[reliability] ? reliability : 'insufficient';
  const meta = CONFIG[norm];
  const Icon = intermittent ? ShieldAlert : meta.icon;
  const label = t(`forecast.reliability.${norm}`);

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-xs font-medium whitespace-nowrap',
        meta.classes,
        className
      )}
    >
      <Icon size={13} aria-hidden="true" className="shrink-0" />
      <span>{intermittent ? t('forecast.reliability.intermittentSuffix', { label }) : label}</span>
    </span>
  );
}

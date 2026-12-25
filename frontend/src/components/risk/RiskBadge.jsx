import { useTranslation } from 'react-i18next';
import { AlertTriangle, ShieldAlert, ShieldCheck } from 'lucide-react';
import { cn } from '../../utils/cn';

const LEVEL_STYLES = {
  high: {
    classes: 'bg-rose-50 text-rose-800 border-rose-200',
    icon: ShieldAlert,
  },
  medium: {
    classes: 'bg-amber-50 text-amber-800 border-amber-200',
    icon: AlertTriangle,
  },
  low: {
    classes: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    icon: ShieldCheck,
  },
};

/**
 * Accessible badge displaying risk level with both an icon and clear text label.
 * Never displays raw numeric scores unless explicitly passed for admin views.
 */
export default function RiskBadge({
  level = 'low',
  score = null,
  showLow = false,
  compact = false,
  className = '',
}) {
  const { t } = useTranslation('common');
  if (!level || (level === 'low' && !showLow)) {
    return null;
  }

  const normalizedLevel = LEVEL_STYLES[level] ? level : 'low';
  const meta = LEVEL_STYLES[normalizedLevel];
  const Icon = meta.icon;
  const text = compact
    ? t(`risk.badge.${normalizedLevel}Compact`)
    : t(`risk.badge.${normalizedLevel}`);

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-xs font-medium',
        meta.classes,
        className
      )}
    >
      <Icon size={13} aria-hidden="true" className="shrink-0" />
      <span>{text}</span>
      {Number.isFinite(score) && (
        <span className="font-mono text-[11px] font-semibold">({score}/100)</span>
      )}
    </span>
  );
}

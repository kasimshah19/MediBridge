import React from 'react';
import { useTranslation } from 'react-i18next';
import {
  ShieldCheck,
  Clock,
  AlertCircle,
  AlertTriangle,
  XCircle,
} from 'lucide-react';

const PRIORITY_STYLE = {
  normal: {
    icon: ShieldCheck,
    bg: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    dot: 'bg-emerald-500',
  },
  medium: {
    icon: Clock,
    bg: 'bg-sky-50 text-sky-700 border-sky-200',
    dot: 'bg-sky-500',
  },
  high: {
    icon: AlertCircle,
    bg: 'bg-amber-50 text-amber-700 border-amber-200',
    dot: 'bg-amber-500',
  },
  critical: {
    icon: AlertTriangle,
    bg: 'bg-rose-50 text-rose-700 border-rose-200',
    dot: 'bg-rose-500',
  },
  expired: {
    icon: XCircle,
    bg: 'bg-slate-100 text-slate-600 border-slate-300',
    dot: 'bg-slate-400',
  },
};

export default function PriorityChip({
  priority = 'normal',
  isExpired = false,
  size = 'md',
  className = '',
  showDot = false,
}) {
  const { t } = useTranslation('common');
  const rawKey = isExpired ? 'expired' : (priority || 'normal').toLowerCase();
  const key = PRIORITY_STYLE[rawKey] ? rawKey : 'normal';
  const config = PRIORITY_STYLE[key];
  const label = t(`priorities.short.${key}`);
  const description = t(`priorities.desc.${key}`);
  const Icon = config.icon;

  const sizeClasses = {
    sm: 'text-xs px-2 py-0.5 gap-1 font-medium',
    md: 'text-xs px-2.5 py-0.5 gap-1.5 font-medium',
    lg: 'text-sm px-3 py-1 gap-2 font-medium',
  };

  const iconSizes = {
    sm: 12,
    md: 14,
    lg: 15,
  };

  return (
    <span
      className={`inline-flex items-center rounded-md border custody-stamp ${config.bg} ${sizeClasses[size] || sizeClasses.md} ${className}`}
      title={description}
      role="status"
      aria-label={t('priorities.ariaLabel', { label })}
    >
      {showDot && (
        <span
          className={`w-1.5 h-1.5 rounded-full ${config.dot}`}
          aria-hidden="true"
        />
      )}
      <Icon size={iconSizes[size] || 14} strokeWidth={1.5} className="shrink-0" aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}


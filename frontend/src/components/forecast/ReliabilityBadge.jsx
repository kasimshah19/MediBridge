import { AlertTriangle, CheckCircle2, Clock, ShieldAlert } from 'lucide-react';
import { cn } from '../../utils/cn';

const CONFIG = {
  good: {
    label: 'Good reliability',
    classes: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    icon: CheckCircle2,
  },
  medium: {
    label: 'Medium reliability',
    classes: 'bg-teal-50 text-teal-800 border-teal-200',
    icon: CheckCircle2,
  },
  low: {
    label: 'Low reliability',
    classes: 'bg-amber-50 text-amber-800 border-amber-200',
    icon: AlertTriangle,
  },
  insufficient: {
    label: 'Insufficient data',
    classes: 'bg-slate-100 text-slate-700 border-slate-200',
    icon: Clock,
  },
};

export default function ReliabilityBadge({ reliability = 'insufficient', intermittent = false, className = '' }) {
  const meta = CONFIG[reliability] || CONFIG.insufficient;
  const Icon = intermittent ? ShieldAlert : meta.icon;

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-xs font-medium whitespace-nowrap',
        meta.classes,
        className
      )}
    >
      <Icon size={13} aria-hidden="true" className="shrink-0" />
      <span>{intermittent ? `${meta.label} (intermittent demand)` : meta.label}</span>
    </span>
  );
}

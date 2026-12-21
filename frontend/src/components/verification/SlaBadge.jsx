import React from 'react';
import { useTranslation } from 'react-i18next';
import { Clock, AlertCircle, PauseCircle, CheckCircle2 } from 'lucide-react';

const STATE_STYLES = {
  overdue: 'bg-rose-100 text-rose-800 border border-rose-200',
  due_soon: 'bg-amber-100 text-amber-800 border border-amber-200',
  on_track: 'bg-teal-50 text-teal-800 border border-teal-200',
  paused: 'bg-slate-100 text-slate-700 border border-slate-200',
  resolved: 'bg-emerald-50 text-emerald-700 border border-emerald-200',
};

/**
 * Displays server-computed verification SLA status.
 * Pure presentational component: never computes thresholds client-side.
 */
export default function SlaBadge({ sla, waitingHours = null, className = '' }) {
  const { t } = useTranslation('pharmacist');

  if (!sla || !sla.state) {
    if (waitingHours === null || waitingHours === undefined) return null;
    return (
      <span
        className={`text-xs font-semibold px-2 py-0.5 rounded-full inline-flex items-center gap-1 bg-slate-100 text-slate-600 ${className}`}
      >
        <Clock size={11} aria-hidden="true" />
        {t('queue.waitingHours', { hours: waitingHours })}
      </span>
    );
  }

  const state = sla.state;
  const style = STATE_STYLES[state] || STATE_STYLES.on_track;

  let Icon = Clock;
  let label = '';

  if (state === 'overdue') {
    Icon = AlertCircle;
    label = t('sla.overdue', { hours: sla.overdueByHours ?? 0 });
  } else if (state === 'due_soon') {
    Icon = Clock;
    label = t('sla.dueSoon', { hours: sla.hoursRemaining ?? 0 });
  } else if (state === 'paused') {
    Icon = PauseCircle;
    label = t('sla.paused');
  } else if (state === 'resolved') {
    Icon = CheckCircle2;
    label = t('sla.resolved');
  } else {
    Icon = Clock;
    label = t('sla.onTrack', { hours: sla.hoursRemaining ?? 0 });
  }

  return (
    <span
      data-testid="sla-badge"
      data-sla-state={state}
      className={`text-xs font-semibold px-2.5 py-0.5 rounded-full inline-flex items-center gap-1 ${style} ${className}`}
      title={t('sla.tooltip', { targetHours: sla.targetHours ?? 24 })}
    >
      <Icon size={11} aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}

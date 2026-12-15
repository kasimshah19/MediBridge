import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Clock, HelpCircle, ChevronDown, ChevronUp } from 'lucide-react';
import AssistHint from '../ui/AssistHint';
import usePublicConfig from '../../hooks/usePublicConfig';
import { cn } from '../../utils/cn';

/**
 * Positive-only donor-facing responsiveness badge derived strictly from precomputed thresholds.
 * Never shows raw acceptance percentages, hourly counts, or negative labels like "unreliable".
 */
export function OrgResponsivenessBadge({ chipKey, className }) {
  const { t } = useTranslation('common');
  const { config } = usePublicConfig();
  const enabled = config?.features?.matchRanking !== false;

  if (!enabled || !chipKey) return null;

  const isPositive = chipKey === 'responds_1d' || chipKey === 'responds_2d' || chipKey === 'verified_partner';

  return (
    <span
      data-testid={`org-responsiveness-${chipKey}`}
      className={cn(
        'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium',
        isPositive
          ? 'bg-teal-50 border-teal-200 text-teal-800'
          : 'bg-slate-50 border-slate-200 text-slate-600',
        className
      )}
    >
      <Clock size={11} className="shrink-0" aria-hidden="true" />
      <span>{t(`matching.responsiveness.${chipKey}`)}</span>
    </span>
  );
}

/**
 * Collapsible "Why this order" transparency panel explaining deterministic match ranking weights,
 * neutral baseline for newer organizations (< 5 decided claims), and deterministic tie-breaks.
 */
export function WhyThisOrderBanner({ rankingExplanation, className }) {
  const { t } = useTranslation('common');
  const { config } = usePublicConfig();
  const enabled = config?.features?.matchRanking !== false;
  const [expanded, setExpanded] = useState(false);

  if (!enabled || !rankingExplanation) return null;

  const weights = rankingExplanation.weights || {
    name: 45,
    urgency: 15,
    distance: 15,
    shelfLife: 15,
    responsiveness: 10,
  };

  return (
    <div
      data-testid="why-this-order-banner"
      className={cn(
        'rounded-xl border border-teal-200/80 bg-teal-50/40 px-3 py-2 text-xs text-slate-800 space-y-2',
        className
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 flex-wrap">
          <HelpCircle size={14} className="text-teal-700 shrink-0" aria-hidden="true" />
          <span className="font-semibold text-slate-900">
            {t('matching.whyOrder.title')}
          </span>
          <AssistHint variant="hint" />
        </div>
        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          aria-expanded={expanded}
          className="inline-flex items-center gap-1 text-xs font-medium text-teal-800 hover:text-teal-950 focus:outline-none focus:ring-2 focus:ring-teal-500 rounded px-1.5 py-0.5 min-h-[28px]"
        >
          <span>{expanded ? t('matching.whyOrder.hideDetails') : t('matching.whyOrder.showDetails')}</span>
          {expanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
        </button>
      </div>

      {expanded && (
        <div className="text-[11px] text-slate-700 space-y-1.5 pt-1 border-t border-teal-200/60 leading-relaxed">
          <p>{t('matching.whyOrder.weightsSummary', weights)}</p>
          <p>{t('matching.whyOrder.fairnessNote', { min: rankingExplanation.minSample ?? 5 })}</p>
          <p className="text-slate-600">{t('matching.whyOrder.tieBreakNote')}</p>
        </div>
      )}
    </div>
  );
}

export default OrgResponsivenessBadge;

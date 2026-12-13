import { useTranslation } from 'react-i18next';
import { HelpCircle, Info } from 'lucide-react';
import RiskBadge from './RiskBadge';

const formatEvidence = (evidence) => {
  if (!evidence || typeof evidence !== 'object') return '—';
  const entries = Object.entries(evidence);
  if (entries.length === 0) return '—';
  return entries.map(([k, v]) => `${k}: ${v}`).join(', ');
};

/**
 * Neutral explanation panel for pharmacist detail and admin risk review.
 * Only shows score points and evidence numbers when showScoreDetails=true (admin only).
 */
export default function RiskSignalList({
  level = 'low',
  signals = [],
  score = null,
  showScoreDetails = false,
  title,
}) {
  const { t } = useTranslation('common');
  if (!signals || signals.length === 0) {
    return null;
  }

  const resolvedTitle = title || t('risk.list.defaultTitle');

  return (
    <section
      aria-label={resolvedTitle}
      className="rounded-2xl border border-amber-200 bg-amber-50/40 p-4 sm:p-5 space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h2 className="text-sm font-semibold text-slate-900">{resolvedTitle}</h2>
          <RiskBadge
            level={level}
            score={showScoreDetails ? score : null}
            showLow={showScoreDetails}
          />
        </div>
      </div>

      {showScoreDetails ? (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="min-w-full text-xs text-left">
            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
              <tr>
                <th className="px-3.5 py-2.5 font-medium">{t('risk.list.colSignal')}</th>
                <th className="px-3.5 py-2.5 font-medium">{t('risk.list.colPoints')}</th>
                <th className="px-3.5 py-2.5 font-medium">{t('risk.list.colEvidence')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {signals.map((sig, idx) => {
                const label = t(`risk.signals.${sig.code}`, { defaultValue: sig.code });
                const tip = t(`risk.tooltips.${sig.code}`, { defaultValue: sig.message });
                return (
                  <tr key={`${sig.code || 'sig'}-${idx}`}>
                    <td className="px-3.5 py-2.5 align-top">
                      <div className="font-medium text-slate-900 flex items-center gap-1.5">
                        <span>{label}</span>
                        <span
                          title={tip}
                          aria-label={tip}
                          className="text-slate-400 hover:text-slate-600 cursor-help"
                        >
                          <HelpCircle size={13} aria-hidden="true" />
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-600 mt-0.5">{sig.message}</p>
                    </td>
                    <td className="px-3.5 py-2.5 align-top font-mono font-semibold text-slate-900 whitespace-nowrap">
                      {t('risk.list.pointsValue', { pts: sig.points })}
                    </td>
                    <td className="px-3.5 py-2.5 align-top font-mono text-[11px] text-slate-700">
                      {formatEvidence(sig.evidence)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <ul className="space-y-2">
          {signals.map((sig, idx) => {
            const label = t(`risk.signals.${sig.code}`, { defaultValue: sig.code });
            const tip = t(`risk.tooltips.${sig.code}`, { defaultValue: sig.message });
            return (
              <li
                key={`${sig.code || 'sig'}-${idx}`}
                className="rounded-xl bg-white border border-slate-200/80 px-3.5 py-2.5 text-xs sm:text-sm text-slate-700"
              >
                <div className="space-y-0.5">
                  <div className="flex items-center gap-1.5">
                    <p className="font-medium text-slate-900">{label}</p>
                    <button
                      type="button"
                      title={tip}
                      aria-label={t('risk.list.aboutAria', { label, tip })}
                      className="text-slate-400 hover:text-slate-700 focus:outline-none focus:ring-2 focus:ring-teal-500/30 rounded"
                    >
                      <HelpCircle size={13} aria-hidden="true" />
                    </button>
                  </div>
                  <p className="text-xs text-slate-600">{sig.message}</p>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <p className="flex items-start gap-2 text-xs text-slate-600 pt-1">
        <Info size={14} className="text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
        <span>{t('risk.list.disclaimer')}</span>
      </p>
    </section>
  );
}

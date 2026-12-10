import { HelpCircle, Info } from 'lucide-react';
import RiskBadge from './RiskBadge';

const SIGNAL_LABELS = {
  HIGH_SUBMISSION_VELOCITY: 'High submission frequency',
  REPEATED_SCREENING_REJECTIONS: 'Repeated screening failures',
  RESTRICTED_ITEM_ATTEMPTS: 'Policy-restricted category attempts',
  NEW_ACCOUNT_LARGE_DONATION: 'High volume from new account',
  DUPLICATE_PHOTO_CROSS_ACCOUNT: 'Matching photo on platform',
  DUPLICATE_PHOTO_SAME_DONOR: 'Reused photo across different medicines',
  SHARED_BATCH_PATTERN: 'Shared medicine batch pattern',
  PHARMACIST_COUNTERFEIT_HISTORY: 'Prior inspection quality concern',
  UNUSUAL_QUANTITY: 'Above-average unit quantity',
};

const SIGNAL_TOOLTIPS = {
  HIGH_SUBMISSION_VELOCITY:
    'Triggered when multiple non-cancelled donations are submitted in a 24-hour or 7-day window.',
  REPEATED_SCREENING_REJECTIONS:
    'Triggered when at least half of recent items failed automated screening (minimum 5 items assessed).',
  RESTRICTED_ITEM_ATTEMPTS:
    'Triggered by repeated submissions of controlled substances, injections, or cold-chain medicines.',
  NEW_ACCOUNT_LARGE_DONATION:
    'Triggered when a newly registered account (< 24h or < 7 days) submits a large initial batch.',
  DUPLICATE_PHOTO_CROSS_ACCOUNT:
    'Computed via 64-bit perceptual hash similarity with packaging photos in other platform submissions.',
  DUPLICATE_PHOTO_SAME_DONOR:
    'Triggered when the same photo hash is reused across items with different medicine names or batches.',
  SHARED_BATCH_PATTERN:
    'Same medicine name, batch number, and expiry month seen across 3+ donors in 14 days (can be benign for common lots).',
  PHARMACIST_COUNTERFEIT_HISTORY:
    'Triggered when past items had pharmacist inspection rejections requiring extra verification.',
  UNUSUAL_QUANTITY:
    'Triggered when a single item exceeds normal household donation quantity thresholds.',
};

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
  title = 'Why this was flagged',
}) {
  if (!signals || signals.length === 0) {
    return null;
  }

  return (
    <section
      aria-label={title}
      className="rounded-2xl border border-amber-200 bg-amber-50/40 p-4 sm:p-5 space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h2 className="text-sm font-semibold text-slate-900">{title}</h2>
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
                <th className="px-3.5 py-2.5 font-medium">Signal</th>
                <th className="px-3.5 py-2.5 font-medium">Points</th>
                <th className="px-3.5 py-2.5 font-medium">Evidence (numbers only)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {signals.map((sig, idx) => (
                <tr key={`${sig.code || 'sig'}-${idx}`}>
                  <td className="px-3.5 py-2.5 align-top">
                    <div className="font-medium text-slate-900 flex items-center gap-1.5">
                      <span>{SIGNAL_LABELS[sig.code] || sig.code}</span>
                      <span
                        title={SIGNAL_TOOLTIPS[sig.code] || sig.message}
                        aria-label={SIGNAL_TOOLTIPS[sig.code] || sig.message}
                        className="text-slate-400 hover:text-slate-600 cursor-help"
                      >
                        <HelpCircle size={13} aria-hidden="true" />
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-600 mt-0.5">{sig.message}</p>
                  </td>
                  <td className="px-3.5 py-2.5 align-top font-mono font-semibold text-slate-900 whitespace-nowrap">
                    +{sig.points} pts
                  </td>
                  <td className="px-3.5 py-2.5 align-top font-mono text-[11px] text-slate-700">
                    {formatEvidence(sig.evidence)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <ul className="space-y-2">
          {signals.map((sig, idx) => {
            const tip = SIGNAL_TOOLTIPS[sig.code] || sig.message;
            return (
              <li
                key={`${sig.code || 'sig'}-${idx}`}
                className="rounded-xl bg-white border border-slate-200/80 px-3.5 py-2.5 text-xs sm:text-sm text-slate-700"
              >
                <div className="space-y-0.5">
                  <div className="flex items-center gap-1.5">
                    <p className="font-medium text-slate-900">
                      {SIGNAL_LABELS[sig.code] || sig.code}
                    </p>
                    <button
                      type="button"
                      title={tip}
                      aria-label={`About ${SIGNAL_LABELS[sig.code] || sig.code}: ${tip}`}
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
        <span>
          This is an automated hint, not a finding. Check the photos, batch and expiry carefully as usual.
        </span>
      </p>
    </section>
  );
}

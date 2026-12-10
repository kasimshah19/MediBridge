import { useState } from 'react';
import { Link } from 'react-router-dom';
import { RefreshCw, ExternalLink, CheckCircle2, AlertTriangle, ShieldAlert } from 'lucide-react';
import Button from '../ui/Button';
import ConfirmDialog from '../ui/ConfirmDialog';

const DECISION_OPTIONS = [
  {
    value: 'cleared',
    label: 'Cleared — looks normal',
    description: 'False positive or verified benign activity.',
    icon: CheckCircle2,
  },
  {
    value: 'concern_confirmed',
    label: 'Concern confirmed',
    description: 'Suspicious pattern noted for audit oversight.',
    icon: AlertTriangle,
  },
  {
    value: 'escalated',
    label: 'Escalated for account review',
    description: 'Requires administrator follow-up in user management.',
    icon: ShieldAlert,
  },
];

const DECISION_LABELS = {
  cleared: 'Cleared — looks normal',
  concern_confirmed: 'Concern confirmed',
  escalated: 'Escalated',
};

export default function RiskReviewPanel({
  donation,
  onSubmitReview,
  onRecompute,
  submitting = false,
  recomputing = false,
}) {
  const [decision, setDecision] = useState(donation?.riskReview?.decision || 'cleared');
  const [note, setNote] = useState('');
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [validationError, setValidationError] = useState('');

  const trimmedNote = note.trim();
  const donorEmail = donation?.donor?.email || '';

  const handleRequestConfirm = (e) => {
    e.preventDefault();
    if (trimmedNote.length < 10) {
      setValidationError('Please enter a review note of at least 10 characters explaining your decision.');
      return;
    }
    setValidationError('');
    setConfirmOpen(true);
  };

  const handleConfirm = async () => {
    setConfirmOpen(false);
    const ok = await onSubmitReview({ decision, note: trimmedNote });
    if (ok) {
      setNote('');
    }
  };

  return (
    <div className="rounded-2xl bg-white border border-slate-200 p-5 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
        <div>
          <h3 className="text-base font-semibold text-slate-900">Human Risk Review</h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Risk scores never block anyone automatically. Record your manual assessment or open user management to suspend/block an account.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onRecompute}
            isLoading={recomputing}
            className="min-h-[44px]"
          >
            <RefreshCw size={14} />
            Recompute score
          </Button>
          {donorEmail && (
            <Link
              to={`/admin/users?search=${encodeURIComponent(donorEmail)}`}
              className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-medium text-slate-800 transition-colors"
            >
              Open user management
              <ExternalLink size={13} />
            </Link>
          )}
        </div>
      </div>

      {/* Existing Review State */}
      {donation?.riskReview?.decision && (
        <div className="rounded-xl bg-slate-50 border border-slate-200 px-4 py-3 text-xs space-y-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold text-slate-900">
              Current decision: {DECISION_LABELS[donation.riskReview.decision] || donation.riskReview.decision}
            </span>
            {donation.riskReview.reviewedAt && (
              <span className="text-slate-500">
                {new Date(donation.riskReview.reviewedAt).toLocaleString()}
              </span>
            )}
          </div>
          <p className="text-slate-700">{donation.riskReview.note}</p>
        </div>
      )}

      {/* Review Decision Form */}
      <form onSubmit={handleRequestConfirm} className="space-y-4">
        <fieldset className="space-y-2">
          <legend className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Select review outcome
          </legend>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {DECISION_OPTIONS.map((opt) => {
              const Icon = opt.icon;
              const selected = decision === opt.value;
              return (
                <label
                  key={opt.value}
                  className={`min-h-[44px] flex items-start gap-2.5 p-3 rounded-xl border cursor-pointer transition-colors ${
                    selected
                      ? 'border-teal-600 bg-teal-50/70 text-teal-950'
                      : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-800'
                  }`}
                >
                  <input
                    type="radio"
                    name="riskDecision"
                    value={opt.value}
                    checked={selected}
                    onChange={(e) => setDecision(e.target.value)}
                    className="mt-1 accent-teal-700"
                  />
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-1.5 text-xs font-semibold">
                      <Icon size={14} aria-hidden="true" />
                      <span>{opt.label}</span>
                    </div>
                    <p className="text-[11px] text-slate-600">{opt.description}</p>
                  </div>
                </label>
              );
            })}
          </div>
        </fieldset>

        <div className="space-y-1.5">
          <label htmlFor="risk-review-note" className="block text-xs font-semibold text-slate-700">
            Review note (required, minimum 10 characters)
          </label>
          <textarea
            id="risk-review-note"
            rows={3}
            value={note}
            onChange={(e) => {
              setNote(e.target.value);
              if (validationError) setValidationError('');
            }}
            placeholder="Record what was checked (photos, batch consistency, account activity)..."
            className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-500/20 focus:border-teal-600"
          />
          {validationError && (
            <p role="alert" className="text-xs text-rose-700">
              {validationError}
            </p>
          )}
        </div>

        <Button
          type="submit"
          isLoading={submitting}
          className="min-h-[44px]"
        >
          Save review decision
        </Button>
      </form>

      {/* Review History */}
      {Array.isArray(donation?.riskReviewHistory) && donation.riskReviewHistory.length > 0 && (
        <div className="pt-3 border-t border-slate-100 space-y-2">
          <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Review history ({donation.riskReviewHistory.length})
          </h4>
          <ul className="space-y-2">
            {donation.riskReviewHistory.map((entry, idx) => (
              <li
                key={idx}
                className="rounded-xl border border-slate-200/80 bg-slate-50/70 px-3.5 py-2.5 text-xs space-y-1"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-900">
                    {DECISION_LABELS[entry.decision] || entry.decision}
                  </span>
                  <span className="text-slate-500">
                    {entry.reviewedAt ? new Date(entry.reviewedAt).toLocaleString() : ''}
                  </span>
                </div>
                <p className="text-slate-700">{entry.note}</p>
              </li>
            ))}
          </ul>
        </div>
      )}

      <ConfirmDialog
        isOpen={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        onConfirm={handleConfirm}
        title="Confirm risk review decision"
        description={`Record "${DECISION_LABELS[decision] || decision}" for donation ${donation?.donationCode || ''}? This only logs your human assessment and does not automatically block or change donation statuses.`}
        confirmText="Confirm decision"
        variant={decision === 'escalated' ? 'warning' : 'primary'}
        isLoading={submitting}
      />
    </div>
  );
}

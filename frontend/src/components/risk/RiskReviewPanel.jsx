import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { RefreshCw, ExternalLink, CheckCircle2, AlertTriangle, ShieldAlert } from 'lucide-react';
import Button from '../ui/Button';
import ConfirmDialog from '../ui/ConfirmDialog';
import { getIntlLocale } from '../../i18n';

const DECISION_META = [
  {
    value: 'cleared',
    labelKey: 'risk.review.clearedLabel',
    descKey: 'risk.review.clearedDesc',
    icon: CheckCircle2,
  },
  {
    value: 'concern_confirmed',
    labelKey: 'risk.review.concernLabel',
    descKey: 'risk.review.concernDesc',
    icon: AlertTriangle,
  },
  {
    value: 'escalated',
    labelKey: 'risk.review.escalatedLabel',
    descKey: 'risk.review.escalatedDesc',
    icon: ShieldAlert,
  },
];

export default function RiskReviewPanel({
  donation,
  onSubmitReview,
  onRecompute,
  submitting = false,
  recomputing = false,
}) {
  const { t, i18n } = useTranslation('common');
  const intlLocale = getIntlLocale(i18n.language);
  const [decision, setDecision] = useState(donation?.riskReview?.decision || 'cleared');
  const [note, setNote] = useState('');
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [validationError, setValidationError] = useState('');

  const trimmedNote = note.trim();
  const donorEmail = donation?.donor?.email || '';

  const getDecisionLabel = (val) => {
    if (val === 'cleared') return t('risk.review.clearedLabel');
    if (val === 'concern_confirmed') return t('risk.review.concernLabel');
    if (val === 'escalated') return t('risk.review.escalatedShort');
    return val;
  };

  const handleRequestConfirm = (e) => {
    e.preventDefault();
    if (trimmedNote.length < 10) {
      setValidationError(t('risk.review.noteError'));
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
          <h3 className="text-base font-semibold text-slate-900">{t('risk.review.title')}</h3>
          <p className="text-xs text-slate-500 mt-0.5">
            {t('risk.review.subtitle')}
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
            {t('risk.review.recomputeBtn')}
          </Button>
          {donorEmail && (
            <Link
              to={`/admin/users?search=${encodeURIComponent(donorEmail)}`}
              className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-medium text-slate-800 transition-colors"
            >
              {t('risk.review.openUserMgmt')}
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
              {t('risk.review.currentDecision', {
                label: getDecisionLabel(donation.riskReview.decision),
              })}
            </span>
            {donation.riskReview.reviewedAt && (
              <span className="text-slate-500">
                {new Date(donation.riskReview.reviewedAt).toLocaleString(intlLocale)}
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
            {t('risk.review.selectLegend')}
          </legend>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {DECISION_META.map((opt) => {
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
                      <span>{t(opt.labelKey)}</span>
                    </div>
                    <p className="text-[11px] text-slate-600">{t(opt.descKey)}</p>
                  </div>
                </label>
              );
            })}
          </div>
        </fieldset>

        <div className="space-y-1.5">
          <label htmlFor="risk-review-note" className="block text-xs font-semibold text-slate-700">
            {t('risk.review.noteLabel')}
          </label>
          <textarea
            id="risk-review-note"
            rows={3}
            value={note}
            onChange={(e) => {
              setNote(e.target.value);
              if (validationError) setValidationError('');
            }}
            placeholder={t('risk.review.notePlaceholder')}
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
          {t('risk.review.saveBtn')}
        </Button>
      </form>

      {/* Review History */}
      {Array.isArray(donation?.riskReviewHistory) && donation.riskReviewHistory.length > 0 && (
        <div className="pt-3 border-t border-slate-100 space-y-2">
          <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            {t('risk.review.historyTitle', { count: donation.riskReviewHistory.length })}
          </h4>
          <ul className="space-y-2">
            {donation.riskReviewHistory.map((entry, idx) => (
              <li
                key={idx}
                className="rounded-xl border border-slate-200/80 bg-slate-50/70 px-3.5 py-2.5 text-xs space-y-1"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-900">
                    {getDecisionLabel(entry.decision)}
                  </span>
                  <span className="text-slate-500">
                    {entry.reviewedAt ? new Date(entry.reviewedAt).toLocaleString(intlLocale) : ''}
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
        title={t('risk.review.confirmTitle')}
        description={t('risk.review.confirmDesc', {
          label: getDecisionLabel(decision),
          code: donation?.donationCode || '',
        })}
        confirmText={t('risk.review.confirmBtn')}
        variant={decision === 'escalated' ? 'warning' : 'primary'}
        isLoading={submitting}
      />
    </div>
  );
}

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { Flag, PhoneCall, ShieldAlert } from 'lucide-react';
import Modal from '../ui/Modal';
import Button from '../ui/Button';
import useOnlineStatus from '../../hooks/useOnlineStatus';
import { usePublicConfig } from '../../hooks/usePublicConfig';
import { getApiErrorMessage } from '../../utils/apiError';
import { submitAbuseReport } from '../../api/abuseReport.api';

const CATEGORIES = [
  'no_show',
  'harassment',
  'asked_for_payment',
  'unsafe_or_fake_medicine',
  'privacy_violation',
  'misleading_information',
  'other',
];

export default function ReportProblemButton({
  targetType,
  targetId,
  defaultCategory = 'other',
  targetLabel = '',
  size = 'xs',
  variant = 'ghost',
  className = '',
  label = null,
}) {
  const { t } = useTranslation('common');
  const { config } = usePublicConfig();
  const enabled = config?.features?.abuseReports !== false;
  const isOnline = useOnlineStatus();

  const [open, setOpen] = useState(false);
  const [category, setCategory] = useState(defaultCategory);
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (!enabled || !targetType || !targetId) return null;

  const handleOpen = (e) => {
    e?.stopPropagation?.();
    setCategory(defaultCategory || 'other');
    setDescription('');
    setOpen(true);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const trimmed = description.trim();
    if (trimmed.length < 20) {
      toast.error(t('safetyReport.minLengthError'));
      return;
    }

    setSubmitting(true);
    try {
      const res = await submitAbuseReport({
        targetType,
        targetId,
        category,
        description: trimmed,
      });
      const code = res?.data?.report?.reportCode;
      toast.success(t('safetyReport.submitSuccess', { code: code || '' }));
      setOpen(false);
      setDescription('');
    } catch (err) {
      toast.error(getApiErrorMessage(err, t('safetyReport.submitError')));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <Button
        type="button"
        size={size}
        variant={variant}
        disabled={!isOnline}
        onClick={handleOpen}
        className={`text-slate-600 hover:text-rose-700 hover:bg-rose-50 ${className}`}
      >
        <Flag size={13} strokeWidth={1.6} aria-hidden="true" />
        <span>{label || t('safetyReport.buttonLabel')}</span>
      </Button>

      <Modal
        isOpen={open}
        onClose={() => !submitting && setOpen(false)}
        title={t('safetyReport.modalTitle')}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div
            role="note"
            className="flex items-start gap-2.5 p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-900"
          >
            <PhoneCall size={15} className="shrink-0 mt-0.5 text-rose-700" aria-hidden="true" />
            <div className="space-y-0.5">
              <p className="font-semibold">{t('safetyReport.emergency112')}</p>
              <p className="text-[11px] text-rose-800">{t('safetyReport.confidentialNotice')}</p>
            </div>
          </div>

          {targetLabel && (
            <div className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 flex items-center gap-2">
              <ShieldAlert size={14} className="text-slate-500 shrink-0" aria-hidden="true" />
              <span>{targetLabel}</span>
            </div>
          )}

          <div>
            <label
              htmlFor={`report-category-${targetId}`}
              className="block text-xs font-medium text-[#171717] mb-1"
            >
              {t('safetyReport.categoryLabel')}
            </label>
            <select
              id={`report-category-${targetId}`}
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-neutral-900/15 rounded-lg bg-white"
            >
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {t(`safetyReport.categories.${c}`)}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor={`report-desc-${targetId}`}
              className="block text-xs font-medium text-[#171717] mb-1"
            >
              {t('safetyReport.descriptionLabel')}
            </label>
            <textarea
              id={`report-desc-${targetId}`}
              rows={4}
              minLength={20}
              maxLength={1000}
              required
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={t('safetyReport.descriptionPlaceholder')}
              className="w-full px-3 py-2 text-xs border border-neutral-900/15 rounded-lg"
            />
            <div className="flex items-center justify-between text-[11px] text-text-muted mt-1">
              <span>{t('safetyReport.privacyHint')}</span>
              <span className="tabular-nums">{description.length}/1000</span>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              disabled={submitting}
              onClick={() => setOpen(false)}
            >
              {t('actions.cancel')}
            </Button>
            <Button
              type="submit"
              variant="primary"
              disabled={submitting || !isOnline || description.trim().length < 20}
            >
              {submitting ? t('safetyReport.submittingBtn') : t('safetyReport.submitBtn')}
            </Button>
          </div>
        </form>
      </Modal>
    </>
  );
}

import { ShieldCheck, AlertTriangle, HelpCircle } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { getConfidenceBand } from '../../utils/ocr/parseMedicineText';

/**
 * Compact confidence badge for suggested OCR fields.
 */
export default function OcrConfidenceChip({ confidence = 0, band: explicitBand = null }) {
  const { t } = useTranslation('donor');
  const band = explicitBand || getConfidenceBand(confidence);

  if (band === 'low_medium_verify') {
    return (
      <span
        data-testid="ocr-confidence-low-medium-verify"
        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-amber-50 text-amber-800 border border-amber-200"
        title={t('ocr.confidence.lowMediumVerifyTitle')}
      >
        <AlertTriangle size={12} />
        {t('ocr.confidence.lowMediumVerify')}
      </span>
    );
  }

  if (band === 'high') {
    return (
      <span
        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-emerald-50 text-emerald-700 border border-emerald-200"
        title={t('ocr.confidence.highTitle')}
      >
        <ShieldCheck size={12} />
        {t('ocr.confidence.high')}
      </span>
    );
  }

  if (band === 'medium') {
    return (
      <span
        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-amber-50 text-amber-800 border border-amber-200"
        title={t('ocr.confidence.mediumTitle')}
      >
        <AlertTriangle size={12} />
        {t('ocr.confidence.medium')}
      </span>
    );
  }

  return (
    <span
      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-slate-100 text-slate-700 border border-slate-200"
      title={t('ocr.confidence.lowTitle')}
    >
      <HelpCircle size={12} />
      {t('ocr.confidence.low')}
    </span>
  );
}

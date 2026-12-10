import { ShieldCheck, AlertTriangle, HelpCircle } from 'lucide-react';
import { getConfidenceBand } from '../../utils/ocr/parseMedicineText';

/**
 * Compact confidence badge for suggested OCR fields.
 */
export default function OcrConfidenceChip({ confidence = 0, band: explicitBand = null }) {
  const band = explicitBand || getConfidenceBand(confidence);

  if (band === 'high') {
    return (
      <span
        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-emerald-50 text-emerald-700 border border-emerald-200"
        title="Strong text match; still verify against printed packaging"
      >
        <ShieldCheck size={12} />
        High confidence
      </span>
    );
  }

  if (band === 'medium') {
    return (
      <span
        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-amber-50 text-amber-800 border border-amber-200"
        title="Moderate match; double-check letters and numbers"
      >
        <AlertTriangle size={12} />
        Medium confidence
      </span>
    );
  }

  return (
    <span
      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-slate-100 text-slate-700 border border-slate-200"
      title="Low confidence; inspect printed packaging carefully"
    >
      <HelpCircle size={12} />
      Possible match, please verify
    </span>
  );
}

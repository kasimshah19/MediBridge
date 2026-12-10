import { useState, useEffect } from 'react';
import { Check, RotateCcw, Edit3, AlertTriangle, ChevronDown, ChevronUp } from 'lucide-react';
import Button from '../ui/Button';
import OcrConfidenceChip from './OcrConfidenceChip';
import { formatMonthYearDisplay } from '../../utils/ocr/parseMedicineText';

/**
 * Displays extracted OCR suggestions for donor verification before populating form fields.
 */
export default function OcrResultCard({
  result,
  existingValues = {},
  onApply,
  onRetry,
  onEnterManually,
}) {
  const [selectedBatch, setSelectedBatch] = useState(result?.batchNumber || '');
  const [showRawText, setShowRawText] = useState(false);
  const [confirmOverwriteOpen, setConfirmOverwriteOpen] = useState(false);
  const [applyFlags, setApplyFlags] = useState({
    expiry: Boolean(result?.expiryDate),
    manufacturing: Boolean(result?.manufacturingDate),
    batch: Boolean(result?.batchNumber),
  });

  useEffect(() => {
    setSelectedBatch(result?.batchNumber || '');
    setConfirmOverwriteOpen(false);
    setApplyFlags({
      expiry: Boolean(result?.expiryDate),
      manufacturing: Boolean(result?.manufacturingDate),
      batch: Boolean(result?.batchNumber),
    });
  }, [result]);

  if (!result) return null;

  const hasAnySuggestion = Boolean(
    result.expiryDate || result.manufacturingDate || result.batchNumber
  );

  const batchCandidates =
    Array.isArray(result.batchCandidates) && result.batchCandidates.length > 0
      ? result.batchCandidates
      : result.batchNumber
        ? [result.batchNumber]
        : [];

  const getOverwriteConflicts = () => {
    const conflicts = [];
    if (
      applyFlags.expiry &&
      result.expiryDate &&
      existingValues.expiryDate &&
      existingValues.expiryDate !== result.expiryDate
    ) {
      conflicts.push(
        `Expiry (${formatMonthYearDisplay(existingValues.expiryDate)} -> ${formatMonthYearDisplay(result.expiryDate)})`
      );
    }
    if (
      applyFlags.manufacturing &&
      result.manufacturingDate &&
      existingValues.manufacturingDate &&
      existingValues.manufacturingDate !== result.manufacturingDate
    ) {
      conflicts.push(
        `Manufacturing date (${formatMonthYearDisplay(existingValues.manufacturingDate)} -> ${formatMonthYearDisplay(result.manufacturingDate)})`
      );
    }
    if (
      applyFlags.batch &&
      selectedBatch &&
      existingValues.batchNumber &&
      existingValues.batchNumber.trim().toUpperCase() !== selectedBatch.trim().toUpperCase()
    ) {
      conflicts.push(
        `Batch number (${existingValues.batchNumber} -> ${selectedBatch})`
      );
    }
    return conflicts;
  };

  const commitApply = () => {
    onApply({
      expiryDate: applyFlags.expiry ? result.expiryDate : null,
      manufacturingDate: applyFlags.manufacturing ? result.manufacturingDate : null,
      batchNumber: applyFlags.batch ? selectedBatch : null,
      engine: result.engine || 'device',
    });
  };

  const handleUseValuesClick = () => {
    const conflicts = getOverwriteConflicts();
    if (conflicts.length > 0 && !confirmOverwriteOpen) {
      setConfirmOverwriteOpen(true);
      return;
    }
    commitApply();
  };

  return (
    <div className="p-4 rounded-xl border border-slate-200 bg-white space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h4 className="text-sm font-semibold text-slate-900">
            {hasAnySuggestion ? 'Suggested medicine details' : 'No clear details found'}
          </h4>
          <p className="text-xs text-slate-500 mt-0.5">
            Automated reading can misread embossed foil or curved strips. Please compare carefully with the packaging.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {result.engine === 'gemini' && (
            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium bg-sky-50 text-sky-800 border border-sky-200">
              Read by Gemini
            </span>
          )}
          {typeof result.confidence === 'string' ? (
            <OcrConfidenceChip band={result.confidence} />
          ) : (
            <OcrConfidenceChip
              confidence={Math.max(result.expiryConfidence || 0, result.batchConfidence || 0)}
            />
          )}
        </div>
      </div>

      {!hasAnySuggestion && (
        <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900">
          Could not find a confident expiry date or batch number from this photo. Try cropping tightly around the printed block, improve lighting, or enter details manually.
        </div>
      )}

      {hasAnySuggestion && (
        <div className="space-y-3">
          {result.expiryDate && (
            <label className="flex items-start justify-between gap-3 p-3 rounded-lg bg-slate-50 border border-slate-200 cursor-pointer">
              <div className="flex items-start gap-2.5">
                <input
                  type="checkbox"
                  checked={applyFlags.expiry}
                  onChange={(e) =>
                    setApplyFlags((prev) => ({ ...prev, expiry: e.target.checked }))
                  }
                  className="mt-1 rounded border-slate-300 text-teal-700 focus:ring-teal-600"
                />
                <div>
                  <span className="text-xs font-medium text-slate-500 block">
                    Suggested Expiry Date
                  </span>
                  <span className="text-sm font-semibold text-slate-900">
                    {formatMonthYearDisplay(result.expiryDate)}
                  </span>
                </div>
              </div>
              {typeof result.expiryConfidence === 'number' && (
                <OcrConfidenceChip confidence={result.expiryConfidence} />
              )}
            </label>
          )}

          {result.manufacturingDate && (
            <label className="flex items-start justify-between gap-3 p-3 rounded-lg bg-slate-50 border border-slate-200 cursor-pointer">
              <div className="flex items-start gap-2.5">
                <input
                  type="checkbox"
                  checked={applyFlags.manufacturing}
                  onChange={(e) =>
                    setApplyFlags((prev) => ({ ...prev, manufacturing: e.target.checked }))
                  }
                  className="mt-1 rounded border-slate-300 text-teal-700 focus:ring-teal-600"
                />
                <div>
                  <span className="text-xs font-medium text-slate-500 block">
                    Suggested Manufacturing Date
                  </span>
                  <span className="text-sm font-semibold text-slate-900">
                    {formatMonthYearDisplay(result.manufacturingDate)}
                  </span>
                </div>
              </div>
            </label>
          )}

          {selectedBatch && (
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-2">
              <div className="flex items-start justify-between gap-3">
                <label className="flex items-start gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={applyFlags.batch}
                    onChange={(e) =>
                      setApplyFlags((prev) => ({ ...prev, batch: e.target.checked }))
                    }
                    className="mt-1 rounded border-slate-300 text-teal-700 focus:ring-teal-600"
                  />
                  <div>
                    <span className="text-xs font-medium text-slate-500 block">
                      Suggested Batch / Lot Number
                    </span>
                    <span className="text-sm font-mono font-semibold text-slate-900">
                      {selectedBatch}
                    </span>
                  </div>
                </label>
                {typeof result.batchConfidence === 'number' && (
                  <OcrConfidenceChip confidence={result.batchConfidence} />
                )}
              </div>

              {batchCandidates.length > 1 && (
                <div className="pl-6 space-y-1">
                  <span className="text-[11px] text-slate-500 block">
                    Ambiguous characters detected (O/0 or I/1). Pick the exact code printed:
                  </span>
                  <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Alternative batch candidates">
                    {batchCandidates.map((cand) => (
                      <button
                        key={cand}
                        type="button"
                        role="radio"
                        aria-checked={selectedBatch === cand}
                        onClick={() => setSelectedBatch(cand)}
                        className={`px-2.5 py-1 text-xs font-mono rounded-lg border transition-colors ${
                          selectedBatch === cand
                            ? 'bg-teal-700 text-white border-teal-700'
                            : 'bg-white text-slate-700 border-slate-200 hover:border-teal-400'
                        }`}
                      >
                        {cand}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {result.notes && (
        <p className="text-xs text-slate-600 bg-slate-50 px-3 py-2 rounded-lg border border-slate-200">
          Note: {result.notes}
        </p>
      )}

      {confirmOverwriteOpen && (
        <div
          role="alertdialog"
          aria-label="Confirm replacing existing fields"
          className="p-3 rounded-lg bg-amber-50 border border-amber-300 space-y-2 text-xs text-amber-950"
        >
          <p className="font-semibold flex items-center gap-1.5">
            <AlertTriangle size={14} className="text-amber-700 flex-shrink-0" />
            Replace existing fields you already entered?
          </p>
          <ul className="list-disc pl-5 space-y-0.5">
            {getOverwriteConflicts().map((c, idx) => (
              <li key={idx}>{c}</li>
            ))}
          </ul>
          <div className="flex items-center gap-2 pt-1">
            <Button type="button" size="sm" onClick={commitApply}>
              Yes, replace values
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setConfirmOverwriteOpen(false)}
            >
              Keep existing
            </Button>
          </div>
        </div>
      )}

      {result.rawText && (
        <div>
          <button
            type="button"
            onClick={() => setShowRawText((s) => !s)}
            className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-800"
          >
            {showRawText ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
            {showRawText ? 'Hide raw text' : 'Show raw text'}
          </button>
          {showRawText && (
            <pre className="mt-2 p-2.5 rounded-lg bg-slate-900 text-slate-100 text-[11px] font-mono whitespace-pre-wrap max-h-32 overflow-y-auto">
              {result.rawText}
            </pre>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-100">
        <Button type="button" variant="ghost" size="sm" onClick={onEnterManually}>
          <Edit3 size={14} />
          Enter manually
        </Button>
        <Button type="button" variant="outline" size="sm" onClick={onRetry}>
          <RotateCcw size={14} />
          Retry
        </Button>
        {hasAnySuggestion && (applyFlags.expiry || applyFlags.batch || applyFlags.manufacturing) && (
          <Button type="button" size="sm" onClick={handleUseValuesClick}>
            <Check size={14} />
            Use these values
          </Button>
        )}
      </div>
    </div>
  );
}

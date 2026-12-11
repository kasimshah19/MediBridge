import { useState, useEffect, useMemo } from 'react';
import {
  Check,
  RotateCcw,
  Edit3,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Plus,
  Sparkles,
  Image as ImageIcon,
} from 'lucide-react';
import Button from '../ui/Button';
import OcrConfidenceChip from './OcrConfidenceChip';
import {
  formatMonthYearDisplay,
  getConfidenceBand,
} from '../../utils/ocr/parseMedicineText';

const MEDICINE_TYPE_OPTIONS = [
  { value: 'tablet', label: 'Tablet' },
  { value: 'capsule', label: 'Capsule' },
  { value: 'syrup', label: 'Syrup / Liquid' },
  { value: 'ointment', label: 'Ointment / Gel' },
  { value: 'drops', label: 'Drops (Eye/Ear)' },
  { value: 'inhaler', label: 'Inhaler / Resp.' },
  { value: 'powder', label: 'Powder' },
  { value: 'injection', label: 'Injection (Non-accepted)' },
  { value: 'other', label: 'Other Form' },
];

const PACKAGING_UNIT_OPTIONS = [
  { value: 'strip', label: 'Strip(s)' },
  { value: 'box', label: 'Box(es)' },
  { value: 'bottle', label: 'Bottle(s)' },
  { value: 'tube', label: 'Tube(s)' },
  { value: 'pack', label: 'Pack(s)' },
  { value: 'vial', label: 'Vial(s)' },
];

const STORAGE_OPTIONS = [
  { value: 'room_temperature', label: 'Room Temperature (Clean & Dry, <25°C)' },
  { value: 'refrigerated', label: 'Refrigerated (2°C - 8°C, Cold Chain)' },
];

const DEFAULT_EXISTING_DEFAULTS = {
  medicineType: 'tablet',
  unit: 'strip',
  storageCondition: 'room_temperature',
  isPrescriptionOnly: false,
};

function normalizeFieldsFromResult(result) {
  if (!result) return {};
  if (result.fields && typeof result.fields === 'object') {
    return result.fields;
  }
  // Support legacy flat shapes returned by older mocks
  const makeField = (val, conf, extraCands = []) => {
    if (!val && (!extraCands || extraCands.length === 0)) {
      return { candidates: [], best: null };
    }
    const baseCands =
      extraCands && extraCands.length > 0
        ? extraCands.map((v, idx) =>
            typeof v === 'object'
              ? { ...v, band: v.band || getConfidenceBand(v.confidence ?? conf ?? 0.8) }
              : {
                  value: v,
                  confidence: idx === 0 ? conf ?? 0.8 : Math.max(0.45, (conf ?? 0.8) - 0.15),
                  band: getConfidenceBand(idx === 0 ? conf ?? 0.8 : Math.max(0.45, (conf ?? 0.8) - 0.15)),
                }
          )
        : [
            {
              value: val,
              confidence: conf ?? 0.8,
              band: getConfidenceBand(conf ?? 0.8),
            },
          ];
    return { candidates: baseCands, best: baseCands[0] || null };
  };

  return {
    expiry: makeField(result.expiryDate, result.expiryConfidence || 0.85),
    manufacturing: makeField(result.manufacturingDate, result.mfgConfidence || 0.8),
    batch: makeField(result.batchNumber, result.batchConfidence || 0.8, result.batchCandidates),
  };
}

function getRowDisplayValue(fieldKey, val) {
  if (val === null || val === undefined || val === '') return '';
  if (fieldKey === 'expiry' || fieldKey === 'manufacturing') {
    return formatMonthYearDisplay(val) || String(val);
  }
  if (fieldKey === 'prescriptionOnly') {
    return val ? 'Yes (Rx required)' : 'No';
  }
  if (fieldKey === 'unitsPerPack') {
    return typeof val === 'object' ? String(val.value ?? '') : String(val);
  }
  return String(val);
}

const REVIEW_FIELD_DEFS = [
  { key: 'name', label: 'Medicine Name', kind: 'text', placeholder: 'e.g. Dolo' },
  { key: 'strength', label: 'Strength', kind: 'text', placeholder: 'e.g. 650 mg' },
  { key: 'genericName', label: 'Generic / Salt Composition', kind: 'text', placeholder: 'e.g. Paracetamol' },
  { key: 'manufacturer', label: 'Manufacturer', kind: 'text', placeholder: 'e.g. Micro Labs Ltd' },
  { key: 'medicineType', label: 'Dosage Form', kind: 'select', options: MEDICINE_TYPE_OPTIONS },
  { key: 'unitsPerPack', label: 'Units per Pack', kind: 'number', placeholder: 'e.g. 15' },
  { key: 'suggestedUnit', label: 'Packaging Unit', kind: 'select', options: PACKAGING_UNIT_OPTIONS },
  { key: 'storageCondition', label: 'Storage Condition', kind: 'select', options: STORAGE_OPTIONS },
  { key: 'prescriptionOnly', label: 'Prescription (Rx)', kind: 'boolean' },
  { key: 'batch', label: 'Batch / Lot Number', kind: 'batch', placeholder: 'e.g. XY1234' },
  { key: 'expiry', label: 'Expiry Date (YYYY-MM)', kind: 'date', placeholder: '2027-07' },
  { key: 'manufacturing', label: 'Mfg Date (YYYY-MM)', kind: 'date', placeholder: '2025-08' },
];

/**
 * Combines extracted brand name and strength cleanly when form has a single combined name field.
 */
function combineNameAndStrength(nameVal, strengthVal) {
  const n = (nameVal || '').trim();
  const s = (strengthVal || '').trim();
  if (!n && !s) return '';
  if (!s) return n;
  if (!n) return s;
  if (n.toLowerCase().includes(s.toLowerCase())) return n;
  // Avoid "Dolo 650 650 mg" when name already ends with the strength's bare digits
  const numPart = s.match(/^(\d+(?:\.\d+)?)\s*(mg|mcg|ml|g|iu|%)/i);
  if (numPart) {
    const endDigitRe = new RegExp(`\\b${numPart[1]}$`, 'i');
    if (endDigitRe.test(n)) {
      return `${n} ${numPart[2]}`;
    }
  }
  return `${n} ${s}`;
}

/**
 * Review table displaying all extracted packaging fields for donor inspection before one-click apply.
 */
export default function OcrResultCard({
  result,
  existingValues = {},
  onApply,
  onRetry,
  onAddAnotherSide,
  canAddAnotherSide = false,
  onEnterManually,
}) {
  const fieldsMap = useMemo(() => normalizeFieldsFromResult(result), [result]);

  const [rowValues, setRowValues] = useState({});
  const [applyFlags, setApplyFlags] = useState({});
  const [showRawText, setShowRawText] = useState(false);
  const [confirmOverwriteOpen, setConfirmOverwriteOpen] = useState(false);
  const [conflictChoices, setConflictChoices] = useState({});

  useEffect(() => {
    if (!result) return;
    const initValues = {};
    const initFlags = {};
    for (const def of REVIEW_FIELD_DEFS) {
      const f = fieldsMap[def.key];
      const best = f?.best;
      if (best && best.value !== null && best.value !== undefined && best.value !== '') {
        let val = best.value;
        if (def.key === 'unitsPerPack' && typeof val === 'object') {
          val = val.value ?? '';
        }
        if (def.key === 'batch') {
          val = String(val).trim().toUpperCase();
        }
        initValues[def.key] = val;
        const band = best.band || getConfidenceBand(best.confidence ?? 0);
        // Tick every row with HIGH or MEDIUM confidence; leave LOW confidence unticked
        initFlags[def.key] = band === 'high' || band === 'medium';
      } else {
        initFlags[def.key] = false;
      }
    }
    setRowValues(initValues);
    setApplyFlags(initFlags);
    setConfirmOverwriteOpen(false);
    setConflictChoices({});
  }, [result, fieldsMap]);

  if (!result) return null;

  const detectedRows = REVIEW_FIELD_DEFS.filter((def) => {
    const f = fieldsMap[def.key];
    return Boolean(f?.best && f.best.value !== null && f.best.value !== undefined && f.best.value !== '');
  });

  const hasAnySuggestion = detectedRows.length > 0;
  const anyTicked = detectedRows.some((def) => applyFlags[def.key]);

  // Conflict check against truly user-entered values (never treating untouched form defaults as typed!)
  const getOverwriteConflicts = () => {
    const dirty = existingValues.dirtyFields || {};
    const conflicts = [];

    const checkConflict = (key, label, existingRaw, incomingRaw, { isDefaultable = false, defaultVal = undefined } = {}) => {
      if (!applyFlags[key] && key !== 'strength') return;
      if (key === 'strength' && !applyFlags.strength && !applyFlags.name) return;

      const incStr = getRowDisplayValue(key, incomingRaw);
      if (!incStr) return;

      if (isDefaultable) {
        const isDirty = Boolean(dirty[key]);
        const isNonDefault = existingRaw !== undefined && existingRaw !== '' && existingRaw !== defaultVal;
        if (!isDirty && !isNonDefault) return;
      }

      if (existingRaw === undefined || existingRaw === null || existingRaw === '') return;
      const exStr =
        key === 'prescriptionOnly'
          ? existingRaw
            ? 'Yes (Rx required)'
            : 'No'
          : key === 'expiry' || key === 'manufacturing'
            ? formatMonthYearDisplay(existingRaw) || String(existingRaw)
            : String(existingRaw).trim();

      if (!exStr) return;
      if (exStr.toUpperCase() === incStr.trim().toUpperCase()) return;

      conflicts.push({
        key,
        label,
        existingDisplay: exStr,
        incomingDisplay: incStr,
      });
    };

    const combinedIncomingName =
      applyFlags.name || applyFlags.strength
        ? combineNameAndStrength(
            applyFlags.name ? rowValues.name : '',
            applyFlags.strength ? rowValues.strength : ''
          )
        : '';
    if (combinedIncomingName && existingValues.name?.trim()) {
      if (existingValues.name.trim().toUpperCase() !== combinedIncomingName.trim().toUpperCase()) {
        conflicts.push({
          key: 'name',
          label: 'Medicine Name',
          existingDisplay: existingValues.name.trim(),
          incomingDisplay: combinedIncomingName,
        });
      }
    }

    checkConflict('genericName', 'Generic Name', existingValues.genericName, rowValues.genericName);
    checkConflict('manufacturer', 'Manufacturer', existingValues.manufacturer, rowValues.manufacturer);
    checkConflict('medicineType', 'Dosage Form', existingValues.medicineType, rowValues.medicineType, {
      isDefaultable: true,
      defaultVal: DEFAULT_EXISTING_DEFAULTS.medicineType,
    });
    checkConflict('unitsPerPack', 'Units per Pack', existingValues.unitsPerPack, rowValues.unitsPerPack);
    checkConflict('suggestedUnit', 'Packaging Unit', existingValues.unit, rowValues.suggestedUnit, {
      isDefaultable: true,
      defaultVal: DEFAULT_EXISTING_DEFAULTS.unit,
    });
    checkConflict('storageCondition', 'Storage Condition', existingValues.storageCondition, rowValues.storageCondition, {
      isDefaultable: true,
      defaultVal: DEFAULT_EXISTING_DEFAULTS.storageCondition,
    });
    checkConflict('prescriptionOnly', 'Prescription (Rx)', existingValues.isPrescriptionOnly, rowValues.prescriptionOnly, {
      isDefaultable: true,
      defaultVal: DEFAULT_EXISTING_DEFAULTS.isPrescriptionOnly,
    });
    checkConflict('batch', 'Batch Number', existingValues.batchNumber, rowValues.batch);
    checkConflict('expiry', 'Expiry Date', existingValues.expiryDate, rowValues.expiry);
    checkConflict('manufacturing', 'Mfg Date', existingValues.manufacturingDate, rowValues.manufacturing);

    return conflicts;
  };

  const commitApply = (overrides = null) => {
    const allowField = (k) => {
      if (!applyFlags[k]) return false;
      if (overrides && Object.prototype.hasOwnProperty.call(overrides, k)) {
        return Boolean(overrides[k]);
      }
      return true;
    };

    const payload = {
      engine: result.engine || 'device',
    };

    const nameAllowed = allowField('name');
    const strengthAllowed = allowField('strength');
    if (nameAllowed || strengthAllowed) {
      // Check if user only replaced/kept name in conflict dialog
      const combined = combineNameAndStrength(
        nameAllowed ? rowValues.name : existingValues.name || '',
        strengthAllowed ? rowValues.strength : ''
      );
      if (combined) {
        payload.name = combined;
      }
    }

    if (allowField('genericName') && rowValues.genericName) {
      payload.genericName = String(rowValues.genericName).trim();
    }
    if (allowField('manufacturer') && rowValues.manufacturer) {
      payload.manufacturer = String(rowValues.manufacturer).trim();
    }
    if (allowField('medicineType') && rowValues.medicineType) {
      payload.medicineType = rowValues.medicineType;
    }
    if (allowField('unitsPerPack') && rowValues.unitsPerPack !== '' && rowValues.unitsPerPack !== undefined) {
      const n = parseInt(rowValues.unitsPerPack, 10);
      if (Number.isFinite(n) && n > 0) payload.unitsPerPack = n;
    }
    if (allowField('suggestedUnit') && rowValues.suggestedUnit) {
      payload.unit = rowValues.suggestedUnit;
    }
    if (allowField('storageCondition') && rowValues.storageCondition) {
      payload.storageCondition = rowValues.storageCondition;
    }
    if (allowField('prescriptionOnly') && typeof rowValues.prescriptionOnly === 'boolean') {
      payload.isPrescriptionOnly = rowValues.prescriptionOnly;
    }
    if (allowField('batch') && rowValues.batch) {
      payload.batchNumber = String(rowValues.batch).trim().toUpperCase();
    } else {
      payload.batchNumber = null;
    }
    if (allowField('expiry') && rowValues.expiry) {
      payload.expiryDate = String(rowValues.expiry).trim();
    } else {
      payload.expiryDate = null;
    }
    if (allowField('manufacturing') && rowValues.manufacturing) {
      payload.manufacturingDate = String(rowValues.manufacturing).trim();
    } else {
      payload.manufacturingDate = null;
    }

    onApply(payload);
  };

  const handleUseValuesClick = () => {
    const conflicts = getOverwriteConflicts();
    if (conflicts.length > 0 && !confirmOverwriteOpen) {
      const initialChoices = {};
      conflicts.forEach((c) => {
        initialChoices[c.key] = true;
      });
      setConflictChoices(initialChoices);
      setConfirmOverwriteOpen(true);
      return;
    }
    commitApply(confirmOverwriteOpen ? conflictChoices : null);
  };

  const topConfidence = detectedRows.reduce((max, def) => {
    const c = fieldsMap[def.key]?.best?.confidence ?? 0;
    return Math.max(max, c);
  }, 0);

  const conflicts = confirmOverwriteOpen ? getOverwriteConflicts() : [];

  return (
    <div
      className="p-4 rounded-xl border border-slate-200 bg-white space-y-4"
      aria-live="polite"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h4 className="text-sm font-semibold text-slate-900">
            {hasAnySuggestion ? 'Review detected packaging details' : 'No clear details found'}
          </h4>
          <p className="text-xs text-slate-500 mt-0.5">
            OCR can misread curved strips, embossed foil, or tiny print. Verify carefully before filling.
          </p>
        </div>
        <OcrConfidenceChip confidence={topConfidence} />
      </div>

      {result.restrictedWarning && (
        <div
          role="alert"
          className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-900 flex items-start gap-2"
        >
          <AlertTriangle size={14} className="text-rose-600 shrink-0 mt-0.5" />
          <span>{result.restrictedWarning}</span>
        </div>
      )}

      {!hasAnySuggestion && (
        <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900">
          Could not read clear details from this photo. Try adding another side, cropping tightly around printed text, improving lighting, or entering details manually.
        </div>
      )}

      {hasAnySuggestion && (
        <div className="space-y-2.5">
          {detectedRows.map((def) => {
            const fieldData = fieldsMap[def.key];
            const best = fieldData?.best;
            const cands = Array.isArray(fieldData?.candidates) ? fieldData.candidates : [];
            const val = rowValues[def.key] ?? '';
            const band = best?.band || getConfidenceBand(best?.confidence ?? 0);
            const isChecked = Boolean(applyFlags[def.key]);

            return (
              <div
                key={def.key}
                className={`p-3 rounded-lg border transition-colors space-y-2 ${
                  isChecked ? 'bg-slate-50 border-slate-200' : 'bg-white border-slate-200/70'
                }`}
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex items-start gap-2.5 flex-1 min-w-0">
                    <input
                      id={`ocr-tick-${def.key}`}
                      type="checkbox"
                      aria-label={`Include ${def.label}`}
                      checked={isChecked}
                      onChange={(e) =>
                        setApplyFlags((prev) => ({ ...prev, [def.key]: e.target.checked }))
                      }
                      className="mt-1.5 rounded border-slate-300 text-teal-700 focus:ring-teal-600 w-4 h-4 shrink-0"
                    />
                    <div className="flex-1 min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <label
                          htmlFor={`ocr-val-${def.key}`}
                          className="text-xs font-medium text-slate-600"
                        >
                          {def.label}
                        </label>
                        {best?.correctedFromList && (
                          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-teal-50 text-teal-800 border border-teal-200 text-[10px] font-medium">
                            <Sparkles size={10} />
                            corrected from list
                          </span>
                        )}
                        {Array.isArray(best?.photoLabels) &&
                          best.photoLabels.map((pl) => (
                            <span
                              key={pl}
                              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-200/70 text-slate-700 text-[10px] font-medium"
                            >
                              <ImageIcon size={9} />
                              {pl}
                            </span>
                          ))}
                        {best?.agreedAcrossPhotos && (
                          <span className="text-[10px] font-medium text-emerald-700">
                            (confirmed across photos)
                          </span>
                        )}
                      </div>

                      {def.kind === 'select' ? (
                        <select
                          id={`ocr-val-${def.key}`}
                          aria-label={def.label}
                          value={String(val)}
                          onChange={(e) =>
                            setRowValues((prev) => ({ ...prev, [def.key]: e.target.value }))
                          }
                          className="w-full px-2.5 py-1.5 text-xs sm:text-sm font-medium rounded-lg border border-slate-300 bg-white text-slate-900 focus:border-teal-600 outline-none"
                        >
                          {def.options.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      ) : def.kind === 'boolean' ? (
                        <select
                          id={`ocr-val-${def.key}`}
                          aria-label={def.label}
                          value={val ? 'true' : 'false'}
                          onChange={(e) =>
                            setRowValues((prev) => ({
                              ...prev,
                              [def.key]: e.target.value === 'true',
                            }))
                          }
                          className="w-full px-2.5 py-1.5 text-xs sm:text-sm font-medium rounded-lg border border-slate-300 bg-white text-slate-900 focus:border-teal-600 outline-none"
                        >
                          <option value="true">Yes (Rx / Schedule Drug)</option>
                          <option value="false">No</option>
                        </select>
                      ) : (
                        <div className="flex flex-wrap items-center gap-2">
                          <input
                            id={`ocr-val-${def.key}`}
                            aria-label={def.label}
                            type={def.kind === 'number' ? 'number' : 'text'}
                            min={def.kind === 'number' ? 1 : undefined}
                            placeholder={def.placeholder}
                            value={String(val)}
                            onChange={(e) => {
                              const v =
                                def.key === 'batch'
                                  ? e.target.value.toUpperCase()
                                  : e.target.value;
                              setRowValues((prev) => ({ ...prev, [def.key]: v }));
                            }}
                            className={`flex-1 min-w-[140px] px-2.5 py-1.5 text-xs sm:text-sm rounded-lg border border-slate-300 bg-white text-slate-900 focus:border-teal-600 outline-none ${
                              def.kind === 'batch' ? 'font-mono font-semibold' : 'font-medium'
                            }`}
                          />
                          {(def.key === 'expiry' || def.key === 'manufacturing') &&
                            /^\d{4}-\d{2}$/.test(String(val)) && (
                              <span className="text-xs text-slate-600 font-medium">
                                ({formatMonthYearDisplay(String(val))})
                              </span>
                            )}
                          {def.key === 'unitsPerPack' && best?.unit && (
                            <span className="text-xs text-slate-500">({best.unit})</span>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="pl-6 sm:pl-0 shrink-0">
                    <OcrConfidenceChip confidence={best?.confidence ?? 0} band={band} />
                  </div>
                </div>

                {cands.length > 1 && (
                  <div className="pl-6 space-y-1">
                    <span className="text-[11px] text-slate-500 block">
                      {def.key === 'batch'
                        ? 'Alternative candidates detected (O/0 or I/1). Pick the exact printed value:'
                        : 'Other candidates detected:'}
                    </span>
                    <div
                      className="flex flex-wrap gap-1.5"
                      role="radiogroup"
                      aria-label={`Alternative ${def.label} candidates`}
                    >
                      {cands.map((cand, idx) => {
                        const candVal =
                          def.key === 'unitsPerPack' && typeof cand.value === 'object'
                            ? cand.value.value
                            : cand.value;
                        const active =
                          String(val).trim().toUpperCase() ===
                          String(candVal).trim().toUpperCase();
                        return (
                          <button
                            key={`${String(candVal)}-${idx}`}
                            type="button"
                            role="radio"
                            aria-checked={active}
                            onClick={() =>
                              setRowValues((prev) => ({
                                ...prev,
                                [def.key]:
                                  def.key === 'batch'
                                    ? String(candVal).toUpperCase()
                                    : candVal,
                              }))
                            }
                            className={`px-2.5 py-1 text-xs rounded-lg border transition-colors ${
                              def.key === 'batch' ? 'font-mono' : ''
                            } ${
                              active
                                ? 'bg-teal-700 text-white border-teal-700'
                                : 'bg-white text-slate-700 border-slate-200 hover:border-teal-400'
                            }`}
                          >
                            {getRowDisplayValue(def.key, candVal)}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            );
          })}

          <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200/80 text-[11px] text-slate-600">
            Donation quantity and packaging condition cannot be read from print and are never auto-filled — you will enter those yourself.
          </div>
        </div>
      )}

      {result.notes && (
        <p className="text-xs text-slate-600 bg-slate-50 px-3 py-2 rounded-lg border border-slate-200">
          Note: {result.notes}
        </p>
      )}

      {confirmOverwriteOpen && conflicts.length > 0 && (
        <div
          role="alertdialog"
          aria-label="Confirm replacing existing fields"
          className="p-3 rounded-lg bg-amber-50 border border-amber-300 space-y-2.5 text-xs text-amber-950"
        >
          <p className="font-semibold flex items-center gap-1.5">
            <AlertTriangle size={14} className="text-amber-700 flex-shrink-0" />
            Replace these {conflicts.length} {conflicts.length === 1 ? 'value' : 'values'}?
          </p>
          <div className="space-y-1.5">
            {conflicts.map((c) => (
              <label
                key={c.key}
                className="flex items-start gap-2 bg-white/80 rounded px-2.5 py-1.5 border border-amber-200 cursor-pointer"
              >
                <input
                  type="checkbox"
                  checked={conflictChoices[c.key] !== false}
                  onChange={(e) =>
                    setConflictChoices((prev) => ({
                      ...prev,
                      [c.key]: e.target.checked,
                    }))
                  }
                  className="mt-0.5 rounded border-amber-400 text-teal-700"
                />
                <span>
                  <strong>{c.label}:</strong> {c.existingDisplay} →{' '}
                  <span className="font-semibold text-teal-900">{c.incomingDisplay}</span>
                </span>
              </label>
            ))}
          </div>
          <div className="flex items-center gap-2 pt-1">
            <Button
              type="button"
              size="sm"
              onClick={() => commitApply(conflictChoices)}
            >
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
        {canAddAnotherSide && onAddAnotherSide && (
          <Button type="button" variant="outline" size="sm" onClick={onAddAnotherSide}>
            <Plus size={14} />
            Add another side
          </Button>
        )}
        <Button type="button" variant="outline" size="sm" onClick={onRetry}>
          <RotateCcw size={14} />
          Retry
        </Button>
        {hasAnySuggestion && anyTicked && (
          <Button type="button" size="sm" onClick={handleUseValuesClick}>
            <Check size={14} />
            Fill the form
          </Button>
        )}
      </div>
    </div>
  );
}

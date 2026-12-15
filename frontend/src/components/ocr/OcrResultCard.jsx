import { useState, useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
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
import AssistHint from '../ui/AssistHint';
import OcrConfidenceChip from './OcrConfidenceChip';
import { useFeatureEnabled } from '../../hooks/usePublicConfig';
import {
  suggestCategoryClient,
  THERAPEUTIC_CATEGORY_ARRAY,
} from '../../utils/categorySuggestions';
import {
  formatMonthYearDisplay,
  getConfidenceBand,
} from '../../utils/ocr/parseMedicineText';

const MEDICINE_TYPE_IDS = [
  'tablet',
  'capsule',
  'syrup',
  'ointment',
  'drops',
  'inhaler',
  'powder',
  'injection',
  'other',
];

const PACKAGING_UNIT_IDS = ['strip', 'box', 'bottle', 'tube', 'pack', 'vial'];

const STORAGE_IDS = ['room_temperature', 'refrigerated'];

const DEFAULT_EXISTING_DEFAULTS = {
  medicineType: 'tablet',
  unit: 'strip',
  storageCondition: 'room_temperature',
  isPrescriptionOnly: false,
};

function normalizeFieldsFromResult(result, { categoriesEnabled = true } = {}) {
  if (!result) return {};
  if (result.fields && typeof result.fields === 'object') {
    const base = { ...result.fields };
    if (categoriesEnabled && !base.suggestedCategory) {
      const catHint = suggestCategoryClient({
        name: base.name?.best?.value || '',
        genericName: base.genericName?.best?.value || '',
      });
      if (catHint?.category) {
        base.suggestedCategory = {
          candidates: [
            {
              value: catHint.category,
              confidence: 0.68,
              band: 'medium',
              suggestedFromCategoryLookup: true,
            },
          ],
          best: {
            value: catHint.category,
            confidence: 0.68,
            band: 'medium',
            suggestedFromCategoryLookup: true,
          },
        };
      }
    }
    return base;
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

function getRowDisplayValue(fieldKey, val, t) {
  if (val === null || val === undefined || val === '') return '';
  if (fieldKey === 'expiry' || fieldKey === 'manufacturing') {
    return formatMonthYearDisplay(val) || String(val);
  }
  if (fieldKey === 'prescriptionOnly') {
    return val
      ? t ? t('ocr.resultCard.yesRxShort') : 'Yes (Rx required)'
      : t ? t('ocr.resultCard.no') : 'No';
  }
  if (fieldKey === 'unitsPerPack') {
    return typeof val === 'object' ? String(val.value ?? '') : String(val);
  }
  return String(val);
}

function getReviewFieldDefs(t) {
  const medicineTypeOptions = MEDICINE_TYPE_IDS.map((id) => ({
    value: id,
    label: t(`wizard.types.${id}`),
  }));
  const unitOptions = PACKAGING_UNIT_IDS.map((id) => ({
    value: id,
    label: t(`wizard.units.${id}`),
  }));
  const storageOptions = STORAGE_IDS.map((id) => ({
    value: id,
    label: t(`wizard.storage.${id}`),
  }));
  const categoryOptions = THERAPEUTIC_CATEGORY_ARRAY.map((id) => ({
    value: id,
    label: t(`common:categories.${id}`),
  }));

  return [
    {
      key: 'name',
      label: t('ocr.resultCard.fields.name'),
      kind: 'text',
      placeholder: t('ocr.resultCard.fields.namePlaceholder'),
    },
    {
      key: 'strength',
      label: t('ocr.resultCard.fields.strength'),
      kind: 'text',
      placeholder: t('ocr.resultCard.fields.strengthPlaceholder'),
    },
    {
      key: 'genericName',
      label: t('ocr.resultCard.fields.genericName'),
      kind: 'text',
      placeholder: t('ocr.resultCard.fields.genericNamePlaceholder'),
    },
    {
      key: 'manufacturer',
      label: t('ocr.resultCard.fields.manufacturer'),
      kind: 'text',
      placeholder: t('ocr.resultCard.fields.manufacturerPlaceholder'),
    },
    {
      key: 'medicineType',
      label: t('ocr.resultCard.fields.medicineType'),
      kind: 'select',
      options: medicineTypeOptions,
    },
    {
      key: 'unitsPerPack',
      label: t('ocr.resultCard.fields.unitsPerPack'),
      kind: 'number',
      placeholder: t('ocr.resultCard.fields.unitsPerPackPlaceholder'),
    },
    {
      key: 'suggestedUnit',
      label: t('ocr.resultCard.fields.suggestedUnit'),
      kind: 'select',
      options: unitOptions,
    },
    {
      key: 'storageCondition',
      label: t('ocr.resultCard.fields.storageCondition'),
      kind: 'select',
      options: storageOptions,
    },
    { key: 'prescriptionOnly', label: t('ocr.resultCard.fields.prescriptionOnly'), kind: 'boolean' },
    {
      key: 'batch',
      label: t('ocr.resultCard.fields.batch'),
      kind: 'batch',
      placeholder: t('ocr.resultCard.fields.batchPlaceholder'),
    },
    {
      key: 'expiry',
      label: t('ocr.resultCard.fields.expiry'),
      kind: 'date',
      placeholder: t('ocr.resultCard.fields.expiryPlaceholder'),
    },
    {
      key: 'manufacturing',
      label: t('ocr.resultCard.fields.manufacturing'),
      kind: 'date',
      placeholder: t('ocr.resultCard.fields.manufacturingPlaceholder'),
    },
    {
      key: 'suggestedCategory',
      label: t('ocr.resultCard.fields.suggestedCategory'),
      kind: 'select',
      options: categoryOptions,
      isCategorySuggestion: true,
    },
  ];
}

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
  categoriesEnabled: categoriesEnabledProp,
  onApply,
  onRetry,
  onAddAnotherSide,
  canAddAnotherSide = false,
  onEnterManually,
}) {
  const { t } = useTranslation(['donor', 'common']);
  const { enabled: flagCategoriesEnabled } = useFeatureEnabled('categories');
  const categoriesEnabled =
    categoriesEnabledProp !== undefined ? Boolean(categoriesEnabledProp) : flagCategoriesEnabled;
  const fieldsMap = useMemo(
    () => normalizeFieldsFromResult(result, { categoriesEnabled }),
    [result, categoriesEnabled]
  );
  const reviewFieldDefs = useMemo(() => getReviewFieldDefs(t), [t]);

  const [rowValues, setRowValues] = useState({});
  const [applyFlags, setApplyFlags] = useState({});
  const [categoryEditedByUser, setCategoryEditedByUser] = useState(false);
  const [showRawText, setShowRawText] = useState(false);
  const [confirmOverwriteOpen, setConfirmOverwriteOpen] = useState(false);
  const [conflictChoices, setConflictChoices] = useState({});

  useEffect(() => {
    if (!result) return;
    const isDevanagariMode =
      result.verifyNotice === 'low_medium_verify' ||
      (result.labelLanguage && result.labelLanguage !== 'eng');
    const initValues = {};
    const initFlags = {};
    for (const def of reviewFieldDefs) {
      if (def.key === 'suggestedCategory' && !categoriesEnabled) {
        initFlags[def.key] = false;
        continue;
      }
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
        if (def.key === 'suggestedCategory') {
          // Part 9 requirement: suggested category in OCR apply step is NEVER auto-ticked by default
          initFlags[def.key] = false;
        } else {
          const rawBand = best.band || getConfidenceBand(best.confidence ?? 0);
          const band = isDevanagariMode && rawBand === 'high' ? 'medium' : rawBand;
          // Tick rows only up to MEDIUM confidence (leave LOW unticked; cap Hindi/Marathi to medium)
          initFlags[def.key] = band === 'high' || band === 'medium';
        }
      } else {
        initFlags[def.key] = false;
      }
    }
    setRowValues(initValues);
    setApplyFlags(initFlags);
    setCategoryEditedByUser(false);
    setConfirmOverwriteOpen(false);
    setConflictChoices({});
  }, [result, fieldsMap, reviewFieldDefs, categoriesEnabled]);

  if (!result) return null;

  const detectedRows = reviewFieldDefs.filter((def) => {
    if (def.key === 'suggestedCategory' && !categoriesEnabled) return false;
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

      const incStr = getRowDisplayValue(key, incomingRaw, t);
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
            ? t('ocr.resultCard.yesRxShort')
            : t('ocr.resultCard.no')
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
          label: t('ocr.resultCard.fields.name'),
          existingDisplay: existingValues.name.trim(),
          incomingDisplay: combinedIncomingName,
        });
      }
    }

    checkConflict('genericName', t('ocr.resultCard.fields.genericName'), existingValues.genericName, rowValues.genericName);
    checkConflict('manufacturer', t('ocr.resultCard.fields.manufacturer'), existingValues.manufacturer, rowValues.manufacturer);
    checkConflict('medicineType', t('ocr.resultCard.fields.medicineType'), existingValues.medicineType, rowValues.medicineType, {
      isDefaultable: true,
      defaultVal: DEFAULT_EXISTING_DEFAULTS.medicineType,
    });
    checkConflict('unitsPerPack', t('ocr.resultCard.fields.unitsPerPack'), existingValues.unitsPerPack, rowValues.unitsPerPack);
    checkConflict('suggestedUnit', t('ocr.resultCard.fields.suggestedUnit'), existingValues.unit, rowValues.suggestedUnit, {
      isDefaultable: true,
      defaultVal: DEFAULT_EXISTING_DEFAULTS.unit,
    });
    checkConflict('storageCondition', t('ocr.resultCard.fields.storageCondition'), existingValues.storageCondition, rowValues.storageCondition, {
      isDefaultable: true,
      defaultVal: DEFAULT_EXISTING_DEFAULTS.storageCondition,
    });
    checkConflict('prescriptionOnly', t('ocr.resultCard.fields.prescriptionOnly'), existingValues.isPrescriptionOnly, rowValues.prescriptionOnly, {
      isDefaultable: true,
      defaultVal: DEFAULT_EXISTING_DEFAULTS.isPrescriptionOnly,
    });
    checkConflict('batch', t('ocr.resultCard.fields.batch'), existingValues.batchNumber, rowValues.batch);
    checkConflict('expiry', t('ocr.resultCard.fields.expiry'), existingValues.expiryDate, rowValues.expiry);
    checkConflict('manufacturing', t('ocr.resultCard.fields.manufacturing'), existingValues.manufacturingDate, rowValues.manufacturing);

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
    if (categoriesEnabled && allowField('suggestedCategory') && rowValues.suggestedCategory) {
      payload.category = String(rowValues.suggestedCategory).trim();
      payload.categorySource = categoryEditedByUser ? 'manual' : 'suggested';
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

  const isDevanagariMode =
    result.verifyNotice === 'low_medium_verify' ||
    (result.labelLanguage && result.labelLanguage !== 'eng');

  const topConfidence = detectedRows.reduce((max, def) => {
    const c = fieldsMap[def.key]?.best?.confidence ?? 0;
    return Math.max(max, isDevanagariMode ? Math.min(0.74, c) : c);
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
            {hasAnySuggestion ? t('ocr.resultCard.reviewTitle') : t('ocr.resultCard.noneFoundTitle')}
          </h4>
          <p className="text-xs text-slate-500 mt-0.5">
            {t('ocr.resultCard.accuracyNote')}
          </p>
        </div>
        <OcrConfidenceChip
          confidence={topConfidence}
          band={isDevanagariMode ? 'low_medium_verify' : null}
        />
      </div>

      {isDevanagariMode && (
        <div
          data-testid="ocr-devanagari-honesty-banner"
          className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900"
        >
          {t('ocr.resultCard.devanagariVerifyNote')}
        </div>
      )}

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
          {t('ocr.resultCard.noneFoundDesc')}
        </div>
      )}

      {hasAnySuggestion && (
        <div className="space-y-2.5">
          {detectedRows.map((def) => {
            const fieldData = fieldsMap[def.key];
            const best = fieldData?.best;
            const cands = Array.isArray(fieldData?.candidates) ? fieldData.candidates : [];
            const val = rowValues[def.key] ?? '';
            const rawBand = best?.band || getConfidenceBand(best?.confidence ?? 0);
            const band = isDevanagariMode ? 'low_medium_verify' : rawBand;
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
                      aria-label={t('ocr.resultCard.includeAria', { label: def.label })}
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
                        {def.isCategorySuggestion && (
                          <AssistHint variant="suggestion" />
                        )}
                        {best?.correctedFromList && (
                          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-teal-50 text-teal-800 border border-teal-200 text-[10px] font-medium">
                            <Sparkles size={10} />
                            {t('ocr.resultCard.correctedFromList')}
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
                            {t('ocr.resultCard.confirmedAcrossPhotos')}
                          </span>
                        )}
                      </div>

                      {def.kind === 'select' ? (
                        <select
                          id={`ocr-val-${def.key}`}
                          aria-label={def.label}
                          value={String(val)}
                          onChange={(e) => {
                            if (def.key === 'suggestedCategory') {
                              setCategoryEditedByUser(true);
                            }
                            setRowValues((prev) => ({ ...prev, [def.key]: e.target.value }));
                          }}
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
                          <option value="true">{t('ocr.resultCard.yesRx')}</option>
                          <option value="false">{t('ocr.resultCard.no')}</option>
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
                        ? t('ocr.resultCard.altBatchHint')
                        : t('ocr.resultCard.altOtherHint')}
                    </span>
                    <div
                      className="flex flex-wrap gap-1.5"
                      role="radiogroup"
                      aria-label={t('ocr.resultCard.altAria', { label: def.label })}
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
                            {getRowDisplayValue(def.key, candVal, t)}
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
            {t('ocr.resultCard.qtyPackagingNote')}
          </div>
        </div>
      )}

      {result.notes && (
        <p className="text-xs text-slate-600 bg-slate-50 px-3 py-2 rounded-lg border border-slate-200">
          {t('ocr.resultCard.notePrefix', { text: result.notes })}
        </p>
      )}

      {confirmOverwriteOpen && conflicts.length > 0 && (
        <div
          role="alertdialog"
          aria-label={t('ocr.resultCard.confirmReplaceAria')}
          className="p-3 rounded-lg bg-amber-50 border border-amber-300 space-y-2.5 text-xs text-amber-950"
        >
          <p className="font-semibold flex items-center gap-1.5">
            <AlertTriangle size={14} className="text-amber-700 flex-shrink-0" />
            {t('ocr.resultCard.replaceTitle', { count: conflicts.length })}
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
              {t('ocr.resultCard.yesReplace')}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setConfirmOverwriteOpen(false)}
            >
              {t('ocr.resultCard.keepExisting')}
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
            {showRawText ? t('ocr.resultCard.hideRawText') : t('ocr.resultCard.showRawText')}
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
          {t('ocr.resultCard.enterManually')}
        </Button>
        {canAddAnotherSide && onAddAnotherSide && (
          <Button type="button" variant="outline" size="sm" onClick={onAddAnotherSide}>
            <Plus size={14} />
            {t('ocr.resultCard.addAnotherSide')}
          </Button>
        )}
        <Button type="button" variant="outline" size="sm" onClick={onRetry}>
          <RotateCcw size={14} />
          {t('ocr.resultCard.retry')}
        </Button>
        {hasAnySuggestion && anyTicked && (
          <Button type="button" size="sm" onClick={handleUseValuesClick}>
            <Check size={14} />
            {t('ocr.resultCard.fillForm')}
          </Button>
        )}
      </div>
    </div>
  );
}

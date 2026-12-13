import React from 'react';
import { useTranslation } from 'react-i18next';
import { Check, ShieldCheck } from 'lucide-react';

export const CHECKLIST_ITEMS = [
  { key: 'packagingIntact' },
  { key: 'batchReadable' },
  { key: 'expiryValid' },
  { key: 'storageReliable' },
  { key: 'authenticityEstablished' },
  { key: 'policyEligible' },
];

export default function ChecklistToggle({ values = {}, onChange, disabled = false }) {
  const { t } = useTranslation('pharmacist');
  const checkedCount = CHECKLIST_ITEMS.filter((item) => Boolean(values[item.key])).length;
  const allChecked = checkedCount === CHECKLIST_ITEMS.length;

  const handleToggle = (key) => {
    if (disabled || !onChange) return;
    onChange({
      ...values,
      [key]: !values[key],
    });
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <ShieldCheck size={18} className={allChecked ? 'text-emerald-700' : 'text-primary-700'} />
          <span className="text-xs sm:text-sm font-semibold text-slate-900">
            {t('verification.checklist.title')}
          </span>
        </div>
        <span
          className={`text-xs font-semibold px-2 py-0.5 rounded-full ${
            allChecked
              ? 'bg-emerald-100 text-emerald-800'
              : 'bg-slate-100 text-slate-700'
          }`}
        >
          {t('verification.checklist.progress', {
            checked: checkedCount,
            total: CHECKLIST_ITEMS.length,
          })}
        </span>
      </div>

      {/* Progress bar */}
      <div className="w-full bg-slate-100 h-1.5 rounded-full overflow-hidden">
        <div
          className={`h-full transition-colors duration-300 ${
            allChecked ? 'bg-emerald-500' : 'bg-teal-500'
          }`}
          style={{ width: `${(checkedCount / CHECKLIST_ITEMS.length) * 100}%` }}
        />
      </div>

      {/* Toggles */}
      <div className="space-y-2 mt-2">
        {CHECKLIST_ITEMS.map((item) => {
          const isChecked = Boolean(values[item.key]);
          const title = t(`verification.checklist.items.${item.key}.title`);
          const description = t(`verification.checklist.items.${item.key}.description`);
          return (
            <label
              key={item.key}
              onClick={() => handleToggle(item.key)}
              className={`flex items-start gap-3 p-3 rounded-xl border transition-colors cursor-pointer ${
                disabled ? 'opacity-60 cursor-not-allowed' : ''
              } ${
                isChecked
                  ? 'bg-emerald-50/70 border-emerald-200'
                  : 'bg-white border-slate-200 hover:border-slate-300'
              }`}
            >
              <button
                type="button"
                role="switch"
                aria-checked={isChecked}
                aria-label={title}
                disabled={disabled}
                onClick={(e) => {
                  e.stopPropagation();
                  handleToggle(item.key);
                }}
                className={`flex-shrink-0 mt-0.5 w-5 h-5 rounded flex items-center justify-center transition-colors ${
                  isChecked
                    ? 'bg-emerald-700 text-white'
                    : 'border-2 border-slate-300 hover:border-teal-500 bg-white'
                }`}
              >
                {isChecked && <Check size={14} strokeWidth={3} />}
              </button>
              <div className="flex-1 min-w-0">
                <p
                  className={`text-xs sm:text-sm font-medium leading-snug ${
                    isChecked ? 'text-emerald-950 font-semibold' : 'text-slate-800'
                  }`}
                >
                  {title}
                </p>
                <p className="text-xs sm:text-xs text-slate-500 mt-0.5 leading-relaxed">
                  {description}
                </p>
              </div>
            </label>
          );
        })}
      </div>
    </div>
  );
}

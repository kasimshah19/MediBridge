import React from 'react';
import { useTranslation } from 'react-i18next';
import { Check } from 'lucide-react';
import usePublicConfig from '../../hooks/usePublicConfig';

export default function RadiusSelector({
  value = 10,
  onChange,
  radii: radiiProp,
  disabled = false,
  className = '',
}) {
  const { t } = useTranslation('common');
  const { config } = usePublicConfig();
  const options =
    Array.isArray(radiiProp) && radiiProp.length > 0
      ? radiiProp
      : Array.isArray(config?.geoRadiiKm) && config.geoRadiiKm.length > 0
        ? config.geoRadiiKm
        : [value];

  return (
    <div className={`flex flex-col sm:flex-row sm:items-center gap-2 min-w-0 w-full sm:w-auto max-w-full ${className}`}>
      <span className="text-xs font-medium text-slate-500 shrink-0">{t('matching.radius.label')}</span>
      <div
        role="group"
        aria-label={t('matching.radius.ariaLabel')}
        className="flex items-center gap-1.5 overflow-x-auto sm:flex-wrap rounded-xl bg-slate-100 p-1 border border-slate-200/70 min-w-0 max-w-full"
      >
        {options.map((r) => {
          const isActive = Number(value) === Number(r);
          return (
            <button
              key={r}
              type="button"
              disabled={disabled}
              aria-pressed={isActive}
              onClick={() => onChange && onChange(r)}
              className={`min-h-[44px] px-3 py-2 text-xs font-medium rounded-lg shrink-0 whitespace-nowrap inline-flex items-center gap-1.5 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] ${
                isActive
                  ? 'bg-white text-[#0F766E] shadow-sm border border-teal-700/20 font-semibold'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/60 border border-transparent'
              } ${disabled ? 'opacity-50 cursor-not-allowed' : ''}`}
            >
              {isActive && <Check size={14} className="shrink-0 text-[#0F766E]" aria-hidden="true" />}
              <span>{t('matching.radius.optionKm', { r })}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

import React from 'react';
import usePublicConfig from '../../hooks/usePublicConfig';

export default function RadiusSelector({
  value = 10,
  onChange,
  radii: radiiProp,
  disabled = false,
  className = '',
}) {
  const { config } = usePublicConfig();
  const options =
    Array.isArray(radiiProp) && radiiProp.length > 0
      ? radiiProp
      : Array.isArray(config?.geoRadiiKm) && config.geoRadiiKm.length > 0
        ? config.geoRadiiKm
        : [value];

  return (
    <div className={`flex items-center gap-1.5 ${className}`}>
      <span className="text-xs font-medium text-slate-500 mr-1">Radius:</span>
      <div className="inline-flex rounded-lg bg-slate-100 p-0.5 border border-slate-200/70">
        {options.map((r) => {
          const isActive = Number(value) === Number(r);
          return (
            <button
              key={r}
              type="button"
              disabled={disabled}
              onClick={() => onChange && onChange(r)}
              className={`min-h-[36px] px-3 py-1 text-xs font-medium rounded-md transition-colors duration-150 ${
                isActive
                  ? 'bg-white text-[#0F766E] shadow-sm border border-slate-200/80 font-semibold'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/60'
              } ${disabled ? 'opacity-50 cursor-not-allowed' : ''}`}
            >
              {r} km
            </button>
          );
        })}
      </div>
    </div>
  );
}

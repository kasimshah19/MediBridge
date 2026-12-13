import React from 'react';
import { useTranslation } from 'react-i18next';
import { CheckSquare, Square } from 'lucide-react';
import ExpiryCountdown from '../common/ExpiryCountdown';

export default function ItemSelectList({
  items = [],
  selectedIds = [],
  onChange,
  disabled = false,
  className = '',
}) {
  const { t } = useTranslation('common');
  const allSelected = items.length > 0 && items.every((i) => selectedIds.includes(i._id));

  const toggleItem = (id) => {
    if (disabled) return;
    if (selectedIds.includes(id)) {
      onChange(selectedIds.filter((item) => item !== id));
    } else {
      onChange([...selectedIds, id]);
    }
  };

  const toggleAll = () => {
    if (disabled) return;
    if (allSelected) {
      onChange([]);
    } else {
      onChange(items.map((i) => i._id));
    }
  };

  return (
    <div className={`space-y-3 ${className}`}>
      <div className="flex items-center justify-between px-1">
        <span className="text-xs font-semibold text-slate-700 ">
          {t('matching.itemSelect.availableItems', { selected: selectedIds.length, total: items.length })}
        </span>
        {items.length > 1 && !disabled && (
          <button
            type="button"
            onClick={toggleAll}
            className="text-xs font-medium text-primary-700 hover:text-teal-700 transition"
          >
            {allSelected ? t('matching.itemSelect.deselectAll') : t('matching.itemSelect.selectAll')}
          </button>
        )}
      </div>

      <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
        {items.map((item) => {
          const isSelected = selectedIds.includes(item._id);

          return (
            <div
              key={item._id}
              onClick={() => toggleItem(item._id)}
              className={`flex items-start gap-3 p-3 rounded-lg border transition cursor-pointer select-none ${
                isSelected
                  ? 'border-teal-500 bg-teal-50/40 shadow-xs'
                  : 'border-slate-200 bg-white hover:bg-slate-50'
              } ${disabled ? 'opacity-60 cursor-not-allowed' : ''}`}
            >
              <div className="mt-0.5 text-primary-700 flex-shrink-0">
                {isSelected ? <CheckSquare className="w-4 h-4" /> : <Square className="w-4 h-4 text-text-muted" />}
              </div>

              <div className="flex-1 min-w-0">
                <div className="flex items-baseline justify-between gap-2">
                  <h4 className="text-sm font-semibold text-slate-900 truncate">{item.name}</h4>
                  <span className="text-xs font-semibold text-slate-700 bg-slate-100 px-2 py-0.5 rounded">
                    {item.quantity} {item.unit || t('matching.itemSelect.defaultUnit')}
                  </span>
                </div>

                {item.genericName && (
                  <p className="text-xs text-slate-500 truncate mt-0.5">{item.genericName}</p>
                )}

                <div className="flex flex-wrap items-center gap-2 mt-2 text-xs text-slate-500">
                  <span>{t('matching.itemSelect.batchPrefix')} <code className="font-mono text-slate-700">{item.batchNumber}</code></span>
                  <span>•</span>
                  <ExpiryCountdown
                    daysLeft={item.daysLeft}
                    expiryDate={item.expiryDate}
                    expiryLabel={item.expiryLabel}
                    isExpired={item.isExpired}
                    compact
                  />
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

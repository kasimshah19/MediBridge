import { useState, useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Calendar } from 'lucide-react';
import { getIntlLocale } from '../../i18n';

export default function MonthYearPicker({
  value,
  onChange,
  disabled = false,
  error = null,
  label,
  required = false,
  minYear,
  maxYear,
}) {
  const { t, i18n } = useTranslation('common');
  const resolvedLabel = label === undefined ? t('monthYear.label') : label;

  const months = useMemo(() => {
    const intlLocale = getIntlLocale(i18n.language);
    const formatter = new Intl.DateTimeFormat(intlLocale, { month: 'short' });
    return Array.from({ length: 12 }, (_, idx) => {
      const m = String(idx + 1).padStart(2, '0');
      const monthName = formatter.format(new Date(2024, idx, 15));
      return { value: m, label: `${m} - ${monthName}` };
    });
  }, [i18n.language]);

  const currentYear = new Date().getFullYear();
  const startYear = Number.isInteger(minYear) ? minYear : currentYear;
  const endYear = Number.isInteger(maxYear) ? maxYear : currentYear + 10;
  const years = Array.from(
    { length: Math.max(1, endYear - startYear + 1) },
    (_, i) => startYear + i
  );

  let initialMonth = '';
  let initialYear = '';

  if (value) {
    if (typeof value === 'string' && /^\d{4}-\d{2}/.test(value)) {
      const [y, m] = value.split('-');
      initialYear = y;
      initialMonth = m.slice(0, 2);
    } else if (typeof value === 'string' && /^\d{1,2}\/\d{4}$/.test(value)) {
      const [m, y] = value.split('/');
      initialYear = y;
      initialMonth = m.padStart(2, '0');
    } else {
      const d = new Date(value);
      if (!isNaN(d.getTime())) {
        initialYear = String(d.getFullYear());
        initialMonth = String(d.getMonth() + 1).padStart(2, '0');
      }
    }
  }

  const [month, setMonth] = useState(initialMonth);
  const [year, setYear] = useState(initialYear);

  useEffect(() => {
    if (!value) {
      setMonth('');
      setYear('');
      return;
    }
    if (typeof value === 'string' && /^\d{4}-\d{2}/.test(value)) {
      const [y, m] = value.split('-');
      setYear(y);
      setMonth(m.slice(0, 2));
    } else if (typeof value === 'string' && /^\d{1,2}\/\d{4}$/.test(value)) {
      const [m, y] = value.split('/');
      setYear(y);
      setMonth(m.padStart(2, '0'));
    } else {
      const d = new Date(value);
      if (!isNaN(d.getTime())) {
        setYear(String(d.getFullYear()));
        setMonth(String(d.getMonth() + 1).padStart(2, '0'));
      }
    }
  }, [value]);

  const handleMonthChange = (e) => {
    const newMonth = e.target.value;
    setMonth(newMonth);
    if (newMonth && year) {
      onChange(`${year}-${newMonth}`);
    } else if (!newMonth && !year) {
      onChange('');
    }
  };

  const handleYearChange = (e) => {
    const newYear = e.target.value;
    setYear(newYear);
    if (month && newYear) {
      onChange(`${newYear}-${month}`);
    } else if (!month && !newYear) {
      onChange('');
    }
  };

  const selectClass = `w-full h-10 px-3 text-sm rounded-lg bg-white border transition-[border-color] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] outline-none focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/15 ${
    error ? 'border-[#DC2626]' : 'border-neutral-900/12 hover:border-neutral-900/25'
  } ${disabled ? 'bg-[#F4F4F5] cursor-not-allowed opacity-75' : ''}`;

  return (
    <div className="w-full">
      {resolvedLabel && (
        <label className="flex items-center gap-1.5 text-[13px] font-medium text-[#171717] mb-1.5">
          <Calendar size={16} strokeWidth={1.5} className="text-text-muted" />
          <span>{resolvedLabel}</span>
          {required && <span className="text-[#DC2626]">*</span>}
        </label>
      )}

      <div className="grid grid-cols-2 gap-2">
        <select
          aria-label={resolvedLabel ? t('monthYear.fieldMonthAria', { label: resolvedLabel }) : t('monthYear.monthAria')}
          value={month}
          onChange={handleMonthChange}
          disabled={disabled}
          className={selectClass}
        >
          <option value="">{t('monthYear.month')}</option>
          {months.map((m) => (
            <option key={m.value} value={m.value}>
              {m.label}
            </option>
          ))}
        </select>

        <select
          aria-label={resolvedLabel ? t('monthYear.fieldYearAria', { label: resolvedLabel }) : t('monthYear.yearAria')}
          value={year}
          onChange={handleYearChange}
          disabled={disabled}
          className={selectClass}
        >
          <option value="">{t('monthYear.year')}</option>
          {years.map((y) => (
            <option key={y} value={String(y)}>
              {y}
            </option>
          ))}
        </select>
      </div>

      {error && <p className="mt-1.5 text-xs text-[#DC2626]">{error}</p>}
    </div>
  );
}

import { useState, useEffect } from 'react';
import { Calendar } from 'lucide-react';

const MONTHS = [
  { value: '01', label: '01 - Jan' },
  { value: '02', label: '02 - Feb' },
  { value: '03', label: '03 - Mar' },
  { value: '04', label: '04 - Apr' },
  { value: '05', label: '05 - May' },
  { value: '06', label: '06 - Jun' },
  { value: '07', label: '07 - Jul' },
  { value: '08', label: '08 - Aug' },
  { value: '09', label: '09 - Sep' },
  { value: '10', label: '10 - Oct' },
  { value: '11', label: '11 - Nov' },
  { value: '12', label: '12 - Dec' },
];

export default function MonthYearPicker({
  value,
  onChange,
  disabled = false,
  error = null,
  label = 'Expiry date (MM/YYYY)',
  required = false,
  minYear,
  maxYear,
}) {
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
      {label && (
        <label className="flex items-center gap-1.5 text-[13px] font-medium text-[#171717] mb-1.5">
          <Calendar size={16} strokeWidth={1.5} className="text-text-muted" />
          <span>{label}</span>
          {required && <span className="text-[#DC2626]">*</span>}
        </label>
      )}

      <div className="grid grid-cols-2 gap-2">
        <select
          aria-label={label ? `${label} Month` : 'Expiration Month'}
          value={month}
          onChange={handleMonthChange}
          disabled={disabled}
          className={selectClass}
        >
          <option value="">Month</option>
          {MONTHS.map((m) => (
            <option key={m.value} value={m.value}>
              {m.label}
            </option>
          ))}
        </select>

        <select
          aria-label={label ? `${label} Year` : 'Expiration Year'}
          value={year}
          onChange={handleYearChange}
          disabled={disabled}
          className={selectClass}
        >
          <option value="">Year</option>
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

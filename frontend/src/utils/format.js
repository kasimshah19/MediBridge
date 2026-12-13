import i18n, { getIntlLocale } from '../i18n';

/**
 * Standard Indian digit grouping (en-IN Latin numerals) and Asia/Kolkata localized dates.
 */
export const formatNumberIndian = (num) => {
  if (num === null || num === undefined || isNaN(Number(num))) return '0';
  return new Intl.NumberFormat('en-IN').format(Number(num));
};

export const formatPercent = (val) => {
  if (val === null || val === undefined || isNaN(Number(val))) return '0%';
  return `${Number(val).toFixed(1)}%`;
};

export const formatDateIST = (dateStr, options = {}, overrideLang = null) => {
  if (!dateStr) return i18n.t('common:na', { defaultValue: 'N/A' });
  try {
    const date = new Date(dateStr);
    const locale = getIntlLocale(overrideLang || i18n.language);
    return new Intl.DateTimeFormat(locale, {
      timeZone: 'Asia/Kolkata',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      numberingSystem: 'latn',
      ...options,
    }).format(date);
  } catch {
    return String(dateStr);
  }
};

export const formatDateTimeIST = (dateStr, overrideLang = null) => {
  return formatDateIST(
    dateStr,
    {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    },
    overrideLang
  );
};

export const formatTimeIST = (dateStr, overrideLang = null) => {
  if (!dateStr) return '';
  try {
    const locale = getIntlLocale(overrideLang || i18n.language);
    return new Intl.DateTimeFormat(locale, {
      timeZone: 'Asia/Kolkata',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      numberingSystem: 'latn',
    }).format(new Date(dateStr));
  } catch {
    return '';
  }
};

export const formatPickupAddress = (addr, fallback) => {
  const defaultFallback = fallback || i18n.t('common:addressOnFile', { defaultValue: 'Address on file' });
  if (!addr) return defaultFallback;
  if (typeof addr === 'string') return addr;
  return (
    [addr.line1 || addr.address, addr.area, addr.city, addr.district, addr.state, addr.pincode]
      .filter(Boolean)
      .join(', ') || defaultFallback
  );
};

export default {
  formatNumberIndian,
  formatPercent,
  formatDateIST,
  formatDateTimeIST,
  formatTimeIST,
  formatPickupAddress,
};

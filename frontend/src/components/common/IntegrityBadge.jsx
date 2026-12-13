import { useTranslation } from 'react-i18next';
import { ShieldCheck, ShieldAlert } from 'lucide-react';

export const IntegrityBadge = ({ valid = true, className = '', showLabel = true }) => {
  const { t } = useTranslation('common');

  if (valid) {
    return (
      <span
        title={t('integrity.verifiedTitle')}
        className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-xs font-medium bg-[#F0FDF4] text-[#15803D] border border-[#16A34A]/20 custody-stamp ${className}`}
      >
        <ShieldCheck className="w-3.5 h-3.5 text-success shrink-0" strokeWidth={1.5} />
        {showLabel && <span>{t('integrity.verifiedLabel')}</span>}
      </span>
    );
  }

  return (
    <span
      title={t('integrity.mismatchTitle')}
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-xs font-medium bg-[#FEF2F2] text-[#B91C1C] border border-[#DC2626]/20 custody-stamp ${className}`}
    >
      <ShieldAlert className="w-3.5 h-3.5 text-[#DC2626] shrink-0" strokeWidth={1.5} />
      {showLabel && <span>{t('integrity.mismatchLabel')}</span>}
    </span>
  );
};

export default IntegrityBadge;

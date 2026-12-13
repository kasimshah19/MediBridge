import { useTranslation } from 'react-i18next';
import { Info } from 'lucide-react';

export default function BackupMapNotice() {
  const { t } = useTranslation('common');
  return (
    <p
      role="status"
      data-testid="backup-map-notice"
      className="text-[11px] text-[#525252] bg-neutral-100/80 border border-neutral-900/10 rounded-lg px-2.5 py-1.5 inline-flex items-center gap-1.5"
    >
      <Info size={13} aria-hidden="true" className="text-[#0F766E] shrink-0" />
      <span>{t('maps.backupNotice')}</span>
    </p>
  );
}

import { useTranslation } from 'react-i18next';
import { getIntlLocale } from '../../i18n';
import TransferStatusBadge from './TransferStatusBadge';

export default function TransferProgress({ transfer }) {
  const { t, i18n } = useTranslation('common');
  if (!transfer) return null;
  const decided = (transfer.items || []).filter((item) => item.status && item.status !== 'pending').length;
  const date = transfer.status === 'completed' ? transfer.completedAt : transfer.status === 'cancelled' ? transfer.cancelledAt : null;
  const descKey = ['scheduled', 'partially_completed', 'completed', 'cancelled'].includes(transfer.status)
    ? `transferProgress.${transfer.status}`
    : 'transferProgress.defaultDesc';

  return (
    <section aria-label={t('transferProgress.title')} className="rounded-xl border border-hairline bg-white p-4 sm:p-6 space-y-3">
      <div className="flex flex-wrap justify-between gap-3">
        <h2 className="font-medium text-text-heading">{t('transferProgress.title')}</h2>
        <TransferStatusBadge status={transfer.status} />
      </div>
      <p className="text-sm">{t(descKey)}</p>
      <p className="text-sm tabular-nums">{t('transferProgress.outcomesRecorded', { decided, total: transfer.items?.length || 0 })}</p>
      {date && !Number.isNaN(new Date(date).getTime()) && (
        <time className="block text-xs text-text-muted" dateTime={new Date(date).toISOString()}>
          {new Date(date).toLocaleString(getIntlLocale(i18n.language), { timeZone: 'Asia/Kolkata' })}
        </time>
      )}
    </section>
  );
}

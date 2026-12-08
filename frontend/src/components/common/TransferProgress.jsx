import TransferStatusBadge from './TransferStatusBadge';

const descriptions = {
  scheduled: 'Handover scheduled. Receipt checks have not been completed.',
  partially_completed: 'Some receipt decisions are recorded. Review the remaining items below.',
  completed: 'Handover closed. Review the recorded item outcomes and available receipt.',
  cancelled: 'This handover was cancelled.',
};

export default function TransferProgress({ transfer }) {
  if (!transfer) return null;
  const decided = (transfer.items || []).filter(item => item.status && item.status !== 'pending').length;
  const date = transfer.status === 'completed' ? transfer.completedAt : transfer.status === 'cancelled' ? transfer.cancelledAt : null;
  return (
    <section aria-label="Handover progress" className="rounded-xl border border-hairline bg-white p-4 sm:p-6 space-y-3">
      <div className="flex flex-wrap justify-between gap-3"><h2 className="font-medium text-text-heading">Handover progress</h2><TransferStatusBadge status={transfer.status} /></div>
      <p className="text-sm">{descriptions[transfer.status] || 'Review the recorded handover details below.'}</p>
      <p className="text-sm tabular-nums">{decided} of {transfer.items?.length || 0} item outcomes recorded</p>
      {date && !Number.isNaN(new Date(date).getTime()) && <time className="block text-xs text-text-muted" dateTime={new Date(date).toISOString()}>{new Date(date).toLocaleString('en-IN')}</time>}
    </section>
  );
}

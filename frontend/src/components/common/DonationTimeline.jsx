import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../context/AuthContext';
import { getIntlLocale } from '../../i18n';
import StatusBadge from './StatusBadge';

const STAGE_DEFS = [
  { key: 'submission', states: ['submitted'], complete: ['submitted'] },
  { key: 'verification', states: ['under_verification', 'more_info_required', 'approved', 'screening_rejected', 'rejected'], complete: ['approved'] },
  { key: 'matching', states: ['matched'], complete: ['matched'] },
  { key: 'handover', states: ['handed_over', 'completed'], complete: ['handed_over', 'completed'] },
];
const stopped = new Set(['screening_rejected', 'rejected', 'cancelled', 'expired', 'disposed']);

/** Displays recorded donation evidence. Actions remain in the role-aware page. */
export default function DonationTimeline({ donation }) {
  const { t, i18n } = useTranslation('common');
  const { user } = useAuth();
  if (!donation) return null;
  const history = Array.isArray(donation.statusHistory) ? donation.statusHistory : [];
  const current = donation.status;
  const terminal = stopped.has(current);
  const recorded = new Set(history.map((event) => event.status));
  recorded.add(current);
  const currentStage = STAGE_DEFS.findIndex((stage) => stage.states.includes(current));
  const intlLocale = getIntlLocale(i18n.language);

  return (
    <section aria-label={t('timeline.donationProgress')} className="rounded-xl border border-hairline bg-white p-4 sm:p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-base font-medium">{t('timeline.donationProgress')}</h2>
        <StatusBadge status={current} />
      </div>
      {terminal && (
        <p className="text-sm text-text-body">
          {t('timeline.endedPrefix', {
            reason: donation.cancelReason || donation.rejectionReason || t('timeline.endedFallback'),
          })}
        </p>
      )}
      {user?.role === 'donor' && current === 'draft' && donation._id && (
        <Link className="inline-flex rounded-lg bg-primary-700 px-4 py-2 text-sm text-white" to={`/donor/donate/${donation._id}`}>
          {t('timeline.continueDonation')}
        </Link>
      )}
      {user?.role === 'donor' && current === 'more_info_required' && (
        <p className="text-sm text-warning">{t('timeline.moreInfoHint')}</p>
      )}
      <ol className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        {STAGE_DEFS.map((stage, index) => {
          const complete = stage.complete.some((state) => recorded.has(state));
          const active = !terminal && index === currentStage && !complete;
          const event = [...history].reverse().find((entry) => stage.states.includes(entry.status) && entry.at);
          const date = event?.at || (index === 0 ? donation.submittedAt : null);
          const validDate = date && !Number.isNaN(new Date(date).getTime());
          return (
            <li key={stage.key} aria-current={index === currentStage ? 'step' : undefined} className={`border-l-2 pl-3 sm:border-l-0 sm:border-t-2 sm:pl-0 sm:pt-3 ${complete || active ? 'border-primary-700' : 'border-neutral-200'}`}>
              <p className="text-sm font-medium text-text-heading">{t(`timeline.stages.${stage.key}`)}</p>
              <p className="text-xs mt-1 text-text-body">
                {complete
                  ? t('timeline.stageState.recorded')
                  : active
                  ? t('timeline.stageState.inProgress')
                  : terminal
                  ? t('timeline.stageState.closed')
                  : t('timeline.stageState.awaiting')}
              </p>
              {validDate && (
                <time dateTime={new Date(date).toISOString()} className="block text-xs text-text-muted mt-1">
                  {new Date(date).toLocaleDateString(intlLocale, { day: 'numeric', month: 'short', year: 'numeric' })}
                </time>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

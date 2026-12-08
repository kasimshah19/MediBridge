import { Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import StatusBadge from './StatusBadge';

const stages = [
  { label: 'Submission', states: ['submitted'], complete: ['submitted'] },
  { label: 'Verification', states: ['under_verification', 'more_info_required', 'approved', 'screening_rejected', 'rejected'], complete: ['approved'] },
  { label: 'Matching', states: ['matched'], complete: ['matched'] },
  { label: 'Handover', states: ['handed_over', 'completed'], complete: ['handed_over', 'completed'] },
];
const stopped = new Set(['screening_rejected', 'rejected', 'cancelled', 'expired', 'disposed']);

/** Displays recorded donation evidence. Actions remain in the role-aware page. */
export default function DonationTimeline({ donation }) {
  const { user } = useAuth();
  if (!donation) return null;
  const history = Array.isArray(donation.statusHistory) ? donation.statusHistory : [];
  const current = donation.status;
  const terminal = stopped.has(current);
  const recorded = new Set(history.map(event => event.status));
  recorded.add(current);
  const currentStage = stages.findIndex(stage => stage.states.includes(current));
  return (
    <section aria-label="Donation progress" className="rounded-xl border border-hairline bg-white p-4 sm:p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-base font-medium">Donation progress</h2>
        <StatusBadge status={current} />
      </div>
      {terminal && <p className="text-sm text-text-body">This donation has ended. {donation.cancelReason || donation.rejectionReason || 'Review the recorded decision below.'}</p>}
      {user?.role === 'donor' && current === 'draft' && donation._id && (
        <Link className="inline-flex rounded-lg bg-primary-700 px-4 py-2 text-sm text-white" to={`/donor/donate/${donation._id}`}>Continue donation</Link>
      )}
      {user?.role === 'donor' && current === 'more_info_required' && (
        <p className="text-sm text-warning">Review the pharmacist's questions on each medicine and submit your responses below</p>
      )}
      <ol className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        {stages.map((stage, index) => {
          const complete = stage.complete.some(state => recorded.has(state));
          const active = !terminal && index === currentStage && !complete;
          const event = [...history].reverse().find(entry => stage.states.includes(entry.status) && entry.at);
          const date = event?.at || (index === 0 ? donation.submittedAt : null);
          const validDate = date && !Number.isNaN(new Date(date).getTime());
          return (
            <li key={stage.label} aria-current={index === currentStage ? 'step' : undefined} className={`border-l-2 pl-3 sm:border-l-0 sm:border-t-2 sm:pl-0 sm:pt-3 ${complete || active ? 'border-primary-700' : 'border-neutral-200'}`}>
              <p className="text-sm font-medium text-text-heading">{stage.label}</p>
              <p className="text-xs mt-1 text-text-body">{complete ? 'Recorded' : active ? 'In progress' : terminal ? 'Closed' : 'Awaiting record'}</p>
              {validDate && <time dateTime={new Date(date).toISOString()} className="block text-xs text-text-muted mt-1">{new Date(date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}</time>}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

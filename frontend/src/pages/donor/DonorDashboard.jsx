import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
  Package,
  Clock,
  ShieldCheck,
  PlusCircle,
  ArrowRight,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  HeartHandshake,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import Card from '../../components/ui/Card';
import StatCard from '../../components/ui/StatCard';
import Button from '../../components/ui/Button';
import EmptyState from '../../components/ui/EmptyState';
import { DonationRecordArtwork } from '../../components/illustrations/DonationArtwork';
import Spinner from '../../components/ui/Spinner';
import PageHeader from '../../components/layout/PageHeader';
import StatusBadge from '../../components/common/StatusBadge';
import ExpiryCountdown from '../../components/common/ExpiryCountdown';
import PriorityChip from '../../components/common/PriorityChip';
import { getMyDonations, getMyDonationsSummary } from '../../api/donation.api';
import { getExpiryItems } from '../../api/expiry.api';
import { getMyAuditLogs } from '../../api/user.api';

export default function DonorDashboard() {
  const { user } = useAuth();
  const [summary, setSummary] = useState(null);
  const [summaryError, setSummaryError] = useState(null);
  const [recentDonations, setRecentDonations] = useState([]);
  const [listError, setListError] = useState(null);
  const [urgentExpiryItems, setUrgentExpiryItems] = useState([]);
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);

  const fetchData = useCallback(async () => {
    try {
      setLoading(true);
      setSummaryError(null);
      setListError(null);

      const [sumRes, donRes, logsRes, expiryRes] = await Promise.allSettled([
        getMyDonationsSummary(),
        getMyDonations({ limit: 5 }),
        getMyAuditLogs(),
        getExpiryItems({ sort: 'expiryDate', order: 'asc', limit: 3 }),
      ]);

      if (sumRes.status === 'fulfilled' && sumRes.value?.data) {
        setSummary(sumRes.value.data);
      } else if (sumRes.status === 'rejected') {
        setSummaryError(
          sumRes.reason?.response?.data?.message || 'Donation totals could not be loaded.'
        );
      }

      if (donRes.status === 'fulfilled' && donRes.value?.data?.donations) {
        setRecentDonations(donRes.value.data.donations);
      } else if (donRes.status === 'rejected') {
        setRecentDonations([]);
        setListError(
          donRes.reason?.response?.data?.message || 'Recent donations could not be loaded.'
        );
      }

      if (logsRes.status === 'fulfilled' && logsRes.value?.data?.logs) {
        setLogs(logsRes.value.data.logs);
      }
      if (expiryRes.status === 'fulfilled' && expiryRes.value?.data?.items) {
        setUrgentExpiryItems(expiryRes.value.data.items);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Donor overview"
        subtitle={`Signed in as ${user?.name || 'Donor'}. Submit sealed medicines and track pharmacist verification and clinic handovers.`}
        action={
          <div className="flex flex-wrap items-center gap-2">
            <Link to="/donor/donations">
              <Button variant="outline" size="md">
                My donations
              </Button>
            </Link>
            <Link to="/donor/donate">
              <Button variant="primary" size="md">
                <PlusCircle size={15} strokeWidth={1.5} />
                <span>Donate medicines</span>
              </Button>
            </Link>
          </div>
        }
      />

      {!loading && summaryError && (
        <div role="alert" className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900 flex items-center justify-between gap-3">
          <span>{summaryError}</span>
          <Button type="button" variant="outline" size="xs" onClick={fetchData}>
            Retry
          </Button>
        </div>
      )}
      {summary?.needsResponse > 0 && (
        <div className="bg-[#FFFBEB] border border-[#B45309]/25 rounded-xl p-4 sm:p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-lg bg-white border border-[#B45309]/20 text-[#B45309] flex items-center justify-center shrink-0">
              <AlertTriangle size={18} strokeWidth={1.5} />
            </div>
            <div>
              <h3 className="text-sm font-medium text-[#92400E]">
                Clarification requested ({summary.needsResponse} donation{summary.needsResponse > 1 ? 's' : ''})
              </h3>
              <p className="text-xs text-[#92400E]/90 mt-0.5 leading-relaxed">
                A verifying pharmacist requested additional details or clearer packaging photos.
              </p>
            </div>
          </div>
          <Link to="/donor/donations?tab=more_info_required" className="shrink-0 w-full sm:w-auto">
            <Button variant="secondary" size="sm" className="w-full sm:w-auto bg-white">
              <span>Review and respond</span>
              <ArrowRight size={14} strokeWidth={1.5} />
            </Button>
          </Link>
        </div>
      )}

      {summary?.incomingRequests > 0 && (
        <div className="bg-[#F0FDFA] border border-[#0F766E]/25 rounded-xl p-4 sm:p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-lg bg-white border border-[#0F766E]/20 text-[#0F766E] flex items-center justify-center shrink-0">
              <HeartHandshake size={18} strokeWidth={1.5} />
            </div>
            <div>
              <h3 className="text-sm font-medium text-[#115E59]">
                New clinic requests ({summary.incomingRequests})
              </h3>
              <p className="text-xs text-[#115E59]/90 mt-0.5 leading-relaxed">
                Verified organizations nearby requested items from your approved donations.
              </p>
            </div>
          </div>
          <Link to="/donor/matches?tab=incoming" className="shrink-0 w-full sm:w-auto">
            <Button variant="primary" size="sm" className="w-full sm:w-auto">
              <span>View requests</span>
              <ArrowRight size={14} strokeWidth={1.5} />
            </Button>
          </Link>
        </div>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          title="Total donations"
          value={loading ? '—' : summary?.total ?? '—'}
          description={`${summary?.totalMedicineItems || 0} medicine items`}
        />
        <StatCard
          title="In review"
          value={loading ? '—' : summary?.underVerification ?? '—'}
          description="Awaiting pharmacist check"
        />
        <StatCard
          title="Approved"
          value={loading ? '—' : summary?.approved ?? '—'}
          description="Ready for clinic match"
        />
        <StatCard
          title="Rejected"
          value={loading ? '—' : summary?.rejected ?? '—'}
          description="Non-compliant items"
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 space-y-6">
          <Card className="p-6">
            <div className="flex items-center justify-between pb-4 border-b border-neutral-900/8 mb-4">
              <h3 className="text-base font-medium text-[#171717]">
                Recent donations
              </h3>
              <Link
                to="/donor/donations"
                className="text-xs font-medium text-[#0F766E] hover:underline flex items-center gap-1"
              >
                <span>View all</span>
                <ArrowRight size={13} strokeWidth={1.5} />
              </Link>
            </div>

            {loading ? (
              <div className="p-8 flex flex-col items-center gap-2">
                <Spinner size="md" />
                <p className="text-xs text-text-muted">Loading donations</p>
              </div>
            ) : listError ? (
              <div role="alert" className="rounded-xl border border-[#B91C1C]/20 bg-[#FEF2F2]/60 p-6 text-center space-y-3">
                <p className="text-sm font-medium text-[#991B1B]">Unable to load recent donations</p>
                <p className="text-xs text-[#7F1D1D]">{listError}</p>
                <Button type="button" variant="outline" size="sm" onClick={fetchData}>
                  Retry
                </Button>
              </div>
            ) : recentDonations.length === 0 ? (
              <EmptyState
            variant="inset"
                icon={Package}
                title="No donations yet"
                illustration={summary?.total === 0 ? <DonationRecordArtwork /> : null}
                description="Submit sealed, unexpired medicines for licensed pharmacist verification."
                action={
                  <Link to="/donor/donate">
                    <Button variant="primary" size="sm">
                      <PlusCircle size={14} strokeWidth={1.5} />
                      Create donation
                    </Button>
                  </Link>
                }
              />
            ) : (
              <div className="divide-y divide-neutral-900/8">
                {recentDonations.map((don) => (
                  <div
                    key={don._id}
                    className="py-3.5 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 mb-1">
                        <span className="custody-stamp text-xs font-medium text-[#171717]">
                          {don.donationCode || 'DRAFT'}
                        </span>
                        <StatusBadge status={don.status} size="xs" />
                      </div>
                      <p className="text-sm text-[#171717] font-medium truncate">
                        {don.items?.map((i) => i.name).join(', ') || 'No medicines added'}
                      </p>
                      <div className="flex items-center gap-2 text-xs text-text-muted mt-0.5 tabular-nums">
                        <span>{don.items?.length || 0} item(s)</span>
                        <span>·</span>
                        <span>{don.pickupAddress?.city || 'City pending'}</span>
                        <span>·</span>
                        <span>{new Date(don.createdAt).toLocaleDateString()}</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {don.status === 'draft' ? (
                        <Link to={`/donor/donate/${don._id}`}>
                          <Button variant="outline" size="sm">
                            Resume draft
                          </Button>
                        </Link>
                      ) : (
                        <Link to={`/donor/donations/${don._id}`}>
                          <Button variant="ghost" size="sm">
                            Details
                            <ArrowRight size={13} strokeWidth={1.5} />
                          </Button>
                        </Link>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>

          <Card className="p-6">
            <h4 className="text-sm font-medium text-[#171717] mb-3 flex items-center gap-2">
              <ShieldCheck size={16} strokeWidth={1.5} className="text-[#0F766E]" />
              <span>Acceptance guidelines</span>
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div className="p-4 bg-[#FAFAFA] rounded-xl border border-neutral-900/8 space-y-2">
                <p className="font-medium text-[#15803D] flex items-center gap-1.5">
                  <CheckCircle2 size={14} strokeWidth={1.5} />
                  Accepted
                </p>
                <ul className="text-[#525252] space-y-1.5 pl-4 list-disc leading-relaxed">
                  <li>Sealed blister strips and unopened original packs</li>
                  <li>At least 90 days remaining shelf life</li>
                  <li>Legible batch number and expiry date</li>
                  <li>Stored at room temperature</li>
                </ul>
              </div>

              <div className="p-4 bg-[#FAFAFA] rounded-xl border border-neutral-900/8 space-y-2">
                <p className="font-medium text-[#B91C1C] flex items-center gap-1.5">
                  <XCircle size={14} strokeWidth={1.5} />
                  Not accepted
                </p>
                <ul className="text-[#525252] space-y-1.5 pl-4 list-disc leading-relaxed">
                  <li>Expired medicines</li>
                  <li>Opened bottles, loose tablets, or cut strips</li>
                  <li>Injectables, insulin, and cold-chain vaccines</li>
                  <li>Controlled or narcotic substances</li>
                </ul>
              </div>
            </div>
          </Card>
        </div>

        <div className="lg:col-span-4 space-y-6">
          <Card className="p-6">
            <div className="flex items-center justify-between pb-4 border-b border-neutral-900/8 mb-4">
              <h3 className="text-base font-medium text-[#171717]">
                Expiry alerts
              </h3>
              <Link
                to="/donor/expiry"
                className="text-xs font-medium text-[#0F766E] hover:underline flex items-center gap-1"
              >
                <span>View all</span>
                <ArrowRight size={13} strokeWidth={1.5} />
              </Link>
            </div>

            {loading ? (
              <div className="p-6 flex justify-center">
                <Spinner size="sm" />
              </div>
            ) : urgentExpiryItems.length === 0 ? (
              <p className="text-xs text-text-muted text-center py-4">
                No active medicines near expiration
              </p>
            ) : (
              <div className="space-y-3">
                {urgentExpiryItems.map((item) => (
                  <div
                    key={item._id}
                    className="p-3 rounded-xl border border-neutral-900/8 bg-[#FAFAFA] space-y-2 text-xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <p className="font-medium text-[#171717] truncate">{item.name}</p>
                        <p className="text-xs text-text-muted custody-stamp">
                          Batch {item.batchNumber} · {item.quantity} {item.unit}
                        </p>
                      </div>
                      <PriorityChip
                        priority={item.priority}
                        isExpired={item.isExpired}
                        size="sm"
                      />
                    </div>
                    <ExpiryCountdown
                      daysLeft={item.daysLeft}
                      expiryLabel={item.expiryLabel}
                      isExpired={item.isExpired}
                      compact
                    />
                  </div>
                ))}
              </div>
            )}
          </Card>

          <Card className="p-6">
            <div className="pb-4 border-b border-neutral-900/8 mb-4">
              <h3 className="text-base font-medium text-[#171717]">
                Recent activity
              </h3>
            </div>

            {loading ? (
              <div className="p-6 flex justify-center">
                <Spinner size="sm" />
              </div>
            ) : logs.length === 0 ? (
              <p className="text-xs text-text-muted text-center py-4">
                No recent activity recorded
              </p>
            ) : (
              <div className="space-y-3.5">
                {logs.slice(0, 6).map((log) => (
                  <div key={log._id} className="flex items-start gap-2.5 text-xs">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#0F766E] mt-1.5 shrink-0" />
                    <div className="min-w-0 flex-1">
                      <p className="font-medium text-[#171717] truncate custody-stamp">
                        {log.action?.replace(/_/g, ' ')}
                      </p>
                      <p className="text-xs text-text-muted mt-0.5 tabular-nums">
                        {new Date(log.createdAt).toLocaleString('en-IN', {
                          month: 'short',
                          day: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}

import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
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
import UpcomingPickupsCard from '../../components/handover/UpcomingPickupsCard';
import PendingRatingsBanner from '../../components/safety/PendingRatingsBanner';
import ExpiringSoonRoutingCard from '../../components/matching/ExpiringSoonRoutingCard';
import SelectedNgoDrawer from '../../components/matching/SelectedNgoDrawer';
import { getMyDonations, getMyDonationsSummary } from '../../api/donation.api';
import { getExpiryItems } from '../../api/expiry.api';
import { getMyAuditLogs } from '../../api/user.api';
import { usePageMeta } from '../../hooks/usePageMeta';
import { getApiErrorMessage } from '../../utils/apiError';
import { getIntlLocale } from '../../i18n';

export default function DonorDashboard() {
  const { user } = useAuth();
  const { t, i18n } = useTranslation(['donor', 'common']);
  const intlLocale = getIntlLocale(i18n.language);

  usePageMeta({ title: t('dashboard.pageTitle') });

  const [summary, setSummary] = useState(null);
  const [summaryError, setSummaryError] = useState(null);
  const [recentDonations, setRecentDonations] = useState([]);
  const [listError, setListError] = useState(null);
  const [urgentExpiryItems, setUrgentExpiryItems] = useState([]);
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [routingOfferState, setRoutingOfferState] = useState({
    open: false,
    org: null,
    donation: null,
    prefillIds: null,
  });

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
          getApiErrorMessage(sumRes.reason, t('dashboard.totalsLoadError'))
        );
      }

      if (donRes.status === 'fulfilled' && donRes.value?.data?.donations) {
        setRecentDonations(donRes.value.data.donations);
      } else if (donRes.status === 'rejected') {
        setRecentDonations([]);
        setListError(
          getApiErrorMessage(donRes.reason, t('dashboard.recentLoadError'))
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
  }, [t]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const acceptedRules = t('dashboard.acceptedRules', { returnObjects: true }) || [];
  const notAcceptedRules = t('dashboard.notAcceptedRules', { returnObjects: true }) || [];
  const approvedDonations = (recentDonations || []).filter((d) => d.status === 'approved');

  return (
    <div className="space-y-6">
      <PageHeader
        title={t('dashboard.title')}
        subtitle={t('dashboard.subtitle', { name: user?.name || t('common:roles.donor') })}
        action={
          <div className="flex flex-wrap items-center gap-2">
            <Link to="/donor/donations">
              <Button variant="outline" size="md">
                {t('dashboard.myDonations')}
              </Button>
            </Link>
            <Link to="/donor/donate">
              <Button variant="primary" size="md">
                <PlusCircle size={15} strokeWidth={1.5} />
                <span>{t('dashboard.donateMedicines')}</span>
              </Button>
            </Link>
          </div>
        }
      />

      {!loading && summaryError && (
        <div role="alert" className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900 flex items-center justify-between gap-3">
          <span>{summaryError}</span>
          <Button type="button" variant="outline" size="xs" onClick={fetchData}>
            {t('common:actions.retry')}
          </Button>
        </div>
      )}
      <PendingRatingsBanner role="donor" />
      {summary?.needsResponse > 0 && (
        <div className="bg-[#FFFBEB] border border-[#B45309]/25 rounded-xl p-4 sm:p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-lg bg-white border border-[#B45309]/20 text-[#B45309] flex items-center justify-center shrink-0">
              <AlertTriangle size={18} strokeWidth={1.5} />
            </div>
            <div>
              <h3 className="text-sm font-medium text-[#92400E]">
                {t('dashboard.clarificationTitle', { count: summary.needsResponse })}
              </h3>
              <p className="text-xs text-[#92400E]/90 mt-0.5 leading-relaxed">
                {t('dashboard.clarificationDesc')}
              </p>
            </div>
          </div>
          <Link to="/donor/donations?tab=more_info_required" className="shrink-0 w-full sm:w-auto">
            <Button variant="secondary" size="sm" className="w-full sm:w-auto bg-white">
              <span>{t('dashboard.reviewRespond')}</span>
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
                {t('dashboard.incomingTitle', { count: summary.incomingRequests })}
              </h3>
              <p className="text-xs text-[#115E59]/90 mt-0.5 leading-relaxed">
                {t('dashboard.incomingDesc')}
              </p>
            </div>
          </div>
          <Link to="/donor/matches?tab=incoming" className="shrink-0 w-full sm:w-auto">
            <Button variant="primary" size="sm" className="w-full sm:w-auto">
              <span>{t('dashboard.viewRequests')}</span>
              <ArrowRight size={14} strokeWidth={1.5} />
            </Button>
          </Link>
        </div>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          title={t('dashboard.statTotal')}
          value={loading ? '—' : summary?.total ?? '—'}
          description={t('dashboard.statTotalDesc', { count: summary?.totalMedicineItems || 0 })}
        />
        <StatCard
          title={t('dashboard.statInReview')}
          value={loading ? '—' : summary?.underVerification ?? '—'}
          description={t('dashboard.statInReviewDesc')}
        />
        <StatCard
          title={t('dashboard.statApproved')}
          value={loading ? '—' : summary?.approved ?? '—'}
          description={t('dashboard.statApprovedDesc')}
        />
        <StatCard
          title={t('dashboard.statRejected')}
          value={loading ? '—' : summary?.rejected ?? '—'}
          description={t('dashboard.statRejectedDesc')}
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 space-y-6">
          <Card className="p-6">
            <div className="flex items-center justify-between pb-4 border-b border-neutral-900/8 mb-4">
              <h3 className="text-base font-medium text-[#171717]">
                {t('dashboard.recentTitle')}
              </h3>
              <Link
                to="/donor/donations"
                className="text-xs font-medium text-[#0F766E] hover:underline flex items-center gap-1"
              >
                <span>{t('dashboard.viewAll')}</span>
                <ArrowRight size={13} strokeWidth={1.5} />
              </Link>
            </div>

            {loading ? (
              <div className="p-8 flex flex-col items-center gap-2">
                <Spinner size="md" />
                <p className="text-xs text-text-muted">{t('dashboard.loadingDonations')}</p>
              </div>
            ) : listError ? (
              <div role="alert" className="rounded-xl border border-[#B91C1C]/20 bg-[#FEF2F2]/60 p-6 text-center space-y-3">
                <p className="text-sm font-medium text-[#991B1B]">{t('dashboard.unableLoadRecent')}</p>
                <p className="text-xs text-[#7F1D1D]">{listError}</p>
                <Button type="button" variant="outline" size="sm" onClick={fetchData}>
                  {t('common:actions.retry')}
                </Button>
              </div>
            ) : recentDonations.length === 0 ? (
              <EmptyState
                variant="inset"
                icon={Package}
                title={t('dashboard.emptyTitle')}
                illustration={summary?.total === 0 ? <DonationRecordArtwork /> : null}
                description={t('dashboard.emptyDesc')}
                action={
                  <Link to="/donor/donate">
                    <Button variant="primary" size="sm">
                      <PlusCircle size={14} strokeWidth={1.5} />
                      {t('dashboard.createDonation')}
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
                          {don.donationCode || t('dashboard.draftBadge')}
                        </span>
                        <StatusBadge status={don.status} size="xs" />
                      </div>
                      <p className="text-sm text-[#171717] font-medium truncate">
                        {don.items?.map((i) => i.name).join(', ') || t('dashboard.noMedicines')}
                      </p>
                      <div className="flex items-center gap-2 text-xs text-text-muted mt-0.5 tabular-nums">
                        <span>{t('dashboard.itemCount', { count: don.items?.length || 0 })}</span>
                        <span>·</span>
                        <span>{don.pickupAddress?.city || t('dashboard.cityPending')}</span>
                        <span>·</span>
                        <span>{new Date(don.createdAt).toLocaleDateString(intlLocale)}</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {don.status === 'draft' ? (
                        <Link to={`/donor/donate/${don._id}`}>
                          <Button variant="outline" size="sm">
                            {t('dashboard.resumeDraft')}
                          </Button>
                        </Link>
                      ) : (
                        <Link to={`/donor/donations/${don._id}`}>
                          <Button variant="ghost" size="sm">
                            {t('dashboard.details')}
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
              <span>{t('dashboard.guidelinesTitle')}</span>
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div className="p-4 bg-[#FAFAFA] rounded-xl border border-neutral-900/8 space-y-2">
                <p className="font-medium text-[#15803D] flex items-center gap-1.5">
                  <CheckCircle2 size={14} strokeWidth={1.5} />
                  {t('dashboard.acceptedHeading')}
                </p>
                <ul className="text-[#525252] space-y-1.5 pl-4 list-disc leading-relaxed">
                  {Array.isArray(acceptedRules) &&
                    acceptedRules.map((rule, idx) => <li key={idx}>{rule}</li>)}
                </ul>
              </div>

              <div className="p-4 bg-[#FAFAFA] rounded-xl border border-neutral-900/8 space-y-2">
                <p className="font-medium text-[#B91C1C] flex items-center gap-1.5">
                  <XCircle size={14} strokeWidth={1.5} />
                  {t('dashboard.notAcceptedHeading')}
                </p>
                <ul className="text-[#525252] space-y-1.5 pl-4 list-disc leading-relaxed">
                  {Array.isArray(notAcceptedRules) &&
                    notAcceptedRules.map((rule, idx) => <li key={idx}>{rule}</li>)}
                </ul>
              </div>
            </div>
          </Card>
        </div>

        <div className="lg:col-span-4 space-y-6">
          {approvedDonations.slice(0, 1).map((don) => (
            <ExpiringSoonRoutingCard
              key={don._id}
              donation={don}
              onOfferOrganization={(org, prefillIds, targetDon) =>
                setRoutingOfferState({
                  open: true,
                  org,
                  donation: targetDon,
                  prefillIds,
                })
              }
            />
          ))}
          <UpcomingPickupsCard role="donor" />
          <Card className="p-6">
            <div className="flex items-center justify-between pb-4 border-b border-neutral-900/8 mb-4">
              <h3 className="text-base font-medium text-[#171717]">
                {t('dashboard.expiryAlertsTitle')}
              </h3>
              <Link
                to="/donor/expiry"
                className="text-xs font-medium text-[#0F766E] hover:underline flex items-center gap-1"
              >
                <span>{t('dashboard.viewAll')}</span>
                <ArrowRight size={13} strokeWidth={1.5} />
              </Link>
            </div>

            {loading ? (
              <div className="p-6 flex justify-center">
                <Spinner size="sm" />
              </div>
            ) : urgentExpiryItems.length === 0 ? (
              <p className="text-xs text-text-muted text-center py-4">
                {t('dashboard.noExpiryAlerts')}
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
                          {t('dashboard.batchQty', {
                            batch: item.batchNumber,
                            qty: item.quantity,
                            unit: item.unit,
                          })}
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
                {t('dashboard.recentActivityTitle')}
              </h3>
            </div>

            {loading ? (
              <div className="p-6 flex justify-center">
                <Spinner size="sm" />
              </div>
            ) : logs.length === 0 ? (
              <p className="text-xs text-text-muted text-center py-4">
                {t('dashboard.noActivity')}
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
                        {new Date(log.createdAt).toLocaleString(intlLocale, {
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

      <SelectedNgoDrawer
        isOpen={routingOfferState.open}
        onClose={() =>
          setRoutingOfferState({ open: false, org: null, donation: null, prefillIds: null })
        }
        organization={routingOfferState.org}
        fixedDonation={routingOfferState.donation}
        initialSelectedMedicineIds={routingOfferState.prefillIds}
        initialOpenModal={true}
        onOfferSuccess={() => fetchData()}
      />
    </div>
  );
}

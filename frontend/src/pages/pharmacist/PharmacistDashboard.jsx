import { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  ClipboardCheck,
  Clock,
  ArrowRight,
  Play,
  Flame,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { getVerificationSummary, getVerificationHistory } from '../../api/verification.api';
import Card from '../../components/ui/Card';
import StatCard from '../../components/ui/StatCard';
import Button from '../../components/ui/Button';
import Skeleton from '../../components/ui/Skeleton';
import EmptyState from '../../components/ui/EmptyState';
import RequestError from '../../components/ui/RequestError';
import PageHeader from '../../components/layout/PageHeader';
import DecisionChip from '../../components/verification/DecisionChip';
import { usePageMeta } from '../../hooks/usePageMeta';
import { getIntlLocale } from '../../i18n';

export default function PharmacistDashboard() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { t, i18n } = useTranslation('pharmacist');
  const intlLocale = getIntlLocale(i18n.language);

  usePageMeta({ title: t('dashboard.pageTitle') });

  const [summary, setSummary] = useState(null);
  const [recentDecisions, setRecentDecisions] = useState([]);
  const [loading, setLoading] = useState(true);

  const [summaryError, setSummaryError] = useState(null);
  const [historyError, setHistoryError] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const retry = () => setAttempt(value => value + 1);

  useEffect(() => {
    let active = true;

    async function loadDashboardData() {
      setLoading(true);
      setSummaryError(null);
      setHistoryError(null);
      const [sumResult, historyResult] = await Promise.allSettled([
        getVerificationSummary(),
        getVerificationHistory({ limit: 5 }),
      ]);
      if (!active) return;
      if (sumResult.status === 'fulfilled' && sumResult.value?.data) {
        setSummary(sumResult.value.data);
      } else {
        setSummary(null);
        setSummaryError(t('dashboard.summaryLoadError'));
      }
      if (historyResult.status === 'fulfilled' && historyResult.value?.data) {
        setRecentDecisions(historyResult.value.data.history || []);
      } else {
        setRecentDecisions([]);
        setHistoryError(t('dashboard.historyLoadError'));
      }
      setLoading(false);
    }

    loadDashboardData();
    return () => {
      active = false;
    };
  }, [attempt, t]);

  if (loading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-16 w-full" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <Skeleton className="h-24" />
          <Skeleton className="h-24" />
          <Skeleton className="h-24" />
          <Skeleton className="h-24" />
        </div>
        <Skeleton className="h-64" />
      </div>
    );
  }

  const activeClaims = summary?.activeClaims || [];
  const primaryClaim = activeClaims[0];
  const pharmacyPrefix = user?.pharmacistProfile?.pharmacyName
    ? `${user.pharmacistProfile.pharmacyName} · `
    : '';

  return (
    <div className="space-y-6">
      <PageHeader
        title={t('dashboard.title')}
        subtitle={t('dashboard.subtitle', {
          pharmacyPrefix,
          license: user?.pharmacistProfile?.licenseNumber || t('dashboard.defaultLicense'),
          name: user?.firstName || user?.name,
        })}
        action={
          <Button variant="primary" size="md" onClick={() => navigate('/pharmacist/verification')}>
            <ClipboardCheck size={15} strokeWidth={1.5} />
            <span>{t('dashboard.openQueue')}</span>
          </Button>
        }
      />

      {summaryError && (
        <RequestError title={t('dashboard.unableLoadSummary')} message={summaryError} onRetry={retry} />
      )}

      {summary?.overdueInQueue > 0 && (
        <div className="p-4 rounded-xl border border-[#DC2626]/20 bg-[#FEF2F2] text-[#991B1B] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-white border border-[#DC2626]/20 text-[#DC2626] flex items-center justify-center shrink-0">
              <Clock size={18} strokeWidth={1.5} />
            </div>
            <div>
              <p className="font-medium text-sm text-[#7F1D1D]">
                {t('dashboard.overdueCount', { count: summary.overdueInQueue })}
              </p>
              <p className="text-xs text-[#991B1B]/90 mt-0.5">
                {t('dashboard.overdueDesc')}
              </p>
            </div>
          </div>

          <Button
            size="sm"
            variant="danger"
            onClick={() => navigate('/pharmacist/verification?tab=all&sla=overdue&sort=sla_first')}
            className="self-end sm:self-center shrink-0"
          >
            {t('dashboard.reviewOverdueBtn')}
            <ArrowRight size={14} strokeWidth={1.5} />
          </Button>
        </div>
      )}

      {summary?.criticalExpiryInQueue > 0 && (
        <div className="p-4 rounded-xl border border-[#DC2626]/20 bg-[#FEF2F2] text-[#991B1B] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-white border border-[#DC2626]/20 text-[#DC2626] flex items-center justify-center shrink-0">
              <Flame size={18} strokeWidth={1.5} />
            </div>
            <div>
              <p className="font-medium text-sm text-[#7F1D1D]">
                {t('dashboard.urgentExpiryCount', { count: summary.criticalExpiryInQueue })}
              </p>
              <p className="text-xs text-[#991B1B]/90 mt-0.5">
                {t('dashboard.urgentExpiryDesc')}
              </p>
            </div>
          </div>

          <Button
            size="sm"
            variant="danger"
            onClick={() => navigate('/pharmacist/verification?sort=expiry_soonest')}
            className="self-end sm:self-center shrink-0"
          >
            {t('dashboard.reviewUrgentBtn')}
            <ArrowRight size={14} strokeWidth={1.5} />
          </Button>
        </div>
      )}

      {primaryClaim && (
        <div className="p-4 rounded-xl border border-[#0F766E]/25 bg-[#F0FDFA] text-[#115E59] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-white border border-[#0F766E]/20 text-[#0F766E] flex items-center justify-center shrink-0">
              <Clock size={18} strokeWidth={1.5} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-medium text-sm text-[#171717]">
                  {t('dashboard.activeReviewPrefix')}{' '}
                  <span className="custody-stamp">{primaryClaim.donationCode}</span>
                </span>
                <span className="custody-stamp text-xs font-medium px-2 py-0.5 rounded-md bg-white border border-[#0F766E]/20 text-[#0F766E]">
                  {t('dashboard.minutesLeft', { count: primaryClaim.minutesLeft })}
                </span>
              </div>
              <p className="text-xs text-[#115E59]/90 mt-0.5">
                {t('dashboard.activeReviewDesc')}
              </p>
            </div>
          </div>

          <Button
            size="sm"
            variant="primary"
            onClick={() => navigate(`/pharmacist/verification/${primaryClaim.donationId}`)}
            className="self-end sm:self-center shrink-0"
          >
            <Play size={13} strokeWidth={1.5} />
            {t('dashboard.resumeVerification')}
          </Button>
        </div>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          title={t('dashboard.statAwaiting')}
          value={summary?.awaitingReview ?? '—'}
          description={t('dashboard.statAwaitingDesc')}
        />
        <StatCard
          title={t('dashboard.statInReview')}
          value={summary?.inReviewByMe ?? '—'}
          description={t('dashboard.statInReviewDesc')}
        />
        <StatCard
          title={t('dashboard.statAwaitingDonor')}
          value={summary?.awaitingDonorInfo ?? '—'}
          description={t('dashboard.statAwaitingDonorDesc')}
        />
        <StatCard
          title={t('dashboard.statDecidedToday')}
          value={summary?.decidedToday ?? '—'}
          description={t('dashboard.statDecidedTodayDesc')}
        />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Link to="/pharmacist/verification?tab=all&sla=overdue&sort=sla_first" className="block">
          <StatCard
            title={t('dashboard.statSlaOverdue')}
            value={summary?.overdueInQueue ?? '—'}
            description={t('dashboard.statSlaOverdueDesc')}
            className="h-full hover:border-neutral-900/20 transition-colors"
          />
        </Link>
        <Link to="/pharmacist/verification?tab=all&sort=sla_first" className="block">
          <StatCard
            title={t('dashboard.statSlaDueSoon')}
            value={summary?.dueSoonInQueue ?? '—'}
            description={t('dashboard.statSlaDueSoonDesc')}
            className="h-full hover:border-neutral-900/20 transition-colors"
          />
        </Link>
        <StatCard
          title={t('dashboard.statSlaCompliance')}
          value={
            summary?.slaComplianceSampleSize >= 5 && Number.isFinite(summary?.withinSlaPctLast30Days)
              ? `${summary.withinSlaPctLast30Days}%`
              : t('dashboard.notEnoughData')
          }
          description={
            summary?.slaComplianceSampleSize >= 5
              ? t('dashboard.statSlaComplianceDesc', { count: summary.slaComplianceSampleSize })
              : t('dashboard.statSlaComplianceMinHint')
          }
        />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <StatCard
          title={t('dashboard.statApproved')}
          value={summary?.approvedByMe ?? '—'}
          description={t('dashboard.statApprovedDesc')}
        />
        <StatCard
          title={t('dashboard.statRejected')}
          value={summary?.rejectedByMe ?? '—'}
          description={t('dashboard.statRejectedDesc')}
        />
        <StatCard
          title={t('dashboard.statTurnaround')}
          value={
            Number.isFinite(summary?.avgReviewHoursLast30Days)
              ? t('dashboard.hoursUnit', { hours: summary.avgReviewHoursLast30Days })
              : '—'
          }
          description={t('dashboard.statTurnaroundDesc')}
        />
        <Link to="/pharmacist/verification?risk=flagged" className="block">
          <StatCard
            title={t('dashboard.statFlagged')}
            value={summary?.flaggedInQueue ?? '—'}
            description={t('dashboard.statFlaggedDesc')}
            className="h-full hover:border-neutral-900/20 transition-colors"
          />
        </Link>
      </div>

      <Card className="p-6">
        <div className="flex items-center justify-between pb-4 border-b border-neutral-900/8 mb-4">
          <div>
            <h3 className="text-base font-medium text-[#171717]">{t('dashboard.recentTitle')}</h3>
            <p className="text-xs text-text-muted mt-0.5">{t('dashboard.recentSubtitle')}</p>
          </div>
          <Link
            to="/pharmacist/history"
            className="text-xs font-medium text-[#0F766E] hover:underline flex items-center gap-1"
          >
            {t('dashboard.viewHistory')}
            <ArrowRight size={13} strokeWidth={1.5} />
          </Link>
        </div>

        {historyError ? (
          <RequestError title={t('dashboard.unableLoadDecisions')} message={historyError} onRetry={retry} />
        ) : recentDecisions.length === 0 ? (
          <EmptyState
            variant="inset"
            icon={ClipboardCheck}
            title={t('dashboard.noDecisionsTitle')}
            description={t('dashboard.noDecisionsDesc')}
            actionLabel={t('dashboard.goToQueue')}
            onAction={() => navigate('/pharmacist/verification')}
          />
        ) : (
          <div className="divide-y divide-neutral-900/8">
            {recentDecisions.map((item) => (
              <div
                key={item._id}
                className="py-3.5 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium text-[#171717] text-sm">{item.medicineName}</span>
                    <span className="custody-stamp text-[#525252] bg-[#F4F4F5] px-1.5 py-0.5 rounded text-xs">
                      {item.batchNumber}
                    </span>
                    <span className="text-text-muted custody-stamp text-xs">
                      {item.donationCode}
                    </span>
                  </div>
                  {item.reason && (
                    <p className="text-[#525252] mt-1 line-clamp-1">
                      {item.reasonLabel ? `${item.reasonLabel}: ` : ''}{item.reason}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-3 self-end sm:self-center shrink-0">
                  <DecisionChip decision={item.decision} size="sm" />
                  <span className="text-text-muted custody-stamp text-xs">
                    {new Date(item.verifiedAt).toLocaleDateString(intlLocale, {
                      day: 'numeric',
                      month: 'short',
                    })}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}

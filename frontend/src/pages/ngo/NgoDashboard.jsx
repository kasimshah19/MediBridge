import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { usePageMeta } from '../../hooks/usePageMeta';
import { getApiErrorMessage } from '../../utils/apiError';
import { Link, useSearchParams } from 'react-router-dom';
import {
  FilePlus,
  Search,
  HeartHandshake,
  CheckCircle2,
  ArrowRight,
  BarChart3,
  Boxes,
  Star,
} from 'lucide-react';
import RequestError from '../../components/ui/RequestError';
import { useAuth } from '../../context/AuthContext';
import { getNgoSummary } from '../../api/ngo.api';
import { getNgoForecastSummary } from '../../api/forecast.api';
import { getInventorySummary } from '../../api/inventory.api';
import { usePublicConfig } from '../../hooks/usePublicConfig';
import Card from '../../components/ui/Card';
import StatCard from '../../components/ui/StatCard';
import Button from '../../components/ui/Button';
import Spinner from '../../components/ui/Spinner';
import PageHeader from '../../components/layout/PageHeader';
import ClaimStatusBadge from '../../components/matching/ClaimStatusBadge';
import UpcomingPickupsCard from '../../components/handover/UpcomingPickupsCard';
import PendingRatingsBanner from '../../components/safety/PendingRatingsBanner';
import NgoFeedbackPanel from '../../components/safety/NgoFeedbackPanel';

export default function NgoDashboard() {
  const { t } = useTranslation('ngo');
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const { config } = usePublicConfig();
  const inventoryEnabled = config?.features?.inventory !== false;
  const ratingsEnabled = config?.features?.ratings !== false;
  const matchRankingEnabled = config?.features?.matchRanking !== false;
  const activeTab = ratingsEnabled && searchParams.get('tab') === 'feedback' ? 'feedback' : 'overview';
  const [loading, setLoading] = useState(true);
  const [summary, setSummary] = useState(null);
  const [forecastSummary, setForecastSummary] = useState(null);
  const [inventorySummary, setInventorySummary] = useState(null);
  const [error, setError] = useState(null);

  usePageMeta({ title: t('dashboard.pageTitle') });

  useEffect(() => {
    fetchSummary();
  }, [inventoryEnabled]);

  const fetchSummary = async () => {
    setLoading(true);
    setError(null);
    try {
      const [res, fRes, invRes] = await Promise.all([
        getNgoSummary(),
        getNgoForecastSummary().catch(() => null),
        inventoryEnabled ? getInventorySummary().catch(() => null) : Promise.resolve(null),
      ]);
      setSummary(res.data);
      setForecastSummary(fRes?.data || null);
      setInventorySummary(invRes?.data?.summary || null);
    } catch (err) {
      setError(getApiErrorMessage(err, t('dashboard.loadError')));
    } finally {
      setLoading(false);
    }
  };

  const orgName =
    user?.organizationId?.name || user?.ngoContact?.organizationName || t('dashboard.orgFallback');

  return (
    <div className="space-y-6">
      <PageHeader
        title={orgName}
        subtitle={t('dashboard.subtitle', {
          name: user?.name || t('dashboard.repFallback'),
          designation: user?.ngoContact?.designation || t('dashboard.repFallback'),
        })}
        action={
          <div className="flex flex-wrap items-center gap-2">
            <Link to="/ngo/requirements">
              <Button variant="outline" size="md">
                <FilePlus size={15} strokeWidth={1.5} />
                <span>{t('dashboard.postReqBtn')}</span>
              </Button>
            </Link>
            <Link to="/ngo/find">
              <Button variant="primary" size="md">
                <Search size={15} strokeWidth={1.5} />
                <span>{t('dashboard.findMedBtn')}</span>
              </Button>
            </Link>
          </div>
        }
      />

      {ratingsEnabled && (
        <div className="flex items-center gap-2 border-b border-neutral-900/10 pb-2">
          <button
            type="button"
            onClick={() => setSearchParams({})}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors ${
              activeTab === 'overview'
                ? 'bg-[#171717] text-white'
                : 'bg-white border border-neutral-900/10 text-[#525252] hover:text-[#171717]'
            }`}
          >
            {t('dashboard.tabs.overview')}
          </button>
          <button
            type="button"
            onClick={() => setSearchParams({ tab: 'feedback' })}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors inline-flex items-center gap-1.5 ${
              activeTab === 'feedback'
                ? 'bg-[#171717] text-white'
                : 'bg-white border border-neutral-900/10 text-[#525252] hover:text-[#171717]'
            }`}
          >
            <Star size={13} aria-hidden="true" />
            <span>{t('dashboard.tabs.feedback')}</span>
          </button>
        </div>
      )}

      {activeTab === 'feedback' ? (
        <NgoFeedbackPanel />
      ) : (
        <>
          <PendingRatingsBanner role="ngo" />

          {loading ? (
        <div className="py-12 flex justify-center">
          <Spinner size="lg" />
        </div>
      ) : error ? (
        <RequestError title={t('dashboard.errTitle')} message={error} onRetry={fetchSummary} />
      ) : (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard
            title={t('dashboard.statOpenTitle')}
            value={summary?.openRequirements || 0}
            description={t('dashboard.statOpenDesc')}
          />
          <StatCard
            title={t('dashboard.statFulfilledTitle')}
            value={summary?.fulfilledRequirements || 0}
            description={t('dashboard.statFulfilledDesc')}
          />
          <StatCard
            title={t('dashboard.statPendingTitle')}
            value={summary?.pendingClaims || 0}
            description={t('dashboard.statPendingDesc')}
          />
          <StatCard
            title={t('dashboard.statAcceptedTitle')}
            value={summary?.acceptedMatches || 0}
            description={t('dashboard.statAcceptedDesc')}
          />
        </div>
      )}

      {!loading && !error && (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6">
          <Card className="p-6 h-full flex flex-col justify-between gap-4">
            <div className="space-y-3">
              <div className="flex items-center justify-between pb-3 border-b border-neutral-900/8">
                <h3 className="text-base font-medium text-[#171717]">
                  {t('dashboard.nearbyTitle')}
                </h3>
                <span className="custody-stamp text-xs px-2 py-0.5 bg-[#F0FDFA] text-[#0F766E] border border-[#0F766E]/20 rounded-md">
                  {t('dashboard.nearbyBadge')}
                </span>
              </div>

              <p className="text-sm text-[#525252] leading-relaxed">
                <strong className="font-medium text-[#171717] tabular-nums">
                  {t('dashboard.nearbyCountBold', { count: summary?.availableNearbyCount || 0 })}
                </strong>{' '}
                {t('dashboard.nearbyDescSuffix')}
              </p>

              <div className="bg-[#FAFAFA] rounded-xl p-4 border border-neutral-900/8 space-y-2">
                <div className="flex items-center gap-2 text-xs text-[#525252]">
                  <CheckCircle2 size={15} strokeWidth={1.5} className="text-success shrink-0" />
                  <span>{t('dashboard.verifiedBullet1')}</span>
                </div>
                <div className="flex items-center gap-2 text-xs text-[#525252]">
                  <CheckCircle2 size={15} strokeWidth={1.5} className="text-success shrink-0" />
                  <span>{t('dashboard.verifiedBullet2')}</span>
                </div>
                <div className="flex items-center gap-2 text-xs text-[#525252]">
                  <CheckCircle2 size={15} strokeWidth={1.5} className="text-success shrink-0" />
                  <span>{t('dashboard.verifiedBullet3')}</span>
                </div>
              </div>
            </div>

            <div className="pt-4 border-t border-neutral-900/8">
              <Link to="/ngo/find" className="block">
                <Button variant="primary" size="md" className="w-full">
                  <span>{t('dashboard.exploreBtn')}</span>
                  <ArrowRight size={15} strokeWidth={1.5} />
                </Button>
              </Link>
            </div>
          </Card>
        </div>

        <div className="lg:col-span-6">
          <Card className="p-6 h-full">
            <div className="flex items-center justify-between pb-3 border-b border-neutral-900/8 mb-3">
              <h3 className="text-base font-medium text-[#171717]">
                {t('dashboard.recentTitle')}
              </h3>
              <Link to="/ngo/matches" className="text-xs font-medium text-[#0F766E] hover:underline">
                {t('dashboard.viewAll', { count: summary?.pendingClaims || 0 })}
              </Link>
            </div>

            {summary?.recentClaims && summary.recentClaims.length > 0 ? (
              <div className="divide-y divide-neutral-900/8">
                {summary.recentClaims.map((claim) => (
                  <div key={claim._id} className="py-3 flex items-center justify-between gap-3 text-xs">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="custody-stamp font-medium text-[#171717]">
                          {claim.claimCode}
                        </span>
                        <ClaimStatusBadge status={claim.status} size="xs" />
                      </div>
                      <p className="text-xs text-text-muted mt-0.5">
                        {t('dashboard.donationCode', { code: claim.donationId?.donationCode || '' })} · {claim.donorId?.city || t('dashboard.localArea')}
                      </p>
                    </div>

                    <Link to="/ngo/matches">
                      <Button size="sm" variant="outline">
                        {t('dashboard.detailsBtn')}
                      </Button>
                    </Link>
                  </div>
                ))}
              </div>
            ) : (
              <div className="py-12 text-center text-xs text-text-muted">
                <HeartHandshake size={24} strokeWidth={1.5} className="text-text-muted mx-auto mb-2" />
                <span>{t('dashboard.noClaimsYet')}</span>
              </div>
            )}
          </Card>
        </div>

        <div className="lg:col-span-12">
          <UpcomingPickupsCard role="ngo" />
        </div>

        {inventoryEnabled && (
          <div className="lg:col-span-12">
            <Card className="p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-[#F0FDFA] border border-[#0F766E]/20 flex items-center justify-center shrink-0 text-[#0F766E]">
                  <Boxes size={18} strokeWidth={1.5} />
                </div>
                <div className="space-y-1">
                  <h3 className="text-sm font-medium text-[#171717]">
                    {t('dashboard.inventorySectionTitle')}
                  </h3>
                  <div className="flex flex-wrap items-center gap-4 text-xs text-[#525252]">
                    <span>
                      {t('dashboard.inventoryStockStat', {
                        count: inventorySummary?.unitsInStock || 0,
                      })}
                    </span>
                    <span>
                      {t('dashboard.inventoryExpiringStat', {
                        count: inventorySummary?.expiringWithin30Days?.units || 0,
                      })}
                    </span>
                    <span>
                      {t('dashboard.inventoryDispensedStat', {
                        count: inventorySummary?.dispensedThisMonth || 0,
                      })}
                    </span>
                  </div>
                </div>
              </div>
              <Link to="/ngo/inventory" className="shrink-0">
                <Button variant="outline" size="sm">
                  <span>{t('dashboard.openInventoryBtn')}</span>
                  <ArrowRight size={14} strokeWidth={1.5} />
                </Button>
              </Link>
            </Card>
          </div>
        )}

        {matchRankingEnabled && (
          <div className="lg:col-span-12">
            <Card className="p-5 space-y-3" data-testid="ngo-response-stats-card">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-medium text-[#171717]">
                    {t('dashboard.responseStats.title')}
                  </h3>
                  <p className="text-xs text-[#525252]">
                    {t('dashboard.responseStats.subtitle')}
                  </p>
                </div>
                {summary?.responseStats && (
                  <span className="text-xs font-medium px-2.5 py-1 rounded-full bg-teal-50 text-teal-800 border border-teal-200">
                    {summary.responseStats.isNeutralSample
                      ? t('dashboard.responseStats.neutralBadge', {
                          have: summary.responseStats.decidedCount ?? 0,
                          need: summary.responseStats.minSampleRequired ?? 5,
                        })
                      : t('dashboard.responseStats.scoreBadge', {
                          points: summary.responseStats.responsivenessPoints ?? 0,
                          max: summary.responseStats.maxResponsivenessPoints ?? 10,
                        })}
                  </span>
                )}
              </div>

              {summary?.responseStats ? (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                  <div className="rounded-lg border border-neutral-900/10 bg-[#FAFAFA] p-2.5">
                    <span className="text-[#737373] block">
                      {t('dashboard.responseStats.receivedLabel')}
                    </span>
                    <span className="text-base font-semibold text-[#171717]">
                      {summary.responseStats.claimsReceived ?? 0}
                    </span>
                  </div>
                  <div className="rounded-lg border border-neutral-900/10 bg-[#FAFAFA] p-2.5">
                    <span className="text-[#737373] block">
                      {t('dashboard.responseStats.acceptanceLabel')}
                    </span>
                    <span className="text-base font-semibold text-[#171717]">
                      {summary.responseStats.acceptanceRate !== null &&
                      summary.responseStats.acceptanceRate !== undefined
                        ? `${summary.responseStats.acceptanceRate}%`
                        : '—'}
                    </span>
                  </div>
                  <div className="rounded-lg border border-neutral-900/10 bg-[#FAFAFA] p-2.5">
                    <span className="text-[#737373] block">
                      {t('dashboard.responseStats.medianResponseLabel')}
                    </span>
                    <span className="text-base font-semibold text-[#171717]">
                      {summary.responseStats.medianResponseHours !== null &&
                      summary.responseStats.medianResponseHours !== undefined
                        ? t('dashboard.responseStats.hoursVal', {
                            hours: summary.responseStats.medianResponseHours,
                          })
                        : '—'}
                    </span>
                  </div>
                  <div className="rounded-lg border border-neutral-900/10 bg-[#FAFAFA] p-2.5">
                    <span className="text-[#737373] block">
                      {t('dashboard.responseStats.completionLabel')}
                    </span>
                    <span className="text-base font-semibold text-[#171717]">
                      {summary.responseStats.handoverCompletionRate !== null &&
                      summary.responseStats.handoverCompletionRate !== undefined
                        ? `${summary.responseStats.handoverCompletionRate}%`
                        : '—'}
                    </span>
                  </div>
                </div>
              ) : (
                <p className="text-xs text-[#737373]">{t('dashboard.responseStats.noDataYet')}</p>
              )}

              <p className="text-[11px] text-[#737373]">
                {t('dashboard.responseStats.fairnessNote', {
                  min: summary?.responseStats?.minSampleRequired ?? 5,
                })}
              </p>
            </Card>
          </div>
        )}

        <div className="lg:col-span-12">
          <Card className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#F0FDFA] border border-[#0F766E]/20 flex items-center justify-center shrink-0 text-[#0F766E]">
                <BarChart3 size={18} strokeWidth={1.5} />
              </div>
              <div className="space-y-0.5">
                <h3 className="text-sm font-medium text-[#171717]">{t('dashboard.demandOutlookTitle')}</h3>
                {forecastSummary ? (
                  forecastSummary.status === 'ready' && forecastSummary.topRequestedMedicines?.[0] ? (
                    <p className="text-xs text-[#525252]">
                      {t('dashboard.demandReadyText', {
                        name: forecastSummary.topRequestedMedicines[0].displayName,
                        units: forecastSummary.topRequestedMedicines[0].totalRequested,
                        months: forecastSummary.dataHealth?.monthsWithData,
                      })}
                    </p>
                  ) : (
                    <p className="text-xs text-[#525252]">
                      {t('dashboard.demandInsufficient', {
                        have: forecastSummary.progress?.have ?? 0,
                        need: forecastSummary.progress?.need ?? 6,
                        unit:
                          forecastSummary.progress?.unit === 'weeks'
                            ? t('dashboard.weeksUnit')
                            : t('dashboard.monthsUnit'),
                      })}
                    </p>
                  )
                ) : (
                  <p className="text-xs text-[#525252]">
                    {t('dashboard.demandFallback')}
                  </p>
                )}
              </div>
            </div>
            <Link to="/ngo/forecast" className="shrink-0">
              <Button variant="outline" size="sm" className="min-h-[44px]">
                <span>{t('dashboard.openForecastBtn')}</span>
                <ArrowRight size={14} />
              </Button>
            </Link>
          </Card>
        </div>
      </div>
      )}
        </>
      )}
    </div>
  );
}

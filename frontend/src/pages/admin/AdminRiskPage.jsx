import { useState, useEffect, useCallback, lazy, Suspense } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  ShieldAlert,
  Search,
  RefreshCw,
  ArrowLeft,
  UserCheck,
  Filter,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import PageHeader from '../../components/layout/PageHeader';
import Card from '../../components/ui/Card';
import StatCard from '../../components/ui/StatCard';
import Button from '../../components/ui/Button';
import EmptyState from '../../components/ui/EmptyState';
import RequestError from '../../components/ui/RequestError';
import Skeleton from '../../components/ui/Skeleton';
import StatusBadge from '../../components/common/StatusBadge';
import RiskBadge from '../../components/risk/RiskBadge';
import RiskSignalList from '../../components/risk/RiskSignalList';
import RiskReviewPanel from '../../components/risk/RiskReviewPanel';

const SimilarPhotosPanel = lazy(() => import('../../components/risk/SimilarPhotosPanel'));
import {
  getAdminRiskSummary,
  getAdminRiskDonations,
  getAdminRiskDonationDetail,
  reviewAdminRiskDonation,
  recomputeAdminRiskDonation,
} from '../../api/risk.api';
import usePageMeta from '../../hooks/usePageMeta';
import { getApiErrorMessage } from '../../utils/apiError';
import { getIntlLocale } from '../../i18n';

const LEVEL_VALUES = ['flagged', 'high', 'medium', 'all'];
const REVIEW_STATE_VALUES = ['all', 'pending', 'reviewed', 'cleared', 'concern_confirmed', 'escalated'];
const SIGNAL_FILTER_VALUES = [
  'all',
  'HIGH_SUBMISSION_VELOCITY',
  'REPEATED_SCREENING_REJECTIONS',
  'RESTRICTED_ITEM_ATTEMPTS',
  'NEW_ACCOUNT_LARGE_DONATION',
  'DUPLICATE_PHOTO_CROSS_ACCOUNT',
  'DUPLICATE_PHOTO_SAME_DONOR',
  'SHARED_BATCH_PATTERN',
  'PHARMACIST_COUNTERFEIT_HISTORY',
  'UNUSUAL_QUANTITY',
];

export default function AdminRiskPage() {
  const { t, i18n } = useTranslation(['admin', 'common']);
  usePageMeta({ title: t('admin:risk.pageTitle'), noIndex: true });
  const intlLocale = getIntlLocale(i18n.language);
  const { donationId } = useParams();
  const navigate = useNavigate();

  const [summary, setSummary] = useState(null);
  const [donations, setDonations] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, totalPages: 1, total: 0 });
  const [detail, setDetail] = useState(null);

  const [levelFilter, setLevelFilter] = useState('flagged');
  const [reviewStateFilter, setReviewStateFilter] = useState('all');
  const [signalFilter, setSignalFilter] = useState('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [page, setPage] = useState(1);

  const [loadingList, setLoadingList] = useState(true);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [listError, setListError] = useState('');
  const [detailError, setDetailError] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);
  const [recomputing, setRecomputing] = useState(false);
  const [bannerMessage, setBannerMessage] = useState('');

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(search);
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [search]);

  const loadSummaryAndList = useCallback(async () => {
    setLoadingList(true);
    setListError('');
    try {
      const [sumRes, listRes] = await Promise.all([
        getAdminRiskSummary(),
        getAdminRiskDonations({
          level: levelFilter,
          review: reviewStateFilter,
          signal: signalFilter,
          from: fromDate,
          to: toDate,
          search: debouncedSearch,
          page,
          limit: 15,
        }),
      ]);
      setSummary(sumRes?.data || null);
      setDonations(listRes?.data?.items || []);
      setPagination(listRes?.data?.pagination || { page: 1, totalPages: 1, total: 0 });
    } catch (err) {
      setListError(getApiErrorMessage(err, t('admin:risk.listErrorFallback')));
    } finally {
      setLoadingList(false);
    }
  }, [levelFilter, reviewStateFilter, signalFilter, fromDate, toDate, debouncedSearch, page, t]);

  useEffect(() => {
    loadSummaryAndList();
  }, [loadSummaryAndList]);

  const loadDetail = useCallback(async (id) => {
    if (!id) {
      setDetail(null);
      setDetailError('');
      return;
    }
    setLoadingDetail(true);
    setDetailError('');
    try {
      const res = await getAdminRiskDonationDetail(id);
      setDetail(res?.data || null);
    } catch (err) {
      setDetailError(getApiErrorMessage(err, t('admin:risk.detailErrorFallback')));
    } finally {
      setLoadingDetail(false);
    }
  }, [t]);

  useEffect(() => {
    loadDetail(donationId);
  }, [donationId, loadDetail]);

  const handleSubmitReview = async ({ decision, note }) => {
    if (!donationId) return false;
    setSubmittingReview(true);
    try {
      const res = await reviewAdminRiskDonation(donationId, { decision, note });
      setDetail(res?.data || null);
      setBannerMessage(t('admin:risk.reviewSaved'));
      loadSummaryAndList();
      return true;
    } catch (err) {
      setDetailError(getApiErrorMessage(err, t('admin:risk.reviewSaveFailed')));
      return false;
    } finally {
      setSubmittingReview(false);
    }
  };

  const handleRecompute = async () => {
    if (!donationId) return;
    setRecomputing(true);
    try {
      const res = await recomputeAdminRiskDonation(donationId);
      setDetail(res?.data || null);
      setBannerMessage(t('admin:risk.recomputedBanner'));
      loadSummaryAndList();
    } catch (err) {
      setDetailError(getApiErrorMessage(err, t('admin:risk.recomputeFailed')));
    } finally {
      setRecomputing(false);
    }
  };

  const chartData = (summary?.topSignals || []).map((s) => ({
    name: t(`admin:risk.filters.signalShort.${s.code}`, { defaultValue: s.code }),
    count: s.count,
  }));

  return (
    <div className="space-y-6">
      <PageHeader
        title={t('admin:risk.title')}
        subtitle={t('admin:risk.subtitle')}
        action={
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={loadSummaryAndList}
            className="min-h-[44px]"
          >
            <RefreshCw size={14} />
            {t('admin:risk.refresh')}
          </Button>
        }
      />

      {bannerMessage && (
        <div
          role="status"
          className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs sm:text-sm text-emerald-900 flex items-center justify-between"
        >
          <span>{bannerMessage}</span>
          <button
            type="button"
            onClick={() => setBannerMessage('')}
            className="text-xs font-semibold text-emerald-800 hover:underline ml-4"
          >
            {t('admin:risk.dismiss')}
          </button>
        </div>
      )}

      {/* KPI Summary */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          title={t('admin:risk.kpis.flaggedTitle')}
          value={summary?.flaggedLast30d ?? '—'}
          description={t('admin:risk.kpis.flaggedDesc')}
        />
        <StatCard
          title={t('admin:risk.kpis.highRiskTitle')}
          value={summary?.highRiskCount ?? '—'}
          description={t('admin:risk.kpis.highRiskDesc')}
        />
        <StatCard
          title={t('admin:risk.kpis.awaitingTitle')}
          value={summary?.awaitingReviewCount ?? '—'}
          description={t('admin:risk.kpis.awaitingDesc')}
        />
        <StatCard
          title={t('admin:risk.kpis.clearedTitle')}
          value={summary?.clearedCount ?? '—'}
          description={t('admin:risk.kpis.clearedDesc')}
        />
      </div>

      {/* Top Triggered Signals Chart */}
      {chartData.length > 0 && (
        <Card className="p-5">
          <div className="mb-3">
            <h2 className="text-base font-medium text-slate-900">{t('admin:risk.chart.title')}</h2>
            <p className="text-xs text-slate-500">{t('admin:risk.chart.subtitle')}</p>
          </div>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 8, right: 16, left: 0, bottom: 8 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#475569' }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#475569' }} />
                <Tooltip />
                <Bar dataKey="count" fill="#0F766E" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      )}

      {/* Detail View (when /admin/risk/:donationId is open) */}
      {donationId && (
        <Card className="p-5 sm:p-6 space-y-5 border-teal-200/80">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <Link
              to="/admin/risk"
              className="inline-flex items-center gap-1.5 min-h-[44px] text-xs font-semibold text-teal-700 hover:underline"
            >
              <ArrowLeft size={14} />
              {t('admin:risk.detail.backToList')}
            </Link>
            {detail && (
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-sm font-semibold text-slate-900 bg-slate-100 px-2.5 py-1 rounded-lg">
                  {detail.donationCode}
                </span>
                <StatusBadge status={detail.status} size="sm" />
                <RiskBadge
                  level={detail.riskAssessment?.level || 'low'}
                  score={detail.riskAssessment?.score}
                  showLow
                />
              </div>
            )}
          </div>

          {loadingDetail ? (
            <div className="space-y-3">
              <Skeleton className="h-24 w-full rounded-xl" />
              <Skeleton className="h-40 w-full rounded-xl" />
            </div>
          ) : detailError ? (
            <RequestError title={t('admin:risk.detailErrorTitle')} message={detailError} onRetry={() => loadDetail(donationId)} />
          ) : detail ? (
            <div className="space-y-5">
              {/* Donor Aggregate History */}
              <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 grid grid-cols-1 md:grid-cols-4 gap-4 text-xs">
                <div>
                  <span className="text-slate-500 block">{t('admin:risk.detail.donorAccount')}</span>
                  <strong className="text-slate-900 block mt-0.5">{detail.donor?.name || t('admin:risk.detail.donorFallback')}</strong>
                  <span className="text-slate-600 break-all">{detail.donor?.email}</span>
                </div>
                <div>
                  <span className="text-slate-500 block">{t('admin:risk.detail.accountStatus')}</span>
                  <span className="inline-flex items-center gap-1 font-semibold text-slate-900 mt-1">
                    <UserCheck size={13} />
                    {t(`common:statuses.${detail.donor?.accountStatus || 'active'}`, { defaultValue: detail.donor?.accountStatus || 'active' })}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">{t('admin:risk.detail.submissionHistory')}</span>
                  <strong className="text-slate-900 block mt-0.5">
                    {t('admin:risk.detail.submissionHistoryLine', {
                      donations: detail.donorAggregate?.totalSubmittedDonations ?? 0,
                      flagged: detail.donorAggregate?.flaggedLast30d ?? 0,
                    })}
                  </strong>
                </div>
                <div>
                  <span className="text-slate-500 block">{t('admin:risk.detail.screeningHistory')}</span>
                  <strong className="text-slate-900 block mt-0.5">
                    {t('admin:risk.detail.screeningHistoryLine', {
                      auto: detail.donorAggregate?.autoRejectedItems ?? 0,
                      pharmacist: detail.donorAggregate?.pharmacistRejectedItems ?? 0,
                    })}
                  </strong>
                </div>
              </div>

              {/* Signals Breakdown */}
              <RiskSignalList
                level={detail.riskAssessment?.level || 'low'}
                score={detail.riskAssessment?.score}
                signals={detail.riskAssessment?.signals || []}
                showScoreDetails
                title={t('admin:risk.detail.signalsTitle')}
              />

              {/* Side-by-Side Similar Photos (lazy-loaded only when DUPLICATE_PHOTO signals exist & flag enabled) */}
              <Suspense fallback={null}>
                <SimilarPhotosPanel
                  donationId={detail._id}
                  signals={detail.riskAssessment?.signals || []}
                />
              </Suspense>

              {/* Items Summary */}
              <div className="space-y-2">
                <h3 className="text-sm font-semibold text-slate-900">
                  {t('admin:risk.detail.declaredItems', { count: detail.items?.length || 0 })}
                </h3>
                <div className="overflow-x-auto rounded-xl border border-slate-200">
                  <table className="min-w-full text-xs text-left">
                    <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                      <tr>
                        <th className="px-3 py-2.5 font-medium">{t('admin:risk.detail.colMedicine')}</th>
                        <th className="px-3 py-2.5 font-medium">{t('admin:risk.detail.colBatch')}</th>
                        <th className="px-3 py-2.5 font-medium">{t('admin:risk.detail.colExpiry')}</th>
                        <th className="px-3 py-2.5 font-medium">{t('admin:risk.detail.colQty')}</th>
                        <th className="px-3 py-2.5 font-medium">{t('admin:risk.detail.colPhotos')}</th>
                        <th className="px-3 py-2.5 font-medium">{t('admin:risk.detail.colStatus')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 bg-white">
                      {(detail.items || []).map((item) => (
                        <tr key={item._id}>
                          <td className="px-3 py-2.5 font-medium text-slate-900">{item.name}</td>
                          <td className="px-3 py-2.5 font-mono text-slate-700">{item.batchNumber}</td>
                          <td className="px-3 py-2.5 text-slate-700">
                            {item.expiryDate ? new Date(item.expiryDate).toISOString().slice(0, 10) : '—'}
                          </td>
                          <td className="px-3 py-2.5 text-slate-700">
                            {item.quantity} {t(`common:units.${item.unit}`, { defaultValue: item.unit })}
                          </td>
                          <td className="px-3 py-2.5 text-slate-700">{item.photos?.length || 0}</td>
                          <td className="px-3 py-2.5">
                            <StatusBadge status={item.status} size="sm" />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Human Review Form */}
              <RiskReviewPanel
                donation={detail}
                onSubmitReview={handleSubmitReview}
                onRecompute={handleRecompute}
                submitting={submittingReview}
                recomputing={recomputing}
              />
            </div>
          ) : null}
        </Card>
      )}

      {/* Filter Bar */}
      <Card className="p-4 space-y-3">
        <div className="flex items-center gap-2 text-xs font-semibold text-slate-600">
          <Filter size={14} />
          <span>{t('admin:risk.filters.heading')}</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
          <div className="lg:col-span-2 relative">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('admin:risk.filters.searchPlaceholder')}
              aria-label={t('admin:risk.filters.searchAria')}
              className="w-full min-h-[44px] pl-9 pr-3 py-2 text-xs sm:text-sm rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-500/20"
            />
          </div>

          <select
            aria-label={t('admin:risk.filters.levelAria')}
            value={levelFilter}
            onChange={(e) => {
              setLevelFilter(e.target.value);
              setPage(1);
            }}
            className="min-h-[44px] px-3 py-2 text-xs sm:text-sm rounded-xl border border-slate-200 bg-white text-slate-700"
          >
            {LEVEL_VALUES.map((val) => (
              <option key={val} value={val}>
                {t(`admin:risk.filters.levels.${val}`)}
              </option>
            ))}
          </select>

          <select
            aria-label={t('admin:risk.filters.reviewAria')}
            value={reviewStateFilter}
            onChange={(e) => {
              setReviewStateFilter(e.target.value);
              setPage(1);
            }}
            className="min-h-[44px] px-3 py-2 text-xs sm:text-sm rounded-xl border border-slate-200 bg-white text-slate-700"
          >
            {REVIEW_STATE_VALUES.map((val) => (
              <option key={val} value={val}>
                {t(`admin:risk.filters.reviewStates.${val}`)}
              </option>
            ))}
          </select>

          <select
            aria-label={t('admin:risk.filters.signalAria')}
            value={signalFilter}
            onChange={(e) => {
              setSignalFilter(e.target.value);
              setPage(1);
            }}
            className="min-h-[44px] px-3 py-2 text-xs sm:text-sm rounded-xl border border-slate-200 bg-white text-slate-700"
          >
            {SIGNAL_FILTER_VALUES.map((val) => (
              <option key={val} value={val}>
                {t(`admin:risk.filters.signals.${val}`)}
              </option>
            ))}
          </select>

          <div className="flex gap-2">
            <input
              type="date"
              aria-label={t('admin:risk.filters.fromDateAria')}
              value={fromDate}
              onChange={(e) => {
                setFromDate(e.target.value);
                setPage(1);
              }}
              className="w-1/2 min-h-[44px] px-2 py-2 text-xs rounded-xl border border-slate-200 bg-white text-slate-700"
            />
            <input
              type="date"
              aria-label={t('admin:risk.filters.toDateAria')}
              value={toDate}
              onChange={(e) => {
                setToDate(e.target.value);
                setPage(1);
              }}
              className="w-1/2 min-h-[44px] px-2 py-2 text-xs rounded-xl border border-slate-200 bg-white text-slate-700"
            />
          </div>
        </div>
      </Card>

      {/* Flagged Donations List */}
      {loadingList ? (
        <div className="space-y-3">
          {[1, 2, 3].map((n) => (
            <Skeleton key={n} className="h-20 w-full rounded-2xl" />
          ))}
        </div>
      ) : listError ? (
        <RequestError title={t('admin:risk.listErrorTitle')} message={listError} onRetry={loadSummaryAndList} />
      ) : donations.length === 0 ? (
        <Card className="p-8">
          <EmptyState
            icon={ShieldAlert}
            title={t('admin:risk.emptyTitle')}
            description={t('admin:risk.emptyDescription')}
          />
        </Card>
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="min-w-full text-xs sm:text-sm text-left">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3 font-medium">{t('admin:risk.table.donation')}</th>
                  <th className="px-4 py-3 font-medium">{t('admin:risk.table.donor')}</th>
                  <th className="px-4 py-3 font-medium">{t('admin:risk.table.submitted')}</th>
                  <th className="px-4 py-3 font-medium">{t('admin:risk.table.riskHint')}</th>
                  <th className="px-4 py-3 font-medium">{t('admin:risk.table.topSignals')}</th>
                  <th className="px-4 py-3 font-medium">{t('admin:risk.table.review')}</th>
                  <th className="px-4 py-3 font-medium text-right">{t('admin:risk.table.action')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {donations.map((row) => (
                  <tr key={row._id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <div className="font-mono font-semibold text-slate-900">{row.donationCode}</div>
                      <div className="mt-1">
                        <StatusBadge status={row.status} size="sm" />
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-900">{row.donor?.firstName || t('admin:risk.detail.donorFallback')}</div>
                      <div className="text-xs font-mono text-slate-500">{row.donor?.ref || 'DNR-REF'}</div>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600 whitespace-nowrap">
                      {row.submittedAt ? new Date(row.submittedAt).toLocaleDateString(intlLocale, { timeZone: 'Asia/Kolkata' }) : '—'}
                    </td>
                    <td className="px-4 py-3">
                      <RiskBadge
                        level={row.riskAssessment?.level || 'low'}
                        score={row.riskAssessment?.score}
                        showLow
                        compact
                      />
                    </td>
                    <td className="px-4 py-3 max-w-xs">
                      <div className="flex flex-wrap gap-1">
                        {(row.riskAssessment?.signals || []).slice(0, 2).map((s) => (
                          <span
                            key={s.code}
                            className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] bg-slate-100 text-slate-700"
                          >
                            {t(`admin:risk.filters.signalShort.${s.code}`, { defaultValue: s.code })} (+{s.points})
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-700">
                      {row.riskReview?.decision ? (
                        <span className="capitalize font-medium text-slate-900">
                          {t(`admin:risk.filters.reviewStates.${row.riskReview.decision}`, {
                            defaultValue: row.riskReview.decision.replace('_', ' '),
                          })}
                        </span>
                      ) : (
                        <span className="text-amber-700 font-medium">{t('admin:risk.table.awaitingReview')}</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Button
                        type="button"
                        variant={String(donationId) === String(row._id) ? 'secondary' : 'outline'}
                        size="sm"
                        onClick={() => navigate(`/admin/risk/${row._id}`)}
                        className="min-h-[44px]"
                      >
                        {t('admin:risk.table.inspect')}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {pagination.totalPages > 1 && (
            <div className="px-4 py-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600">
              <span>
                {t('admin:risk.pagination.summary', {
                  page: pagination.page,
                  totalPages: pagination.totalPages,
                  total: pagination.total,
                })}
              </span>
              <div className="flex gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="min-h-[44px]"
                >
                  {t('admin:risk.pagination.previous')}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={page >= pagination.totalPages}
                  onClick={() => setPage((p) => p + 1)}
                  className="min-h-[44px]"
                >
                  {t('admin:risk.pagination.next')}
                </Button>
              </div>
            </div>
          )}
        </Card>
      )}
    </div>
  );
}

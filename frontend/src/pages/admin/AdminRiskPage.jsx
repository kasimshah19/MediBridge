import { useState, useEffect, useCallback } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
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
import {
  getAdminRiskSummary,
  getAdminRiskDonations,
  getAdminRiskDonationDetail,
  reviewAdminRiskDonation,
  recomputeAdminRiskDonation,
} from '../../api/risk.api';

const LEVEL_OPTIONS = [
  { value: 'flagged', label: 'Flagged (Medium & High)' },
  { value: 'high', label: 'High risk only' },
  { value: 'medium', label: 'Medium risk only' },
  { value: 'all', label: 'All assessed' },
];

const REVIEW_STATE_OPTIONS = [
  { value: 'all', label: 'All review states' },
  { value: 'pending', label: 'Pending admin review' },
  { value: 'reviewed', label: 'Reviewed (any)' },
  { value: 'cleared', label: 'Cleared' },
  { value: 'concern_confirmed', label: 'Concern confirmed' },
  { value: 'escalated', label: 'Escalated' },
];

const SIGNAL_FILTER_OPTIONS = [
  { value: 'all', label: 'All signals' },
  { value: 'HIGH_SUBMISSION_VELOCITY', label: 'High velocity' },
  { value: 'REPEATED_SCREENING_REJECTIONS', label: 'Screening rejections' },
  { value: 'RESTRICTED_ITEM_ATTEMPTS', label: 'Restricted items' },
  { value: 'NEW_ACCOUNT_LARGE_DONATION', label: 'New account volume' },
  { value: 'DUPLICATE_PHOTO_CROSS_ACCOUNT', label: 'Cross-account photo match' },
  { value: 'DUPLICATE_PHOTO_SAME_DONOR', label: 'Same-donor photo reuse' },
  { value: 'SHARED_BATCH_PATTERN', label: 'Shared batch pattern' },
  { value: 'PHARMACIST_COUNTERFEIT_HISTORY', label: 'Pharmacist history' },
  { value: 'UNUSUAL_QUANTITY', label: 'Unusual quantity' },
];

const SIGNAL_SHORT_LABELS = {
  HIGH_SUBMISSION_VELOCITY: 'Velocity',
  REPEATED_SCREENING_REJECTIONS: 'Auto Rejections',
  RESTRICTED_ITEM_ATTEMPTS: 'Restricted',
  NEW_ACCOUNT_LARGE_DONATION: 'New Account',
  DUPLICATE_PHOTO_CROSS_ACCOUNT: 'Cross Photo',
  DUPLICATE_PHOTO_SAME_DONOR: 'Reuse Photo',
  SHARED_BATCH_PATTERN: 'Shared Batch',
  PHARMACIST_COUNTERFEIT_HISTORY: 'Counterfeit History',
  UNUSUAL_QUANTITY: 'High Qty',
};

export default function AdminRiskPage() {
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
      setListError(err?.response?.data?.message || 'Unable to load risk monitor.');
    } finally {
      setLoadingList(false);
    }
  }, [levelFilter, reviewStateFilter, signalFilter, fromDate, toDate, debouncedSearch, page]);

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
      setDetailError(err?.response?.data?.message || 'Unable to load risk assessment details.');
    } finally {
      setLoadingDetail(false);
    }
  }, []);

  useEffect(() => {
    loadDetail(donationId);
  }, [donationId, loadDetail]);

  const handleSubmitReview = async ({ decision, note }) => {
    if (!donationId) return false;
    setSubmittingReview(true);
    try {
      const res = await reviewAdminRiskDonation(donationId, { decision, note });
      setDetail(res?.data || null);
      setBannerMessage('Risk review decision saved.');
      loadSummaryAndList();
      return true;
    } catch (err) {
      setDetailError(err?.response?.data?.message || 'Failed to save review decision.');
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
      setBannerMessage('Risk score recomputed using latest platform signals.');
      loadSummaryAndList();
    } catch (err) {
      setDetailError(err?.response?.data?.message || 'Failed to recompute score.');
    } finally {
      setRecomputing(false);
    }
  };

  const chartData = (summary?.topSignals || []).map((s) => ({
    name: SIGNAL_SHORT_LABELS[s.code] || s.code,
    count: s.count,
  }));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Risk monitor"
        subtitle="Explainable, rule-based fraud hints for flagged donations. Risk scores never block any user or donation automatically."
        action={
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={loadSummaryAndList}
            className="min-h-[44px]"
          >
            <RefreshCw size={14} />
            Refresh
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
            Dismiss
          </button>
        </div>
      )}

      {/* KPI Summary */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          title="Flagged (30d)"
          value={summary?.flaggedLast30d ?? '—'}
          description="Medium or high hints"
        />
        <StatCard
          title="High risk"
          value={summary?.highRiskCount ?? '—'}
          description="Score ≥ 60"
        />
        <StatCard
          title="Awaiting review"
          value={summary?.awaitingReviewCount ?? '—'}
          description="Unreviewed flags"
        />
        <StatCard
          title="Cleared"
          value={summary?.clearedCount ?? '—'}
          description="Confirmed normal"
        />
      </div>

      {/* Top Triggered Signals Chart */}
      {chartData.length > 0 && (
        <Card className="p-5">
          <div className="mb-3">
            <h2 className="text-base font-medium text-slate-900">Most frequent risk signals (30 days)</h2>
            <p className="text-xs text-slate-500">Counts across flagged submissions; heuristic indicators only.</p>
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
              Back to flagged list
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
            <RequestError title="Unable to load donation risk details" message={detailError} onRetry={() => loadDetail(donationId)} />
          ) : detail ? (
            <div className="space-y-5">
              {/* Donor Aggregate History */}
              <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 grid grid-cols-1 md:grid-cols-4 gap-4 text-xs">
                <div>
                  <span className="text-slate-500 block">Donor account</span>
                  <strong className="text-slate-900 block mt-0.5">{detail.donor?.name || 'Donor'}</strong>
                  <span className="text-slate-600 break-all">{detail.donor?.email}</span>
                </div>
                <div>
                  <span className="text-slate-500 block">Account status</span>
                  <span className="inline-flex items-center gap-1 font-semibold text-slate-900 mt-1">
                    <UserCheck size={13} />
                    {detail.donor?.accountStatus || 'active'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">Donor submission history</span>
                  <strong className="text-slate-900 block mt-0.5">
                    {detail.donorAggregate?.totalSubmittedDonations ?? 0} donations · {detail.donorAggregate?.flaggedLast30d ?? 0} flagged (30d)
                  </strong>
                </div>
                <div>
                  <span className="text-slate-500 block">Item screening history</span>
                  <strong className="text-slate-900 block mt-0.5">
                    {detail.donorAggregate?.autoRejectedItems ?? 0} auto-rejected · {detail.donorAggregate?.pharmacistRejectedItems ?? 0} pharmacist rejected
                  </strong>
                </div>
              </div>

              {/* Signals Breakdown */}
              <RiskSignalList
                level={detail.riskAssessment?.level || 'low'}
                score={detail.riskAssessment?.score}
                signals={detail.riskAssessment?.signals || []}
                showScoreDetails
                title="Triggered risk signals & score breakdown"
              />

              {/* Items Summary */}
              <div className="space-y-2">
                <h3 className="text-sm font-semibold text-slate-900">
                  Declared items ({detail.items?.length || 0})
                </h3>
                <div className="overflow-x-auto rounded-xl border border-slate-200">
                  <table className="min-w-full text-xs text-left">
                    <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                      <tr>
                        <th className="px-3 py-2.5 font-medium">Medicine</th>
                        <th className="px-3 py-2.5 font-medium">Batch</th>
                        <th className="px-3 py-2.5 font-medium">Expiry</th>
                        <th className="px-3 py-2.5 font-medium">Qty</th>
                        <th className="px-3 py-2.5 font-medium">Photos</th>
                        <th className="px-3 py-2.5 font-medium">Status</th>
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
                            {item.quantity} {item.unit}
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
          <span>Filter flagged submissions</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
          <div className="lg:col-span-2 relative">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search donation code or donor first name..."
              aria-label="Search flagged donations"
              className="w-full min-h-[44px] pl-9 pr-3 py-2 text-xs sm:text-sm rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-500/20"
            />
          </div>

          <select
            aria-label="Filter by risk level"
            value={levelFilter}
            onChange={(e) => {
              setLevelFilter(e.target.value);
              setPage(1);
            }}
            className="min-h-[44px] px-3 py-2 text-xs sm:text-sm rounded-xl border border-slate-200 bg-white text-slate-700"
          >
            {LEVEL_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by review state"
            value={reviewStateFilter}
            onChange={(e) => {
              setReviewStateFilter(e.target.value);
              setPage(1);
            }}
            className="min-h-[44px] px-3 py-2 text-xs sm:text-sm rounded-xl border border-slate-200 bg-white text-slate-700"
          >
            {REVIEW_STATE_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by signal type"
            value={signalFilter}
            onChange={(e) => {
              setSignalFilter(e.target.value);
              setPage(1);
            }}
            className="min-h-[44px] px-3 py-2 text-xs sm:text-sm rounded-xl border border-slate-200 bg-white text-slate-700"
          >
            {SIGNAL_FILTER_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>

          <div className="flex gap-2">
            <input
              type="date"
              aria-label="From date"
              value={fromDate}
              onChange={(e) => {
                setFromDate(e.target.value);
                setPage(1);
              }}
              className="w-1/2 min-h-[44px] px-2 py-2 text-xs rounded-xl border border-slate-200 bg-white text-slate-700"
            />
            <input
              type="date"
              aria-label="To date"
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
        <RequestError title="Unable to load flagged donations" message={listError} onRetry={loadSummaryAndList} />
      ) : donations.length === 0 ? (
        <Card className="p-8">
          <EmptyState
            icon={ShieldAlert}
            title="No donations match these filters"
            description="Adjust the risk level, review status, or date range filters above."
          />
        </Card>
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="min-w-full text-xs sm:text-sm text-left">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3 font-medium">Donation</th>
                  <th className="px-4 py-3 font-medium">Donor</th>
                  <th className="px-4 py-3 font-medium">Submitted</th>
                  <th className="px-4 py-3 font-medium">Risk hint</th>
                  <th className="px-4 py-3 font-medium">Top signals</th>
                  <th className="px-4 py-3 font-medium">Review</th>
                  <th className="px-4 py-3 font-medium text-right">Action</th>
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
                      <div className="font-medium text-slate-900">{row.donor?.firstName || 'Donor'}</div>
                      <div className="text-xs font-mono text-slate-500">{row.donor?.ref || 'DNR-REF'}</div>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600 whitespace-nowrap">
                      {row.submittedAt ? new Date(row.submittedAt).toLocaleDateString() : '—'}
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
                            {SIGNAL_SHORT_LABELS[s.code] || s.code} (+{s.points})
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-700">
                      {row.riskReview?.decision ? (
                        <span className="capitalize font-medium text-slate-900">
                          {row.riskReview.decision.replace('_', ' ')}
                        </span>
                      ) : (
                        <span className="text-amber-700 font-medium">Awaiting review</span>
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
                        Inspect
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
                Page {pagination.page} of {pagination.totalPages} ({pagination.total} total)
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
                  Previous
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={page >= pagination.totalPages}
                  onClick={() => setPage((p) => p + 1)}
                  className="min-h-[44px]"
                >
                  Next
                </Button>
              </div>
            </div>
          )}
        </Card>
      )}
    </div>
  );
}

import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import {
  ShieldAlert,
  Star,
  AlertTriangle,
  Eye,
  EyeOff,
  ExternalLink,
  MessageSquare,
  Clock,
  Info,
} from 'lucide-react';
import Card from '../../components/ui/Card';
import Badge from '../../components/ui/Badge';
import Button from '../../components/ui/Button';
import StatCard from '../../components/ui/StatCard';
import Drawer from '../../components/ui/Drawer';
import Modal from '../../components/ui/Modal';
import Spinner from '../../components/ui/Spinner';
import ReportProblemButton from '../../components/safety/ReportProblemButton';
import usePageMeta from '../../hooks/usePageMeta';
import useOnlineStatus from '../../hooks/useOnlineStatus';
import { formatDateTimeIST } from '../../utils/format';
import { getApiErrorMessage } from '../../utils/apiError';
import {
  getAdminSafetyReports,
  getAdminSafetyReportDetail,
  updateAdminSafetyReport,
} from '../../api/abuseReport.api';
import { getAdminRatings, hideAdminRating } from '../../api/rating.api';

const REPORT_STATUSES = ['open', 'in_review', 'resolved', 'dismissed'];
const REPORT_CATEGORIES = [
  'no_show',
  'harassment',
  'asked_for_payment',
  'unsafe_or_fake_medicine',
  'privacy_violation',
  'misleading_information',
  'other',
];
const REPORT_TARGETS = [
  'user',
  'organization',
  'donation',
  'claim',
  'transfer',
  'pickup',
  'rating',
  'disposalpoint',
];

const statusBadgeColor = (status) => {
  if (status === 'open') return 'danger';
  if (status === 'in_review') return 'warning';
  if (status === 'resolved') return 'success';
  return 'neutral';
};

export default function AdminSafetyPage() {
  const { t } = useTranslation(['admin', 'common']);
  usePageMeta({ title: t('admin:safety.pageTitle'), noIndex: true });
  const isOnline = useOnlineStatus();

  const [activeTab, setActiveTab] = useState('reports');

  // Reports state
  const [reportsLoading, setReportsLoading] = useState(true);
  const [reports, setReports] = useState([]);
  const [reportSummary, setReportSummary] = useState({
    open: 0,
    inReview: 0,
    resolvedOrDismissed: 0,
    urgentOpen: 0,
  });
  const [reportPagination, setReportPagination] = useState({
    total: 0,
    page: 1,
    totalPages: 1,
  });
  const [statusFilter, setStatusFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [targetFilter, setTargetFilter] = useState('');

  // Report drawer
  const [selectedReportId, setSelectedReportId] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [reportDetail, setReportDetail] = useState(null);
  const [actionLinks, setActionLinks] = useState({});
  const [nextStatus, setNextStatus] = useState('in_review');
  const [internalNote, setInternalNote] = useState('');
  const [savingReport, setSavingReport] = useState(false);

  // Ratings state
  const [ratingsLoading, setRatingsLoading] = useState(true);
  const [ratings, setRatings] = useState([]);
  const [ratingStats, setRatingStats] = useState({
    totalAll: 0,
    hiddenCount: 0,
    donorToOrgCount: 0,
    ngoToDonorCount: 0,
  });
  const [ratingPagination, setRatingPagination] = useState({
    total: 0,
    page: 1,
    totalPages: 1,
  });
  const [ratingVisibilityFilter, setRatingVisibilityFilter] = useState('all');
  const [ratingDirectionFilter, setRatingDirectionFilter] = useState('');

  // Rating moderation modal
  const [moderatingRating, setModeratingRating] = useState(null);
  const [moderateReason, setModerateReason] = useState('');
  const [savingModeration, setSavingModeration] = useState(false);

  const loadReports = useCallback(
    async (pageNum = 1) => {
      setReportsLoading(true);
      try {
        const params = { page: pageNum, limit: 20 };
        if (statusFilter) params.status = statusFilter;
        if (categoryFilter) params.category = categoryFilter;
        if (targetFilter) params.targetType = targetFilter;
        const res = await getAdminSafetyReports(params);
        const data = res?.data || {};
        setReports(data.reports || []);
        setReportSummary(
          data.summary || { open: 0, inReview: 0, resolvedOrDismissed: 0, urgentOpen: 0 }
        );
        setReportPagination(data.pagination || { total: 0, page: 1, totalPages: 1 });
      } catch (err) {
        toast.error(getApiErrorMessage(err, t('admin:safety.loadError')));
      } finally {
        setReportsLoading(false);
      }
    },
    [statusFilter, categoryFilter, targetFilter, t]
  );

  const loadRatings = useCallback(
    async (pageNum = 1) => {
      setRatingsLoading(true);
      try {
        const params = { page: pageNum, limit: 20, status: ratingVisibilityFilter };
        if (ratingDirectionFilter) params.direction = ratingDirectionFilter;
        const res = await getAdminRatings(params);
        const data = res?.data || {};
        setRatings(data.ratings || []);
        setRatingStats(
          data.stats || {
            totalAll: 0,
            hiddenCount: 0,
            donorToOrgCount: 0,
            ngoToDonorCount: 0,
          }
        );
        setRatingPagination(data.pagination || { total: 0, page: 1, totalPages: 1 });
      } catch (err) {
        toast.error(getApiErrorMessage(err, t('admin:safety.ratingsLoadError')));
      } finally {
        setRatingsLoading(false);
      }
    },
    [ratingVisibilityFilter, ratingDirectionFilter, t]
  );

  useEffect(() => {
    loadReports(1);
  }, [loadReports]);

  useEffect(() => {
    if (activeTab === 'ratings') {
      loadRatings(1);
    }
  }, [activeTab, loadRatings]);

  const openReportDrawer = async (reportId) => {
    setSelectedReportId(reportId);
    setDetailLoading(true);
    setReportDetail(null);
    setInternalNote('');
    try {
      const res = await getAdminSafetyReportDetail(reportId);
      const report = res?.data?.report || null;
      setReportDetail(report);
      setActionLinks(res?.data?.actionLinks || {});
      if (report?.status) setNextStatus(report.status);
    } catch (err) {
      toast.error(getApiErrorMessage(err, t('admin:safety.detailError')));
      setSelectedReportId(null);
    } finally {
      setDetailLoading(false);
    }
  };

  const handleSaveReport = async (e) => {
    e.preventDefault();
    if (!selectedReportId || !reportDetail) return;
    const payload = {};
    if (nextStatus && nextStatus !== reportDetail.status) {
      payload.status = nextStatus;
    }
    if (internalNote.trim()) {
      payload.note = internalNote.trim();
    }
    if (!payload.status && !payload.note) {
      toast.error(t('admin:safety.provideStatusOrNote'));
      return;
    }

    setSavingReport(true);
    try {
      const res = await updateAdminSafetyReport(selectedReportId, payload);
      setReportDetail(res?.data?.report || reportDetail);
      setActionLinks(res?.data?.actionLinks || actionLinks);
      setInternalNote('');
      toast.success(t('admin:safety.reportUpdated'));
      await loadReports(reportPagination.page || 1);
    } catch (err) {
      toast.error(getApiErrorMessage(err, t('admin:safety.updateError')));
    } finally {
      setSavingReport(false);
    }
  };

  const handleConfirmModeration = async (e) => {
    e.preventDefault();
    if (!moderatingRating) return;
    const willHide = !moderatingRating.isHidden;
    const trimmedReason = moderateReason.trim();
    if (willHide && trimmedReason.length < 5) {
      toast.error(t('admin:safety.reasonRequired'));
      return;
    }

    setSavingModeration(true);
    try {
      await hideAdminRating(moderatingRating._id, {
        hidden: willHide,
        reason: trimmedReason || undefined,
      });
      toast.success(
        willHide ? t('admin:safety.ratingHidden') : t('admin:safety.ratingUnhidden')
      );
      setModeratingRating(null);
      setModerateReason('');
      await loadRatings(ratingPagination.page || 1);
    } catch (err) {
      toast.error(getApiErrorMessage(err, t('admin:safety.moderationError')));
    } finally {
      setSavingModeration(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-semibold text-[#171717] tracking-[-0.015em]">
            {t('admin:safety.title')}
          </h1>
          <p className="text-sm text-[#525252] mt-1">{t('admin:safety.subtitle')}</p>
        </div>

        <div className="inline-flex rounded-lg border border-neutral-900/10 bg-[#F4F4F5] p-1 self-start">
          <button
            type="button"
            onClick={() => setActiveTab('reports')}
            className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors flex items-center gap-1.5 ${
              activeTab === 'reports'
                ? 'bg-white text-[#171717] shadow-sm'
                : 'text-[#525252] hover:text-[#171717]'
            }`}
          >
            <ShieldAlert size={14} aria-hidden="true" />
            <span>{t('admin:safety.tabs.reports')}</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('ratings')}
            className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors flex items-center gap-1.5 ${
              activeTab === 'ratings'
                ? 'bg-white text-[#171717] shadow-sm'
                : 'text-[#525252] hover:text-[#171717]'
            }`}
          >
            <Star size={14} aria-hidden="true" />
            <span>{t('admin:safety.tabs.ratings')}</span>
          </button>
        </div>
      </div>

      {activeTab === 'reports' && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <StatCard label={t('admin:safety.stats.open')} value={reportSummary.open} />
            <StatCard label={t('admin:safety.stats.inReview')} value={reportSummary.inReview} />
            <StatCard
              label={t('admin:safety.stats.urgentOpen')}
              value={reportSummary.urgentOpen}
            />
            <StatCard
              label={t('admin:safety.stats.resolved')}
              value={reportSummary.resolvedOrDismissed}
            />
          </div>

          <Card className="p-4 flex flex-wrap gap-3 items-end">
            <div className="min-w-[150px] flex-1">
              <label htmlFor="safety-filter-status" className="block text-[11px] font-medium text-[#525252] mb-1">
                {t('admin:safety.filters.status')}
              </label>
              <select
                id="safety-filter-status"
                aria-label={t('admin:safety.filters.status')}
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-lg border border-neutral-900/15 bg-white text-[#171717]"
              >
                <option value="">{t('admin:safety.filters.all')}</option>
                {REPORT_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {t(`admin:safety.statuses.${s}`)}
                  </option>
                ))}
              </select>
            </div>

            <div className="min-w-[170px] flex-1">
              <label htmlFor="safety-filter-category" className="block text-[11px] font-medium text-[#525252] mb-1">
                {t('admin:safety.filters.category')}
              </label>
              <select
                id="safety-filter-category"
                aria-label={t('admin:safety.filters.category')}
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-lg border border-neutral-900/15 bg-white text-[#171717]"
              >
                <option value="">{t('admin:safety.filters.all')}</option>
                {REPORT_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {t(`common:safetyReport.categories.${c}`)}
                  </option>
                ))}
              </select>
            </div>

            <div className="min-w-[150px] flex-1">
              <label htmlFor="safety-filter-target" className="block text-[11px] font-medium text-[#525252] mb-1">
                {t('admin:safety.filters.targetType')}
              </label>
              <select
                id="safety-filter-target"
                aria-label={t('admin:safety.filters.targetType')}
                value={targetFilter}
                onChange={(e) => setTargetFilter(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-lg border border-neutral-900/15 bg-white text-[#171717]"
              >
                <option value="">{t('admin:safety.filters.all')}</option>
                {REPORT_TARGETS.map((tt) => (
                  <option key={tt} value={tt}>
                    {t(`admin:safety.targets.${tt}`)}
                  </option>
                ))}
              </select>
            </div>
          </Card>

          {reportsLoading ? (
            <Card className="p-10 flex justify-center">
              <Spinner size="md" />
            </Card>
          ) : reports.length === 0 ? (
            <Card className="p-8 text-center text-sm text-[#525252]">
              {t('admin:safety.emptyReports')}
            </Card>
          ) : (
            <div className="space-y-3">
              {reports.map((report) => (
                <Card key={report._id} className="p-4">
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-semibold text-[#171717]">
                          {report.reportCode}
                        </span>
                        <Badge color={statusBadgeColor(report.status)} dot>
                          {t(`admin:safety.statuses.${report.status}`)}
                        </Badge>
                        {report.isUrgent && (
                          <Badge color="danger">
                            <AlertTriangle size={11} aria-hidden="true" />
                            <span>{t('admin:safety.urgentBadge')}</span>
                          </Badge>
                        )}
                        <span className="text-xs px-2 py-0.5 rounded bg-[#F4F4F5] text-[#404040]">
                          {t(`common:safetyReport.categories.${report.category}`)}
                        </span>
                      </div>
                      <p className="text-sm text-[#262626] break-words">
                        {report.targetSummary || t(`admin:safety.targets.${report.targetType}`)}
                      </p>
                      <div className="flex flex-wrap items-center gap-3 text-xs text-[#525252]">
                        <span>
                          {t('admin:safety.reportedBy', {
                            name: report.reporter?.name || '—',
                            role: report.reporter?.role || '',
                          })}
                        </span>
                        <span>{formatDateTimeIST(report.createdAt)}</span>
                        <span>{t('admin:safety.notesCount', { count: report.notesCount || 0 })}</span>
                      </div>
                    </div>

                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => openReportDrawer(report._id)}
                    >
                      <Eye size={14} aria-hidden="true" />
                      <span>{t('admin:safety.inspectReport')}</span>
                    </Button>
                  </div>
                </Card>
              ))}

              {reportPagination.totalPages > 1 && (
                <div className="flex items-center justify-between pt-2">
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={reportPagination.page <= 1}
                    onClick={() => loadReports(reportPagination.page - 1)}
                  >
                    {t('common:pagination.previous')}
                  </Button>
                  <span className="text-xs text-[#525252] tabular-nums">
                    {reportPagination.page} / {reportPagination.totalPages}
                  </span>
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={reportPagination.page >= reportPagination.totalPages}
                    onClick={() => loadReports(reportPagination.page + 1)}
                  >
                    {t('common:pagination.next')}
                  </Button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {activeTab === 'ratings' && (
        <div className="space-y-5">
          <div className="rounded-xl border border-teal-200 bg-teal-50/70 p-3.5 flex items-start gap-2.5 text-xs text-teal-900">
            <Info className="w-4 h-4 text-[#0F766E] shrink-0 mt-0.5" aria-hidden="true" />
            <span>{t('admin:safety.ngoToDonorConfidentialNote')}</span>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <StatCard label={t('admin:safety.ratingStats.total')} value={ratingStats.totalAll} />
            <StatCard
              label={t('admin:safety.ratingStats.donorToOrg')}
              value={ratingStats.donorToOrgCount}
            />
            <StatCard
              label={t('admin:safety.ratingStats.ngoToDonor')}
              value={ratingStats.ngoToDonorCount}
            />
            <StatCard label={t('admin:safety.ratingStats.hidden')} value={ratingStats.hiddenCount} />
          </div>

          <Card className="p-4 flex flex-wrap gap-3 items-end">
            <div className="min-w-[160px] flex-1">
              <label htmlFor="rating-filter-visibility" className="block text-[11px] font-medium text-[#525252] mb-1">
                {t('admin:safety.filters.visibility')}
              </label>
              <select
                id="rating-filter-visibility"
                aria-label={t('admin:safety.filters.visibility')}
                value={ratingVisibilityFilter}
                onChange={(e) => setRatingVisibilityFilter(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-lg border border-neutral-900/15 bg-white text-[#171717]"
              >
                <option value="all">{t('admin:safety.filters.all')}</option>
                <option value="visible">{t('admin:safety.visibility.visible')}</option>
                <option value="hidden">{t('admin:safety.visibility.hidden')}</option>
              </select>
            </div>

            <div className="min-w-[180px] flex-1">
              <label htmlFor="rating-filter-direction" className="block text-[11px] font-medium text-[#525252] mb-1">
                {t('admin:safety.filters.direction')}
              </label>
              <select
                id="rating-filter-direction"
                aria-label={t('admin:safety.filters.direction')}
                value={ratingDirectionFilter}
                onChange={(e) => setRatingDirectionFilter(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-lg border border-neutral-900/15 bg-white text-[#171717]"
              >
                <option value="">{t('admin:safety.filters.all')}</option>
                <option value="donor_to_org">{t('admin:safety.directions.donor_to_org')}</option>
                <option value="ngo_to_donor">{t('admin:safety.directions.ngo_to_donor')}</option>
              </select>
            </div>
          </Card>

          {ratingsLoading ? (
            <Card className="p-10 flex justify-center">
              <Spinner size="md" />
            </Card>
          ) : ratings.length === 0 ? (
            <Card className="p-8 text-center text-sm text-[#525252]">
              {t('admin:safety.emptyRatings')}
            </Card>
          ) : (
            <div className="space-y-3">
              {ratings.map((item) => (
                <Card key={item._id} className="p-4">
                  <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                    <div className="space-y-2 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-50 border border-amber-200 text-xs font-semibold text-amber-900">
                          <Star className="w-3.5 h-3.5 fill-amber-500 text-amber-500" aria-hidden="true" />
                          <span>{item.stars}/5</span>
                        </span>
                        <Badge color={item.direction === 'ngo_to_donor' ? 'info' : 'neutral'}>
                          {t(`admin:safety.directions.${item.direction}`)}
                        </Badge>
                        {item.transferCode && (
                          <span className="font-mono text-xs text-[#525252]">
                            {item.transferCode}
                          </span>
                        )}
                        {item.isHidden && (
                          <Badge color="danger">{t('admin:safety.visibility.hidden')}</Badge>
                        )}
                      </div>

                      <div className="text-xs text-[#404040]">
                        <span className="font-medium">{item.rater?.name || '—'}</span>
                        {' → '}
                        <span className="font-medium">
                          {item.targetOrganization?.name || item.targetUser?.name || '—'}
                        </span>
                        <span className="text-[#525252] ml-2">
                          {formatDateTimeIST(item.createdAt)}
                        </span>
                      </div>

                      {item.tags?.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {item.tags.map((tag) => (
                            <span
                              key={tag}
                              className="px-2 py-0.5 rounded text-[11px] bg-[#F4F4F5] text-[#404040]"
                            >
                              {t(`common:ratings.tags.${tag}`, { defaultValue: tag })}
                            </span>
                          ))}
                        </div>
                      )}

                      {item.comment && (
                        <p className="text-sm text-[#171717] bg-[#FAFAFA] rounded-lg px-3 py-2 border border-neutral-900/10 whitespace-pre-wrap break-words">
                          {item.comment}
                        </p>
                      )}

                      {item.isHidden && item.hiddenReason && (
                        <p className="text-xs text-rose-700">
                          {t('admin:safety.hiddenReasonLabel', { reason: item.hiddenReason })}
                        </p>
                      )}
                    </div>

                    <div className="shrink-0 flex flex-wrap items-center gap-2">
                      <ReportProblemButton
                        targetType="rating"
                        targetId={item._id}
                        defaultCategory="misleading_information"
                        size="sm"
                        variant="outline"
                      />
                      <Button
                        size="sm"
                        variant={item.isHidden ? 'secondary' : 'danger'}
                        disabled={!isOnline}
                        onClick={() => {
                          setModeratingRating(item);
                          setModerateReason('');
                        }}
                      >
                        {item.isHidden ? (
                          <Eye size={14} aria-hidden="true" />
                        ) : (
                          <EyeOff size={14} aria-hidden="true" />
                        )}
                        <span>
                          {item.isHidden
                            ? t('admin:safety.unhideAction')
                            : t('admin:safety.hideAction')}
                        </span>
                      </Button>
                    </div>
                  </div>
                </Card>
              ))}

              {ratingPagination.totalPages > 1 && (
                <div className="flex items-center justify-between pt-2">
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={ratingPagination.page <= 1}
                    onClick={() => loadRatings(ratingPagination.page - 1)}
                  >
                    {t('common:pagination.previous')}
                  </Button>
                  <span className="text-xs text-[#525252] tabular-nums">
                    {ratingPagination.page} / {ratingPagination.totalPages}
                  </span>
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={ratingPagination.page >= ratingPagination.totalPages}
                    onClick={() => loadRatings(ratingPagination.page + 1)}
                  >
                    {t('common:pagination.next')}
                  </Button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      <Drawer
        isOpen={Boolean(selectedReportId)}
        onClose={() => setSelectedReportId(null)}
        title={reportDetail?.reportCode || t('admin:safety.detailDrawerTitle')}
        subtitle={
          reportDetail
            ? t(`common:safetyReport.categories.${reportDetail.category}`)
            : undefined
        }
      >
        {detailLoading || !reportDetail ? (
          <div className="py-10 flex justify-center">
            <Spinner size="md" />
          </div>
        ) : (
          <div className="space-y-5">
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
              {t('admin:safety.passiveReviewNote')}
            </div>

            <div className="space-y-2 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <Badge color={statusBadgeColor(reportDetail.status)} dot>
                  {t(`admin:safety.statuses.${reportDetail.status}`)}
                </Badge>
                <span className="text-[#525252]">
                  {formatDateTimeIST(reportDetail.createdAt)}
                </span>
              </div>
              <p className="text-sm font-medium text-[#171717]">
                {reportDetail.targetSummary}
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div className="rounded-lg bg-[#FAFAFA] p-3 border border-neutral-900/10">
                  <p className="text-[11px] uppercase tracking-wider text-[#525252]">
                    {t('admin:safety.reporterHeading')}
                  </p>
                  <p className="text-xs font-medium text-[#171717] mt-1">
                    {reportDetail.reporterId?.name || '—'} ({reportDetail.reporterId?.role || '—'})
                  </p>
                </div>
                <div className="rounded-lg bg-[#FAFAFA] p-3 border border-neutral-900/10">
                  <p className="text-[11px] uppercase tracking-wider text-[#525252]">
                    {t('admin:safety.targetAccountHeading')}
                  </p>
                  <p className="text-xs font-medium text-[#171717] mt-1">
                    {reportDetail.targetOrganizationId?.name ||
                      reportDetail.targetOwnerUserId?.name ||
                      '—'}
                  </p>
                </div>
              </div>
            </div>

            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[#525252] mb-1.5">
                {t('admin:safety.descriptionHeading')}
              </h3>
              <p className="text-sm text-[#171717] bg-[#FAFAFA] rounded-lg p-3 border border-neutral-900/10 whitespace-pre-wrap break-words">
                {reportDetail.description}
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              {actionLinks?.usersUrl && (
                <Link
                  to={actionLinks.usersUrl}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-neutral-900/15 bg-white text-[#171717] hover:bg-[#F4F4F5]"
                >
                  <span>{t('admin:safety.links.users')}</span>
                  <ExternalLink size={12} aria-hidden="true" />
                </Link>
              )}
              {actionLinks?.organizationsUrl && (
                <Link
                  to={actionLinks.organizationsUrl}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-neutral-900/15 bg-white text-[#171717] hover:bg-[#F4F4F5]"
                >
                  <span>{t('admin:safety.links.organizations')}</span>
                  <ExternalLink size={12} aria-hidden="true" />
                </Link>
              )}
              {actionLinks?.matchingUrl && (
                <Link
                  to={actionLinks.matchingUrl}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-neutral-900/15 bg-white text-[#171717] hover:bg-[#F4F4F5]"
                >
                  <span>{t('admin:safety.links.matching')}</span>
                  <ExternalLink size={12} aria-hidden="true" />
                </Link>
              )}
              {actionLinks?.donationsUrl && (
                <Link
                  to={actionLinks.donationsUrl}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-neutral-900/15 bg-white text-[#171717] hover:bg-[#F4F4F5]"
                >
                  <span>{t('admin:safety.links.donations')}</span>
                  <ExternalLink size={12} aria-hidden="true" />
                </Link>
              )}
            </div>

            <form onSubmit={handleSaveReport} className="space-y-3 pt-2 border-t border-neutral-900/10">
              <div>
                <label htmlFor="safety-drawer-status" className="block text-xs font-medium text-[#171717] mb-1">
                  {t('admin:safety.updateStatusLabel')}
                </label>
                <select
                  id="safety-drawer-status"
                  aria-label={t('admin:safety.updateStatusLabel')}
                  value={nextStatus}
                  onChange={(e) => setNextStatus(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-neutral-900/15 bg-white text-[#171717]"
                >
                  {REPORT_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {t(`admin:safety.statuses.${s}`)}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="safety-drawer-note" className="block text-xs font-medium text-[#171717] mb-1">
                  {t('admin:safety.internalNoteLabel')}
                </label>
                <textarea
                  id="safety-drawer-note"
                  rows={3}
                  maxLength={1000}
                  value={internalNote}
                  onChange={(e) => setInternalNote(e.target.value)}
                  placeholder={t('admin:safety.internalNotePlaceholder')}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-neutral-900/15 bg-white text-[#171717]"
                />
              </div>

              <Button
                type="submit"
                size="sm"
                loading={savingReport}
                disabled={!isOnline}
              >
                {t('admin:safety.saveUpdate')}
              </Button>
            </form>

            {reportDetail.internalNotes?.length > 0 && (
              <div className="space-y-2 pt-2 border-t border-neutral-900/10">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[#525252] flex items-center gap-1.5">
                  <MessageSquare size={12} aria-hidden="true" />
                  <span>{t('admin:safety.internalNotesHeading')}</span>
                </h3>
                <div className="space-y-2">
                  {reportDetail.internalNotes.map((n, idx) => (
                    <div
                      key={n._id || idx}
                      className="rounded-lg bg-[#FAFAFA] p-2.5 border border-neutral-900/10 text-xs"
                    >
                      <div className="flex items-center justify-between text-[#525252] mb-1">
                        <span className="font-medium text-[#171717]">
                          {n.authorId?.name || 'Admin'}
                        </span>
                        <span>{formatDateTimeIST(n.createdAt)}</span>
                      </div>
                      <p className="text-[#262626] whitespace-pre-wrap">{n.note}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {reportDetail.history?.length > 0 && (
              <div className="space-y-2 pt-2 border-t border-neutral-900/10">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[#525252] flex items-center gap-1.5">
                  <Clock size={12} aria-hidden="true" />
                  <span>{t('admin:safety.historyHeading')}</span>
                </h3>
                <div className="space-y-1.5">
                  {reportDetail.history.map((h, idx) => (
                    <div
                      key={idx}
                      className="flex items-center justify-between text-xs text-[#404040]"
                    >
                      <span>
                        <strong className="font-medium">
                          {t(`admin:safety.statuses.${h.status}`)}
                        </strong>
                        {h.note ? ` — ${h.note}` : ''}
                      </span>
                      <span className="text-[#525252] shrink-0">
                        {formatDateTimeIST(h.at)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </Drawer>

      <Modal
        isOpen={Boolean(moderatingRating)}
        onClose={() => setModeratingRating(null)}
        title={
          moderatingRating?.isHidden
            ? t('admin:safety.unhideModalTitle')
            : t('admin:safety.hideModalTitle')
        }
        maxWidth="max-w-md"
      >
        <form onSubmit={handleConfirmModeration} className="space-y-4">
          {!moderatingRating?.isHidden && (
            <div>
              <label htmlFor="rating-moderate-reason" className="block text-xs font-medium text-[#171717] mb-1">
                {t('admin:safety.reasonLabel')}
              </label>
              <textarea
                id="rating-moderate-reason"
                rows={3}
                required
                minLength={5}
                maxLength={300}
                value={moderateReason}
                onChange={(e) => setModerateReason(e.target.value)}
                placeholder={t('admin:safety.reasonPlaceholder')}
                className="w-full px-3 py-2 text-sm rounded-lg border border-neutral-900/15 bg-white text-[#171717]"
              />
            </div>
          )}
          {moderatingRating?.isHidden && (
            <p className="text-sm text-[#404040]">{t('admin:safety.unhideConfirmText')}</p>
          )}
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => setModeratingRating(null)}
            >
              {t('common:actions.cancel')}
            </Button>
            <Button
              type="submit"
              size="sm"
              variant={moderatingRating?.isHidden ? 'primary' : 'danger'}
              loading={savingModeration}
            >
              {moderatingRating?.isHidden
                ? t('admin:safety.unhideAction')
                : t('admin:safety.hideAction')}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

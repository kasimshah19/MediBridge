import React, { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import {
  ClipboardCheck,
  Search,
  Clock,
  Unlock,
  CheckCircle2,
  Eye,
  RefreshCw,
  AlertTriangle,
  Flame,
} from 'lucide-react';
import {
  getAdminVerificationSummary,
  getAdminVerificationLog,
  forceReleaseDonation,
  getAdminVerificationAppeals,
  updateAdminAppealEligibility,
} from '../../api/admin.api';
import Card from '../../components/ui/Card';
import StatCard from '../../components/ui/StatCard';
import Button from '../../components/ui/Button';
import Drawer from '../../components/ui/Drawer';
import ConfirmDialog from '../../components/ui/ConfirmDialog';
import Modal from '../../components/ui/Modal';
import Skeleton from '../../components/ui/Skeleton';
import EmptyState from '../../components/ui/EmptyState';
import DecisionChip from '../../components/verification/DecisionChip';
import SlaBadge from '../../components/verification/SlaBadge';
import usePageMeta from '../../hooks/usePageMeta';
import { getApiErrorMessage } from '../../utils/apiError';
import { getIntlLocale } from '../../i18n';

export default function AdminVerification() {
  const { t, i18n } = useTranslation(['admin', 'common']);
  usePageMeta({ title: t('admin:verification.pageTitle'), noIndex: true });
  const intlLocale = getIntlLocale(i18n.language);
  const [summary, setSummary] = useState(null);
  const [log, setLog] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 15, total: 0, totalPages: 1 });
  const [loading, setLoading] = useState(true);

  // Filters
  const [decisionFilter, setDecisionFilter] = useState('');
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [page, setPage] = useState(1);

  // Drawer & Force Release Modal
  const [selectedRecord, setSelectedRecord] = useState(null);
  const [forceReleaseTarget, setForceReleaseTarget] = useState(null);
  const [actionLoading, setActionLoading] = useState(false);
  const [toastMessage, setToastMessage] = useState(null);
  const [appeals, setAppeals] = useState([]);
  const [appealTarget, setAppealTarget] = useState(null);
  const [appealNote, setAppealNote] = useState('');

  // Debounce search
  useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedSearch(search);
      setPage(1);
    }, 300);
    return () => clearTimeout(handler);
  }, [search]);

  const loadData = async (silent = false) => {
    if (!silent) setLoading(true);

    try {
      const [sumRes, logRes, appealsRes] = await Promise.all([
        getAdminVerificationSummary(),
        getAdminVerificationLog({
          decision: decisionFilter || undefined,
          search: debouncedSearch || undefined,
          from: fromDate || undefined,
          to: toDate || undefined,
          page,
          limit: 15,
        }),
        getAdminVerificationAppeals({ limit: 20 }),
      ]);

      setSummary(sumRes.data);
      setLog(logRes.data?.log || []);
      setPagination(logRes.data?.pagination || { page: 1, limit: 15, total: 0, totalPages: 1 });
      setAppeals(appealsRes.data?.appeals || []);
    } catch (err) {
      console.error('Failed to load admin verification oversight:', err);
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [decisionFilter, debouncedSearch, fromDate, toDate, page]);

  // Handle force release
  const handleForceRelease = async () => {
    if (!forceReleaseTarget) return;
    setActionLoading(true);

    try {
      await forceReleaseDonation(forceReleaseTarget.donationId);
      setToastMessage(t('admin:verification.forceReleaseToast', { code: forceReleaseTarget.donationCode }));
      setForceReleaseTarget(null);
      await loadData(true);
    } catch (err) {
      console.error('Force release error:', err);
      toast.error(getApiErrorMessage(err, t('admin:verification.forceReleaseError')));
    } finally {
      setActionLoading(false);
    }
  };

  const handleAppealDecision = async () => {
    if (!appealTarget) return;
    if (appealNote.trim().length < 5) {
      toast.error(t('admin:verification.appeals.noteMinError'));
      return;
    }
    setActionLoading(true);
    try {
      await updateAdminAppealEligibility(appealTarget.appeal._id, {
        outcome: appealTarget.outcome,
        note: appealNote.trim(),
      });
      setToastMessage(
        t('admin:verification.appeals.updatedToast', {
          code: appealTarget.appeal.donation?.donationCode || '',
          outcome: appealTarget.outcome,
        })
      );
      setAppealTarget(null);
      setAppealNote('');
      await loadData(true);
    } catch (err) {
      toast.error(getApiErrorMessage(err, t('admin:verification.appeals.updateError')));
    } finally {
      setActionLoading(false);
    }
  };

  const activeClaims = summary?.activeClaims || [];
  const overdueAndDueSoon = summary?.overdueAndDueSoon || [];

  return (
    <div className="space-y-6">
      {/* Toast Alert */}
      {toastMessage && (
        <div className="p-3.5 rounded-xl bg-teal-50 border border-teal-200 text-teal-900 text-xs sm:text-sm flex items-center justify-between shadow-xs">
          <div className="flex items-center gap-2">
            <CheckCircle2 size={16} className="text-primary-700" />
            <span>{toastMessage}</span>
          </div>
          <button
            onClick={() => setToastMessage(null)}
            className="text-xs font-semibold text-teal-700 hover:text-teal-900"
          >
            {t('admin:verification.dismiss')}
          </button>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-heading font-medium text-slate-900 tracking-tight">
            {t('admin:verification.title')}
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-1">
            {t('admin:verification.subtitle')}
          </p>
        </div>

        <Button
          size="sm"
          variant="outline"
          onClick={() => loadData()}
          className="text-xs self-start sm:self-center"
        >
          <RefreshCw size={13} className="mr-1.5" />
          {t('admin:verification.refreshAuditData')}
        </Button>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <StatCard
          title={t('admin:verification.kpis.queueTitle')}
          value={summary?.pendingInQueue ?? 0}
          description={t('admin:verification.kpis.queueDesc')}
          color="info"
        />
        <StatCard
          title={t('admin:verification.kpis.waitingTitle')}
          value={summary?.oldestWaitingHours !== undefined ? t('admin:verification.kpis.waitingValue', { hours: summary.oldestWaitingHours }) : '—'}
          description={t('admin:verification.kpis.waitingDesc')}
          color="warning"
        />
        <StatCard
          title={t('admin:verification.kpis.todayTitle')}
          value={summary?.decisionsToday ?? 0}
          description={t('admin:verification.kpis.todayDesc')}
          color="success"
        />
        <StatCard
          title={t('admin:verification.kpis.approvalRateTitle')}
          value={summary?.approvalRate30Days !== undefined ? `${summary.approvalRate30Days}%` : '—'}
          description={t('admin:verification.kpis.approvalRateDesc')}
          color="primary"
        />
      </div>

      {/* SLA Governance Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard
          title={t('admin:verification.kpis.overdueTitle')}
          value={summary?.slaCounts?.overdue ?? 0}
          description={t('admin:verification.kpis.overdueDesc')}
          color="danger"
        />
        <StatCard
          title={t('admin:verification.kpis.dueSoonTitle')}
          value={summary?.slaCounts?.dueSoon ?? 0}
          description={t('admin:verification.kpis.dueSoonDesc')}
          color="warning"
        />
        <StatCard
          title={t('admin:verification.kpis.slaComplianceTitle')}
          value={
            typeof summary?.slaComplianceLast30Days === 'number'
              ? `${summary.slaComplianceLast30Days}%`
              : '—'
          }
          description={
            typeof summary?.slaComplianceLast30Days === 'number'
              ? t('admin:verification.kpis.slaComplianceDesc', {
                  count: summary?.slaComplianceSampleSize ?? 0,
                })
              : t('admin:verification.kpis.slaComplianceInsufficient', {
                  min: summary?.slaComplianceMinSample ?? 5,
                })
          }
          color="info"
        />
      </div>

      {/* Overdue and Due-Soon SLA Visibility */}
      <Card className="p-5 bg-white border border-slate-200 shadow-soft space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100">
          <div className="flex items-center gap-2">
            <AlertTriangle size={16} className="text-rose-600" />
            <h3 className="text-sm font-semibold text-slate-900">
              {t('admin:verification.slaTable.title', { count: overdueAndDueSoon.length })}
            </h3>
          </div>
          <span className="text-xs text-text-muted">
            {t('admin:verification.slaTable.subtitle', {
              overdue: summary?.slaCounts?.overdue ?? 0,
              dueSoon: summary?.slaCounts?.dueSoon ?? 0,
            })}
          </span>
        </div>

        {overdueAndDueSoon.length === 0 ? (
          <p className="text-xs text-text-muted italic py-2">
            {t('admin:verification.slaTable.empty')}
          </p>
        ) : (
          <div className="divide-y divide-slate-100">
            {overdueAndDueSoon.map((item) => (
              <div
                key={item.donationId}
                className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono font-semibold text-slate-900 text-sm">
                      {item.donationCode}
                    </span>
                    <SlaBadge sla={item.sla} />
                    {item.isExpiringUrgent && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-rose-50 text-rose-800 border border-rose-200">
                        <Flame size={11} aria-hidden="true" />
                        {item.sla?.state === 'overdue'
                          ? t('admin:verification.slaTable.expiringAndOverdue', { days: item.minDaysLeft })
                          : t('admin:verification.slaTable.expiringSoon', { days: item.minDaysLeft })}
                      </span>
                    )}
                  </div>
                  <p className="text-slate-600">
                    {t('admin:verification.slaTable.waitingInfo', {
                      hours: item.sla?.activeWaitingHours ?? 0,
                    })}
                    {' · '}
                    {item.activeClaim
                      ? t('admin:verification.slaTable.claimedBy', {
                          name: item.activeClaim.claimedByName,
                          minutes: item.activeClaim.minutesLeft,
                        })
                      : t('admin:verification.slaTable.unclaimed')}
                  </p>
                </div>

                {item.activeClaim ? (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      setForceReleaseTarget({
                        donationId: item.donationId,
                        donationCode: item.donationCode,
                      })
                    }
                    className="text-xs text-rose-600 hover:text-rose-700 hover:bg-rose-50 border-rose-200 self-end sm:self-center shrink-0"
                  >
                    <Unlock size={13} className="mr-1.5" />
                    {t('admin:verification.slaTable.reassign')}
                  </Button>
                ) : null}
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* Active Claims in Progress */}
      <Card className="p-5 bg-white border border-slate-200 shadow-soft space-y-3">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <div className="flex items-center gap-2">
            <Clock size={16} className="text-primary-700" />
            <h3 className="text-sm font-semibold text-slate-900">
              {t('admin:verification.activeClaims.title', { count: activeClaims.length })}
            </h3>
          </div>
          <span className="text-xs text-text-muted">{t('admin:verification.activeClaims.lockTtl')}</span>
        </div>

        {activeClaims.length === 0 ? (
          <p className="text-xs text-text-muted italic py-2">
            {t('admin:verification.activeClaims.empty')}
          </p>
        ) : (
          <div className="divide-y divide-slate-100">
            {activeClaims.map((claim) => (
              <div
                key={claim.donationId}
                className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-semibold text-slate-900 text-sm">
                      {claim.donationCode}
                    </span>
                    <span className="font-semibold text-teal-800 bg-teal-50 px-2 py-0.5 rounded border border-teal-200">
                      {t('admin:verification.activeClaims.minLeft', { minutes: claim.minutesLeft })}
                    </span>
                  </div>
                  <p className="text-slate-600 mt-1">
                    {t('admin:verification.activeClaims.claimedBy')} <strong>{claim.pharmacist?.name}</strong>{' '}
                    {claim.pharmacist?.pharmacyName ? `(${claim.pharmacist.pharmacyName})` : ''} •{' '}
                    <span className="text-text-muted">{claim.pharmacist?.email}</span>
                  </p>
                </div>

                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setForceReleaseTarget(claim)}
                  className="text-xs text-rose-600 hover:text-rose-700 hover:bg-rose-50 border-rose-200 self-end sm:self-center"
                >
                  <Unlock size={13} className="mr-1.5" />
                  {t('admin:verification.activeClaims.forceRelease')}
                </Button>
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* Donor Verification Appeals (Eligibility Check Only) */}
      <Card className="p-5 bg-white border border-slate-200 shadow-soft space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100">
          <div className="flex items-center gap-2">
            <ClipboardCheck size={16} className="text-primary-700" />
            <h3 className="text-sm font-semibold text-slate-900">
              {t('admin:verification.appeals.title', { count: appeals.length })}
            </h3>
          </div>
          <span className="text-xs text-text-muted">{t('admin:verification.appeals.subtitle')}</span>
        </div>

        {appeals.length === 0 ? (
          <p className="text-xs text-text-muted italic py-2">
            {t('admin:verification.appeals.empty')}
          </p>
        ) : (
          <div className="divide-y divide-slate-100">
            {appeals.map((appeal) => {
              const isOpen = ['requested', 'under_review'].includes(appeal.status);
              return (
                <div
                  key={appeal._id}
                  className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                >
                  <div className="space-y-1 flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono font-semibold text-slate-900">
                        {appeal.donation?.donationCode || '—'}
                      </span>
                      <span className="font-medium text-slate-800">{appeal.item?.name}</span>
                      <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-700">
                        {appeal.status.replace(/_/g, ' ')}
                      </span>
                      {appeal.rejectionCodeSnapshot && (
                        <span className="text-[11px] text-rose-700 bg-rose-50 px-2 py-0.5 rounded border border-rose-200">
                          {appeal.rejectionCodeSnapshot}
                        </span>
                      )}
                    </div>
                    <p className="text-slate-600">{appeal.reason}</p>
                    {appeal.adminNote && (
                      <p className="text-slate-500 italic">
                        {t('admin:verification.appeals.notePrefix')} {appeal.adminNote}
                      </p>
                    )}
                  </div>

                  {isOpen && (
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {appeal.status === 'requested' && (
                        <Button
                          size="xs"
                          variant="outline"
                          onClick={() => {
                            setAppealTarget({ appeal, outcome: 'under_review' });
                            setAppealNote('');
                          }}
                          className="border-amber-300 text-amber-800 hover:bg-amber-50 text-xs"
                        >
                          {t('admin:verification.appeals.markUnderReviewBtn')}
                        </Button>
                      )}
                      <Button
                        size="xs"
                        variant="outline"
                        onClick={() => {
                          setAppealTarget({ appeal, outcome: 'reapproval_eligible' });
                          setAppealNote('');
                        }}
                        className="border-teal-300 text-teal-800 hover:bg-teal-50 text-xs"
                      >
                        {t('admin:verification.appeals.markEligibleBtn')}
                      </Button>
                      <Button
                        size="xs"
                        variant="outline"
                        onClick={() => {
                          setAppealTarget({ appeal, outcome: 'closed_ineligible' });
                          setAppealNote('');
                        }}
                        className="border-rose-200 text-rose-700 hover:bg-rose-50 text-xs"
                      >
                        {t('admin:verification.appeals.closeIneligibleBtn')}
                      </Button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </Card>

      {/* Verification Log Filter Bar */}
      <Card className="p-4 bg-white border border-slate-200 shadow-xs">
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center">
          <div className="sm:col-span-5 relative">
            <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-text-muted" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('admin:verification.filters.searchPlaceholder')}
              className="w-full pl-9 pr-3.5 py-2 text-xs sm:text-sm rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-500/20 focus:border-teal-500"
            />
          </div>

          <div className="sm:col-span-3">
            <select
              aria-label={t('admin:verification.filters.decisionAria')}
              value={decisionFilter}
              onChange={(e) => {
                setDecisionFilter(e.target.value);
                setPage(1);
              }}
              className="w-full px-3 py-2 text-xs sm:text-sm rounded-xl border border-slate-200 bg-slate-50/50 text-slate-700 focus:bg-white focus:outline-none"
            >
              <option value="">{t('admin:verification.filters.allDecisions')}</option>
              <option value="approved">{t('admin:verification.filters.approved')}</option>
              <option value="rejected">{t('admin:verification.filters.rejected')}</option>
              <option value="more_info_requested">{t('admin:verification.filters.clarifications')}</option>
            </select>
          </div>

          <div className="sm:col-span-4 flex items-center gap-2">
            <input
              aria-label={t('admin:verification.filters.fromDateAria')}
              type="date"
              value={fromDate}
              onChange={(e) => {
                setFromDate(e.target.value);
                setPage(1);
              }}
              className="w-full px-2 py-1.5 text-xs rounded-xl border border-slate-200 bg-slate-50/50 text-slate-600 focus:bg-white"
            />
            <span className="text-text-muted text-xs">{t('admin:verification.filters.toSeparator')}</span>
            <input
              aria-label={t('admin:verification.filters.toDateAria')}
              type="date"
              value={toDate}
              onChange={(e) => {
                setToDate(e.target.value);
                setPage(1);
              }}
              className="w-full px-2 py-1.5 text-xs rounded-xl border border-slate-200 bg-slate-50/50 text-slate-600 focus:bg-white"
            />
          </div>
        </div>
      </Card>

      {/* Verification Log Table */}
      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3, 4, 5].map((n) => (
            <Skeleton key={n} className="h-16 rounded-2xl w-full" />
          ))}
        </div>
      ) : log.length === 0 ? (
        <Card className="p-8 bg-white border border-slate-200 shadow-soft">
          <EmptyState
            icon={ClipboardCheck}
            title={t('admin:verification.emptyTitle')}
            description={t('admin:verification.emptyDescription')}
          />
        </Card>
      ) : (
        <Card className="bg-white border border-slate-200 shadow-soft overflow-hidden">
          <div className="overflow-x-auto" tabIndex={0} role="region" aria-label={t('admin:verification.table.regionAria')}>
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-500  text-xs font-semibold">
                  <th className="py-3 px-4">{t('admin:verification.table.medicineItem')}</th>
                  <th className="py-3 px-4">{t('admin:verification.table.donation')}</th>
                  <th className="py-3 px-4">{t('admin:verification.table.pharmacistReviewer')}</th>
                  <th className="py-3 px-4">{t('admin:verification.table.decision')}</th>
                  <th className="py-3 px-4">{t('admin:verification.table.findingNote')}</th>
                  <th className="py-3 px-4 text-right">{t('admin:verification.table.actions')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {log.map((rec) => (
                  <tr key={rec._id} className="hover:bg-slate-50/60 transition-colors">
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-900">{rec.medicineName}</div>
                      <span className="font-mono text-xs text-text-muted">
                        {t('admin:verification.table.batchPrefix', { batch: rec.batchNumber })}
                      </span>
                    </td>

                    <td className="py-3 px-4 font-mono font-medium text-slate-700">
                      {rec.donationCode}
                    </td>

                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-800">{rec.pharmacist?.name}</div>
                      <span className="text-xs text-text-muted block truncate">
                        {rec.pharmacist?.pharmacyName || rec.pharmacist?.email}
                      </span>
                    </td>

                    <td className="py-3 px-4">
                      <DecisionChip decision={rec.decision} size="sm" />
                    </td>

                    <td className="py-3 px-4 max-w-xs">
                      {rec.reason ? (
                        <p className="text-slate-700 truncate" title={rec.reason}>
                          {rec.reasonLabel ? <strong>{rec.reasonLabel}: </strong> : null}
                          {rec.reason}
                        </p>
                      ) : (
                        <span className="text-text-muted">—</span>
                      )}
                    </td>

                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <button
                        onClick={() => setSelectedRecord(rec)}
                        className="px-2.5 py-1 text-xs font-semibold rounded-lg text-teal-700 hover:bg-teal-50 transition-colors inline-flex items-center gap-1"
                      >
                        <Eye size={13} />
                        <span>{t('admin:verification.table.inspect')}</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          {pagination.totalPages > 1 && (
            <div className="flex items-center justify-between p-4 border-t border-slate-200 text-xs text-slate-500">
              <span>
                {t('admin:verification.pagination.summary', {
                  page,
                  totalPages: pagination.totalPages,
                  total: pagination.total,
                })}
              </span>
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="text-xs"
                >
                  {t('admin:verification.pagination.previous')}
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={page >= pagination.totalPages}
                  onClick={() => setPage((p) => p + 1)}
                  className="text-xs"
                >
                  {t('admin:verification.pagination.next')}
                </Button>
              </div>
            </div>
          )}
        </Card>
      )}

      {/* Record Inspection Drawer */}
      <Drawer
        isOpen={Boolean(selectedRecord)}
        onClose={() => setSelectedRecord(null)}
        title={t('admin:verification.drawer.title', {
          name: selectedRecord?.medicineName || t('admin:verification.drawer.medicineFallback'),
        })}
      >
        {selectedRecord && (
          <div className="space-y-5 text-xs text-slate-700">
            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-900 text-sm">
                  {selectedRecord.medicineName}
                </span>
                <DecisionChip decision={selectedRecord.decision} size="sm" />
              </div>
              <p className="font-mono text-slate-500">
                {t('admin:verification.drawer.metaLine', {
                  batch: selectedRecord.batchNumber,
                  code: selectedRecord.donationCode,
                  round: selectedRecord.round,
                })}
              </p>
              <p className="text-text-muted text-xs">
                {t('admin:verification.drawer.verifiedOn', {
                  date: new Date(selectedRecord.verifiedAt).toLocaleString(intlLocale, { timeZone: 'Asia/Kolkata' }),
                })}
              </p>
            </div>

            {/* Pharmacist Profile */}
            <div className="p-3.5 rounded-xl border border-slate-200 space-y-1">
              <span className="font-semibold text-slate-900 block text-xs">{t('admin:verification.drawer.reviewingPharmacist')}</span>
              <p className="font-medium text-slate-800">{selectedRecord.pharmacist?.name}</p>
              <p className="text-slate-500">{selectedRecord.pharmacist?.email}</p>
              <p className="text-slate-500">
                {t('admin:verification.drawer.licenseLine', {
                  pharmacy: selectedRecord.pharmacist?.pharmacyName || '',
                  license: selectedRecord.pharmacist?.licenseNumber || t('admin:verification.drawer.activeFallback'),
                })}
              </p>
            </div>

            {/* 6-Point Checklist Snapshot */}
            <div className="space-y-2">
              <span className="font-semibold text-slate-900 block">{t('admin:verification.drawer.checklistHeading')}</span>
              <div className="space-y-1.5 p-3 rounded-xl bg-slate-50 border border-slate-200">
                {selectedRecord.checklist ? (
                  Object.entries(selectedRecord.checklist).map(([k, v]) => (
                    <div key={k} className="flex items-center justify-between py-1 border-b border-slate-100 last:border-0">
                      <span className="capitalize">{k.replace(/([A-Z])/g, ' $1')}</span>
                      <span className={v ? 'text-emerald-700 font-semibold' : 'text-text-muted font-medium'}>
                        {v ? t('admin:verification.drawer.passed') : t('admin:verification.drawer.notVerified')}
                      </span>
                    </div>
                  ))
                ) : (
                  <p className="text-text-muted italic">{t('admin:verification.drawer.noChecklist')}</p>
                )}
              </div>
            </div>

            {/* Clinical Reason or Question */}
            {selectedRecord.reason && (
              <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-950 space-y-1">
                <span className="font-semibold text-rose-900 block">{t('admin:verification.drawer.rejectionNoteHeading')}</span>
                {selectedRecord.reasonLabel && (
                  <p className="font-semibold text-rose-800">{selectedRecord.reasonLabel}</p>
                )}
                <p className="leading-relaxed">{selectedRecord.reason}</p>
              </div>
            )}
          </div>
        )}
      </Drawer>

      {/* Force Release Confirmation Modal */}
      <ConfirmDialog
        isOpen={Boolean(forceReleaseTarget)}
        onClose={() => setForceReleaseTarget(null)}
        onConfirm={handleForceRelease}
        isLoading={actionLoading}
        variant="warning"
        title={t('admin:verification.forceReleaseModal.title')}
        description={t('admin:verification.forceReleaseModal.description', { code: forceReleaseTarget?.donationCode })}
        confirmText={t('admin:verification.forceReleaseModal.confirmText')}
      />

      {/* Appeal Eligibility Decision Dialog (Never approves medicines directly) */}
      <Modal
        isOpen={Boolean(appealTarget)}
        onClose={() => {
          setAppealTarget(null);
          setAppealNote('');
        }}
        title={t('admin:verification.appeals.modalTitle')}
        maxWidth="max-w-md"
      >
        <div className="space-y-4">
          <p className="text-sm text-[#525252] leading-relaxed">
            {t('admin:verification.appeals.modalDesc', {
              outcome: appealTarget?.outcome?.replace(/_/g, ' '),
              code: appealTarget?.appeal?.donation?.donationCode || '',
            })}
          </p>
          <textarea
            rows={3}
            value={appealNote}
            onChange={(e) => setAppealNote(e.target.value)}
            placeholder={t('admin:verification.appeals.notePlaceholder')}
            className="w-full p-2.5 text-xs rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none"
          />
          <div className="flex items-center justify-end gap-2 pt-3 border-t border-neutral-900/8">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                setAppealTarget(null);
                setAppealNote('');
              }}
              disabled={actionLoading}
            >
              {t('common:actions.cancel', { defaultValue: 'Cancel' })}
            </Button>
            <Button
              type="button"
              variant={appealTarget?.outcome === 'closed_ineligible' ? 'danger' : 'secondary'}
              size="sm"
              onClick={handleAppealDecision}
              isLoading={actionLoading}
            >
              {t('admin:verification.appeals.modalConfirm')}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

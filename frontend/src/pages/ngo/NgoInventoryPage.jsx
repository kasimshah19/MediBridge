import { useState, useEffect, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import {
  Package,
  Search,
  Download,
  FileText,
  History,
  MinusCircle,
  AlertTriangle,
  RotateCcw,
  ShieldCheck,
  Info,
  WifiOff,
} from 'lucide-react';
import PageHeader from '../../components/layout/PageHeader';
import Card from '../../components/ui/Card';
import StatCard from '../../components/ui/StatCard';
import Button from '../../components/ui/Button';
import Badge from '../../components/ui/Badge';
import Spinner from '../../components/ui/Spinner';
import EmptyState from '../../components/ui/EmptyState';
import RequestError from '../../components/ui/RequestError';
import Drawer from '../../components/ui/Drawer';
import Modal from '../../components/ui/Modal';
import PriorityChip from '../../components/common/PriorityChip';
import ExpiryCountdown from '../../components/common/ExpiryCountdown';
import usePageMeta from '../../hooks/usePageMeta';
import useDebounce from '../../hooks/useDebounce';
import useOnlineStatus from '../../hooks/useOnlineStatus';
import { useFeatureEnabled } from '../../hooks/usePublicConfig';
import { getApiErrorMessage } from '../../utils/apiError';
import { formatDateIST, formatDateTimeIST } from '../../utils/format';
import {
  dispenseInventoryLot,
  downloadInventoryReport,
  getInventoryLotDetail,
  getInventoryLots,
  getInventorySummary,
  reverseInventoryMovement,
  writeOffInventoryLot,
} from '../../api/inventory.api';

const TAB_KEYS = ['in_stock', 'expiring_soon', 'expired_stock', 'empty', 'all'];
const PURPOSES = ['outpatient', 'camp', 'referral', 'emergency', 'other'];
const AGE_BANDS = ['unspecified', 'child', 'adult', 'senior'];
const WRITE_OFF_REASONS = ['expired', 'damaged', 'recalled', 'returned', 'other'];

export default function NgoInventoryPage() {
  const { t } = useTranslation(['ngo', 'common']);
  usePageMeta({ title: t('ngo:inventory.pageTitle') });
  const isOnline = useOnlineStatus();
  const { enabled: inventoryEnabled, loading: featureLoading } = useFeatureEnabled('inventory');

  const [summary, setSummary] = useState(null);
  const [lots, setLots] = useState([]);
  const [tabCounts, setTabCounts] = useState({});
  const [pagination, setPagination] = useState({ total: 0, page: 1, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [activeTab, setActiveTab] = useState('in_stock');
  const [searchInput, setSearchInput] = useState('');
  const debouncedSearch = useDebounce(searchInput, 350);
  const [priority, setPriority] = useState('all');
  const [page, setPage] = useState(1);

  const [reportFrom, setReportFrom] = useState('');
  const [reportTo, setReportTo] = useState('');
  const [downloadingFormat, setDownloadingFormat] = useState(null);

  // Lot detail drawer
  const [detailOpen, setDetailOpen] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [selectedLot, setSelectedLot] = useState(null);
  const [movements, setMovements] = useState([]);

  // Dispense modal
  const [dispenseTarget, setDispenseTarget] = useState(null);
  const [dispenseQty, setDispenseQty] = useState(1);
  const [dispensePurpose, setDispensePurpose] = useState('outpatient');
  const [dispenseAgeBand, setDispenseAgeBand] = useState('unspecified');
  const [dispenseAt, setDispenseAt] = useState('');
  const [dispenseNote, setDispenseNote] = useState('');
  const [practitionerConfirmed, setPractitionerConfirmed] = useState(false);
  const [submittingDispense, setSubmittingDispense] = useState(false);

  // Write-off modal
  const [writeOffTarget, setWriteOffTarget] = useState(null);
  const [writeOffQty, setWriteOffQty] = useState(1);
  const [writeOffReason, setWriteOffReason] = useState('expired');
  const [writeOffNote, setWriteOffNote] = useState('');
  const [writeOffCreateDisposal, setWriteOffCreateDisposal] = useState(false);
  const [writeOffDisposalMethod, setWriteOffDisposalMethod] = useState('municipal_collection');
  const [submittingWriteOff, setSubmittingWriteOff] = useState(false);

  // Reversal modal
  const [reverseTarget, setReverseTarget] = useState(null);
  const [reverseNote, setReverseNote] = useState('');
  const [submittingReverse, setSubmittingReverse] = useState(false);

  const loadData = useCallback(async () => {
    if (!inventoryEnabled) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [sumRes, lotsRes] = await Promise.all([
        getInventorySummary(),
        getInventoryLots({
          status: activeTab,
          search: debouncedSearch || undefined,
          priority: priority !== 'all' ? priority : undefined,
          page,
          limit: 12,
        }),
      ]);
      setSummary(sumRes.data?.summary || null);
      setLots(lotsRes.data?.lots || []);
      setTabCounts(lotsRes.data?.tabCounts || {});
      setPagination(lotsRes.data?.pagination || { total: 0, page: 1, totalPages: 1 });
    } catch (err) {
      setError(getApiErrorMessage(err, t('ngo:inventory.toasts.loadError')));
    } finally {
      setLoading(false);
    }
  }, [inventoryEnabled, activeTab, debouncedSearch, priority, page, t]);

  useEffect(() => {
    if (!featureLoading) {
      loadData();
    }
  }, [featureLoading, loadData]);

  const openLotDetail = async (lot) => {
    setSelectedLot(lot);
    setDetailOpen(true);
    setDetailLoading(true);
    try {
      const res = await getInventoryLotDetail(lot._id);
      setSelectedLot(res.data?.lot || lot);
      setMovements(res.data?.movements || []);
    } catch (err) {
      toast.error(getApiErrorMessage(err, t('ngo:inventory.toasts.detailError')));
    } finally {
      setDetailLoading(false);
    }
  };

  const openDispenseModal = (lot) => {
    setDispenseTarget(lot);
    setDispenseQty(1);
    setDispensePurpose('outpatient');
    setDispenseAgeBand('unspecified');
    setDispenseAt('');
    setDispenseNote('');
    setPractitionerConfirmed(false);
  };

  const handleDispenseSubmit = async (e) => {
    e.preventDefault();
    if (!dispenseTarget) return;
    if (!practitionerConfirmed) {
      toast.error(t('ngo:inventory.toasts.practitionerRequired'));
      return;
    }
    const qty = Number(dispenseQty);
    if (!Number.isInteger(qty) || qty < 1 || qty > dispenseTarget.qtyRemaining) {
      toast.error(t('ngo:inventory.toasts.invalidQuantity'));
      return;
    }

    setSubmittingDispense(true);
    try {
      await dispenseInventoryLot(dispenseTarget._id, {
        quantity: qty,
        purpose: dispensePurpose,
        ageBand: dispenseAgeBand,
        practitionerConfirmed: true,
        ...(dispenseAt ? { dispensedAt: new Date(dispenseAt).toISOString() } : {}),
        note: dispenseNote.trim(),
      });
      toast.success(t('ngo:inventory.toasts.dispenseSuccess'));
      const inspectedId = selectedLot?._id === dispenseTarget._id ? dispenseTarget._id : null;
      setDispenseTarget(null);
      await loadData();
      if (inspectedId && detailOpen) {
        const res = await getInventoryLotDetail(inspectedId);
        setSelectedLot(res.data?.lot || null);
        setMovements(res.data?.movements || []);
      }
    } catch (err) {
      toast.error(getApiErrorMessage(err, t('ngo:inventory.toasts.dispenseError')));
    } finally {
      setSubmittingDispense(false);
    }
  };

  const openWriteOffModal = (lot) => {
    setWriteOffTarget(lot);
    setWriteOffQty(lot.qtyRemaining || 1);
    setWriteOffReason(lot.isExpired || lot.status === 'expired_stock' ? 'expired' : 'damaged');
    setWriteOffNote('');
    setWriteOffCreateDisposal(false);
    setWriteOffDisposalMethod('municipal_collection');
  };

  const handleWriteOffSubmit = async (e) => {
    e.preventDefault();
    if (!writeOffTarget) return;
    const qty = Number(writeOffQty);
    if (!Number.isInteger(qty) || qty < 1 || qty > writeOffTarget.qtyRemaining) {
      toast.error(t('ngo:inventory.toasts.invalidQuantity'));
      return;
    }

    setSubmittingWriteOff(true);
    try {
      await writeOffInventoryLot(writeOffTarget._id, {
        quantity: qty,
        reasonCode: writeOffReason,
        note: writeOffNote.trim(),
        ...(writeOffCreateDisposal
          ? { createDisposalRecord: true, disposalMethod: writeOffDisposalMethod }
          : {}),
      });
      toast.success(t('ngo:inventory.toasts.writeOffSuccess'));
      const inspectedId = selectedLot?._id === writeOffTarget._id ? writeOffTarget._id : null;
      setWriteOffTarget(null);
      await loadData();
      if (inspectedId && detailOpen) {
        const res = await getInventoryLotDetail(inspectedId);
        setSelectedLot(res.data?.lot || null);
        setMovements(res.data?.movements || []);
      }
    } catch (err) {
      toast.error(getApiErrorMessage(err, t('ngo:inventory.toasts.writeOffError')));
    } finally {
      setSubmittingWriteOff(false);
    }
  };

  const handleReverseSubmit = async (e) => {
    e.preventDefault();
    if (!reverseTarget) return;
    setSubmittingReverse(true);
    try {
      await reverseInventoryMovement(reverseTarget._id, {
        note: reverseNote.trim(),
      });
      toast.success(t('ngo:inventory.toasts.reverseSuccess'));
      const lotId = selectedLot?._id;
      setReverseTarget(null);
      setReverseNote('');
      await loadData();
      if (lotId && detailOpen) {
        const res = await getInventoryLotDetail(lotId);
        setSelectedLot(res.data?.lot || null);
        setMovements(res.data?.movements || []);
      }
    } catch (err) {
      toast.error(getApiErrorMessage(err, t('ngo:inventory.toasts.reverseError')));
    } finally {
      setSubmittingReverse(false);
    }
  };

  const handleDownloadReport = async (format) => {
    setDownloadingFormat(format);
    try {
      await downloadInventoryReport({
        from: reportFrom || undefined,
        to: reportTo || undefined,
        format,
      });
      toast.success(t('ngo:inventory.toasts.reportSuccess'));
    } catch (err) {
      toast.error(getApiErrorMessage(err, t('ngo:inventory.toasts.reportError')));
    } finally {
      setDownloadingFormat(null);
    }
  };

  if (!featureLoading && !inventoryEnabled) {
    return (
      <div className="space-y-6">
        <PageHeader title={t('ngo:inventory.title')} subtitle={t('ngo:inventory.subtitle')} />
        <EmptyState
          icon={Package}
          title={t('ngo:inventory.featureDisabledTitle')}
          description={t('ngo:inventory.featureDisabled')}
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={t('ngo:inventory.title')}
        subtitle={t('ngo:inventory.subtitle')}
        action={
          <div className="flex flex-wrap items-center gap-2">
            <label className="sr-only" htmlFor="inv-report-from">
              {t('ngo:inventory.report.fromLabel')}
            </label>
            <input
              id="inv-report-from"
              type="date"
              value={reportFrom}
              onChange={(e) => setReportFrom(e.target.value)}
              aria-label={t('ngo:inventory.report.fromLabel')}
              className="px-2.5 py-1.5 text-xs bg-white border border-neutral-900/15 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F766E]/25"
            />
            <label className="sr-only" htmlFor="inv-report-to">
              {t('ngo:inventory.report.toLabel')}
            </label>
            <input
              id="inv-report-to"
              type="date"
              value={reportTo}
              onChange={(e) => setReportTo(e.target.value)}
              aria-label={t('ngo:inventory.report.toLabel')}
              className="px-2.5 py-1.5 text-xs bg-white border border-neutral-900/15 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F766E]/25"
            />
            <Button
              variant="outline"
              size="sm"
              disabled={!isOnline || downloadingFormat !== null}
              onClick={() => handleDownloadReport('csv')}
            >
              <Download size={14} strokeWidth={1.5} />
              <span>
                {downloadingFormat === 'csv'
                  ? t('ngo:inventory.report.downloading')
                  : t('ngo:inventory.report.downloadCsv')}
              </span>
            </Button>
            <Button
              variant="primary"
              size="sm"
              disabled={!isOnline || downloadingFormat !== null}
              onClick={() => handleDownloadReport('pdf')}
            >
              <FileText size={14} strokeWidth={1.5} />
              <span>
                {downloadingFormat === 'pdf'
                  ? t('ngo:inventory.report.downloading')
                  : t('ngo:inventory.report.downloadPdf')}
              </span>
            </Button>
          </div>
        }
      />

      <div
        role="note"
        className="flex items-start gap-2.5 p-3.5 rounded-xl bg-[#F0FDFA] border border-[#0F766E]/20 text-xs text-[#115E59]"
      >
        <Info size={16} strokeWidth={1.75} className="shrink-0 mt-0.5 text-[#0F766E]" />
        <p className="leading-relaxed">{t('ngo:inventory.policyBanner')}</p>
      </div>

      {!isOnline && (
        <div
          role="status"
          className="flex items-center gap-2 p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-800"
        >
          <WifiOff size={15} strokeWidth={1.75} className="shrink-0" />
          <span>{t('ngo:inventory.offlineNotice')}</span>
        </div>
      )}

      {loading ? (
        <div className="py-12 flex justify-center">
          <Spinner size="lg" />
        </div>
      ) : error ? (
        <RequestError title={t('ngo:inventory.toasts.loadError')} message={error} onRetry={loadData} />
      ) : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <StatCard
              title={t('ngo:inventory.stats.inStock')}
              value={summary?.unitsInStock || 0}
              description={t('ngo:inventory.stats.inStockDesc', { lots: summary?.inStockLots || 0 })}
            />
            <StatCard
              title={t('ngo:inventory.stats.expiringSoon')}
              value={summary?.expiringWithin30Days?.units || 0}
              description={t('ngo:inventory.stats.expiringSoonDesc', {
                lots: summary?.expiringWithin30Days?.lots || 0,
              })}
            />
            <StatCard
              title={t('ngo:inventory.stats.expiredStock')}
              value={summary?.expiredStockUnits || 0}
              description={t('ngo:inventory.stats.expiredStockDesc', {
                lots: summary?.expiredStockLots || 0,
              })}
            />
            <StatCard
              title={t('ngo:inventory.stats.dispensedMonth')}
              value={summary?.dispensedThisMonth || 0}
              description={t('ngo:inventory.stats.dispensedMonthDesc', {
                writtenOff: summary?.writtenOffThisMonth || 0,
              })}
            />
          </div>

          <Card className="p-4 space-y-4">
            <div className="flex flex-wrap items-center gap-2 border-b border-neutral-900/8 pb-3">
              {TAB_KEYS.map((tab) => {
                const count = tabCounts?.[tab] ?? 0;
                const active = activeTab === tab;
                return (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => {
                      setActiveTab(tab);
                      setPage(1);
                    }}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                      active
                        ? 'bg-[#0F766E] text-white shadow-sm'
                        : 'bg-[#F4F4F5] text-[#404040] hover:bg-[#E4E4E7]'
                    }`}
                  >
                    <span>{t(`ngo:inventory.tabs.${tab}`)}</span>{' '}
                    <span className="tabular-nums">({count})</span>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-col sm:flex-row gap-3">
              <div className="relative flex-1">
                <Search
                  size={15}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-text-muted"
                />
                <input
                  type="text"
                  value={searchInput}
                  onChange={(e) => {
                    setSearchInput(e.target.value);
                    setPage(1);
                  }}
                  placeholder={t('ngo:inventory.filters.searchPlaceholder')}
                  aria-label={t('ngo:inventory.filters.searchPlaceholder')}
                  className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-neutral-900/15 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F766E]/25"
                />
              </div>

              <select
                value={priority}
                onChange={(e) => {
                  setPriority(e.target.value);
                  setPage(1);
                }}
                aria-label={t('ngo:inventory.filters.priorityLabel')}
                className="px-3 py-2 text-xs bg-white border border-neutral-900/15 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F766E]/25"
              >
                <option value="all">{t('ngo:inventory.filters.allPriorities')}</option>
                <option value="critical">{t('common:priorities.critical')}</option>
                <option value="high">{t('common:priorities.high')}</option>
                <option value="medium">{t('common:priorities.medium')}</option>
                <option value="normal">{t('common:priorities.normal')}</option>
              </select>
            </div>

            {lots.length === 0 ? (
              <EmptyState
                icon={Package}
                title={t('ngo:inventory.empty.title')}
                description={t('ngo:inventory.empty.description')}
                action={
                  (searchInput || priority !== 'all' || activeTab !== 'all') && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setSearchInput('');
                        setPriority('all');
                        setActiveTab('all');
                        setPage(1);
                      }}
                    >
                      {t('ngo:inventory.empty.clearFilters')}
                    </Button>
                  )
                }
              />
            ) : (
              <>
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-neutral-900/8 text-[11px] uppercase tracking-wider text-text-muted">
                        <th className="py-2.5 pr-4 font-medium">
                          {t('ngo:inventory.table.medicine')}
                        </th>
                        <th className="py-2.5 px-3 font-medium">
                          {t('ngo:inventory.table.batch')}
                        </th>
                        <th className="py-2.5 px-3 font-medium">
                          {t('ngo:inventory.table.expiry')}
                        </th>
                        <th className="py-2.5 px-3 font-medium">
                          {t('ngo:inventory.table.stock')}
                        </th>
                        <th className="py-2.5 px-3 font-medium">
                          {t('ngo:inventory.table.status')}
                        </th>
                        <th className="py-2.5 pl-3 text-right font-medium">
                          {t('ngo:inventory.table.actions')}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-neutral-900/6 text-xs">
                      {lots.map((lot) => {
                        const pct =
                          lot.qtyReceived > 0
                            ? Math.round((lot.qtyRemaining / lot.qtyReceived) * 100)
                            : 0;
                        const canDispense =
                          isOnline &&
                          lot.status === 'in_stock' &&
                          !lot.isExpired &&
                          lot.qtyRemaining > 0;
                        const canWriteOff = isOnline && lot.qtyRemaining > 0;

                        return (
                          <tr key={lot._id} className="hover:bg-[#FAFAFA]">
                            <td className="py-3 pr-4">
                              <div className="font-medium text-[#171717]">{lot.name}</div>
                              <div className="text-[11px] text-text-muted mt-0.5 flex flex-wrap items-center gap-1.5">
                                <span className="custody-stamp">{lot.medicineCode}</span>
                                {lot.genericName && <span>· {lot.genericName}</span>}
                              </div>
                            </td>
                            <td className="py-3 px-3 custody-stamp text-[#171717]">
                              {lot.batchNumber}
                            </td>
                            <td className="py-3 px-3">
                              <div className="flex flex-col gap-1 items-start">
                                <ExpiryCountdown
                                  daysLeft={lot.daysLeft}
                                  expiryDate={lot.expiryDate}
                                  expiryLabel={lot.expiryLabel}
                                  isExpired={lot.isExpired}
                                  compact
                                />
                                <PriorityChip
                                  priority={lot.priority}
                                  isExpired={lot.isExpired}
                                  size="sm"
                                />
                              </div>
                            </td>
                            <td className="py-3 px-3 min-w-[140px]">
                              <div className="text-[#171717] font-medium tabular-nums">
                                {t('ngo:inventory.table.remainingOf', {
                                  remaining: lot.qtyRemaining,
                                  received: lot.qtyReceived,
                                  unit: lot.unit,
                                })}
                              </div>
                              <div className="w-full h-1.5 bg-[#F4F4F5] rounded-full overflow-hidden mt-1.5">
                                <div
                                  className={`h-full rounded-full ${
                                    lot.isExpired
                                      ? 'bg-rose-500'
                                      : lot.qtyRemaining === 0
                                        ? 'bg-neutral-400'
                                        : 'bg-[#0F766E]'
                                  }`}
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                            </td>
                            <td className="py-3 px-3">
                              <Badge
                                variant={
                                  lot.status === 'expired_stock'
                                    ? 'danger'
                                    : lot.status === 'empty'
                                      ? 'neutral'
                                      : lot.expiringSoon
                                        ? 'warning'
                                        : 'success'
                                }
                              >
                                {t(`ngo:inventory.lotStatuses.${lot.status}`)}
                              </Badge>
                            </td>
                            <td className="py-3 pl-3">
                              <div className="flex items-center justify-end gap-1.5">
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => openLotDetail(lot)}
                                >
                                  <History size={13} />
                                  <span>{t('ngo:inventory.table.viewLog')}</span>
                                </Button>
                                {lot.qtyRemaining > 0 && (
                                  <>
                                    <Button
                                      size="sm"
                                      variant="primary"
                                      disabled={!canDispense}
                                      onClick={() => openDispenseModal(lot)}
                                    >
                                      <MinusCircle size={13} />
                                      <span>{t('ngo:inventory.table.dispenseBtn')}</span>
                                    </Button>
                                    <Button
                                      size="sm"
                                      variant="outline"
                                      disabled={!canWriteOff}
                                      onClick={() => openWriteOffModal(lot)}
                                    >
                                      <AlertTriangle size={13} />
                                      <span>{t('ngo:inventory.table.writeOffBtn')}</span>
                                    </Button>
                                  </>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                <div className="md:hidden space-y-3">
                  {lots.map((lot) => {
                    const pct =
                      lot.qtyReceived > 0
                        ? Math.round((lot.qtyRemaining / lot.qtyReceived) * 100)
                        : 0;
                    const canDispense =
                      isOnline &&
                      lot.status === 'in_stock' &&
                      !lot.isExpired &&
                      lot.qtyRemaining > 0;
                    const canWriteOff = isOnline && lot.qtyRemaining > 0;

                    return (
                      <div
                        key={lot._id}
                        className="p-3.5 rounded-xl border border-neutral-900/10 bg-white space-y-2.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="text-sm font-medium text-[#171717]">{lot.name}</div>
                            <div className="text-[11px] text-text-muted custody-stamp">
                              {lot.medicineCode} · {lot.batchNumber}
                            </div>
                          </div>
                          <Badge
                            variant={
                              lot.status === 'expired_stock'
                                ? 'danger'
                                : lot.status === 'empty'
                                  ? 'neutral'
                                  : 'success'
                            }
                          >
                            {t(`ngo:inventory.lotStatuses.${lot.status}`)}
                          </Badge>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <ExpiryCountdown
                            daysLeft={lot.daysLeft}
                            expiryDate={lot.expiryDate}
                            expiryLabel={lot.expiryLabel}
                            isExpired={lot.isExpired}
                            compact
                          />
                          <PriorityChip
                            priority={lot.priority}
                            isExpired={lot.isExpired}
                            size="sm"
                          />
                        </div>

                        <div>
                          <div className="text-xs font-medium text-[#171717] tabular-nums">
                            {t('ngo:inventory.table.remainingOf', {
                              remaining: lot.qtyRemaining,
                              received: lot.qtyReceived,
                              unit: lot.unit,
                            })}
                          </div>
                          <div className="w-full h-1.5 bg-[#F4F4F5] rounded-full overflow-hidden mt-1">
                            <div
                              className="h-full bg-[#0F766E] rounded-full"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>

                        <div className="flex flex-wrap gap-2 pt-1">
                          <Button size="sm" variant="outline" onClick={() => openLotDetail(lot)}>
                            <History size={13} />
                            <span>{t('ngo:inventory.table.viewLog')}</span>
                          </Button>
                          {lot.qtyRemaining > 0 && (
                            <>
                              <Button
                                size="sm"
                                variant="primary"
                                disabled={!canDispense}
                                onClick={() => openDispenseModal(lot)}
                              >
                                <span>{t('ngo:inventory.table.dispenseBtn')}</span>
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                disabled={!canWriteOff}
                                onClick={() => openWriteOffModal(lot)}
                              >
                                <span>{t('ngo:inventory.table.writeOffBtn')}</span>
                              </Button>
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {pagination.totalPages > 1 && (
                  <div className="flex items-center justify-between pt-3 border-t border-neutral-900/8 text-xs text-text-muted">
                    <span>
                      {t('common:pagination.pageOf', {
                        page: pagination.page,
                        total: pagination.totalPages,
                      })}
                    </span>
                    <div className="flex items-center gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={page <= 1}
                        onClick={() => setPage((p) => Math.max(1, p - 1))}
                      >
                        {t('common:pagination.previous')}
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={page >= pagination.totalPages}
                        onClick={() => setPage((p) => p + 1)}
                      >
                        {t('common:pagination.next')}
                      </Button>
                    </div>
                  </div>
                )}
              </>
            )}
          </Card>
        </>
      )}

      {/* Lot Detail & Append-Only Movement Timeline Drawer */}
      <Drawer
        isOpen={detailOpen}
        onClose={() => setDetailOpen(false)}
        title={selectedLot?.name || t('ngo:inventory.drawer.title')}
        subtitle={
          selectedLot
            ? `${selectedLot.medicineCode} · ${selectedLot.batchNumber}`
            : t('ngo:inventory.drawer.subtitle')
        }
      >
        {detailLoading ? (
          <div className="py-12 flex justify-center">
            <Spinner size="md" />
          </div>
        ) : selectedLot ? (
          <div className="space-y-5">
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 p-3.5 rounded-xl bg-[#FAFAFA] border border-neutral-900/8 text-xs">
              <div>
                <div className="text-text-muted">{t('ngo:inventory.drawer.receivedOn')}</div>
                <div className="font-medium text-[#171717] mt-0.5">
                  {formatDateIST(selectedLot.receivedAt)}
                </div>
              </div>
              <div>
                <div className="text-text-muted">{t('ngo:inventory.drawer.receivedQty')}</div>
                <div className="font-medium text-[#171717] mt-0.5 tabular-nums">
                  {selectedLot.qtyReceived} {selectedLot.unit}
                </div>
              </div>
              <div>
                <div className="text-text-muted">{t('ngo:inventory.drawer.remainingQty')}</div>
                <div className="font-semibold text-[#0F766E] mt-0.5 tabular-nums">
                  {selectedLot.qtyRemaining} {selectedLot.unit}
                </div>
              </div>
            </div>

            {selectedLot.qtyRemaining > 0 && (
              <div className="flex flex-wrap gap-2">
                {selectedLot.status === 'in_stock' && !selectedLot.isExpired && (
                  <Button
                    size="sm"
                    variant="primary"
                    disabled={!isOnline}
                    onClick={() => openDispenseModal(selectedLot)}
                  >
                    <MinusCircle size={14} />
                    <span>{t('ngo:inventory.table.dispenseBtn')}</span>
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="outline"
                  disabled={!isOnline}
                  onClick={() => openWriteOffModal(selectedLot)}
                >
                  <AlertTriangle size={14} />
                  <span>{t('ngo:inventory.table.writeOffBtn')}</span>
                </Button>
              </div>
            )}

            <div className="space-y-3">
              <h4 className="text-sm font-medium text-[#171717]">
                {t('ngo:inventory.drawer.timelineTitle')}
              </h4>
              {movements.length === 0 ? (
                <p className="text-xs text-text-muted">{t('ngo:inventory.drawer.noMovements')}</p>
              ) : (
                <div className="space-y-2.5">
                  {movements.map((mv) => (
                    <div
                      key={mv._id}
                      className="p-3 rounded-xl border border-neutral-900/10 bg-white text-xs space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge
                            variant={
                              mv.type === 'received'
                                ? 'info'
                                : mv.type === 'dispensed'
                                  ? 'success'
                                  : mv.type === 'written_off'
                                    ? 'danger'
                                    : 'warning'
                            }
                          >
                            {t(`ngo:inventory.movementTypes.${mv.type}`)}
                          </Badge>
                          <span className="font-semibold text-[#171717] tabular-nums">
                            {mv.type === 'received' || mv.type === 'reversal' ? '+' : '-'}
                            {mv.quantity} {selectedLot.unit}
                          </span>
                          {mv.reversed && (
                            <Badge variant="neutral">{t('ngo:inventory.drawer.reversedBadge')}</Badge>
                          )}
                        </div>
                        <span className="text-[11px] text-text-muted">
                          {formatDateTimeIST(mv.at)}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#525252]">
                        <span>
                          {t('ngo:inventory.drawer.balanceAfter', {
                            balance: mv.balanceAfter,
                            unit: selectedLot.unit,
                          })}
                        </span>
                        {mv.purpose && (
                          <span>
                            {t(`ngo:inventory.dispenseModal.purposes.${mv.purpose}`)}
                          </span>
                        )}
                        {mv.ageBand && mv.ageBand !== 'unspecified' && (
                          <span>
                            {t(`ngo:inventory.dispenseModal.ageBands.${mv.ageBand}`)}
                          </span>
                        )}
                        {mv.reasonCode && (
                          <span>
                            {t(`ngo:inventory.writeOffModal.reasons.${mv.reasonCode}`)}
                          </span>
                        )}
                        {mv.practitionerConfirmed && (
                          <span className="inline-flex items-center gap-1 text-[#0F766E]">
                            <ShieldCheck size={12} />
                            <span>{t('ngo:inventory.drawer.practitionerBadge')}</span>
                          </span>
                        )}
                      </div>

                      {mv.note && <p className="text-xs text-[#404040]">{mv.note}</p>}

                      <div className="flex items-center justify-between pt-1">
                        <span className="text-[11px] text-text-muted">
                          {t('ngo:inventory.drawer.actorLabel', { name: mv.actorName })}
                        </span>
                        {mv.canReverse && isOnline && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setReverseTarget(mv);
                              setReverseNote('');
                            }}
                          >
                            <RotateCcw size={12} />
                            <span>{t('ngo:inventory.drawer.reverseBtn')}</span>
                          </Button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        ) : null}
      </Drawer>

      {/* Dispense Modal */}
      <Modal
        isOpen={Boolean(dispenseTarget)}
        onClose={() => !submittingDispense && setDispenseTarget(null)}
        title={t('ngo:inventory.dispenseModal.title')}
      >
        {dispenseTarget && (
          <form onSubmit={handleDispenseSubmit} className="space-y-4">
            <p className="text-xs text-text-muted">
              {t('ngo:inventory.dispenseModal.subtitle', {
                name: dispenseTarget.name,
                batch: dispenseTarget.batchNumber,
              })}
            </p>

            <div>
              <label
                htmlFor="dispense-qty"
                className="block text-xs font-medium text-[#171717] mb-1"
              >
                {t('ngo:inventory.dispenseModal.qtyLabel')}
              </label>
              <div className="flex items-center gap-2">
                <input
                  id="dispense-qty"
                  type="number"
                  min={1}
                  max={dispenseTarget.qtyRemaining}
                  value={dispenseQty}
                  onChange={(e) => setDispenseQty(e.target.value)}
                  required
                  className="w-28 px-3 py-2 text-xs border border-neutral-900/15 rounded-lg"
                />
                <span className="text-xs text-text-muted">
                  {t('ngo:inventory.dispenseModal.maxAvail', {
                    max: dispenseTarget.qtyRemaining,
                    unit: dispenseTarget.unit,
                  })}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="dispense-purpose"
                  className="block text-xs font-medium text-[#171717] mb-1"
                >
                  {t('ngo:inventory.dispenseModal.purposeLabel')}
                </label>
                <select
                  id="dispense-purpose"
                  value={dispensePurpose}
                  onChange={(e) => setDispensePurpose(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-neutral-900/15 rounded-lg bg-white"
                >
                  {PURPOSES.map((p) => (
                    <option key={p} value={p}>
                      {t(`ngo:inventory.dispenseModal.purposes.${p}`)}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="dispense-ageband"
                  className="block text-xs font-medium text-[#171717] mb-1"
                >
                  {t('ngo:inventory.dispenseModal.ageBandLabel')}
                </label>
                <select
                  id="dispense-ageband"
                  value={dispenseAgeBand}
                  onChange={(e) => setDispenseAgeBand(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-neutral-900/15 rounded-lg bg-white"
                >
                  {AGE_BANDS.map((band) => (
                    <option key={band} value={band}>
                      {t(`ngo:inventory.dispenseModal.ageBands.${band}`)}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label
                htmlFor="dispense-at"
                className="block text-xs font-medium text-[#171717] mb-1"
              >
                {t('ngo:inventory.dispenseModal.dateLabel')}
              </label>
              <input
                id="dispense-at"
                type="datetime-local"
                value={dispenseAt}
                onChange={(e) => setDispenseAt(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-neutral-900/15 rounded-lg"
              />
              <p className="text-[11px] text-text-muted mt-1">
                {t('ngo:inventory.dispenseModal.dateHint')}
              </p>
            </div>

            <div>
              <label
                htmlFor="dispense-note"
                className="block text-xs font-medium text-[#171717] mb-1"
              >
                {t('ngo:inventory.dispenseModal.noteLabel')}
              </label>
              <textarea
                id="dispense-note"
                rows={2}
                maxLength={200}
                value={dispenseNote}
                onChange={(e) => setDispenseNote(e.target.value)}
                placeholder={t('ngo:inventory.dispenseModal.notePlaceholder')}
                className="w-full px-3 py-2 text-xs border border-neutral-900/15 rounded-lg"
              />
              <p className="text-[11px] text-[#0F766E] mt-1">
                {t('ngo:inventory.dispenseModal.privacyHint')}
              </p>
            </div>

            <label className="flex items-start gap-2.5 p-3 rounded-xl bg-[#FAFAFA] border border-neutral-900/10 cursor-pointer">
              <input
                type="checkbox"
                checked={practitionerConfirmed}
                onChange={(e) => setPractitionerConfirmed(e.target.checked)}
                className="mt-0.5 rounded border-neutral-300 text-[#0F766E] focus:ring-[#0F766E]"
              />
              <span className="text-xs text-[#171717] leading-relaxed">
                {t('ngo:inventory.dispenseModal.confirmPractitionerLabel')}
              </span>
            </label>

            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                disabled={submittingDispense}
                onClick={() => setDispenseTarget(null)}
              >
                {t('ngo:inventory.dispenseModal.cancelBtn')}
              </Button>
              <Button
                type="submit"
                variant="primary"
                disabled={submittingDispense || !practitionerConfirmed}
              >
                {submittingDispense
                  ? t('ngo:inventory.dispenseModal.submittingBtn')
                  : t('ngo:inventory.dispenseModal.submitBtn')}
              </Button>
            </div>
          </form>
        )}
      </Modal>

      {/* Write-off Modal */}
      <Modal
        isOpen={Boolean(writeOffTarget)}
        onClose={() => !submittingWriteOff && setWriteOffTarget(null)}
        title={t('ngo:inventory.writeOffModal.title')}
      >
        {writeOffTarget && (
          <form onSubmit={handleWriteOffSubmit} className="space-y-4">
            <p className="text-xs text-text-muted">
              {t('ngo:inventory.writeOffModal.subtitle', {
                name: writeOffTarget.name,
                batch: writeOffTarget.batchNumber,
              })}
            </p>

            <div>
              <label
                htmlFor="writeoff-qty"
                className="block text-xs font-medium text-[#171717] mb-1"
              >
                {t('ngo:inventory.writeOffModal.qtyLabel')}
              </label>
              <div className="flex items-center gap-2">
                <input
                  id="writeoff-qty"
                  type="number"
                  min={1}
                  max={writeOffTarget.qtyRemaining}
                  value={writeOffQty}
                  onChange={(e) => setWriteOffQty(e.target.value)}
                  required
                  className="w-28 px-3 py-2 text-xs border border-neutral-900/15 rounded-lg"
                />
                <span className="text-xs text-text-muted">
                  {t('ngo:inventory.writeOffModal.maxAvail', {
                    max: writeOffTarget.qtyRemaining,
                    unit: writeOffTarget.unit,
                  })}
                </span>
              </div>
            </div>

            <div>
              <label
                htmlFor="writeoff-reason"
                className="block text-xs font-medium text-[#171717] mb-1"
              >
                {t('ngo:inventory.writeOffModal.reasonLabel')}
              </label>
              <select
                id="writeoff-reason"
                value={writeOffReason}
                onChange={(e) => setWriteOffReason(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-neutral-900/15 rounded-lg bg-white"
              >
                {WRITE_OFF_REASONS.map((r) => (
                  <option key={r} value={r}>
                    {t(`ngo:inventory.writeOffModal.reasons.${r}`)}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="writeoff-note"
                className="block text-xs font-medium text-[#171717] mb-1"
              >
                {t('ngo:inventory.writeOffModal.noteLabel')}
              </label>
              <textarea
                id="writeoff-note"
                rows={2}
                maxLength={200}
                value={writeOffNote}
                onChange={(e) => setWriteOffNote(e.target.value)}
                placeholder={t('ngo:inventory.writeOffModal.notePlaceholder')}
                className="w-full px-3 py-2 text-xs border border-neutral-900/15 rounded-lg"
              />
              <p className="text-[11px] text-[#0F766E] mt-1">
                {t('ngo:inventory.writeOffModal.privacyHint')}
              </p>
            </div>

            <div className="rounded-lg bg-[#FAFAFA] border border-neutral-900/10 p-3 space-y-2">
              <label className="flex items-start gap-2 text-xs text-[#171717] cursor-pointer">
                <input
                  type="checkbox"
                  checked={writeOffCreateDisposal}
                  onChange={(e) => setWriteOffCreateDisposal(e.target.checked)}
                  className="mt-0.5 rounded border-slate-300 text-[#0F766E]"
                />
                <span>{t('ngo:inventory.writeOffModal.linkDisposalLabel')}</span>
              </label>
              {writeOffCreateDisposal && (
                <div>
                  <label
                    htmlFor="writeoff-disposal-method"
                    className="block text-[11px] font-medium text-[#525252] mb-1"
                  >
                    {t('common:disposal.selfDeclare.methodLabel')}
                  </label>
                  <select
                    id="writeoff-disposal-method"
                    aria-label={t('common:disposal.selfDeclare.methodLabel')}
                    value={writeOffDisposalMethod}
                    onChange={(e) => setWriteOffDisposalMethod(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs border border-neutral-900/15 rounded-lg bg-white"
                  >
                    {['take_back_point', 'pharmacy', 'hospital', 'municipal_collection', 'other'].map(
                      (m) => (
                        <option key={m} value={m}>
                          {t(`common:disposal.methods.${m}`)}
                        </option>
                      )
                    )}
                  </select>
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                disabled={submittingWriteOff}
                onClick={() => setWriteOffTarget(null)}
              >
                {t('ngo:inventory.writeOffModal.cancelBtn')}
              </Button>
              <Button type="submit" variant="primary" disabled={submittingWriteOff}>
                {submittingWriteOff
                  ? t('ngo:inventory.writeOffModal.submittingBtn')
                  : t('ngo:inventory.writeOffModal.submitBtn')}
              </Button>
            </div>
          </form>
        )}
      </Modal>

      {/* Reversal Modal */}
      <Modal
        isOpen={Boolean(reverseTarget)}
        onClose={() => !submittingReverse && setReverseTarget(null)}
        title={t('ngo:inventory.reverseModal.title')}
      >
        {reverseTarget && (
          <form onSubmit={handleReverseSubmit} className="space-y-4">
            <p className="text-xs text-text-muted">
              {t('ngo:inventory.reverseModal.subtitle', {
                qty: reverseTarget.quantity,
                type: t(`ngo:inventory.movementTypes.${reverseTarget.type}`),
              })}
            </p>
            <div>
              <label
                htmlFor="reverse-note"
                className="block text-xs font-medium text-[#171717] mb-1"
              >
                {t('ngo:inventory.reverseModal.noteLabel')}
              </label>
              <textarea
                id="reverse-note"
                rows={2}
                maxLength={200}
                value={reverseNote}
                onChange={(e) => setReverseNote(e.target.value)}
                placeholder={t('ngo:inventory.reverseModal.notePlaceholder')}
                className="w-full px-3 py-2 text-xs border border-neutral-900/15 rounded-lg"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                disabled={submittingReverse}
                onClick={() => setReverseTarget(null)}
              >
                {t('ngo:inventory.reverseModal.cancelBtn')}
              </Button>
              <Button type="submit" variant="primary" disabled={submittingReverse}>
                {submittingReverse
                  ? t('ngo:inventory.reverseModal.submittingBtn')
                  : t('ngo:inventory.reverseModal.submitBtn')}
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}

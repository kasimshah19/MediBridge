import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import Card from '../../components/ui/Card';
import Button from '../../components/ui/Button';
import Spinner from '../../components/ui/Spinner';
import Drawer from '../../components/ui/Drawer';
import EmptyState from '../../components/ui/EmptyState';
import TransferStatusBadge from '../../components/common/TransferStatusBadge';
import ReceiptButton from '../../components/common/ReceiptButton';
import CustodyTimeline from '../../components/custody/CustodyTimeline';
import {
  getAdminTransfers,
  getAdminTransfersSummary,
  getAdminCustodyTrace,
  verifyAllCustodyChains,
} from '../../api/admin.api';
import { getAdminPickups } from '../../api/pickup.api';
import {
  Package,
  ShieldCheck,
  ShieldAlert,
  Search,
  Eye,
  CheckCircle,
  Calendar,
} from 'lucide-react';
import usePageMeta from '../../hooks/usePageMeta';
import { getIntlLocale } from '../../i18n';

export const AdminHandoversPage = () => {
  const { t, i18n } = useTranslation(['admin', 'common']);
  usePageMeta({ title: t('admin:handovers.pageTitle'), noIndex: true });
  const intlLocale = getIntlLocale(i18n.language);
  const [activeTab, setActiveTab] = useState('transfers'); // 'transfers' | 'audit'

  // Summary state
  const [summary, setSummary] = useState(null);
  const [summaryLoading, setSummaryLoading] = useState(true);

  // Transfers state
  const [transfers, setTransfers] = useState([]);
  const [transfersLoading, setTransfersLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTransfer, setSelectedTransfer] = useState(null);

  // Audit state
  const [verifyingLedger, setVerifyingLedger] = useState(false);
  const [verificationResult, setVerificationResult] = useState(null);
  const [custodyTraceLoading, setCustodyTraceLoading] = useState(false);
  const [selectedMedicineTrace, setSelectedMedicineTrace] = useState(null);

  // Pickups oversight state
  const [pickups, setPickups] = useState([]);
  const [pickupsSummary, setPickupsSummary] = useState(null);
  const [pickupsLoading, setPickupsLoading] = useState(false);
  const [pickupNoShowOnly, setPickupNoShowOnly] = useState(false);

  const fetchSummary = async () => {
    try {
      setSummaryLoading(true);
      const res = await getAdminTransfersSummary();
      setSummary(res?.data || null);
    } catch (err) {
      console.error('Failed to load transfers summary:', err);
    } finally {
      setSummaryLoading(false);
    }
  };

  const fetchTransfers = async () => {
    try {
      setTransfersLoading(true);
      const res = await getAdminTransfers({
        status: statusFilter === 'all' ? undefined : statusFilter,
        search: searchQuery || undefined,
      });
      setTransfers(res?.data?.transfers || []);
    } catch (err) {
      console.error('Failed to load admin transfers:', err);
    } finally {
      setTransfersLoading(false);
    }
  };

  useEffect(() => {
    fetchSummary();
  }, []);

  useEffect(() => {
    if (activeTab === 'transfers') {
      fetchTransfers();
    } else if (activeTab === 'pickups') {
      setPickupsLoading(true);
      getAdminPickups({ noShow: pickupNoShowOnly ? 'true' : undefined })
        .then((res) => {
          setPickups(res?.data?.items || []);
          setPickupsSummary(res?.data?.summary || null);
        })
        .catch(() => {})
        .finally(() => setPickupsLoading(false));
    }
  }, [activeTab, statusFilter, pickupNoShowOnly]);

  const handleRunVerificationCheck = async () => {
    try {
      setVerifyingLedger(true);
      const res = await verifyAllCustodyChains();
      setVerificationResult(res?.data || null);
    } catch (err) {
      console.error('Failed to verify custody chains:', err);
    } finally {
      setVerifyingLedger(false);
    }
  };

  const handleOpenCustodyTrace = async (medicineId) => {
    try {
      setCustodyTraceLoading(true);
      setSelectedMedicineTrace(null);
      const res = await getAdminCustodyTrace(medicineId);
      setSelectedMedicineTrace(res?.data || null);
    } catch (err) {
      console.error('Failed to load custody trace:', err);
    } finally {
      setCustodyTraceLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Page Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">{t('admin:handovers.title')}</h1>
            <p className="text-sm text-slate-500 mt-1">
              {t('admin:handovers.subtitle')}
            </p>
          </div>

          <div className="flex items-center gap-2">
            <Button
              variant={activeTab === 'transfers' ? 'primary' : 'outline'}
              size="sm"
              onClick={() => setActiveTab('transfers')}
              className="text-xs"
            >
              <Package className="w-3.5 h-3.5 mr-1.5" />
              <span>{t('admin:handovers.tabs.transfers')}</span>
            </Button>
            <Button
              variant={activeTab === 'pickups' ? 'primary' : 'outline'}
              size="sm"
              onClick={() => setActiveTab('pickups')}
              className="text-xs"
              data-testid="admin-tab-pickups"
            >
              <Calendar className="w-3.5 h-3.5 mr-1.5" />
              <span>{t('admin:handovers.tabs.pickups')}</span>
            </Button>
            <Button
              variant={activeTab === 'audit' ? 'primary' : 'outline'}
              size="sm"
              onClick={() => setActiveTab('audit')}
              className="text-xs"
            >
              <ShieldCheck className="w-3.5 h-3.5 mr-1.5" />
              <span>{t('admin:handovers.tabs.audit')}</span>
            </Button>
          </div>
        </div>

        {/* Summary Stat Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <Card className="p-4 border border-slate-200 bg-white">
            <span className="text-xs font-semibold  text-text-muted block">
              {t('admin:handovers.stats.totalTransfers')}
            </span>
            <div className="text-2xl font-medium text-slate-800 mt-1">
              {summaryLoading ? '-' : summary?.total ?? '-'}
            </div>
          </Card>

          <Card className="p-4 border border-slate-200 bg-white">
            <span className="text-xs font-semibold  text-primary-700 block">
              {t('admin:handovers.stats.scheduled')}
            </span>
            <div className="text-2xl font-medium text-teal-700 mt-1">
              {summaryLoading ? '-' : summary?.scheduled ?? '-'}
            </div>
          </Card>

          <Card className="p-4 border border-slate-200 bg-white">
            <span className="text-xs font-semibold  text-emerald-700 block">
              {t('admin:handovers.stats.completed')}
            </span>
            <div className="text-2xl font-medium text-emerald-700 mt-1">
              {summaryLoading ? '-' : summary?.completed ?? '-'}
            </div>
          </Card>

          <Card className="p-4 border border-slate-200 bg-white">
            <span className="text-xs font-semibold  text-purple-600 block">
              {t('admin:handovers.stats.medsTransferred')}
            </span>
            <div className="text-2xl font-medium text-purple-700 mt-1">
              {summaryLoading ? '-' : summary?.medicinesTransferred ?? '-'}
            </div>
          </Card>
        </div>

        {/* TAB 1: ALL TRANSFERS */}
        {activeTab === 'transfers' && (
          <div className="space-y-4">
            {/* Filters & Search */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0">
                {['all', 'scheduled', 'partially_completed', 'completed', 'cancelled'].map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setStatusFilter(tab)}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-lg capitalize transition-colors ${
                      statusFilter === tab
                        ? 'bg-primary-700 text-white shadow-xs'
                        : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    {t(`admin:handovers.filters.${tab}`)}
                  </button>
                ))}
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  fetchTransfers();
                }}
                className="relative w-full sm:w-72"
              >
                <Search className="w-4 h-4 text-text-muted absolute left-3 top-2.5" />
                <input
                  type="text"
                  placeholder={t('admin:handovers.filters.searchPlaceholder')}
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full text-xs pl-9 pr-4 py-2 border border-slate-200 rounded-lg focus:outline-none focus:border-teal-500 bg-white"
                />
              </form>
            </div>

            {/* Transfers Table */}
            <Card className="border border-slate-200 bg-white overflow-hidden shadow-xs">
              {transfersLoading ? (
                <div className="py-20 flex flex-col items-center justify-center">
                  <Spinner size="lg" className="text-primary-700 mb-3" />
                  <p className="text-sm font-medium text-slate-500">{t('admin:handovers.transfersTable.loading')}</p>
                </div>
              ) : transfers.length === 0 ? (
                <EmptyState
                  icon={Package}
                  title={t('admin:handovers.transfersTable.emptyTitle')}
                  description={t('admin:handovers.transfersTable.emptyDescription')}
                />
              ) : (
                <div className="record-table overflow-x-auto" role="region" aria-label={t('admin:handovers.transfersTable.regionAria')} tabIndex={0}>
                  <table role="table" className="w-full text-left text-xs">
                    <thead className="bg-slate-50 text-slate-500 font-semibold  border-b border-slate-200">
                      <tr>
                        <th className="py-3 px-4">{t('admin:handovers.transfersTable.transferCode')}</th>
                        <th className="py-3 px-4">{t('admin:handovers.transfersTable.receivingNgo')}</th>
                        <th className="py-3 px-4">{t('admin:handovers.transfersTable.donor')}</th>
                        <th className="py-3 px-4 text-center">{t('admin:handovers.transfersTable.items')}</th>
                        <th className="py-3 px-4">{t('admin:handovers.transfersTable.status')}</th>
                        <th className="py-3 px-4">{t('admin:handovers.transfersTable.created')}</th>
                        <th className="py-3 px-4 text-right">{t('admin:handovers.transfersTable.actions')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {transfers.map((tr) => (
                        <tr key={tr._id} className="hover:bg-slate-50/70 transition-colors">
                          <td data-label={t('admin:handovers.transfersTable.transferCode')} className="py-3 px-4 font-mono font-semibold text-teal-800">
                            {tr.transferCode}
                          </td>
                          <td data-label={t('admin:handovers.transfersTable.receivingNgo')} className="py-3 px-4">
                            <div className="font-semibold text-slate-900">{tr.organizationId?.name || t('admin:handovers.transfersTable.ngoFallback')}</div>
                            <div className="text-xs text-text-muted">{tr.organizationId?.city}, {tr.organizationId?.state}</div>
                          </td>
                          <td data-label={t('admin:handovers.transfersTable.donor')} className="py-3 px-4 text-slate-700">
                            {tr.donorId?.name || t('admin:handovers.transfersTable.donorFallback')}
                          </td>
                          <td data-label={t('admin:handovers.transfersTable.items')} className="py-3 px-4 text-center font-semibold text-slate-800">
                            {tr.items?.length || 0}
                          </td>
                          <td data-label={t('admin:handovers.transfersTable.status')} className="py-3 px-4">
                            <TransferStatusBadge status={tr.status} />
                          </td>
                          <td data-label={t('admin:handovers.transfersTable.created')} className="py-3 px-4 text-slate-500">
                            {new Date(tr.createdAt).toLocaleDateString(intlLocale, {
                              month: 'short',
                              day: 'numeric',
                              year: 'numeric',
                              timeZone: 'Asia/Kolkata',
                            })}
                          </td>
                          <td data-label={t('admin:handovers.transfersTable.actions')} data-record-action="true" className="py-3 px-4 text-right">
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => setSelectedTransfer(tr)}
                              className="text-xs"
                            >
                              <Eye className="w-3.5 h-3.5 mr-1" />
                              <span>{t('admin:handovers.transfersTable.manifest')}</span>
                            </Button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>
          </div>
        )}

        {/* TAB 2: PICKUPS & NO-SHOWS */}
        {activeTab === 'pickups' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap gap-3 text-xs">
                <span className="px-3 py-1.5 rounded-lg bg-white border border-slate-200 font-medium text-slate-700">
                  {t('admin:handovers.pickupsTab.donorNoShows60d', {
                    count: pickupsSummary?.donorNoShow60dTotal ?? 0,
                  })}
                </span>
                <span className="px-3 py-1.5 rounded-lg bg-white border border-slate-200 font-medium text-slate-700">
                  {t('admin:handovers.pickupsTab.orgNoShows60d', {
                    count: pickupsSummary?.orgNoShow60dTotal ?? 0,
                  })}
                </span>
                <span className="px-3 py-1.5 rounded-lg bg-amber-50 border border-amber-200 font-medium text-amber-800">
                  {t('admin:handovers.pickupsTab.flagged60d', {
                    count: pickupsSummary?.flaggedAccounts60d ?? 0,
                  })}
                </span>
              </div>

              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={pickupNoShowOnly}
                  onChange={(e) => setPickupNoShowOnly(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-[#0F766E]"
                />
                <span>{t('admin:handovers.pickupsTab.noShowOnly')}</span>
              </label>
            </div>

            <Card className="border border-slate-200 bg-white overflow-hidden">
              {pickupsLoading ? (
                <div className="py-16 flex justify-center">
                  <Spinner size="md" />
                </div>
              ) : pickups.length === 0 ? (
                <EmptyState
                  icon={Calendar}
                  title={t('admin:handovers.pickupsTab.emptyTitle')}
                  description={t('admin:handovers.pickupsTab.emptyDesc')}
                />
              ) : (
                <div className="divide-y divide-slate-100">
                  {pickups.map((p) => (
                    <div key={p._id} className="p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-semibold text-slate-900">{p.pickupCode}</span>
                          <span className="font-mono text-slate-500">{p.transferCode}</span>
                          <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-medium">
                            {t(`common:pickup.statuses.${p.status}`)}
                          </span>
                        </div>
                        <div className="text-slate-600">
                          {p.donorName} → {p.organizationName}
                        </div>
                        {p.noShow?.note && (
                          <p className="text-rose-700">{p.noShow.note}</p>
                        )}
                      </div>
                      <div className="text-right text-slate-500 space-y-0.5">
                        <div>
                          {t('admin:handovers.pickupsTab.countersLine', {
                            donor: p.noShowCounters60d?.donor ?? 0,
                            org: p.noShowCounters60d?.organization ?? 0,
                          })}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </div>
        )}

        {/* TAB 3: CUSTODY AUDIT */}
        {activeTab === 'audit' && (
          <div className="space-y-6">
            {/* Audit Trigger Box */}
            <Card className="p-6 border border-slate-200 bg-white">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h3 className="text-base font-semibold text-slate-900">
                    {t('admin:handovers.auditTab.title')}
                  </h3>
                  <p className="text-xs text-slate-500 mt-1 max-w-xl">
                    {t('admin:handovers.auditTab.subtitle')}
                  </p>
                </div>

                <Button
                  variant="primary"
                  onClick={handleRunVerificationCheck}
                  disabled={verifyingLedger}
                  className="shrink-0"
                >
                  {verifyingLedger ? (
                    <>
                      <Spinner size="sm" className="mr-2" />
                      <span>{t('admin:handovers.auditTab.verifying')}</span>
                    </>
                  ) : (
                    <>
                      <ShieldCheck className="w-4 h-4 mr-2" />
                      <span>{t('admin:handovers.auditTab.runAudit')}</span>
                    </>
                  )}
                </Button>
              </div>

              {/* Verification Result Banner */}
              {verificationResult && (
                <div
                  className={`mt-5 p-4 rounded-xl border text-xs flex items-start gap-3 ${
                    verificationResult.brokenChainsCount === 0
                      ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                      : 'bg-rose-50 border-rose-300 text-rose-800'
                  }`}
                >
                  {verificationResult.brokenChainsCount === 0 ? (
                    <CheckCircle className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
                  ) : (
                    <ShieldAlert className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
                  )}
                  <div>
                    <h4 className="font-semibold text-sm">
                      {verificationResult.brokenChainsCount === 0
                        ? t('admin:handovers.auditTab.allIntact')
                        : t('admin:handovers.auditTab.compromised', { count: verificationResult.brokenChainsCount })}
                    </h4>
                    <p className="mt-0.5">
                      {t('admin:handovers.auditTab.summary', {
                        total: verificationResult.totalChains,
                        valid: verificationResult.validChains,
                        broken: verificationResult.brokenChainsCount,
                      })}
                    </p>
                  </div>
                </div>
              )}
            </Card>

            {/* Quick Medicine Trace Lookup */}
            <Card className="p-5 border border-slate-200 bg-white">
              <h3 className="text-xs font-semibold text-text-muted  mb-3">
                {t('admin:handovers.auditTab.lookupTitle')}
              </h3>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const val = e.target.medId.value.trim();
                  if (val) handleOpenCustodyTrace(val);
                }}
                className="flex gap-2 max-w-md"
              >
                <input
                  name="medId"
                  type="text"
                  placeholder={t('admin:handovers.auditTab.lookupPlaceholder')}
                  className="flex-1 text-xs font-mono px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-teal-500 bg-white"
                />
                <Button type="submit" size="sm" variant="primary">
                  {t('admin:handovers.auditTab.inspectTrace')}
                </Button>
              </form>
            </Card>
          </div>
        )}

        {/* Transfer Manifest Drawer */}
        <Drawer
          isOpen={!!selectedTransfer}
          onClose={() => setSelectedTransfer(null)}
          title={t('admin:handovers.manifestDrawer.title', { code: selectedTransfer?.transferCode || '' })}
        >
          {selectedTransfer && (
            <div className="space-y-6 text-xs text-slate-700">
              <div className="flex items-center justify-between pb-3 border-b border-slate-200">
                <div>
                  <span className="font-semibold text-slate-900 text-sm block">
                    {selectedTransfer.organizationId?.name}
                  </span>
                  <span className="text-slate-500">
                    {t('admin:handovers.manifestDrawer.donorLine', {
                      name: selectedTransfer.donorId?.name || t('admin:handovers.transfersTable.donorFallback'),
                      email: selectedTransfer.donorId?.email || '',
                    })}
                  </span>
                </div>
                <TransferStatusBadge status={selectedTransfer.status} />
              </div>

              {/* Items List */}
              <div>
                <h4 className="font-semibold text-slate-900 text-sm mb-3">
                  {t('admin:handovers.manifestDrawer.itemsHeading', { count: selectedTransfer.items?.length || 0 })}
                </h4>
                <div className="space-y-3">
                  {selectedTransfer.items?.map((it, idx) => (
                    <div
                      key={it._id || idx}
                      className="p-3 bg-slate-50 rounded-lg border border-slate-200 flex items-center justify-between gap-3"
                    >
                      <div>
                        <div className="font-semibold text-slate-900">{it.snapshot?.name}</div>
                        <div className="text-xs text-slate-500 font-mono">
                          {t('admin:handovers.manifestDrawer.itemMeta', {
                            code: it.medicineCode,
                            batch: it.snapshot?.batchNumber,
                          })}
                        </div>
                        <div className="text-xs text-slate-600 mt-1">
                          {t('admin:handovers.manifestDrawer.quantities', {
                            offered: it.snapshot?.quantity,
                            unit: t(`common:units.${it.snapshot?.unit}`, { defaultValue: it.snapshot?.unit }),
                            received: it.receivedQuantity
                              ? `${it.receivedQuantity} ${t(`common:units.${it.snapshot?.unit}`, { defaultValue: it.snapshot?.unit })}`
                              : '-',
                          })}
                        </div>
                      </div>

                      <div className="flex flex-col items-end gap-1">
                        <span className={`px-2 py-0.5 rounded text-xs font-semibold capitalize ${it.status === 'received' ? 'bg-emerald-100 text-emerald-800' : it.status === 'rejected' ? 'bg-rose-100 text-rose-800' : 'bg-slate-200 text-slate-700'}`}>
                          {t(`common:statuses.${it.status}`, { defaultValue: it.status })}
                        </span>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => handleOpenCustodyTrace(it.medicineId)}
                          className="text-xs h-6 px-1.5 text-teal-700 hover:text-teal-800"
                        >
                          {t('admin:handovers.manifestDrawer.trace')}
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Receipt Action */}
              <div className="pt-4 border-t border-slate-200">
                <ReceiptButton
                  transferId={selectedTransfer._id}
                  transferCode={selectedTransfer.transferCode}
                  variant="primary"
                  size="md"
                  className="w-full"
                />
              </div>
            </div>
          )}
        </Drawer>

        {/* Medicine Custody Trace Drawer */}
        <Drawer
          isOpen={!!selectedMedicineTrace || custodyTraceLoading}
          onClose={() => setSelectedMedicineTrace(null)}
          title={t('admin:handovers.traceDrawer.title')}
        >
          {custodyTraceLoading ? (
            <div className="py-20 flex flex-col items-center justify-center">
              <Spinner size="lg" className="text-primary-700 mb-2" />
              <p className="text-xs text-slate-500">{t('admin:handovers.traceDrawer.loading')}</p>
            </div>
          ) : selectedMedicineTrace ? (
            <div className="space-y-4">
              <CustodyTimeline
                events={selectedMedicineTrace.events || []}
                chainValid={selectedMedicineTrace.chainValid ?? true}
                medicineId={selectedMedicineTrace.medicineId}
              />
            </div>
          ) : null}
        </Drawer>
      </div>
  );
};

export default AdminHandoversPage;

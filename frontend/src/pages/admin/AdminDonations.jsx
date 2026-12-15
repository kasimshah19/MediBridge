import { useState, useEffect, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Search,
  Eye,
  Clock,
  Package,
  AlertOctagon,
  ChevronLeft,
  ChevronRight,
  ShieldCheck,
  History,
} from 'lucide-react';
import toast from 'react-hot-toast';
import PageHeader from '../../components/layout/PageHeader';
import Card from '../../components/ui/Card';
import Button from '../../components/ui/Button';
import Spinner from '../../components/ui/Spinner';
import EmptyState from '../../components/ui/EmptyState';
import Drawer from '../../components/ui/Drawer';
import StatusBadge from '../../components/common/StatusBadge';
import SearchAssistChip from '../../components/ui/SearchAssistChip';
import { getAdminDonations, getAdminDonationById } from '../../api/admin.api';
import { useDebounce } from '../../hooks/useDebounce';
import usePageMeta from '../../hooks/usePageMeta';
import { getApiErrorMessage } from '../../utils/apiError';
import { getIntlLocale } from '../../i18n';

const STATUS_VALUES = [
  'all',
  'under_verification',
  'more_info_required',
  'approved',
  'matched',
  'handed_over',
  'completed',
  'screening_rejected',
  'rejected',
  'cancelled',
  'draft',
];

export default function AdminDonations() {
  const { t, i18n } = useTranslation(['admin', 'common']);
  usePageMeta({ title: t('admin:donations.pageTitle'), noIndex: true });
  const intlLocale = getIntlLocale(i18n.language);
  const [donations, setDonations] = useState([]);
  const [counts, setCounts] = useState({});
  const [pagination, setPagination] = useState({ page: 1, limit: 15, total: 0, totalPages: 1 });
  const [searchAssist, setSearchAssist] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [statusFilter, setStatusFilter] = useState('all');
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 300);
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  const [showDateFilters, setShowDateFilters] = useState(false);

  // Detail drawer state
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState(null);
  const [selectedDetail, setSelectedDetail] = useState(null);

  const fetchDonations = useCallback(
    async (page = 1) => {
      try {
        setLoading(true);
        setError(null);
        const res = await getAdminDonations({
          status: statusFilter,
          search: debouncedSearch || undefined,
          from: fromDate || undefined,
          to: toDate || undefined,
          page,
          limit: 15,
        });
        if (res?.data) {
          setDonations(res.data.donations || []);
          setPagination(res.data.pagination || { page: 1, limit: 15, total: 0, totalPages: 1 });
          setCounts(res.data.counts || {});
          setSearchAssist(debouncedSearch ? res.data.searchAssist || null : null);
        }
      } catch (err) {
        const msg = getApiErrorMessage(err, t('admin:donations.errors.loadFailed'));
        setError(msg);
        toast.error(msg);
      } finally {
        setLoading(false);
      }
    },
    [statusFilter, debouncedSearch, fromDate, toDate, t]
  );

  useEffect(() => {
    fetchDonations(1);
  }, [fetchDonations]);

  const openDonationDrawer = async (id) => {
    setDrawerOpen(true);
    setDetailLoading(true);
    setDetailError(null);
    setSelectedDetail(null);
    try {
      const res = await getAdminDonationById(id);
      if (res?.data?.donation) {
        setSelectedDetail(res.data.donation);
      }
    } catch (err) {
      setDetailError(getApiErrorMessage(err, t('admin:donations.errors.detailFailed')));
    } finally {
      setDetailLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={t('admin:donations.title')}
        subtitle={t('admin:donations.subtitle')}
      />

      {/* Quick counts */}
      <div className="grid grid-cols-3 sm:grid-cols-5 gap-2 sm:gap-3">
        {[
          { label: t('admin:donations.stats.all'), key: 'all' },
          { label: t('admin:donations.stats.under_verification'), key: 'under_verification' },
          { label: t('admin:donations.stats.more_info_required'), key: 'more_info_required' },
          { label: t('admin:donations.stats.approved'), key: 'approved' },
          { label: t('admin:donations.stats.completed'), key: 'completed' },
        ].map((stat) => (
          <Card key={stat.key} className="p-2 sm:p-3">
            <p className="text-[11px] font-medium text-text-muted">{stat.label}</p>
            <p className="text-xl font-semibold text-[#171717] mt-0.5 tabular-nums">
              {counts?.[stat.key] ?? 0}
            </p>
          </Card>
        ))}
      </div>

      {/* Filter Bar */}
      <Card className="p-3 sm:p-4">
        <div className="grid grid-cols-2 md:grid-cols-12 gap-3 items-end">
          <div className="col-span-2 md:col-span-4">
            <label htmlFor="admin-donations-search" className="block text-[11px] font-medium text-[#525252] mb-1">
              {t('admin:donations.filters.searchLabel')}
            </label>
            <div className="relative">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-text-muted" />
              <input
                id="admin-donations-search"
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t('admin:donations.filters.searchPlaceholder')}
                className="w-full h-9 pl-8 pr-3 text-xs rounded-lg border border-neutral-900/12 bg-white outline-none focus:border-[#0F766E]"
              />
            </div>
          </div>

          <div className="md:col-span-3">
            <label htmlFor="admin-donations-status" className="block text-[11px] font-medium text-[#525252] mb-1">
              {t('admin:donations.filters.statusLabel')}
            </label>
            <select
              id="admin-donations-status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="w-full h-9 px-3 text-xs rounded-lg border border-neutral-900/12 bg-white outline-none focus:border-[#0F766E]"
            >
              {STATUS_VALUES.map((val) => (
                <option key={val} value={val}>
                  {t(`admin:donations.statusOptions.${val}`)}
                </option>
              ))}
            </select>
          </div>

          <div id="admin-date-filters" className={`${showDateFilters ? 'contents' : 'hidden'} md:contents`}>
          <div className="md:col-span-2">
            <label htmlFor="admin-donations-from" className="block text-[11px] font-medium text-[#525252] mb-1">
              {t('admin:donations.filters.fromDateLabel')}
            </label>
            <input
              id="admin-donations-from"
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="w-full h-9 px-2.5 text-xs rounded-lg border border-neutral-900/12 bg-white outline-none focus:border-[#0F766E]"
            />
          </div>

          <div className="md:col-span-2">
            <label htmlFor="admin-donations-to" className="block text-[11px] font-medium text-[#525252] mb-1">
              {t('admin:donations.filters.toDateLabel')}
            </label>
            <input
              id="admin-donations-to"
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="w-full h-9 px-2.5 text-xs rounded-lg border border-neutral-900/12 bg-white outline-none focus:border-[#0F766E]"
            />
          </div>

          </div>
          <div className="flex flex-wrap gap-2 md:col-span-1 md:justify-end">
            <Button type="button" variant="outline" size="sm" className="md:hidden" aria-expanded={showDateFilters} aria-controls="admin-date-filters" onClick={() => setShowDateFilters(value => !value)}>
              {showDateFilters
                ? t('admin:donations.filters.hideDates')
                : fromDate || toDate
                ? t('admin:donations.filters.datesActive')
                : t('admin:donations.filters.dates')}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-9 text-xs"
              onClick={() => {
                setStatusFilter('all');
                setSearch('');
                setFromDate('');
                setToDate('');
              }}
            >
              {t('admin:donations.filters.reset')}
            </Button>
          </div>
        </div>
        <SearchAssistChip
          searchAssist={searchAssist}
          onSelectDidYouMean={(name) => setSearch(name)}
          className="mt-3"
        />
      </Card>

      {/* Main Content */}
      {loading ? (
        <Card className="p-12 flex flex-col items-center gap-2">
          <Spinner size="md" />
          <p className="text-xs text-text-muted">{t('admin:donations.loading')}</p>
        </Card>
      ) : error ? (
        <Card role="alert" className="p-8 text-center space-y-3 border-[#B91C1C]/20 bg-[#FEF2F2]/60">
          <AlertOctagon size={20} className="text-[#B91C1C] mx-auto" />
          <p className="text-sm font-medium text-[#991B1B]">{t('admin:donations.errorTitle')}</p>
          <p className="text-xs text-[#7F1D1D]">{error}</p>
          <Button type="button" variant="outline" size="sm" onClick={() => fetchDonations(pagination.page || 1)}>
            {t('admin:donations.retry')}
          </Button>
        </Card>
      ) : donations.length === 0 ? (
        <Card className="p-8">
          <EmptyState
            variant="inset"
            icon={Package}
            title={t('admin:donations.emptyTitle')}
            description={t('admin:donations.emptyDescription')}
          />
        </Card>
      ) : (
        <div className="space-y-4">
          <Card className="overflow-hidden">
            <div className="record-table donation-records overflow-x-auto" role="region" aria-label={t('admin:donations.table.regionAria')} tabIndex={0}>
              <table role="table" className="w-full text-left text-xs">
                <thead className="bg-[#FAFAFA] border-b border-neutral-900/8 text-text-muted">
                  <tr>
                    <th className="py-3 px-4 font-medium">{t('admin:donations.table.donationCode')}</th>
                    <th className="py-3 px-4 font-medium">{t('admin:donations.table.donor')}</th>
                    <th className="py-3 px-4 font-medium">{t('admin:donations.table.itemCount')}</th>
                    <th className="py-3 px-4 font-medium">{t('admin:donations.table.status')}</th>
                    <th className="py-3 px-4 font-medium">{t('admin:donations.table.submitted')}</th>
                    <th className="py-3 px-4 font-medium">{t('admin:donations.table.waiting')}</th>
                    <th className="py-3 px-4 font-medium text-right">{t('admin:donations.table.details')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-900/8">
                  {donations.map((d) => (
                    <tr key={d._id} className="hover:bg-[#FAFAFA] transition-colors">
                      <td data-label={t('admin:donations.table.donationCode')} className="py-3 px-4 font-mono font-semibold text-[#0F766E]">
                        {d.donationCode || <span className="text-amber-700 italic">{t('admin:donations.table.draftBadge')}</span>}
                      </td>
                      <td data-label={t('admin:donations.table.donor')} className="py-3 px-4 text-[#171717]">
                        <span className="font-medium">{d.donorFirstName}</span>
                        <span className="text-text-muted"> · {d.donorCity || t('admin:donations.table.defaultCountry')}</span>
                      </td>
                      <td data-label={t('admin:donations.table.itemCount')} className="py-3 px-4 tabular-nums text-[#525252]">
                        {t('admin:donations.table.itemCount', { count: d.itemCount })}
                      </td>
                      <td data-label={t('admin:donations.table.status')} className="py-3 px-4">
                        <StatusBadge status={d.status} size="xs" />
                      </td>
                      <td data-label={t('admin:donations.table.submitted')} className="py-3 px-4 text-[#525252] tabular-nums">
                        {d.submittedAt
                          ? new Date(d.submittedAt).toLocaleDateString(intlLocale, {
                              day: 'numeric',
                              month: 'short',
                              year: 'numeric',
                              timeZone: 'Asia/Kolkata',
                            })
                          : t('admin:donations.table.notSubmitted')}
                      </td>
                      <td data-label={t('admin:donations.table.waiting')} className="py-3 px-4 text-[#525252] tabular-nums">
                        {d.waitingHours > 0 ? (
                          <span className="inline-flex items-center gap-1 text-amber-700 font-medium">
                            <Clock size={12} />
                            {t('admin:donations.table.hoursShort', { hours: d.waitingHours })}
                          </span>
                        ) : (
                          t('admin:donations.table.hoursShort', { hours: 0 })
                        )}
                      </td>
                      <td data-label={t('admin:donations.table.details')} data-record-action="true" className="py-3 px-4 text-right">
                        <Button
                          type="button"
                          variant="outline"
                          size="xs"
                          onClick={() => openDonationDrawer(d._id)}
                        >
                          <Eye size={12} className="mr-1" />
                          {t('admin:donations.table.inspect')}
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          {pagination.totalPages > 1 && (
            <div className="flex items-center justify-between text-xs text-[#525252]">
              <span>
                {t('admin:donations.pagination.summary', {
                  page: pagination.page,
                  totalPages: pagination.totalPages,
                  total: pagination.total,
                })}
              </span>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  disabled={pagination.page <= 1}
                  onClick={() => fetchDonations(pagination.page - 1)}
                >
                  <ChevronLeft size={14} />
                  {t('admin:donations.pagination.previous')}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  disabled={pagination.page >= pagination.totalPages}
                  onClick={() => fetchDonations(pagination.page + 1)}
                >
                  {t('admin:donations.pagination.next')}
                  <ChevronRight size={14} />
                </Button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Detail Drawer */}
      <Drawer
        isOpen={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        title={selectedDetail?.donationCode || t('admin:donations.drawer.defaultTitle')}
        subtitle={
          selectedDetail
            ? `${selectedDetail.donorFirstName} · ${selectedDetail.donorCity}`
            : t('admin:donations.drawer.defaultSubtitle')
        }
      >
        {detailLoading ? (
          <div className="py-12 flex flex-col items-center gap-2">
            <Spinner size="md" />
            <p className="text-xs text-text-muted">{t('admin:donations.drawer.loading')}</p>
          </div>
        ) : detailError ? (
          <div role="alert" className="p-4 rounded-xl bg-[#FEF2F2] border border-[#B91C1C]/20 text-xs text-[#991B1B] space-y-2">
            <p className="font-medium">{detailError}</p>
          </div>
        ) : selectedDetail ? (
          <div className="space-y-6 text-xs">
            <div className="flex items-center justify-between p-3.5 rounded-xl bg-[#FAFAFA] border border-neutral-900/8">
              <div>
                <p className="text-text-muted">{t('admin:donations.drawer.currentStatus')}</p>
                <div className="mt-1">
                  <StatusBadge status={selectedDetail.status} size="xs" />
                </div>
              </div>
              <div className="text-right">
                <p className="text-text-muted">{t('admin:donations.drawer.waitingTime')}</p>
                <p className="font-semibold text-[#171717] mt-1 tabular-nums">
                  {t('admin:donations.table.hoursShort', { hours: selectedDetail.waitingHours })}
                </p>
              </div>
            </div>

            {/* Medicine items */}
            <div className="space-y-2">
              <h4 className="font-medium text-sm text-[#171717] flex items-center gap-1.5">
                <Package size={15} className="text-[#0F766E]" />
                {t('admin:donations.drawer.medicinesHeading', { count: selectedDetail.items?.length || 0 })}
              </h4>
              <div className="space-y-2">
                {(selectedDetail.items || []).map((item, idx) => (
                  <div
                    key={item._id || idx}
                    className="p-3 rounded-xl border border-neutral-900/8 bg-white flex items-start justify-between gap-3"
                  >
                    <div>
                      <p className="font-medium text-[#171717]">{item.name}</p>
                      <p className="text-text-muted mt-0.5">
                        {t('admin:donations.drawer.itemMeta', {
                          batch: item.batchNumber,
                          qty: item.quantity,
                          unit: t(`common:units.${item.unit}`, { defaultValue: item.unit }),
                        })}
                      </p>
                    </div>
                    <StatusBadge status={item.status} size="xs" />
                  </div>
                ))}
              </div>
            </div>

            {/* Status history */}
            <div className="space-y-2">
              <h4 className="font-medium text-sm text-[#171717] flex items-center gap-1.5">
                <History size={15} className="text-[#0F766E]" />
                {t('admin:donations.drawer.statusHistoryHeading', { count: selectedDetail.statusHistory?.length || 0 })}
              </h4>
              <div className="space-y-2">
                {(selectedDetail.statusHistory || []).map((entry, idx) => (
                  <div
                    key={idx}
                    className="p-3 rounded-xl border border-neutral-900/8 bg-[#FAFAFA] space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <StatusBadge status={entry.status} size="xs" />
                      <span className="text-text-muted tabular-nums">
                        {entry.at ? new Date(entry.at).toLocaleString(intlLocale, { timeZone: 'Asia/Kolkata' }) : ''}
                      </span>
                    </div>
                    {entry.note && <p className="text-[#525252]">{entry.note}</p>}
                  </div>
                ))}
              </div>
            </div>

            {/* Custody timeline */}
            <div className="space-y-2">
              <h4 className="font-medium text-sm text-[#171717] flex items-center gap-1.5">
                <ShieldCheck size={15} className="text-[#0F766E]" />
                {t('admin:donations.drawer.custodyTimelineHeading', { count: selectedDetail.custodyTimeline?.length || 0 })}
              </h4>
              {(!selectedDetail.custodyTimeline || selectedDetail.custodyTimeline.length === 0) ? (
                <p className="text-text-muted p-3 rounded-xl bg-[#FAFAFA] border border-neutral-900/8">
                  {t('admin:donations.drawer.noCustodyEvents')}
                </p>
              ) : (
                <div className="space-y-2">
                  {selectedDetail.custodyTimeline.map((ev) => (
                    <div
                      key={ev._id}
                      className="p-3 rounded-xl border border-neutral-900/8 bg-white space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-semibold text-[#0F766E]">
                          #{ev.seq} {ev.type}
                        </span>
                        <span className="text-text-muted tabular-nums">
                          {ev.at ? new Date(ev.at).toLocaleString(intlLocale, { timeZone: 'Asia/Kolkata' }) : ''}
                        </span>
                      </div>
                      <p className="text-[#525252]">
                        {t('admin:donations.drawer.custodyActorLine', {
                          code: ev.medicineCode,
                          actor: ev.actorFirstName,
                          role: t(`common:roles.${ev.actorRole}`, { defaultValue: ev.actorRole }),
                        })}
                        {ev.organizationName ? ` · ${ev.organizationName}` : ''}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        ) : null}
      </Drawer>
    </div>
  );
}

import { useState, useEffect, useCallback } from 'react';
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
import { getAdminDonations, getAdminDonationById } from '../../api/admin.api';
import { useDebounce } from '../../hooks/useDebounce';

const STATUS_OPTIONS = [
  { value: 'all', label: 'All statuses' },
  { value: 'under_verification', label: 'Under verification' },
  { value: 'more_info_required', label: 'More info required' },
  { value: 'approved', label: 'Approved' },
  { value: 'matched', label: 'Matched' },
  { value: 'handed_over', label: 'Handed over' },
  { value: 'completed', label: 'Completed' },
  { value: 'screening_rejected', label: 'Screening rejected' },
  { value: 'rejected', label: 'Rejected' },
  { value: 'cancelled', label: 'Cancelled' },
  { value: 'draft', label: 'Draft' },
];

export default function AdminDonations() {
  const [donations, setDonations] = useState([]);
  const [counts, setCounts] = useState({});
  const [pagination, setPagination] = useState({ page: 1, limit: 15, total: 0, totalPages: 1 });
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
        }
      } catch (err) {
        const msg = err.response?.data?.message || 'Failed to load donations list.';
        setError(msg);
        toast.error(msg);
      } finally {
        setLoading(false);
      }
    },
    [statusFilter, debouncedSearch, fromDate, toDate]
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
      setDetailError(err.response?.data?.message || 'Unable to load donation details.');
    } finally {
      setDetailLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Platform donations"
        subtitle="Read-only oversight of donation lifecycle states, items, and custody timelines. Donor contact info and exact addresses remain redacted."
      />

      {/* Quick counts */}
      <div className="grid grid-cols-3 sm:grid-cols-5 gap-2 sm:gap-3">
        {[
          { label: 'All donations', key: 'all' },
          { label: 'Under verification', key: 'under_verification' },
          { label: 'More info needed', key: 'more_info_required' },
          { label: 'Approved', key: 'approved' },
          { label: 'Completed', key: 'completed' },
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
              Search donation code or donor first name
            </label>
            <div className="relative">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-text-muted" />
              <input
                id="admin-donations-search"
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="e.g. MB-2026 or Sohel"
                className="w-full h-9 pl-8 pr-3 text-xs rounded-lg border border-neutral-900/12 bg-white outline-none focus:border-[#0F766E]"
              />
            </div>
          </div>

          <div className="md:col-span-3">
            <label htmlFor="admin-donations-status" className="block text-[11px] font-medium text-[#525252] mb-1">
              Status
            </label>
            <select
              id="admin-donations-status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="w-full h-9 px-3 text-xs rounded-lg border border-neutral-900/12 bg-white outline-none focus:border-[#0F766E]"
            >
              {STATUS_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div id="admin-date-filters" className={`${showDateFilters ? 'contents' : 'hidden'} md:contents`}>
          <div className="md:col-span-2">
            <label htmlFor="admin-donations-from" className="block text-[11px] font-medium text-[#525252] mb-1">
              From date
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
              To date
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
              {showDateFilters ? 'Hide dates' : `Dates${fromDate || toDate ? ' (active)' : ''}`}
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
              Reset
            </Button>
          </div>
        </div>
      </Card>

      {/* Main Content */}
      {loading ? (
        <Card className="p-12 flex flex-col items-center gap-2">
          <Spinner size="md" />
          <p className="text-xs text-text-muted">Loading donations</p>
        </Card>
      ) : error ? (
        <Card role="alert" className="p-8 text-center space-y-3 border-[#B91C1C]/20 bg-[#FEF2F2]/60">
          <AlertOctagon size={20} className="text-[#B91C1C] mx-auto" />
          <p className="text-sm font-medium text-[#991B1B]">Unable to load platform donations</p>
          <p className="text-xs text-[#7F1D1D]">{error}</p>
          <Button type="button" variant="outline" size="sm" onClick={() => fetchDonations(pagination.page || 1)}>
            Retry
          </Button>
        </Card>
      ) : donations.length === 0 ? (
        <Card className="p-8">
          <EmptyState
            variant="inset"
            icon={Package}
            title="No donations match these filters"
            description="Adjust status, search, or date filters to view other donations."
          />
        </Card>
      ) : (
        <div className="space-y-4">
          <Card className="overflow-hidden">
            <div className="record-table donation-records overflow-x-auto" role="region" aria-label="Donation code records" tabIndex={0}>
              <table role="table" className="w-full text-left text-xs">
                <thead className="bg-[#FAFAFA] border-b border-neutral-900/8 text-text-muted">
                  <tr>
                    <th className="py-3 px-4 font-medium">Donation code</th>
                    <th className="py-3 px-4 font-medium">Donor</th>
                    <th className="py-3 px-4 font-medium">Item count</th>
                    <th className="py-3 px-4 font-medium">Status</th>
                    <th className="py-3 px-4 font-medium">Submitted</th>
                    <th className="py-3 px-4 font-medium">Waiting</th>
                    <th className="py-3 px-4 font-medium text-right">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-900/8">
                  {donations.map((d) => (
                    <tr key={d._id} className="hover:bg-[#FAFAFA] transition-colors">
                      <td data-label="Donation code" className="py-3 px-4 font-mono font-semibold text-[#0F766E]">
                        {d.donationCode || <span className="text-amber-700 italic">DRAFT</span>}
                      </td>
                      <td data-label="Donor" className="py-3 px-4 text-[#171717]">
                        <span className="font-medium">{d.donorFirstName}</span>
                        <span className="text-text-muted"> · {d.donorCity || 'India'}</span>
                      </td>
                      <td data-label="Items" className="py-3 px-4 tabular-nums text-[#525252]">
                        {d.itemCount} item{d.itemCount === 1 ? '' : 's'}
                      </td>
                      <td data-label="Status" className="py-3 px-4">
                        <StatusBadge status={d.status} size="xs" />
                      </td>
                      <td data-label="Submitted" className="py-3 px-4 text-[#525252] tabular-nums">
                        {d.submittedAt
                          ? new Date(d.submittedAt).toLocaleDateString('en-IN', {
                              day: 'numeric',
                              month: 'short',
                              year: 'numeric',
                            })
                          : 'Not submitted'}
                      </td>
                      <td data-label="Waiting" className="py-3 px-4 text-[#525252] tabular-nums">
                        {d.waitingHours > 0 ? (
                          <span className="inline-flex items-center gap-1 text-amber-700 font-medium">
                            <Clock size={12} />
                            {d.waitingHours}h
                          </span>
                        ) : (
                          '0h'
                        )}
                      </td>
                      <td data-label="Action" data-record-action="true" className="py-3 px-4 text-right">
                        <Button
                          type="button"
                          variant="outline"
                          size="xs"
                          onClick={() => openDonationDrawer(d._id)}
                        >
                          <Eye size={12} className="mr-1" />
                          Inspect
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
                Page {pagination.page} of {pagination.totalPages} ({pagination.total} total)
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
                  Previous
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  disabled={pagination.page >= pagination.totalPages}
                  onClick={() => fetchDonations(pagination.page + 1)}
                >
                  Next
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
        title={selectedDetail?.donationCode || 'Donation details'}
        subtitle={
          selectedDetail
            ? `${selectedDetail.donorFirstName} · ${selectedDetail.donorCity}`
            : 'Privacy-redacted donation overview'
        }
      >
        {detailLoading ? (
          <div className="py-12 flex flex-col items-center gap-2">
            <Spinner size="md" />
            <p className="text-xs text-text-muted">Loading donation details</p>
          </div>
        ) : detailError ? (
          <div role="alert" className="p-4 rounded-xl bg-[#FEF2F2] border border-[#B91C1C]/20 text-xs text-[#991B1B] space-y-2">
            <p className="font-medium">{detailError}</p>
          </div>
        ) : selectedDetail ? (
          <div className="space-y-6 text-xs">
            <div className="flex items-center justify-between p-3.5 rounded-xl bg-[#FAFAFA] border border-neutral-900/8">
              <div>
                <p className="text-text-muted">Current status</p>
                <div className="mt-1">
                  <StatusBadge status={selectedDetail.status} size="xs" />
                </div>
              </div>
              <div className="text-right">
                <p className="text-text-muted">Waiting time</p>
                <p className="font-semibold text-[#171717] mt-1 tabular-nums">
                  {selectedDetail.waitingHours}h
                </p>
              </div>
            </div>

            {/* Medicine items */}
            <div className="space-y-2">
              <h4 className="font-medium text-sm text-[#171717] flex items-center gap-1.5">
                <Package size={15} className="text-[#0F766E]" />
                Medicines ({selectedDetail.items?.length || 0})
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
                        Batch {item.batchNumber} · Qty {item.quantity} {item.unit}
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
                Status history ({selectedDetail.statusHistory?.length || 0})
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
                        {entry.at ? new Date(entry.at).toLocaleString('en-IN') : ''}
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
                Custody timeline ({selectedDetail.custodyTimeline?.length || 0})
              </h4>
              {(!selectedDetail.custodyTimeline || selectedDetail.custodyTimeline.length === 0) ? (
                <p className="text-text-muted p-3 rounded-xl bg-[#FAFAFA] border border-neutral-900/8">
                  No custody chain events recorded yet.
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
                          {ev.at ? new Date(ev.at).toLocaleString('en-IN') : ''}
                        </span>
                      </div>
                      <p className="text-[#525252]">
                        {ev.medicineCode} · {ev.actorFirstName} ({ev.actorRole})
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

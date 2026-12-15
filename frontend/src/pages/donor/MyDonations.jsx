import { useState, useEffect } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  Package,
  Search,
  PlusCircle,
  Eye,
  Trash2,
  Calendar,
  MapPin,
  Clock,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  AlertOctagon,
  AlertTriangle,
} from 'lucide-react';
import toast from 'react-hot-toast';
import Card from '../../components/ui/Card';
import Button from '../../components/ui/Button';
import Badge from '../../components/ui/Badge';
import Spinner from '../../components/ui/Spinner';
import EmptyState from '../../components/ui/EmptyState';
import { DonationRecordArtwork } from '../../components/illustrations/DonationArtwork';
import Modal from '../../components/ui/Modal';
import StatusBadge from '../../components/common/StatusBadge';
import SearchAssistChip from '../../components/ui/SearchAssistChip';
import { getMyDonations, deleteDraftDonation } from '../../api/donation.api';
import { useDebounce } from '../../hooks/useDebounce';
import { usePageMeta } from '../../hooks/usePageMeta';
import { getApiErrorMessage } from '../../utils/apiError';
import { getIntlLocale } from '../../i18n';

const TABS = [
  { id: 'all', countKey: 'all' },
  { id: 'draft', countKey: 'draft' },
  { id: 'under_verification', countKey: 'under_verification' },
  { id: 'more_info_required', countKey: 'needsResponse' },
  { id: 'approved', countKey: 'approved' },
  { id: 'rejected', countKey: 'rejected' },
  { id: 'cancelled', countKey: 'cancelled' },
];

export default function MyDonations() {
  const navigate = useNavigate();
  const { t, i18n } = useTranslation(['donor', 'common']);
  const intlLocale = getIntlLocale(i18n.language);

  usePageMeta({ title: t('myDonations.pageTitle') });

  const [searchParams, setSearchParams] = useSearchParams();
  const initialTab = searchParams.get('tab') || searchParams.get('status') || 'all';

  const [activeTab, setActiveTab] = useState(initialTab);
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 300);

  const [donations, setDonations] = useState([]);
  const [counts, setCounts] = useState({});
  const [searchAssist, setSearchAssist] = useState(null);
  const [pagination, setPagination] = useState({ page: 1, limit: 10, totalPages: 1, total: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Delete draft confirmation modal
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const fetchDonations = async (page = 1) => {
    try {
      setLoading(true);
      setError(null);
      const res = await getMyDonations({
        status: activeTab,
        search: debouncedSearch,
        page,
        limit: 10,
      });

      if (res?.data) {
        setDonations(res.data.donations || []);
        setPagination(res.data.pagination || { page: 1, limit: 10, totalPages: 1, total: 0 });
        setCounts(res.data.counts || {});
        setSearchAssist(debouncedSearch ? res.data.searchAssist || null : null);
      }
    } catch (err) {
      const msg = getApiErrorMessage(err, t('myDonations.fetchError'));
      setError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDonations(1);
  }, [activeTab, debouncedSearch]);

  const handleDeleteDraft = async () => {
    if (!deleteTarget) return;
    try {
      setDeleting(true);
      await deleteDraftDonation(deleteTarget._id);
      toast.success(t('myDonations.deletedToast'));
      setDeleteTarget(null);
      fetchDonations(pagination.page);
    } catch (err) {
      toast.error(getApiErrorMessage(err, t('myDonations.deleteError')));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-[28px] font-medium text-[#171717] leading-[1.15] tracking-[-0.01em]">
            {t('myDonations.title')}
          </h1>
          <p className="text-sm text-[#525252] mt-1">
            {t('myDonations.subtitle')}
          </p>
        </div>

        <Link to="/donor/donate">
          <Button variant="primary" size="md">
            <PlusCircle size={15} strokeWidth={1.5} />
            <span>{t('myDonations.newDonation')}</span>
          </Button>
        </Link>
      </div>

      {counts.needsResponse > 0 && activeTab !== 'more_info_required' && (
        <div className="p-4 rounded-xl bg-[#FFFBEB] border border-[#B45309]/25 flex items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2.5">
            <AlertTriangle size={16} strokeWidth={1.5} className="text-[#B45309] shrink-0" />
            <span className="text-[#92400E]">
              {t('myDonations.needsResponseBanner', { count: counts.needsResponse })}
            </span>
          </div>
          <button
            onClick={() => setActiveTab('more_info_required')}
            className="h-8 px-3 rounded-lg bg-white border border-neutral-900/10 hover:bg-[#FAFAFA] text-[#171717] font-medium text-xs shrink-0 transition-colors"
          >
            {t('myDonations.reviewAction')}
          </button>
        </div>
      )}

      <Card className="p-4 space-y-3">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 md:pb-0 scrollbar-none">
            {TABS.map((tab) => {
              const count = tab.countKey ? counts[tab.countKey] ?? 0 : counts[tab.id] ?? 0;
              const isActive = activeTab === tab.id;
              const isNeedsResponseAlert = tab.id === 'more_info_required' && count > 0;
              return (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  className={`h-8 px-3 rounded-lg text-xs font-medium whitespace-nowrap transition-colors flex items-center gap-1.5 ${
                    isActive
                      ? 'bg-[#171717] text-white'
                      : isNeedsResponseAlert
                      ? 'bg-[#FFFBEB] text-[#92400E] border border-[#B45309]/25 hover:bg-[#FEF3C7]'
                      : 'bg-[#F4F4F5] text-[#525252] hover:text-[#171717]'
                  }`}
                >
                  <span>{t(`myDonations.tabs.${tab.id}`)}</span>
                  <span
                    className={`px-1.5 py-0.5 rounded text-xs tabular-nums ${
                      isActive
                        ? 'bg-white/20 text-white'
                        : isNeedsResponseAlert
                        ? 'bg-[#B45309] text-white'
                        : 'bg-white text-[#525252]'
                    }`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="relative w-full md:w-64 shrink-0">
            <Search size={14} strokeWidth={1.5} className="absolute left-3 top-1/2 -translate-y-1/2 text-text-muted" />
            <input
              type="text"
              placeholder={t('myDonations.searchPlaceholder')}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full h-8 pl-8 pr-3 text-xs rounded-lg bg-white border border-neutral-900/12 outline-none focus:border-[#0F766E]"
            />
          </div>
        </div>
        <SearchAssistChip
          searchAssist={searchAssist}
          onSelectDidYouMean={(name) => setSearch(name)}
          className="mt-2"
        />
      </Card>

      {loading ? (
        <Card className="p-12 flex flex-col items-center gap-2">
          <Spinner size="md" />
          <p className="text-xs text-text-muted">{t('myDonations.loading')}</p>
        </Card>
      ) : error ? (
        <Card role="alert" className="p-8 text-center space-y-3 border-[#B91C1C]/20 bg-[#FEF2F2]/60">
          <div className="w-10 h-10 rounded-xl bg-white border border-[#B91C1C]/20 text-[#B91C1C] flex items-center justify-center mx-auto">
            <AlertOctagon size={18} strokeWidth={1.5} />
          </div>
          <div className="space-y-1 max-w-md mx-auto">
            <h2 className="text-sm font-medium text-[#991B1B]">{t('myDonations.unableLoad')}</h2>
            <p className="text-xs text-[#7F1D1D]">{error}</p>
          </div>
          <div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => fetchDonations(pagination.page || 1)}
            >
              {t('common:actions.retry')}
            </Button>
          </div>
        </Card>
      ) : donations.length === 0 ? (
        <Card className="p-8">
          <EmptyState
            variant="inset"
            icon={Package}
            illustration={!search && activeTab === 'all' ? <DonationRecordArtwork /> : null}
            title={
              search
                ? t('myDonations.emptySearchTitle')
                : activeTab === 'all'
                ? t('myDonations.emptyAllTitle')
                : t('myDonations.emptyTabTitle')
            }
            description={
              search
                ? t('myDonations.emptySearchDesc', { search })
                : activeTab === 'all'
                  ? t('myDonations.emptyAllDesc')
                  : t('myDonations.emptyTabDesc')
            }
            action={
              search || activeTab !== 'all' ? (
                <Button variant="outline" size="sm" onClick={() => { if (!search) setActiveTab('all'); setSearch(''); }}>
                  {search ? t('myDonations.clearSearch') : t('myDonations.resetFilters')}
                </Button>
              ) : (
              <Link to="/donor/donate">
                <Button variant="outline" size="sm">
                  <PlusCircle size={14} strokeWidth={1.5} />
                  {t('myDonations.submitDonation')}
                </Button>
              </Link>
              )
            }
          />
        </Card>
      ) : (
        <div className="space-y-4">
          <div className="hidden md:block bg-white rounded-xl border border-neutral-900/8 shadow-soft overflow-hidden">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#FAFAFA] border-b border-neutral-900/8 text-text-muted">
                <tr>
                  <th className="py-3 px-5 font-medium">{t('myDonations.colCode')}</th>
                  <th className="py-3 px-5 font-medium">{t('myDonations.colMedicines')}</th>
                  <th className="py-3 px-5 font-medium">{t('myDonations.colPickup')}</th>
                  <th className="py-3 px-5 font-medium">{t('myDonations.colStatus')}</th>
                  <th className="py-3 px-5 font-medium">{t('myDonations.colSubmitted')}</th>
                  <th className="py-3 px-5 font-medium text-right">{t('myDonations.colActions')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-900/8">
                {donations.map((don) => (
                  <tr key={don._id} className="hover:bg-slate-50/60 transition-colors">
                    {/* Code */}
                    <td className="py-3.5 px-5 font-mono font-semibold text-teal-900">
                      {don.donationCode || <span className="text-amber-700 italic">{t('dashboard.draftBadge')}</span>}
                    </td>

                    {/* Medicines */}
                    <td className="py-3.5 px-5">
                      <p className="font-semibold text-text-heading line-clamp-1 max-w-xs">
                        {don.items?.map((i) => i.name).join(', ') || t('myDonations.noMedicines')}
                      </p>
                      <p className="text-xs text-text-muted">
                        {t('myDonations.totalQty', {
                          count: don.items?.length || 0,
                          qty: don.items?.reduce((acc, curr) => acc + (curr.quantity || 0), 0) || 0,
                        })}
                      </p>
                    </td>

                    {/* Location */}
                    <td className="py-3.5 px-5">
                      <p className="text-text-heading font-medium">{don.pickupAddress?.city || '—'}</p>
                      <p className="text-xs text-text-muted truncate max-w-[140px]">
                        {don.pickupAddress?.line1}
                      </p>
                    </td>

                    {/* Status Badge */}
                    <td className="py-3.5 px-5">
                      <StatusBadge status={don.status} size="xs" />
                    </td>

                    {/* Date */}
                    <td className="py-3.5 px-5 text-text-muted">
                      {new Date(don.submittedAt || don.createdAt).toLocaleDateString(intlLocale, {
                        month: 'short',
                        day: 'numeric',
                        year: 'numeric',
                      })}
                    </td>

                    {/* Actions */}
                    <td className="py-3.5 px-5 text-right space-x-1">
                      {don.status === 'draft' ? (
                        <>
                          <Link to={`/donor/donate/${don._id}`}>
                            <Button variant="outline" size="xs" className="text-teal-700">
                              {t('myDonations.continueBtn')}
                            </Button>
                          </Link>
                          <Button
                            variant="ghost"
                            size="xs"
                            onClick={() => setDeleteTarget(don)}
                            className="text-rose-600 hover:bg-rose-50"
                          >
                            <Trash2 size={13} />
                          </Button>
                        </>
                      ) : (
                        <Link to={`/donor/donations/${don._id}`}>
                          <Button variant="outline" size="xs" className="text-slate-700">
                            <Eye size={12} className="mr-1" />
                            {t('myDonations.detailsBtn')}
                          </Button>
                        </Link>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile Card List View */}
          <div className="md:hidden space-y-3">
            {donations.map((don) => (
              <Card key={don._id} className="p-4 bg-white border border-slate-200 shadow-soft space-y-3">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs font-semibold text-teal-900">
                    {don.donationCode || <span className="text-amber-700">{t('dashboard.draftBadge')}</span>}
                  </span>
                  <StatusBadge status={don.status} size="xs" />
                </div>

                <div>
                  <p className="text-xs font-semibold text-text-heading">
                    {don.items?.map((i) => i.name).join(', ') || t('myDonations.noMedicinesAdded')}
                  </p>
                  <p className="text-xs text-text-muted mt-0.5">
                    {t('dashboard.itemCount', { count: don.items?.length || 0 })} • {don.pickupAddress?.city}
                  </p>
                </div>

                <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs">
                  <span className="text-text-muted text-xs">
                    {new Date(don.createdAt).toLocaleDateString(intlLocale)}
                  </span>

                  <div className="flex items-center gap-2">
                    {don.status === 'draft' ? (
                      <>
                        <Link to={`/donor/donate/${don._id}`}>
                          <Button variant="outline" size="xs" className="text-teal-700 py-1">
                            {t('myDonations.continueBtn')}
                          </Button>
                        </Link>
                        <Button
                          variant="ghost"
                          size="xs"
                          onClick={() => setDeleteTarget(don)}
                          className="text-rose-600"
                        >
                          <Trash2 size={13} />
                        </Button>
                      </>
                    ) : (
                      <Link to={`/donor/donations/${don._id}`}>
                        <Button variant="outline" size="xs" className="text-slate-700 py-1">
                          {t('myDonations.detailsBtn')}
                          <ArrowRight size={12} className="ml-1" />
                        </Button>
                      </Link>
                    )}
                  </div>
                </div>
              </Card>
            ))}
          </div>

          {/* Pagination Controls */}
          {pagination.totalPages > 1 && (
            <div className="flex items-center justify-between pt-2">
              <p className="text-xs text-text-muted">
                {t('myDonations.paginationSummary', {
                  page: pagination.page,
                  totalPages: pagination.totalPages,
                  total: pagination.total,
                })}
              </p>
              <div className="flex items-center gap-1.5">
                <Button
                  variant="outline"
                  size="sm"
                  aria-label={t('myDonations.prevPageAria')}
                  onClick={() => fetchDonations(pagination.page - 1)}
                  disabled={pagination.page <= 1}
                  className="px-2.5 py-1 text-xs"
                >
                  <ChevronLeft size={14} />
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  aria-label={t('myDonations.nextPageAria')}
                  onClick={() => fetchDonations(pagination.page + 1)}
                  disabled={pagination.page >= pagination.totalPages}
                  className="px-2.5 py-1 text-xs"
                >
                  <ChevronRight size={14} />
                </Button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Delete Draft Confirmation Modal */}
      <Modal
        isOpen={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title={t('myDonations.deleteModalTitle')}
      >
        <div className="space-y-4 text-xs text-text-body">
          <p>{t('myDonations.deleteModalDesc')}</p>
          <div className="flex justify-end gap-2 pt-3">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setDeleteTarget(null)}
              disabled={deleting}
            >
              {t('common:actions.cancel')}
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={handleDeleteDraft}
              disabled={deleting}
              className="bg-rose-600 hover:bg-rose-700 font-semibold"
            >
              {deleting ? t('myDonations.deleting') : t('myDonations.confirmDelete')}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}


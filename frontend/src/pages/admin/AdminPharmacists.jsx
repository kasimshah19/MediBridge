import { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import {
  Stethoscope,
  Search,
  CheckCircle2,
  XCircle,
  Clock,
  Filter,
  ShieldCheck,
  ChevronLeft,
  ChevronRight,
  AlertCircle,
} from 'lucide-react';
import Card from '../../components/ui/Card';
import Badge from '../../components/ui/Badge';
import Button from '../../components/ui/Button';
import Spinner from '../../components/ui/Spinner';
import EmptyState from '../../components/ui/EmptyState';
import Modal from '../../components/ui/Modal';
import { getAdminUsers, reviewUser } from '../../api/admin.api';
import { useDebounce } from '../../hooks/useDebounce';
import usePageMeta from '../../hooks/usePageMeta';
import { getApiErrorMessage } from '../../utils/apiError';

export default function AdminPharmacists() {
  const { t } = useTranslation(['admin', 'common']);
  usePageMeta({ title: t('admin:pharmacists.pageTitle'), noIndex: true });
  const [searchParams, setSearchParams] = useSearchParams();
  const initialStatus = searchParams.get('status') || 'pending';

  const [activeTab, setActiveTab] = useState(initialStatus);
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 400);

  const [page, setPage] = useState(1);
  const [data, setData] = useState({ users: [], total: 0, totalPages: 1, counts: {} });
  const [loading, setLoading] = useState(true);

  // Review modal state
  const [selectedUser, setSelectedUser] = useState(null);
  const [actionType, setActionType] = useState(null); // 'approved' | 'rejected'
  const [reviewNote, setReviewNote] = useState('');
  const [actionLoading, setActionLoading] = useState(false);

  const fetchPharmacists = async () => {
    setLoading(true);
    try {
      const res = await getAdminUsers({
        role: 'pharmacist',
        approvalStatus: activeTab !== 'all' ? activeTab : undefined,
        search: debouncedSearch || undefined,
        page,
        limit: 10,
      });
      if (res?.success) {
        setData(res.data);
      }
    } catch (err) {
      toast.error(getApiErrorMessage(err, t('admin:pharmacists.toasts.loadError')));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchPharmacists();
  }, [activeTab, debouncedSearch, page]);

  const handleOpenAction = (user, type) => {
    setSelectedUser(user);
    setActionType(type);
    setReviewNote(type === 'approved' ? t('admin:pharmacists.modal.defaultApproveNote') : '');
  };

  const handleConfirmReview = async () => {
    if (actionType === 'rejected' && (!reviewNote || reviewNote.trim().length < 10)) {
      toast.error(t('admin:pharmacists.toasts.rejectMinLength'));
      return;
    }

    setActionLoading(true);
    try {
      await reviewUser(selectedUser._id, {
        decision: actionType,
        note: reviewNote.trim(),
      });
      toast.success(
        t('admin:pharmacists.toasts.reviewSuccess', {
          name: selectedUser.name,
          outcome:
            actionType === 'approved'
              ? t('admin:pharmacists.toasts.outcomeApproved')
              : t('admin:pharmacists.toasts.outcomeRejected'),
        })
      );
      setSelectedUser(null);
      fetchPharmacists();
    } catch (err) {
      toast.error(getApiErrorMessage(err, t('admin:pharmacists.toasts.reviewError')));
    } finally {
      setActionLoading(false);
    }
  };

  const counts = data.counts || {};

  const tabs = [
    { id: 'pending', label: t('admin:pharmacists.tabs.pending'), count: counts.pendingPharmacists ?? 0, color: 'amber' },
    { id: 'approved', label: t('admin:pharmacists.tabs.approved'), count: counts.approvedPharmacists ?? 0, color: 'teal' },
    { id: 'rejected', label: t('admin:pharmacists.tabs.rejected'), count: counts.rejectedPharmacists ?? 0, color: 'rose' },
    { id: 'all', label: t('admin:pharmacists.tabs.all'), count: (counts.pendingPharmacists ?? 0) + (counts.approvedPharmacists ?? 0) + (counts.rejectedPharmacists ?? 0), color: 'slate' },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-2xl sm:text-3xl font-medium text-text-heading">
          {t('admin:pharmacists.title')}
        </h1>
        <p className="text-xs sm:text-sm text-text-muted mt-0.5">
          {t('admin:pharmacists.subtitle')}
        </p>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        {tabs.map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setActiveTab(tab.id);
                setPage(1);
                setSearchParams({ status: tab.id });
              }}
              className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-colors flex items-center gap-2 ${
                isActive
                  ? 'bg-sky-700 text-white shadow-soft'
                  : 'bg-white text-text-body hover:bg-slate-100 border border-slate-200'
              }`}
            >
              <span>{tab.label}</span>
              <span
                className={`text-xs px-2 py-0.5 rounded-full font-medium ${
                  isActive ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-700'
                }`}
              >
                {tab.count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Search Toolbar */}
      <Card className="p-4 bg-white shadow-soft">
        <div className="relative max-w-md">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-text-muted" size={16} />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('admin:pharmacists.searchPlaceholder')}
            className="w-full pl-10 pr-4 py-2 rounded-xl border border-slate-200 text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-sky-400"
          />
        </div>
      </Card>

      {/* Table / Cards */}
      {loading ? (
        <div className="flex flex-col items-center justify-center py-20 gap-3">
          <Spinner size="lg" />
          <p className="text-xs text-text-muted">{t('admin:pharmacists.loading')}</p>
        </div>
      ) : data.users.length === 0 ? (
        <EmptyState
          icon={Stethoscope}
          title={t('admin:pharmacists.emptyTitle')}
          description={t('admin:pharmacists.emptyDescription', {
            status: t(`common:statuses.${activeTab}`, { defaultValue: activeTab }),
          })}
        />
      ) : (
        <div className="space-y-4">
          {/* Desktop Table View */}
          <div className="hidden lg:block overflow-hidden rounded-2xl border border-teal-900/10 bg-white shadow-soft">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-100  text-text-muted font-semibold text-xs">
                <tr>
                  <th className="px-5 py-3.5">{t('admin:pharmacists.table.pharmacist')}</th>
                  <th className="px-5 py-3.5">{t('admin:pharmacists.table.licenseNumber')}</th>
                  <th className="px-5 py-3.5">{t('admin:pharmacists.table.pharmacy')}</th>
                  <th className="px-5 py-3.5">{t('admin:pharmacists.table.registrationState')}</th>
                  <th className="px-5 py-3.5">{t('admin:pharmacists.table.experience')}</th>
                  <th className="px-5 py-3.5">{t('admin:pharmacists.table.status')}</th>
                  <th className="px-5 py-3.5 text-right">{t('admin:pharmacists.table.actions')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.users.map((item) => (
                  <tr key={item._id} className="hover:bg-slate-50/60 transition-colors">
                    <td className="px-5 py-4">
                      <p className="font-semibold text-text-heading text-sm">{item.name}</p>
                      <p className="text-text-muted text-xs">{item.email} • {item.phone}</p>
                    </td>
                    <td className="px-5 py-4 font-mono font-semibold text-teal-800">
                      {item.pharmacistProfile?.licenseNumber || t('admin:pharmacists.table.notAvailable')}
                    </td>
                    <td className="px-5 py-4 text-text-body">
                      {item.pharmacistProfile?.pharmacyName || t('admin:pharmacists.table.independent')}
                    </td>
                    <td className="px-5 py-4 text-text-body">
                      {item.pharmacistProfile?.registrationState || item.state || t('admin:pharmacists.table.notAvailable')}
                    </td>
                    <td className="px-5 py-4 text-text-body">
                      {t('admin:pharmacists.table.yearsCount', { count: item.pharmacistProfile?.experienceYears || 0 })}
                    </td>
                    <td className="px-5 py-4">
                      <Badge
                        color={
                          item.approvalStatus === 'approved'
                            ? 'success'
                            : item.approvalStatus === 'pending'
                            ? 'warning'
                            : 'danger'
                        }
                        className="capitalize"
                      >
                        {t(`common:statuses.${item.approvalStatus}`, { defaultValue: item.approvalStatus })}
                      </Badge>
                    </td>
                    <td className="px-5 py-4 text-right">
                      {item.approvalStatus === 'pending' ? (
                        <div className="flex justify-end gap-2">
                          <Button
                            variant="danger"
                            size="sm"
                            onClick={() => handleOpenAction(item, 'rejected')}
                          >
                            {t('admin:pharmacists.table.reject')}
                          </Button>
                          <Button
                            variant="primary"
                            size="sm"
                            onClick={() => handleOpenAction(item, 'approved')}
                          >
                            {t('admin:pharmacists.table.approve')}
                          </Button>
                        </div>
                      ) : (
                        <span className="text-xs text-text-muted">
                          {item.approvalStatus === 'approved'
                            ? t('admin:pharmacists.table.verified')
                            : t('admin:pharmacists.table.rejected')}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile Card List View */}
          <div className="lg:hidden space-y-3">
            {data.users.map((item) => (
              <Card key={item._id} className="p-5 space-y-3">
                <div className="flex justify-between items-start">
                  <div>
                    <h3 className="text-sm font-semibold text-text-heading">{item.name}</h3>
                    <p className="text-xs text-text-muted">
                      {t('admin:pharmacists.table.mobileLicense', {
                        license: item.pharmacistProfile?.licenseNumber || t('admin:pharmacists.table.notAvailable'),
                      })}
                    </p>
                  </div>
                  <Badge
                    color={
                      item.approvalStatus === 'approved'
                        ? 'success'
                        : item.approvalStatus === 'pending'
                        ? 'warning'
                        : 'danger'
                    }
                    className="capitalize text-xs"
                  >
                    {t(`common:statuses.${item.approvalStatus}`, { defaultValue: item.approvalStatus })}
                  </Badge>
                </div>
                <div className="text-xs text-text-body space-y-1">
                  <p>
                    {t('admin:pharmacists.table.mobilePharmacy', {
                      pharmacy: item.pharmacistProfile?.pharmacyName || t('admin:pharmacists.table.independent'),
                    })}
                  </p>
                  <p>
                    {t('admin:pharmacists.table.mobileState', {
                      state: item.pharmacistProfile?.registrationState || t('admin:pharmacists.table.notAvailable'),
                    })}
                  </p>
                </div>
                {item.approvalStatus === 'pending' && (
                  <div className="flex gap-2 pt-2 border-t border-slate-100">
                    <Button
                      variant="danger"
                      size="sm"
                      onClick={() => handleOpenAction(item, 'rejected')}
                      className="flex-1"
                    >
                      {t('admin:pharmacists.table.reject')}
                    </Button>
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() => handleOpenAction(item, 'approved')}
                      className="flex-1"
                    >
                      {t('admin:pharmacists.table.approve')}
                    </Button>
                  </div>
                )}
              </Card>
            ))}
          </div>

          {/* Pagination */}
          {data.totalPages > 1 && (
            <div className="flex items-center justify-between p-4 bg-white rounded-2xl border border-slate-200">
              <span className="text-xs text-text-muted">
                {t('admin:pharmacists.pagination.summary', { page: data.page, totalPages: data.totalPages, total: data.total })}
              </span>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={data.page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  <ChevronLeft size={16} />
                  {t('admin:pharmacists.pagination.prev')}
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={data.page >= data.totalPages}
                  onClick={() => setPage((p) => p + 1)}
                >
                  {t('admin:pharmacists.pagination.next')}
                  <ChevronRight size={16} />
                </Button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Review Modal */}
      <Modal
        isOpen={Boolean(selectedUser)}
        onClose={() => setSelectedUser(null)}
        title={actionType === 'approved' ? t('admin:pharmacists.modal.approveTitle') : t('admin:pharmacists.modal.rejectTitle')}
      >
        <div className="space-y-4">
          <p className="text-xs sm:text-sm text-text-body leading-relaxed">
            {actionType === 'approved'
              ? t('admin:pharmacists.modal.approveBody', {
                  name: selectedUser?.name,
                  license: selectedUser?.pharmacistProfile?.licenseNumber || t('admin:pharmacists.table.notAvailable'),
                })
              : t('admin:pharmacists.modal.rejectBody', { name: selectedUser?.name })}
          </p>

          <div>
            <label className="block text-xs font-semibold  text-text-heading mb-1.5">
              {t('admin:pharmacists.modal.noteLabel')} {actionType === 'rejected' ? t('admin:pharmacists.modal.noteRequiredSuffix') : ''}
            </label>
            <textarea
              rows={3}
              value={reviewNote}
              onChange={(e) => setReviewNote(e.target.value)}
              placeholder={t('admin:pharmacists.modal.placeholder')}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs text-text-heading focus:outline-none focus:ring-2 focus:ring-sky-400"
            />
            {actionType === 'rejected' && (
              <span className="text-xs text-text-muted">{t('admin:pharmacists.modal.charCount', { count: reviewNote.length })}</span>
            )}
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <Button variant="ghost" onClick={() => setSelectedUser(null)}>
              {t('admin:pharmacists.modal.cancel')}
            </Button>
            <Button
              variant={actionType === 'approved' ? 'primary' : 'danger'}
              loading={actionLoading}
              onClick={handleConfirmReview}
            >
              {actionType === 'approved' ? t('admin:pharmacists.modal.confirmApproval') : t('admin:pharmacists.modal.confirmRejection')}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}


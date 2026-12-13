import { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import {
  Building2,
  Search,
  Filter,
  CheckCircle2,
  XCircle,
  Clock,
  Eye,
  FileText,
  MapPin,
  ExternalLink,
  ChevronLeft,
  ChevronRight,
  ShieldCheck,
  AlertCircle,
} from 'lucide-react';
import Card from '../../components/ui/Card';
import Badge from '../../components/ui/Badge';
import Button from '../../components/ui/Button';
import Spinner from '../../components/ui/Spinner';
import EmptyState from '../../components/ui/EmptyState';
import Drawer from '../../components/ui/Drawer';
import Modal from '../../components/ui/Modal';
import {
  getAdminOrganizations,
  getAdminOrganizationById,
  reviewOrganization,
} from '../../api/admin.api';
import { getDocumentBlob } from '../../api/organization.api';
import { useDebounce } from '../../hooks/useDebounce';
import PreviewSwitch from '../../components/maps/PreviewSwitch';
import usePageMeta from '../../hooks/usePageMeta';
import { getApiErrorMessage } from '../../utils/apiError';
import { getIntlLocale } from '../../i18n';

export default function AdminOrganizations() {
  const { t, i18n } = useTranslation(['admin', 'common']);
  usePageMeta({ title: t('admin:organizations.pageTitle'), noIndex: true });
  const intlLocale = getIntlLocale(i18n.language);
  const [searchParams, setSearchParams] = useSearchParams();
  const initialStatus = searchParams.get('status') || 'pending';

  const [activeTab, setActiveTab] = useState(initialStatus);
  const [selectedType, setSelectedType] = useState('');
  const [search, setSearch] = useState(searchParams.get('search') || '');
  const debouncedSearch = useDebounce(search, 400);

  const [page, setPage] = useState(1);
  const [data, setData] = useState({ organizations: [], total: 0, totalPages: 1, counts: {} });
  const [loading, setLoading] = useState(true);

  // Drawer & detail inspection state
  const [selectedOrgId, setSelectedOrgId] = useState(null);
  const [detailOrg, setDetailOrg] = useState(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  // Review decision modals
  const [rejectModalOpen, setRejectModalOpen] = useState(false);
  const [verifyModalOpen, setVerifyModalOpen] = useState(false);
  const [rejectReason, setRejectReason] = useState('');
  const [actionLoading, setActionLoading] = useState(false);

  const fetchOrganizations = async () => {
    setLoading(true);
    try {
      const res = await getAdminOrganizations({
        status: activeTab,
        type: selectedType || undefined,
        search: debouncedSearch || undefined,
        page,
        limit: 10,
      });
      if (res?.success) {
        setData(res.data);
      }
    } catch (err) {
      toast.error(getApiErrorMessage(err, t('admin:organizations.toasts.loadError')));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchOrganizations();
  }, [activeTab, selectedType, debouncedSearch, page]);

  // Open organization detail drawer
  const handleOpenDetail = async (orgId) => {
    setSelectedOrgId(orgId);
    setLoadingDetail(true);
    try {
      const res = await getAdminOrganizationById(orgId);
      if (res?.success) {
        setDetailOrg(res.data.organization);
      }
    } catch (err) {
      toast.error(getApiErrorMessage(err, t('admin:organizations.toasts.detailError')));
    } finally {
      setLoadingDetail(false);
    }
  };

  // View document as blob
  const handleViewDoc = async (orgId, docId) => {
    try {
      const blob = await getDocumentBlob(orgId, docId);
      const url = URL.createObjectURL(blob);
      window.open(url, '_blank');
    } catch {
      toast.error(t('admin:organizations.toasts.docError'));
    }
  };

  // Handle Verify Org
  const handleConfirmVerify = async () => {
    setActionLoading(true);
    try {
      await reviewOrganization(detailOrg._id, {
        decision: 'verified',
        note: t('admin:organizations.verifyModal.defaultNote'),
      });
      toast.success(t('admin:organizations.toasts.verifySuccess', { name: detailOrg.name }));
      setVerifyModalOpen(false);
      handleOpenDetail(detailOrg._id);
      fetchOrganizations();
    } catch (err) {
      toast.error(getApiErrorMessage(err, t('admin:organizations.toasts.verifyError')));
    } finally {
      setActionLoading(false);
    }
  };

  // Handle Reject Org
  const handleConfirmReject = async () => {
    if (!rejectReason || rejectReason.trim().length < 10) {
      toast.error(t('admin:organizations.toasts.rejectMinLength'));
      return;
    }

    setActionLoading(true);
    try {
      await reviewOrganization(detailOrg._id, {
        decision: 'rejected',
        note: rejectReason.trim(),
      });
      toast.success(t('admin:organizations.toasts.rejectSuccess', { name: detailOrg.name }));
      setRejectModalOpen(false);
      setRejectReason('');
      handleOpenDetail(detailOrg._id);
      fetchOrganizations();
    } catch (err) {
      toast.error(getApiErrorMessage(err, t('admin:organizations.toasts.rejectError')));
    } finally {
      setActionLoading(false);
    }
  };

  const counts = data.counts || {};

  const tabs = [
    { id: 'pending', label: t('admin:organizations.tabs.pending'), count: counts.pending ?? 0, color: 'amber' },
    { id: 'verified', label: t('admin:organizations.tabs.verified'), count: counts.verified ?? 0, color: 'teal' },
    { id: 'rejected', label: t('admin:organizations.tabs.rejected'), count: counts.rejected ?? 0, color: 'rose' },
    { id: 'all', label: t('admin:organizations.tabs.all'), count: counts.all ?? 0, color: 'slate' },
  ];

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-medium text-text-heading">
            {t('admin:organizations.title')}
          </h1>
          <p className="text-xs sm:text-sm text-text-muted mt-0.5">
            {t('admin:organizations.subtitle')}
          </p>
        </div>
      </div>

      {/* Status Tabs */}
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
                  ? 'bg-teal-700 text-white shadow-soft'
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

      {/* Filter Toolbar */}
      <Card className="p-4 bg-white shadow-soft flex flex-col sm:flex-row gap-3 items-center justify-between">
        <div className="relative w-full sm:w-80">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-text-muted" size={16} />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('admin:organizations.searchPlaceholder')}
            className="w-full pl-10 pr-4 py-2 rounded-xl border border-slate-200 text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-teal-400"
          />
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          <Filter size={16} className="text-text-muted" />
          <select
            aria-label={t('admin:organizations.filterAria')}
            value={selectedType}
            onChange={(e) => {
              setSelectedType(e.target.value);
              setPage(1);
            }}
            className="px-3 py-2 rounded-xl border border-slate-200 text-xs sm:text-sm bg-white focus:outline-none focus:ring-2 focus:ring-teal-400"
          >
            <option value="">{t('admin:organizations.categories.all')}</option>
            <option value="ngo">{t('admin:organizations.categories.ngo')}</option>
            <option value="charitable_clinic">{t('admin:organizations.categories.charitable_clinic')}</option>
          </select>
        </div>
      </Card>

      {/* Organizations Table / Card List */}
      {loading ? (
        <div className="flex flex-col items-center justify-center py-20 gap-3">
          <Spinner size="lg" />
          <p className="text-xs text-text-muted">{t('admin:organizations.loading')}</p>
        </div>
      ) : data.organizations.length === 0 ? (
        <EmptyState
          icon={Building2}
          title={t('admin:organizations.emptyTitle')}
          description={t('admin:organizations.emptyDescription', {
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
                  <th className="px-5 py-3.5">{t('admin:organizations.table.organization')}</th>
                  <th className="px-5 py-3.5">{t('admin:organizations.table.category')}</th>
                  <th className="px-5 py-3.5">{t('admin:organizations.table.location')}</th>
                  <th className="px-5 py-3.5">{t('admin:organizations.table.contactPerson')}</th>
                  <th className="px-5 py-3.5">{t('admin:organizations.table.documents')}</th>
                  <th className="px-5 py-3.5">{t('admin:organizations.table.status')}</th>
                  <th className="px-5 py-3.5 text-right">{t('admin:organizations.table.actions')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.organizations.map((item) => (
                  <tr
                    key={item._id}
                    onClick={() => handleOpenDetail(item._id)}
                    className="hover:bg-teal-50/40 transition-colors cursor-pointer"
                  >
                    <td className="px-5 py-4">
                      <p className="font-semibold text-text-heading text-sm">{item.name}</p>
                      <p className="text-text-muted text-xs">{t('admin:organizations.table.regPrefix', { reg: item.registrationNumber })}</p>
                    </td>
                    <td className="px-5 py-4">
                      <Badge color="info" className="capitalize text-xs">
                        {t(`admin:organizations.categories.${item.type}`, { defaultValue: item.type?.replace('_', ' ') })}
                      </Badge>
                    </td>
                    <td className="px-5 py-4 text-text-body">
                      {item.city}, {item.state}
                    </td>
                    <td className="px-5 py-4 text-text-body">
                      <p className="font-semibold">{item.contactPerson}</p>
                      <p className="text-text-muted text-xs">{item.phone}</p>
                    </td>
                    <td className="px-5 py-4">
                      <span className="inline-flex items-center gap-1 font-semibold text-teal-800 bg-teal-50 px-2 py-0.5 rounded-md">
                        <FileText size={12} />
                        {t('admin:organizations.table.filesCount', { count: item.documents?.length || 0 })}
                      </span>
                    </td>
                    <td className="px-5 py-4">
                      <Badge
                        color={
                          item.verificationStatus === 'verified'
                            ? 'success'
                            : item.verificationStatus === 'pending'
                            ? 'warning'
                            : 'danger'
                        }
                        className="capitalize"
                      >
                        {t(`common:statuses.${item.verificationStatus}`, { defaultValue: item.verificationStatus })}
                      </Badge>
                    </td>
                    <td className="px-5 py-4 text-right">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleOpenDetail(item._id);
                        }}
                      >
                        {t('admin:organizations.table.inspect')}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile Card List View */}
          <div className="lg:hidden space-y-3">
            {data.organizations.map((item) => (
              <Card
                key={item._id}
                onClick={() => handleOpenDetail(item._id)}
                className="p-5 space-y-3 hover:border-teal-300 transition-colors cursor-pointer"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-text-heading">{item.name}</h3>
                    <p className="text-xs text-text-muted">{t('admin:organizations.table.regPrefix', { reg: item.registrationNumber })}</p>
                  </div>
                  <Badge
                    color={
                      item.verificationStatus === 'verified'
                        ? 'success'
                        : item.verificationStatus === 'pending'
                        ? 'warning'
                        : 'danger'
                    }
                    className="capitalize text-xs"
                  >
                    {t(`common:statuses.${item.verificationStatus}`, { defaultValue: item.verificationStatus })}
                  </Badge>
                </div>
                <div className="text-xs text-text-muted flex items-center justify-between pt-2 border-t border-slate-100">
                  <span>{item.city}, {item.state}</span>
                  <span>{t('admin:organizations.table.documentsCount', { count: item.documents?.length || 0 })}</span>
                </div>
              </Card>
            ))}
          </div>

          {/* Pagination Controls */}
          {data.totalPages > 1 && (
            <div className="flex items-center justify-between p-4 bg-white rounded-2xl border border-slate-200">
              <span className="text-xs text-text-muted">
                {t('admin:organizations.pagination.summary', { page: data.page, totalPages: data.totalPages, total: data.total })}
              </span>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={data.page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  <ChevronLeft size={16} />
                  {t('admin:organizations.pagination.prev')}
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={data.page >= data.totalPages}
                  onClick={() => setPage((p) => p + 1)}
                >
                  {t('admin:organizations.pagination.next')}
                  <ChevronRight size={16} />
                </Button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Organization Inspection Side Drawer */}
      <Drawer
        isOpen={Boolean(selectedOrgId)}
        onClose={() => {
          setSelectedOrgId(null);
          setDetailOrg(null);
        }}
        title={detailOrg?.name || t('admin:organizations.drawer.defaultTitle')}
        subtitle={detailOrg ? t('admin:organizations.drawer.subtitle', {
          category: t(`admin:organizations.categories.${detailOrg.type}`, { defaultValue: detailOrg.type?.replace('_', ' ').toUpperCase() }),
          reg: detailOrg.registrationNumber,
        }) : ''}
        width="max-w-2xl"
      >
        {loadingDetail || !detailOrg ? (
          <div className="flex flex-col items-center justify-center py-20 gap-3">
            <Spinner size="lg" />
            <p className="text-xs text-text-muted">{t('admin:organizations.drawer.loading')}</p>
          </div>
        ) : (
          <div className="space-y-6">
            {/* Action Bar for Pending Organization */}
            {detailOrg.verificationStatus === 'pending' && (
              <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 flex flex-col sm:flex-row items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold text-amber-900">{t('admin:organizations.drawer.actionRequiredTitle')}</p>
                  <p className="text-xs text-amber-700">{t('admin:organizations.drawer.actionRequiredDesc')}</p>
                </div>
                <div className="flex items-center gap-2 w-full sm:w-auto">
                  <Button
                    variant="danger"
                    size="sm"
                    onClick={() => setRejectModalOpen(true)}
                    className="flex-1 sm:flex-none"
                  >
                    {t('admin:organizations.drawer.reject')}
                  </Button>
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => setVerifyModalOpen(true)}
                    className="flex-1 sm:flex-none"
                  >
                    {t('admin:organizations.drawer.verifyOrganization')}
                  </Button>
                </div>
              </div>
            )}

            {/* Current Status Badge */}
            <div className="flex items-center justify-between p-3.5 rounded-xl bg-slate-50 border border-slate-200">
              <span className="text-xs text-text-muted font-medium">{t('admin:organizations.drawer.verificationStatus')}</span>
              <Badge
                color={
                  detailOrg.verificationStatus === 'verified'
                    ? 'success'
                    : detailOrg.verificationStatus === 'pending'
                    ? 'warning'
                    : 'danger'
                }
                className="capitalize text-xs font-semibold"
              >
                {t(`common:statuses.${detailOrg.verificationStatus}`, { defaultValue: detailOrg.verificationStatus })}
              </Badge>
            </div>

            {/* Map Preview */}
            <div className="space-y-2">
              <label className="block text-xs font-semibold  text-text-heading">
                {t('admin:organizations.drawer.mapHeading')}
              </label>
              {detailOrg.location?.coordinates && detailOrg.location.coordinates[0] !== 0 ? (
                <PreviewSwitch
                  value={{
                    lat: detailOrg.location.coordinates[1],
                    lng: detailOrg.location.coordinates[0],
                  }}
                  height="h-56"
                  title={t('admin:organizations.drawer.mapPreviewTitle', { name: detailOrg.name || t('admin:matching.mapTab.orgFallback') })}
                />
              ) : (
                <div className="h-56 rounded-2xl border border-slate-200 bg-slate-50 flex items-center justify-center text-xs text-text-muted">
                  {t('admin:organizations.drawer.mapEmpty')}
                </div>
              )}
              <p className="text-xs text-text-muted">
                {[
                  detailOrg.address,
                  detailOrg.area,
                  detailOrg.city,
                  detailOrg.district,
                  detailOrg.state,
                ]
                  .filter(Boolean)
                  .join(', ')}{' '}
                {detailOrg.pincode ? `- ${detailOrg.pincode}` : ''}
              </p>
            </div>

            {/* Organization Info Grid */}
            <div className="space-y-3">
              <label className="block text-xs font-semibold  text-text-heading">
                {t('admin:organizations.drawer.profileHeading')}
              </label>
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2 text-xs text-text-body">
                <p><strong>{t('admin:organizations.drawer.contactPersonLabel')}</strong> {detailOrg.contactPerson}</p>
                <p><strong>{t('admin:organizations.drawer.officialEmailLabel')}</strong> {detailOrg.email}</p>
                <p><strong>{t('admin:organizations.drawer.officialPhoneLabel')}</strong> {detailOrg.phone}</p>
                <p><strong>{t('admin:organizations.drawer.beneficiariesLabel')}</strong> {detailOrg.beneficiariesPerMonth || t('admin:organizations.drawer.notAvailable')}</p>
                <p><strong>{t('admin:organizations.drawer.operatingHoursLabel')}</strong> {detailOrg.operatingHours || t('admin:organizations.drawer.notAvailable')}</p>
                {detailOrg.website && (
                  <p>
                    <strong>{t('admin:organizations.drawer.websiteLabel')}</strong>{' '}
                    <a
                      href={detailOrg.website}
                      target="_blank"
                      rel="noreferrer"
                      className="text-teal-700 underline font-semibold inline-flex items-center gap-1"
                    >
                      {detailOrg.website}
                      <ExternalLink size={11} />
                    </a>
                  </p>
                )}
                {detailOrg.description && (
                  <p className="pt-2 border-t border-slate-200/80 leading-relaxed">
                    <strong>{t('admin:organizations.drawer.missionLabel')}</strong> {detailOrg.description}
                  </p>
                )}
              </div>
            </div>

            {/* Uploaded Documents List with in-app viewer */}
            <div className="space-y-3">
              <label className="block text-xs font-semibold  text-text-heading">
                {t('admin:organizations.drawer.documentsHeading', { count: detailOrg.documents?.length || 0 })}
              </label>

              {(!detailOrg.documents || detailOrg.documents.length === 0) ? (
                <p className="text-xs text-text-muted">{t('admin:organizations.drawer.noDocuments')}</p>
              ) : (
                <div className="space-y-2">
                  {detailOrg.documents.map((doc) => (
                    <div
                      key={doc._id}
                      className="p-3.5 rounded-xl border border-slate-200 bg-white shadow-soft flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-lg bg-teal-50 text-teal-700 flex items-center justify-center">
                          <FileText size={18} />
                        </div>
                        <div>
                          <p className="text-xs font-semibold text-text-heading">{doc.originalName}</p>
                          <p className="text-xs text-text-muted capitalize">
                            {doc.type.replace(/_/g, ' ')} • {t('admin:organizations.drawer.sizeKb', { size: (doc.size / 1024).toFixed(1) })}
                          </p>
                        </div>
                      </div>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => handleViewDoc(detailOrg._id, doc._id)}
                      >
                        <Eye size={14} className="mr-1" />
                        {t('admin:organizations.drawer.viewDocument')}
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Review History Timeline */}
            <div className="space-y-3 pt-2">
              <label className="block text-xs font-semibold  text-text-heading">
                {t('admin:organizations.drawer.historyHeading')}
              </label>

              {(!detailOrg.reviewHistory || detailOrg.reviewHistory.length === 0) ? (
                <p className="text-xs text-text-muted">{t('admin:organizations.drawer.noHistory')}</p>
              ) : (
                <div className="space-y-2">
                  {detailOrg.reviewHistory.map((rev, idx) => (
                    <div
                      key={idx}
                      className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1"
                    >
                      <div className="flex justify-between items-center">
                        <Badge
                          color={rev.decision === 'verified' ? 'success' : 'danger'}
                          className="capitalize text-xs"
                        >
                          {t(`common:statuses.${rev.decision}`, { defaultValue: rev.decision })}
                        </Badge>
                        <span className="text-xs text-text-muted">
                          {new Date(rev.at).toLocaleString(intlLocale, { timeZone: 'Asia/Kolkata' })}
                        </span>
                      </div>
                      <p className="text-text-muted">
                        {t('admin:organizations.drawer.reviewerLabel', {
                          name: rev.reviewerId?.name || t('admin:organizations.drawer.reviewerFallback'),
                        })}
                      </p>
                      {rev.note && <p className="text-slate-700 font-medium">{`"${rev.note}"`}</p>}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </Drawer>

      {/* Verify Confirmation Modal */}
      <Modal
        isOpen={verifyModalOpen}
        onClose={() => setVerifyModalOpen(false)}
        title={t('admin:organizations.verifyModal.title')}
      >
        <div className="space-y-4">
          <p className="text-xs sm:text-sm text-text-body leading-relaxed">
            {t('admin:organizations.verifyModal.body', { name: detailOrg?.name })}
          </p>
          <div className="flex justify-end gap-3 pt-2">
            <Button variant="ghost" onClick={() => setVerifyModalOpen(false)}>
              {t('admin:organizations.verifyModal.cancel')}
            </Button>
            <Button variant="primary" loading={actionLoading} onClick={handleConfirmVerify}>
              {t('admin:organizations.verifyModal.confirm')}
            </Button>
          </div>
        </div>
      </Modal>

      {/* Reject Confirmation Modal with Required Note */}
      <Modal
        isOpen={rejectModalOpen}
        onClose={() => setRejectModalOpen(false)}
        title={t('admin:organizations.rejectModal.title')}
      >
        <div className="space-y-4">
          <p className="text-xs text-text-body leading-relaxed">
            {t('admin:organizations.rejectModal.body', { name: detailOrg?.name })}
          </p>

          <div>
            <label className="block text-xs font-semibold  text-text-heading mb-1.5">
              {t('admin:organizations.rejectModal.noteLabel')}
            </label>
            <textarea
              rows={4}
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder={t('admin:organizations.rejectModal.placeholder')}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs text-text-heading placeholder:text-text-muted focus:outline-none focus:ring-2 focus:ring-rose-400"
            />
            <span className="text-xs text-text-muted">{t('admin:organizations.rejectModal.charCount', { count: rejectReason.length })}</span>
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <Button variant="ghost" onClick={() => setRejectModalOpen(false)}>
              {t('admin:organizations.rejectModal.cancel')}
            </Button>
            <Button variant="danger" loading={actionLoading} onClick={handleConfirmReject}>
              {t('admin:organizations.rejectModal.confirm')}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}


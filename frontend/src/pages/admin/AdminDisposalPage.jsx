import { useState, useEffect, useCallback } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import {
  MapPin,
  Plus,
  Edit3,
  Trash2,
  AlertTriangle,
  CheckCircle2,
  Recycle,
} from 'lucide-react';
import Card from '../../components/ui/Card';
import Badge from '../../components/ui/Badge';
import Button from '../../components/ui/Button';
import StatCard from '../../components/ui/StatCard';
import Modal from '../../components/ui/Modal';
import Spinner from '../../components/ui/Spinner';
import LocationPickerSwitch from '../../components/maps/LocationPickerSwitch';
import usePageMeta from '../../hooks/usePageMeta';
import useOnlineStatus from '../../hooks/useOnlineStatus';
import { formatDateIST, formatDateTimeIST } from '../../utils/format';
import { getApiErrorMessage } from '../../utils/apiError';
import {
  getAdminDisposalPoints,
  createAdminDisposalPoint,
  updateAdminDisposalPoint,
  deleteAdminDisposalPoint,
  getAdminDisposalSummary,
} from '../../api/disposal.api';
import api from '../../api/axios';

const POINT_TYPES = ['pharmacy', 'hospital', 'clinic', 'municipal', 'ngo', 'other'];
const POINT_STATUSES = ['active', 'inactive'];

const createEmptyForm = () => ({
  name: '',
  type: 'pharmacy',
  address: '',
  city: '',
  district: '',
  state: '',
  pincode: '',
  lat: '18.5204',
  lng: '73.8567',
  openingHours: '',
  notes: '',
  contact: '',
  status: 'active',
  verificationNotes: '',
  optedInOrganizationId: '',
  lastVerifiedAt: new Date().toISOString().slice(0, 10),
});

export default function AdminDisposalPage() {
  const { t } = useTranslation(['admin', 'common']);
  const location = useLocation();
  const navigate = useNavigate();
  const isOnline = useOnlineStatus();

  const initialTab = location.pathname === '/admin/disposal' ? 'records' : 'points';
  const [activeTab, setActiveTab] = useState(initialTab);

  useEffect(() => {
    if (location.pathname === '/admin/disposal') {
      setActiveTab('records');
    } else if (location.pathname === '/admin/disposal-points') {
      setActiveTab('points');
    }
  }, [location.pathname]);

  usePageMeta({ title: t('admin:disposal.pageTitle'), noIndex: true });

  // Points state
  const [pointsLoading, setPointsLoading] = useState(true);
  const [points, setPoints] = useState([]);
  const [pointStats, setPointStats] = useState({
    totalAll: 0,
    activeCount: 0,
    staleCount: 0,
    staleDays: 180,
  });
  const [statusFilter, setStatusFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [staleOnly, setStaleOnly] = useState(false);

  // Modal form state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingPoint, setEditingPoint] = useState(null);
  const [form, setForm] = useState(createEmptyForm);
  const [savingPoint, setSavingPoint] = useState(false);
  const [verifiedOrgs, setVerifiedOrgs] = useState([]);

  // Records summary state
  const [recordsLoading, setRecordsLoading] = useState(true);
  const [counts, setCounts] = useState({
    totalPoints: 0,
    activePoints: 0,
    stalePointsCount: 0,
    totalRecords: 0,
    donorRecordsCount: 0,
    orgRecordsCount: 0,
    pendingEligibleCount: 0,
  });
  const [records, setRecords] = useState([]);
  const [actorFilter, setActorFilter] = useState('');

  const loadPoints = useCallback(async () => {
    setPointsLoading(true);
    try {
      const params = { limit: 30 };
      if (statusFilter) params.status = statusFilter;
      if (typeFilter) params.type = typeFilter;
      if (staleOnly) params.staleOnly = true;
      const res = await getAdminDisposalPoints(params);
      setPoints(res?.data?.points || []);
      setPointStats(
        res?.data?.stats || { totalAll: 0, activeCount: 0, staleCount: 0, staleDays: 180 }
      );
    } catch (err) {
      toast.error(getApiErrorMessage(err, t('admin:disposal.loadPointsErr')));
    } finally {
      setPointsLoading(false);
    }
  }, [statusFilter, typeFilter, staleOnly, t]);

  const loadSummary = useCallback(async () => {
    setRecordsLoading(true);
    try {
      const params = { limit: 30 };
      if (actorFilter) params.actorType = actorFilter;
      const res = await getAdminDisposalSummary(params);
      setCounts(res?.data?.counts || {});
      setRecords(res?.data?.records || []);
    } catch (err) {
      toast.error(getApiErrorMessage(err, t('admin:disposal.loadSummaryErr')));
    } finally {
      setRecordsLoading(false);
    }
  }, [actorFilter, t]);

  useEffect(() => {
    loadPoints();
    loadSummary();
  }, [loadPoints, loadSummary]);

  const ensureVerifiedOrgsLoaded = async () => {
    if (verifiedOrgs.length > 0) return;
    try {
      const res = await api.get('/admin/organizations', {
        params: { status: 'verified', limit: 50 },
      });
      setVerifiedOrgs(res?.data?.data?.organizations || []);
    } catch {
      setVerifiedOrgs([]);
    }
  };

  const openCreateModal = () => {
    setEditingPoint(null);
    setForm(createEmptyForm());
    setModalOpen(true);
    ensureVerifiedOrgsLoaded();
  };

  const openEditModal = (pt) => {
    setEditingPoint(pt);
    setForm({
      name: pt.name || '',
      type: pt.type || 'pharmacy',
      address: pt.address || '',
      city: pt.city || '',
      district: pt.district || '',
      state: pt.state || '',
      pincode: pt.pincode || '',
      lat: String(pt.location?.lat ?? '18.5204'),
      lng: String(pt.location?.lng ?? '73.8567'),
      openingHours: pt.openingHours || '',
      notes: pt.notes || '',
      contact: pt.contact || '',
      status: pt.status || 'active',
      verificationNotes: pt.verificationNotes || '',
      optedInOrganizationId: pt.optedInOrganizationId || '',
      lastVerifiedAt: pt.lastVerifiedAt
        ? new Date(pt.lastVerifiedAt).toISOString().slice(0, 10)
        : new Date().toISOString().slice(0, 10),
    });
    setModalOpen(true);
    ensureVerifiedOrgsLoaded();
  };

  const handleSavePoint = async (e) => {
    e.preventDefault();
    setSavingPoint(true);
    try {
      const payload = {
        name: form.name.trim(),
        type: form.type,
        address: form.address.trim(),
        city: form.city.trim(),
        district: form.district.trim(),
        state: form.state.trim(),
        pincode: form.pincode.trim(),
        location: { lat: Number(form.lat), lng: Number(form.lng) },
        openingHours: form.openingHours.trim(),
        notes: form.notes.trim(),
        contact: form.contact.trim(),
        status: form.status,
        verificationNotes: form.verificationNotes.trim(),
        optedInOrganizationId: form.optedInOrganizationId || undefined,
        lastVerifiedAt: form.lastVerifiedAt ? new Date(form.lastVerifiedAt).toISOString() : undefined,
      };
      if (editingPoint) {
        await updateAdminDisposalPoint(editingPoint._id, payload);
        toast.success(t('admin:disposal.pointUpdated'));
      } else {
        await createAdminDisposalPoint(payload);
        toast.success(t('admin:disposal.pointCreated'));
      }
      setModalOpen(false);
      await Promise.all([loadPoints(), loadSummary()]);
    } catch (err) {
      toast.error(getApiErrorMessage(err, t('admin:disposal.savePointErr')));
    } finally {
      setSavingPoint(false);
    }
  };

  const handleMarkVerifiedToday = async (pt) => {
    try {
      await updateAdminDisposalPoint(pt._id, {
        lastVerifiedAt: new Date().toISOString(),
      });
      toast.success(t('admin:disposal.verifiedTodayToast'));
      await Promise.all([loadPoints(), loadSummary()]);
    } catch (err) {
      toast.error(getApiErrorMessage(err, t('admin:disposal.savePointErr')));
    }
  };

  const handleDeletePoint = async (pt) => {
    try {
      await deleteAdminDisposalPoint(pt._id);
      toast.success(t('admin:disposal.pointDeleted'));
      await Promise.all([loadPoints(), loadSummary()]);
    } catch (err) {
      toast.error(getApiErrorMessage(err, t('admin:disposal.deletePointErr')));
    }
  };

  const switchTab = (tab) => {
    setActiveTab(tab);
    navigate(tab === 'records' ? '/admin/disposal' : '/admin/disposal-points', { replace: true });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-semibold text-[#171717] tracking-[-0.015em]">
            {t('admin:disposal.title')}
          </h1>
          <p className="text-sm text-[#525252] mt-1">{t('admin:disposal.subtitle')}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-neutral-900/10 bg-[#F4F4F5] p-1">
            <button
              type="button"
              onClick={() => switchTab('points')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                activeTab === 'points'
                  ? 'bg-white text-[#171717] shadow-sm'
                  : 'text-[#525252] hover:text-[#171717]'
              }`}
            >
              {t('admin:disposal.tabs.points')}
            </button>
            <button
              type="button"
              onClick={() => switchTab('records')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                activeTab === 'records'
                  ? 'bg-white text-[#171717] shadow-sm'
                  : 'text-[#525252] hover:text-[#171717]'
              }`}
            >
              {t('admin:disposal.tabs.records')}
            </button>
          </div>

          {activeTab === 'points' && (
            <Button size="sm" variant="primary" disabled={!isOnline} onClick={openCreateModal}>
              <Plus size={14} aria-hidden="true" />
              <span>{t('admin:disposal.addPointBtn')}</span>
            </Button>
          )}
        </div>
      </div>

      {activeTab === 'points' && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <StatCard label={t('admin:disposal.stats.totalPoints')} value={pointStats.totalAll} />
            <StatCard label={t('admin:disposal.stats.activePoints')} value={pointStats.activeCount} />
            <StatCard
              label={t('admin:disposal.stats.stalePoints', { days: pointStats.staleDays || 180 })}
              value={pointStats.staleCount}
            />
            <StatCard label={t('admin:disposal.stats.totalRecords')} value={counts.totalRecords || 0} />
          </div>

          <Card className="p-4 flex flex-wrap items-end gap-3">
            <div className="min-w-[150px] flex-1">
              <label
                htmlFor="admin-disp-status"
                className="block text-[11px] font-medium text-[#525252] mb-1"
              >
                {t('admin:disposal.filters.status')}
              </label>
              <select
                id="admin-disp-status"
                aria-label={t('admin:disposal.filters.status')}
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-lg border border-neutral-900/15 bg-white text-[#171717]"
              >
                <option value="">{t('admin:safety.filters.all')}</option>
                {POINT_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {t(`common:statuses.${s}`, { defaultValue: s })}
                  </option>
                ))}
              </select>
            </div>

            <div className="min-w-[150px] flex-1">
              <label
                htmlFor="admin-disp-type"
                className="block text-[11px] font-medium text-[#525252] mb-1"
              >
                {t('admin:disposal.filters.type')}
              </label>
              <select
                id="admin-disp-type"
                aria-label={t('admin:disposal.filters.type')}
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-lg border border-neutral-900/15 bg-white text-[#171717]"
              >
                <option value="">{t('admin:safety.filters.all')}</option>
                {POINT_TYPES.map((tp) => (
                  <option key={tp} value={tp}>
                    {t(`common:disposal.types.${tp}`)}
                  </option>
                ))}
              </select>
            </div>

            <label className="flex items-center gap-2 text-xs text-[#171717] pb-2 cursor-pointer">
              <input
                type="checkbox"
                checked={staleOnly}
                onChange={(e) => setStaleOnly(e.target.checked)}
                className="rounded border-slate-300 text-[#0F766E]"
              />
              <span>{t('admin:disposal.filters.staleOnly')}</span>
            </label>
          </Card>

          {pointsLoading ? (
            <Card className="p-10 flex justify-center">
              <Spinner size="md" />
            </Card>
          ) : points.length === 0 ? (
            <Card className="p-8 text-center text-sm text-[#525252]">
              {t('common:disposal.emptyState')}
            </Card>
          ) : (
            <div className="space-y-3">
              {points.map((pt) => (
                <Card key={pt._id} className="p-4">
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-sm font-semibold text-[#171717]">{pt.name}</h3>
                        <Badge color={pt.status === 'active' ? 'success' : 'neutral'} dot>
                          {t(`common:statuses.${pt.status}`, { defaultValue: pt.status })}
                        </Badge>
                        <Badge color="info">{t(`common:disposal.types.${pt.type}`)}</Badge>
                        {pt.needsReverification && (
                          <Badge color="warning">
                            <AlertTriangle size={11} aria-hidden="true" />
                            <span>
                              {t('admin:disposal.reverifyBadge', {
                                days: pt.daysSinceVerified,
                              })}
                            </span>
                          </Badge>
                        )}
                      </div>
                      <p className="text-xs text-[#525252] flex items-center gap-1.5">
                        <MapPin size={12} aria-hidden="true" />
                        <span>
                          {pt.address}, {pt.city}, {pt.state} - {pt.pincode}
                        </span>
                      </p>
                      <p className="text-xs text-[#404040]">
                        <strong>{t('admin:disposal.verifiedHowLabel')}:</strong> {pt.verificationNotes}
                      </p>
                      <p className="text-xs text-[#525252]">
                        {t('common:disposal.lastVerifiedLabel', {
                          date: formatDateIST(pt.lastVerifiedAt),
                        })}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {pt.needsReverification && (
                        <Button
                          size="xs"
                          variant="outline"
                          disabled={!isOnline}
                          onClick={() => handleMarkVerifiedToday(pt)}
                        >
                          <CheckCircle2 size={13} aria-hidden="true" />
                          <span>{t('admin:disposal.markVerifiedTodayBtn')}</span>
                        </Button>
                      )}
                      <Button
                        size="xs"
                        variant="secondary"
                        disabled={!isOnline}
                        onClick={() => openEditModal(pt)}
                      >
                        <Edit3 size={13} aria-hidden="true" />
                        <span>{t('common:actions.edit')}</span>
                      </Button>
                      <Button
                        size="xs"
                        variant="danger"
                        disabled={!isOnline}
                        onClick={() => handleDeletePoint(pt)}
                      >
                        <Trash2 size={13} aria-hidden="true" />
                        <span>{t('common:actions.delete')}</span>
                      </Button>
                    </div>
                  </div>
                </Card>
              ))}
            </div>
          )}
        </div>
      )}

      {activeTab === 'records' && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <StatCard
              label={t('admin:disposal.stats.totalRecords')}
              value={counts.totalRecords || 0}
            />
            <StatCard
              label={t('admin:disposal.stats.donorRecords')}
              value={counts.donorRecordsCount || 0}
            />
            <StatCard
              label={t('admin:disposal.stats.orgRecords')}
              value={counts.orgRecordsCount || 0}
            />
            <StatCard
              label={t('admin:disposal.stats.pendingEligible')}
              value={counts.pendingEligibleCount || 0}
            />
          </div>

          <Card className="p-4 flex flex-wrap items-end gap-3">
            <div className="min-w-[180px] max-w-xs flex-1">
              <label
                htmlFor="admin-disp-actor"
                className="block text-[11px] font-medium text-[#525252] mb-1"
              >
                {t('admin:disposal.filters.actorType')}
              </label>
              <select
                id="admin-disp-actor"
                aria-label={t('admin:disposal.filters.actorType')}
                value={actorFilter}
                onChange={(e) => setActorFilter(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-lg border border-neutral-900/15 bg-white text-[#171717]"
              >
                <option value="">{t('admin:safety.filters.all')}</option>
                <option value="donor">{t('common:roles.donor')}</option>
                <option value="organization">{t('common:roles.ngo')}</option>
              </select>
            </div>
          </Card>

          {recordsLoading ? (
            <Card className="p-10 flex justify-center">
              <Spinner size="md" />
            </Card>
          ) : records.length === 0 ? (
            <Card className="p-8 text-center text-sm text-[#525252]">
              <Recycle className="w-7 h-7 text-[#0F766E] mx-auto mb-2" aria-hidden="true" />
              {t('admin:disposal.emptyRecords')}
            </Card>
          ) : (
            <div className="space-y-3">
              {records.map((rec) => (
                <Card key={rec._id} className="p-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-semibold text-[#171717]">
                          {rec.recordCode}
                        </span>
                        <Badge color="neutral">{t('common:disposal.selfDeclaredBadge')}</Badge>
                        <Badge color="info">
                          {t(`common:disposal.methods.${rec.method}`, {
                            defaultValue: rec.method,
                          })}
                        </Badge>
                      </div>
                      <p className="text-xs text-[#404040]">
                        {rec.actorSummary?.label || '—'}
                        {rec.actorSummary?.city ? ` (${rec.actorSummary.city})` : ''} ·{' '}
                        {t('admin:disposal.itemsCountLabel', { count: rec.itemCount || 0 })}
                        {rec.disposalPointName ? ` · ${rec.disposalPointName}` : ''}
                      </p>
                      {rec.note && <p className="text-xs text-[#525252]">{rec.note}</p>}
                    </div>
                    <span className="text-xs text-[#525252] shrink-0">
                      {formatDateTimeIST(rec.declaredAt)}
                    </span>
                  </div>
                </Card>
              ))}
            </div>
          )}
        </div>
      )}

      <Modal
        isOpen={modalOpen}
        onClose={() => !savingPoint && setModalOpen(false)}
        title={
          editingPoint ? t('admin:disposal.modalEditTitle') : t('admin:disposal.modalCreateTitle')
        }
        maxWidth="max-w-2xl"
      >
        <form onSubmit={handleSavePoint} className="space-y-4">
          <LocationPickerSwitch
            value={
              Number.isFinite(Number(form.lat)) && Number.isFinite(Number(form.lng))
                ? { lat: Number(form.lat), lng: Number(form.lng) }
                : null
            }
            onChange={(loc) => {
              if (loc) {
                setForm((prev) => ({
                  ...prev,
                  lat: String(loc.lat),
                  lng: String(loc.lng),
                }));
              }
            }}
            onAddressResolved={(parts) => {
              if (!parts) return;
              setForm((prev) => ({
                ...prev,
                address: prev.address || parts.line1 || '',
                city: prev.city || parts.city || '',
                district: prev.district || parts.district || '',
                state: prev.state || parts.state || '',
                pincode: prev.pincode || parts.pincode || '',
              }));
            }}
            height="h-56"
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="dp-name" className="block text-xs font-medium text-[#171717] mb-1">
                {t('admin:disposal.form.name')}
              </label>
              <input
                id="dp-name"
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                className="w-full px-3 py-2 text-xs rounded-lg border border-neutral-900/15"
              />
            </div>

            <div>
              <label htmlFor="dp-type" className="block text-xs font-medium text-[#171717] mb-1">
                {t('admin:disposal.form.type')}
              </label>
              <select
                id="dp-type"
                aria-label={t('admin:disposal.form.type')}
                value={form.type}
                onChange={(e) => setForm((p) => ({ ...p, type: e.target.value }))}
                className="w-full px-3 py-2 text-xs rounded-lg border border-neutral-900/15 bg-white"
              >
                {POINT_TYPES.map((tp) => (
                  <option key={tp} value={tp}>
                    {t(`common:disposal.types.${tp}`)}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="dp-address" className="block text-xs font-medium text-[#171717] mb-1">
                {t('admin:disposal.form.address')}
              </label>
              <input
                id="dp-address"
                type="text"
                required
                value={form.address}
                onChange={(e) => setForm((p) => ({ ...p, address: e.target.value }))}
                className="w-full px-3 py-2 text-xs rounded-lg border border-neutral-900/15"
              />
            </div>

            <div>
              <label htmlFor="dp-city" className="block text-xs font-medium text-[#171717] mb-1">
                {t('admin:disposal.form.city')}
              </label>
              <input
                id="dp-city"
                type="text"
                required
                value={form.city}
                onChange={(e) => setForm((p) => ({ ...p, city: e.target.value }))}
                className="w-full px-3 py-2 text-xs rounded-lg border border-neutral-900/15"
              />
            </div>

            <div>
              <label htmlFor="dp-state" className="block text-xs font-medium text-[#171717] mb-1">
                {t('admin:disposal.form.state')}
              </label>
              <input
                id="dp-state"
                type="text"
                required
                value={form.state}
                onChange={(e) => setForm((p) => ({ ...p, state: e.target.value }))}
                className="w-full px-3 py-2 text-xs rounded-lg border border-neutral-900/15"
              />
            </div>

            <div>
              <label htmlFor="dp-pincode" className="block text-xs font-medium text-[#171717] mb-1">
                {t('admin:disposal.form.pincode')}
              </label>
              <input
                id="dp-pincode"
                type="text"
                required
                pattern="\d{6}"
                value={form.pincode}
                onChange={(e) => setForm((p) => ({ ...p, pincode: e.target.value }))}
                className="w-full px-3 py-2 text-xs rounded-lg border border-neutral-900/15"
              />
            </div>

            <div>
              <label htmlFor="dp-hours" className="block text-xs font-medium text-[#171717] mb-1">
                {t('admin:disposal.form.openingHours')}
              </label>
              <input
                id="dp-hours"
                type="text"
                value={form.openingHours}
                onChange={(e) => setForm((p) => ({ ...p, openingHours: e.target.value }))}
                placeholder={t('admin:disposal.form.openingHoursPlaceholder')}
                className="w-full px-3 py-2 text-xs rounded-lg border border-neutral-900/15"
              />
            </div>

            <div>
              <label htmlFor="dp-contact" className="block text-xs font-medium text-[#171717] mb-1">
                {t('admin:disposal.form.contact')}
              </label>
              <input
                id="dp-contact"
                type="text"
                value={form.contact}
                onChange={(e) => setForm((p) => ({ ...p, contact: e.target.value }))}
                className="w-full px-3 py-2 text-xs rounded-lg border border-neutral-900/15"
              />
            </div>

            <div>
              <label htmlFor="dp-status" className="block text-xs font-medium text-[#171717] mb-1">
                {t('admin:disposal.form.status')}
              </label>
              <select
                id="dp-status"
                aria-label={t('admin:disposal.form.status')}
                value={form.status}
                onChange={(e) => setForm((p) => ({ ...p, status: e.target.value }))}
                className="w-full px-3 py-2 text-xs rounded-lg border border-neutral-900/15 bg-white"
              >
                {POINT_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {t(`common:statuses.${s}`, { defaultValue: s })}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="dp-last-verified"
                className="block text-xs font-medium text-[#171717] mb-1"
              >
                {t('admin:disposal.form.lastVerifiedAt')}
              </label>
              <input
                id="dp-last-verified"
                type="date"
                required
                value={form.lastVerifiedAt}
                onChange={(e) => setForm((p) => ({ ...p, lastVerifiedAt: e.target.value }))}
                className="w-full px-3 py-2 text-xs rounded-lg border border-neutral-900/15"
              />
            </div>

            <div>
              <label htmlFor="dp-org" className="block text-xs font-medium text-[#171717] mb-1">
                {t('admin:disposal.form.optedInOrg')}
              </label>
              <select
                id="dp-org"
                aria-label={t('admin:disposal.form.optedInOrg')}
                value={form.optedInOrganizationId}
                onChange={(e) =>
                  setForm((p) => ({ ...p, optedInOrganizationId: e.target.value }))
                }
                className="w-full px-3 py-2 text-xs rounded-lg border border-neutral-900/15 bg-white"
              >
                <option value="">{t('admin:disposal.form.noOptedOrg')}</option>
                {verifiedOrgs.map((o) => (
                  <option key={o._id} value={o._id}>
                    {o.name} ({o.city})
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="dp-notes" className="block text-xs font-medium text-[#171717] mb-1">
                {t('admin:disposal.form.acceptedNotes')}
              </label>
              <input
                id="dp-notes"
                type="text"
                value={form.notes}
                onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))}
                className="w-full px-3 py-2 text-xs rounded-lg border border-neutral-900/15"
              />
            </div>

            <div className="sm:col-span-2">
              <label
                htmlFor="dp-ver-notes"
                className="block text-xs font-medium text-[#171717] mb-1"
              >
                {t('admin:disposal.form.verificationNotes')}
              </label>
              <input
                id="dp-ver-notes"
                type="text"
                required
                minLength={4}
                value={form.verificationNotes}
                onChange={(e) => setForm((p) => ({ ...p, verificationNotes: e.target.value }))}
                placeholder={t('admin:disposal.form.verificationNotesPlaceholder')}
                className="w-full px-3 py-2 text-xs rounded-lg border border-neutral-900/15"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={savingPoint}
              onClick={() => setModalOpen(false)}
            >
              {t('common:actions.cancel')}
            </Button>
            <Button type="submit" size="sm" variant="primary" loading={savingPoint}>
              {t('common:actions.save')}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

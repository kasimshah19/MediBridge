import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import {
  HeartHandshake,
  Layers,
  Search,
  Filter,
  AlertTriangle,
} from 'lucide-react';
import toast from 'react-hot-toast';
import {
  getMatchingSummary,
  getAdminClaims,
  cancelAdminClaim,
  getAdminRequirements,
  getOrganizationsMap,
} from '../../api/admin.api';
import Card from '../../components/ui/Card';
import Button from '../../components/ui/Button';
import Spinner from '../../components/ui/Spinner';
import EmptyState from '../../components/ui/EmptyState';
import SearchAssistChip from '../../components/ui/SearchAssistChip';
import Modal from '../../components/ui/Modal';
import ClaimStatusBadge from '../../components/matching/ClaimStatusBadge';
import DistanceBadge from '../../components/matching/DistanceBadge';
import UrgencyChip from '../../components/matching/UrgencyChip';
import MapViewSwitch from '../../components/maps/MapViewSwitch';
import usePageMeta from '../../hooks/usePageMeta';
import { getApiErrorMessage } from '../../utils/apiError';
import { getIntlLocale } from '../../i18n';

const TAB_KEYS = ['claims', 'requirements', 'map'];

export default function AdminMatching() {
  const { t, i18n } = useTranslation(['admin', 'common']);
  usePageMeta({ title: t('admin:matching.pageTitle'), noIndex: true });
  const intlLocale = getIntlLocale(i18n.language);
  const [activeTab, setActiveTab] = useState('claims');
  const [summary, setSummary] = useState(null);
  const [summaryLoading, setSummaryLoading] = useState(true);

  // Claims state
  const [claims, setClaims] = useState([]);
  const [claimsLoading, setClaimsLoading] = useState(false);
  const [claimStatus, setClaimStatus] = useState('all');
  const [claimSearch, setClaimSearch] = useState('');
  const [claimPage, setClaimPage] = useState(1);
  const [claimPagination, setClaimPagination] = useState({ total: 0, pages: 1 });

  // Force cancel modal
  const [cancelModalOpen, setCancelModalOpen] = useState(false);
  const [selectedClaim, setSelectedClaim] = useState(null);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelling, setCancelling] = useState(false);

  // Requirements state
  const [requirements, setRequirements] = useState([]);
  const [reqsLoading, setReqsLoading] = useState(false);
  const [reqSearch, setReqSearch] = useState('');
  const [reqPage, setReqPage] = useState(1);
  const [reqPagination, setReqPagination] = useState({ total: 0, pages: 1 });
  const [reqSearchAssist, setReqSearchAssist] = useState(null);

  // Organizations map state
  const [mapOrgs, setMapOrgs] = useState([]);
  const [mapLoading, setMapLoading] = useState(false);

  useEffect(() => {
    loadSummary();
  }, []);

  useEffect(() => {
    if (activeTab === 'claims') {
      loadClaims();
    } else if (activeTab === 'requirements') {
      loadRequirements();
    } else if (activeTab === 'map') {
      loadMap();
    }
  }, [activeTab, claimStatus, claimSearch, claimPage, reqSearch, reqPage]);

  const loadSummary = async () => {
    setSummaryLoading(true);
    try {
      const res = await getMatchingSummary();
      setSummary(res.data);
    } catch (err) {
      toast.error(getApiErrorMessage(err, t('admin:matching.toasts.summaryError')));
    } finally {
      setSummaryLoading(false);
    }
  };

  const loadClaims = async () => {
    setClaimsLoading(true);
    try {
      const res = await getAdminClaims({
        status: claimStatus !== 'all' ? claimStatus : undefined,
        search: claimSearch.trim() || undefined,
        page: claimPage,
        limit: 15,
      });
      setClaims(res.data?.claims || []);
      setClaimPagination(res.data?.pagination || { total: 0, pages: 1 });
    } catch (err) {
      toast.error(getApiErrorMessage(err, t('admin:matching.toasts.claimsError')));
    } finally {
      setClaimsLoading(false);
    }
  };

  const loadRequirements = async () => {
    setReqsLoading(true);
    try {
      const res = await getAdminRequirements({
        search: reqSearch.trim() || undefined,
        page: reqPage,
        limit: 15,
      });
      setRequirements(res.data?.requirements || []);
      setReqPagination(res.data?.pagination || { total: 0, pages: 1 });
      setReqSearchAssist(reqSearch.trim() ? res.data?.searchAssist || null : null);
    } catch (err) {
      toast.error(getApiErrorMessage(err, t('admin:matching.toasts.reqsError')));
    } finally {
      setReqsLoading(false);
    }
  };

  const [selectedOrgId, setSelectedOrgId] = useState(null);
  const [openReqCounts, setOpenReqCounts] = useState({});

  const loadMap = async () => {
    setMapLoading(true);
    try {
      const [mapRes, reqsRes] = await Promise.all([
        getOrganizationsMap(),
        getAdminRequirements({ status: 'open', limit: 100 }).catch(() => null),
      ]);
      setMapOrgs(mapRes.data?.organizations || []);

      const counts = {};
      const openList = reqsRes?.data?.requirements || [];
      openList.forEach((r) => {
        const orgId = r.organizationId?._id || r.organizationId;
        if (orgId) {
          const key = String(orgId);
          counts[key] = (counts[key] || 0) + 1;
        }
      });
      setOpenReqCounts(counts);
    } catch (err) {
      toast.error(getApiErrorMessage(err, t('admin:matching.toasts.mapError')));
    } finally {
      setMapLoading(false);
    }
  };

  const handleOpenCancel = (claim) => {
    setSelectedClaim(claim);
    setCancelReason('');
    setCancelModalOpen(true);
  };

  const handleConfirmCancel = async (e) => {
    e.preventDefault();
    if (!selectedClaim) return;
    if (cancelReason.trim().length < 10) {
      toast.error(t('admin:matching.toasts.reasonMinLength'));
      return;
    }

    setCancelling(true);
    try {
      await cancelAdminClaim(selectedClaim._id, cancelReason.trim());
      toast.success(t('admin:matching.toasts.cancelSuccess'));
      setCancelModalOpen(false);
      loadClaims();
      loadSummary();
    } catch (err) {
      toast.error(getApiErrorMessage(err, t('admin:matching.toasts.cancelError')));
    } finally {
      setCancelling(false);
    }
  };

  const mapMarkers = mapOrgs.map((org) => ({
    id: org._id,
    lat: org.location?.coordinates?.[1],
    lng: org.location?.coordinates?.[0],
    label: org.name,
    sublabel: `${org.type?.replace(/_/g, ' ') || t('admin:matching.mapTab.ngoFallback')} • ${org.city}, ${org.state}`,
    type: 'organization',
    data: {
      ...org,
      openRequirementsCount: openReqCounts[String(org._id)] || 0,
    },
  }));

  return (
    <div className="space-y-6">
      {/* Page Title */}
      <div>
        <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">{t('admin:matching.title')}</h1>
        <p className="text-sm text-slate-500 mt-1">
          {t('admin:matching.subtitle')}
        </p>
      </div>

      {/* Summary StatCards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <Card className="p-3.5 bg-white border border-slate-200">
          <span className="text-xs font-semibold text-text-muted  block">
            {t('admin:matching.stats.totalClaims')}
          </span>
          <p className="text-xl font-medium text-slate-900 font-mono mt-1">
            {summaryLoading ? '...' : summary?.totalClaims || 0}
          </p>
        </Card>

        <Card className="p-3.5 bg-white border border-slate-200">
          <span className="text-xs font-semibold text-text-muted  block">
            {t('admin:matching.stats.pendingClaims')}
          </span>
          <p className="text-xl font-medium text-amber-600 font-mono mt-1">
            {summaryLoading ? '...' : summary?.pendingClaims || 0}
          </p>
        </Card>

        <Card className="p-3.5 bg-white border border-slate-200">
          <span className="text-xs font-semibold text-text-muted  block">
            {t('admin:matching.stats.acceptedMatches')}
          </span>
          <p className="text-xl font-medium text-emerald-700 font-mono mt-1">
            {summaryLoading ? '...' : summary?.acceptedClaims || 0}
          </p>
        </Card>

        <Card className="p-3.5 bg-white border border-slate-200">
          <span className="text-xs font-semibold text-text-muted  block">
            {t('admin:matching.stats.awaitingMatch')}
          </span>
          <p className="text-xl font-medium text-primary-700 font-mono mt-1">
            {summaryLoading ? '...' : summary?.donationsAwaitingMatch || 0}
          </p>
        </Card>

        <Card className="p-3.5 bg-white border border-slate-200">
          <span className="text-xs font-semibold text-text-muted  block">
            {t('admin:matching.stats.openDemands')}
          </span>
          <p className="text-xl font-medium text-blue-600 font-mono mt-1">
            {summaryLoading ? '...' : summary?.openRequirements || 0}
          </p>
        </Card>

        <Card className="p-3.5 bg-white border border-slate-200">
          <span className="text-xs font-semibold text-text-muted  block">
            {t('admin:matching.stats.avgDistance')}
          </span>
          <p className="text-xl font-medium text-slate-800 font-mono mt-1">
            {summaryLoading ? '...' : t('admin:matching.stats.avgDistanceValue', { km: summary?.avgDistanceKm || 0 })}
          </p>
        </Card>
      </div>

      {/* Tabs */}
      <div className="flex border-b border-slate-200 space-x-1 sm:space-x-4">
        {TAB_KEYS.map((key) => (
          <button
            key={key}
            onClick={() => setActiveTab(key)}
            className={`py-2.5 px-4 text-xs sm:text-sm font-semibold border-b-2 transition ${
              activeTab === key
                ? 'border-teal-600 text-primary-700'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            {t(`admin:matching.tabs.${key}`)}
          </button>
        ))}
      </div>

      {/* Tab 1: Claims Registry */}
      {activeTab === 'claims' && (
        <div className="space-y-4">
          {/* Filters Bar */}
          <div className="bg-white p-3 rounded-xl border border-slate-200 shadow-xs flex flex-col sm:flex-row items-center justify-between gap-3">
            <div className="flex items-center gap-2 w-full sm:w-auto">
              <Filter className="w-3.5 h-3.5 text-text-muted" />
              <select
                aria-label={t('admin:matching.claimsTab.filterAria')}
                value={claimStatus}
                onChange={(e) => {
                  setClaimStatus(e.target.value);
                  setClaimPage(1);
                }}
                className="text-xs border border-slate-200 rounded-lg p-1.5 bg-white font-medium focus:outline-none focus:ring-2 focus:ring-teal-500/20"
              >
                <option value="all">{t('admin:matching.claimsTab.allStatuses')}</option>
                <option value="pending">{t('admin:matching.claimsTab.pending')}</option>
                <option value="accepted">{t('admin:matching.claimsTab.accepted')}</option>
                <option value="declined">{t('admin:matching.claimsTab.declined')}</option>
                <option value="withdrawn">{t('admin:matching.claimsTab.withdrawn')}</option>
                <option value="cancelled">{t('admin:matching.claimsTab.cancelled')}</option>
                <option value="expired">{t('admin:matching.claimsTab.expired')}</option>
                <option value="superseded">{t('admin:matching.claimsTab.superseded')}</option>
              </select>
            </div>

            <div className="relative w-full sm:w-72">
              <Search className="w-3.5 h-3.5 text-text-muted absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder={t('admin:matching.claimsTab.searchPlaceholder')}
                value={claimSearch}
                onChange={(e) => {
                  setClaimSearch(e.target.value);
                  setClaimPage(1);
                }}
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500/20"
              />
            </div>
          </div>

          {claimsLoading ? (
            <div className="py-20 flex justify-center">
              <Spinner size="lg" />
            </div>
          ) : claims.length === 0 ? (
            <EmptyState
              icon={HeartHandshake}
              title={t('admin:matching.claimsTab.emptyTitle')}
              description={t('admin:matching.claimsTab.emptyDescription')}
            />
          ) : (
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs">
              <div className="record-table overflow-x-auto" role="region" aria-label={t('admin:matching.claimsTab.regionAria')} tabIndex={0}>
                <table role="table" className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold text-xs tracking-normal">
                    <tr>
                      <th className="py-3 px-4">{t('admin:matching.claimsTab.colClaimCode')}</th>
                      <th className="py-3 px-4">{t('admin:matching.claimsTab.colOrganization')}</th>
                      <th className="py-3 px-4">{t('admin:matching.claimsTab.colDonor')}</th>
                      <th className="py-3 px-4">{t('admin:matching.claimsTab.colDistance')}</th>
                      <th className="py-3 px-4">{t('admin:matching.claimsTab.colStatus')}</th>
                      <th className="py-3 px-4">{t('admin:matching.claimsTab.colCreatedDate')}</th>
                      <th className="py-3 px-4 text-right">{t('admin:matching.claimsTab.colAdminActions')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {claims.map((c) => (
                      <tr key={c._id} className="hover:bg-slate-50/70 transition">
                        <td data-label={t('admin:matching.claimsTab.colClaimCode')} className="py-3 px-4 font-mono font-semibold text-slate-900">
                          {c.claimCode}
                        </td>
                        <td data-label={t('admin:matching.claimsTab.colOrganization')} className="py-3 px-4 font-medium text-slate-800">
                          {c.organizationId?.name || t('admin:matching.claimsTab.notAvailable')}
                          <span className="text-xs text-text-muted block font-normal">
                            {c.organizationId?.city}
                          </span>
                        </td>
                        <td data-label={t('admin:matching.claimsTab.colDonor')} className="py-3 px-4 text-slate-700">
                          {c.donorId?.name || t('admin:matching.claimsTab.donorFallback')}
                          <span className="text-xs text-text-muted block">
                            {c.donorId?.city}
                          </span>
                        </td>
                        <td data-label={t('admin:matching.claimsTab.colDistance')} className="py-3 px-4">
                          <DistanceBadge distanceKm={c.distanceKm} />
                        </td>
                        <td data-label={t('admin:matching.claimsTab.colStatus')} className="py-3 px-4">
                          <ClaimStatusBadge status={c.status} size="xs" />
                        </td>
                        <td data-label={t('admin:matching.claimsTab.colCreatedDate')} className="py-3 px-4 text-slate-500">
                          {new Date(c.createdAt).toLocaleDateString(intlLocale, {
                            dateStyle: 'medium',
                            timeZone: 'Asia/Kolkata',
                          })}
                        </td>
                        <td data-label={t('admin:matching.claimsTab.colAdminActions')} data-record-action="true" className="py-3 px-4 text-right">
                          {['pending', 'accepted'].includes(c.status) && (
                            <Button
                              size="xs"
                              variant="outline"
                              className="text-rose-600 border-rose-200 hover:bg-rose-50"
                              onClick={() => handleOpenCancel(c)}
                            >
                              {t('admin:matching.claimsTab.forceCancel')}
                            </Button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Tab 2: Clinic Requirements */}
      {activeTab === 'requirements' && (
        <div className="space-y-4">
          <div className="bg-white p-3 rounded-xl border border-slate-200 shadow-xs space-y-2">
            <div className="flex items-center justify-between">
              <div className="relative w-full sm:w-72">
                <Search className="w-3.5 h-3.5 text-text-muted absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder={t('admin:matching.requirementsTab.searchPlaceholder')}
                  value={reqSearch}
                  onChange={(e) => setReqSearch(e.target.value)}
                  className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none"
                />
              </div>
            </div>
            <SearchAssistChip
              searchAssist={reqSearchAssist}
              onSelectDidYouMean={(name) => setReqSearch(name)}
            />
          </div>

          {reqsLoading ? (
            <div className="py-20 flex justify-center">
              <Spinner size="lg" />
            </div>
          ) : requirements.length === 0 ? (
            <EmptyState
              icon={Layers}
              title={t('admin:matching.requirementsTab.emptyTitle')}
              description={t('admin:matching.requirementsTab.emptyDescription')}
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {requirements.map((req) => (
                <div key={req._id} className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h4 className="font-semibold text-slate-900 text-sm truncate">{req.medicineName}</h4>
                      <p className="text-xs text-slate-500">{req.organizationId?.name} ({req.organizationId?.city})</p>
                    </div>
                    <UrgencyChip urgency={req.urgency} size="xs" />
                  </div>
                  <div className="flex items-center justify-between text-xs text-slate-600 pt-2 border-t border-slate-100">
                    <span>{t('admin:matching.requirementsTab.neededLabel')} <strong>{req.quantityNeeded} {t(`common:units.${req.unit}`, { defaultValue: req.unit })}</strong></span>
                    <span className="capitalize px-2 py-0.5 rounded text-xs bg-slate-100 font-medium">
                      {t('admin:matching.requirementsTab.statusLabel', {
                        status: t(`common:statuses.${req.status}`, { defaultValue: req.status }),
                      })}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Tab 3: Organizations Map */}
      {activeTab === 'map' && (
        <div className="space-y-3">
          <div className="flex items-center justify-between px-1 text-xs text-slate-500">
            <span>{t('admin:matching.mapTab.coverageLabel', { count: mapOrgs.length })}</span>
            <span>{t('admin:matching.mapTab.legendHint')}</span>
          </div>

          {mapLoading ? (
            <div className="py-24 flex justify-center">
              <Spinner size="lg" />
            </div>
          ) : (
            <MapViewSwitch
              center={{ lat: 22.5, lng: 79 }}
              markers={mapMarkers}
              selectedId={selectedOrgId}
              onSelectMarker={(m) => setSelectedOrgId(m ? m.id : null)}
              clustering={true}
              height="h-[480px] sm:h-[550px]"
              ariaLabel={t('admin:matching.mapTab.ariaLabel')}
              renderPopupContent={(marker) => {
                const org = marker.data;
                return (
                  <div className="space-y-1.5 text-xs">
                    <p className="font-semibold text-slate-900">{org.name}</p>
                    <p className="text-[11px] text-slate-600 capitalize">
                      {org.type?.replace(/_/g, ' ') || t('admin:matching.mapTab.orgFallback')} • {org.city}, {org.state} {org.pincode || ''}
                    </p>
                    <p className="text-[11px] font-medium text-[#0F766E]">
                      {t('admin:matching.mapTab.openRequirements', { count: org.openRequirementsCount ?? 0 })}
                    </p>
                    {Array.isArray(org.servicesOffered) && org.servicesOffered.length > 0 && (
                      <p className="text-[11px] text-slate-500">
                        {t('admin:matching.mapTab.servicesPrefix', {
                          services: org.servicesOffered.slice(0, 3).map((s) => s.replace(/_/g, ' ')).join(', '),
                        })}
                      </p>
                    )}
                  </div>
                );
              }}
            />
          )}
        </div>
      )}

      {/* Force Cancel Modal */}
      <Modal
        isOpen={cancelModalOpen}
        onClose={() => setCancelModalOpen(false)}
        title={t('admin:matching.cancelModal.title')}
      >
        <form onSubmit={handleConfirmCancel} className="space-y-4">
          <div className="bg-rose-50 border border-rose-200 rounded-lg p-3 text-xs text-rose-800 flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            <p>
              {t('admin:matching.cancelModal.warning')}
            </p>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700  mb-1.5">
              {t('admin:matching.cancelModal.reasonLabel')}
            </label>
            <textarea
              rows={3}
              required
              minLength={10}
              maxLength={300}
              placeholder={t('admin:matching.cancelModal.placeholder')}
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              className="w-full text-xs border border-slate-300 rounded-lg p-2.5 focus:outline-none focus:ring-2 focus:ring-rose-500/20"
            />
            <span className="text-xs text-text-muted block text-right">
              {t('admin:matching.cancelModal.charCount', { count: cancelReason.length })}
            </span>
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setCancelModalOpen(false)}
              disabled={cancelling}
            >
              {t('admin:matching.cancelModal.back')}
            </Button>
            <Button
              type="submit"
              variant="primary"
              size="sm"
              className="bg-rose-600 hover:bg-rose-700 font-semibold"
              disabled={cancelling || cancelReason.trim().length < 10}
            >
              {cancelling ? t('admin:matching.cancelModal.cancelling') : t('admin:matching.cancelModal.confirm')}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

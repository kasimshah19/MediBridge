import RequestError from '../../components/ui/RequestError';
import { useState, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Building2,
  MapPin,
  Search,
  Navigation,
  Map as MapIcon,
  List as ListIcon,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { useAuth } from '../../context/AuthContext';
import { getNearbyOrganizations } from '../../api/geo.api';
import { getMyDonations } from '../../api/donation.api';
import MapViewSwitch from '../../components/maps/MapViewSwitch';
import LocationPickerSwitch from '../../components/maps/LocationPickerSwitch';
import RadiusSelector from '../../components/matching/RadiusSelector';
import DistanceBadge from '../../components/matching/DistanceBadge';
import SelectedNgoDrawer from '../../components/matching/SelectedNgoDrawer';
import OrgResponsivenessBadge, { WhyThisOrderBanner } from '../../components/matching/OrgResponsivenessBadge';
import OrgRatingBadge from '../../components/safety/OrgRatingBadge';
import ReportProblemButton from '../../components/safety/ReportProblemButton';
import usePublicConfig from '../../hooks/usePublicConfig';
import {
  watchCurrentIndiaLocation,
  getAccuracyWarning,
} from '../../components/maps/indiaGeo';
import Button from '../../components/ui/Button';
import Spinner from '../../components/ui/Spinner';
import EmptyState from '../../components/ui/EmptyState';
import { usePageMeta } from '../../hooks/usePageMeta';
import { getApiErrorMessage } from '../../utils/apiError';

export default function DonorNearby() {
  const { user } = useAuth();
  const { t } = useTranslation(['donor', 'common']);

  usePageMeta({ title: t('nearby.pageTitle') });

  const { config } = usePublicConfig();
  const configuredRadii = Array.isArray(config?.geoRadiiKm) ? config.geoRadiiKm : [];
  const defaultRadius =
    config?.defaultRadiusKm ??
    (configuredRadii.includes(10) ? 10 : configuredRadii[0]) ??
    10;

  const savedOrigin = {
    lat: user?.location?.coordinates?.[1] || 19.076,
    lng: user?.location?.coordinates?.[0] || 72.8777,
  };

  // Coordinates default to user location or Mumbai
  const [coords, setCoords] = useState(savedOrigin);
  const [originMode, setOriginMode] = useState('saved'); // 'saved' | 'gps' | 'custom'
  const [originAccuracy, setOriginAccuracy] = useState(null);
  const [customPlaceName, setCustomPlaceName] = useState('');
  const originLabel =
    originMode === 'saved'
      ? t('nearby.savedLocation')
      : originMode === 'gps'
        ? `${t('nearby.gpsLabel')}${originAccuracy ? t('nearby.gpsAccuracy', { accuracy: originAccuracy }) : ''}`
        : customPlaceName || t('nearby.selectedArea');
  const [areaPickerOpen, setAreaPickerOpen] = useState(false);
  const [locatingGps, setLocatingGps] = useState(false);

  const [selectedRadiusKm, setSelectedRadiusKm] = useState(null);
  const radiusKm = selectedRadiusKm ?? defaultRadius;
  const maxRadius = configuredRadii.length > 0 ? Math.max(...configuredRadii) : (config?.maxRadiusKm || 500);
  const setRadiusKm = setSelectedRadiusKm;
  const [search, setSearch] = useState('');
  const requestSequence = useRef(0);
  useEffect(() => () => { requestSequence.current += 1; }, []);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);
  const [organizations, setOrganizations] = useState([]);
  const [nearestOrg, setNearestOrg] = useState(null);
  const [total, setTotal] = useState(0);
  const [rankingExplanation, setRankingExplanation] = useState(null);
  const [selectedOrgId, setSelectedOrgId] = useState(null);
  const [mobileView, setMobileView] = useState('list'); // 'list' | 'map'
  const cardRefs = useRef({});

  // Selected NGO drawer & donor donations state
  const [ngoDrawerOpen, setNgoDrawerOpen] = useState(false);
  const [selectedOrg, setSelectedOrg] = useState(null);
  const [donorDonations, setDonorDonations] = useState([]);
  const [donationsLoading, setDonationsLoading] = useState(false);

  const loadDonorDonations = async () => {
    setDonationsLoading(true);
    try {
      const res = await getMyDonations({ page: 1, limit: 20 });
      setDonorDonations(res?.data?.donations || res?.data?.items || []);
    } catch {
      setDonorDonations([]);
    } finally {
      setDonationsLoading(false);
    }
  };

  useEffect(() => {
    loadDonorDonations();
  }, []);

  useEffect(() => {
    fetchNearby();
  }, [coords.lat, coords.lng, radiusKm, search]);

  const fetchNearby = async () => {
    const request = ++requestSequence.current;
    setLoading(true);
    setError(null);
    try {
      const res = await getNearbyOrganizations({
        lat: coords.lat,
        lng: coords.lng,
        radiusKm,
        search: search.trim() || undefined,
        limit: 50,
      });
      if (request !== requestSequence.current) return;
      const list = Array.isArray(res.data) ? res.data : res.data?.organizations || [];
      setOrganizations(list);
      setTotal(res.data?.total ?? list.length);
      setNearestOrg(res.data?.nearestOrganization || null);
      setRankingExplanation(res.data?.rankingExplanation || null);
    } catch (err) {
      if (request !== requestSequence.current) return;
      setError(getApiErrorMessage(err, t('common:requestError.message')));
    } finally {
      if (request === requestSequence.current) setLoading(false);
    }
  };

  const openNgoDrawer = (org) => {
    if (!org) return;
    setSelectedOrgId(org._id);
    setSelectedOrg(org);
    setNgoDrawerOpen(true);
  };

  const handleUseCurrentLocation = () => {
    setLocatingGps(true);
    watchCurrentIndiaLocation({
      onSuccess: (next) => {
        setLocatingGps(false);
        setCoords({ lat: next.lat, lng: next.lng });
        setOriginMode('gps');
        setOriginAccuracy(next.accuracy || null);
        const warn = getAccuracyWarning(next.accuracy);
        if (warn) {
          toast(warn, { icon: '⚠️' });
        } else {
          toast.success(t('nearby.gpsToastOk'));
        }
      },
      onError: (msg) => {
        setLocatingGps(false);
        toast.error(msg);
      },
    });
  };

  const handleSelectOrg = (markerOrOrg) => {
    if (!markerOrOrg) {
      setSelectedOrgId(null);
      setNgoDrawerOpen(false);
      return;
    }
    const orgData = markerOrOrg.data || organizations.find((o) => o._id === (markerOrOrg.id || markerOrOrg._id)) || markerOrOrg;
    const id = orgData._id || markerOrOrg.id;
    setSelectedOrgId(id);
    setSelectedOrg(orgData);
    setNgoDrawerOpen(true);
    const cardEl = cardRefs.current[id];
    if (cardEl && typeof cardEl.scrollIntoView === 'function') {
      cardEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  };

  // Markers for Google Maps explorer
  const mapMarkers = (error || loading ? [] : organizations).map((org) => ({
    id: org._id,
    lat: org.location?.coordinates?.[1],
    lng: org.location?.coordinates?.[0],
    label: org.name,
    sublabel: `${org.type?.replace(/_/g, ' ') || t('detail.ngoFallback')} • ${org.city}`,
    type: 'organization',
    data: org,
  }));

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">
            {t('nearby.title')}
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            {t('nearby.subtitle')}
          </p>
        </div>

        <RadiusSelector value={radiusKm} onChange={setRadiusKm} radii={configuredRadii} />
      </div>

      {/* Origin Mode Selector + Search Bar */}
      <div className="bg-white p-3.5 rounded-xl border border-slate-200 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-slate-500">{t('nearby.originLabel')}</span>
            <button
              type="button"
              onClick={() => {
                setCoords(savedOrigin);
                setOriginMode('saved');
                setOriginAccuracy(null);
              }}
              className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-medium border transition-colors ${
                originMode === 'saved'
                  ? 'bg-teal-50 border-teal-200 text-[#0F766E]'
                  : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
              }`}
            >
              {t('nearby.savedLocation')}
            </button>
            <button
              type="button"
              onClick={handleUseCurrentLocation}
              disabled={locatingGps}
              className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-medium border inline-flex items-center gap-1.5 transition-colors ${
                originMode === 'gps'
                  ? 'bg-teal-50 border-teal-200 text-[#0F766E]'
                  : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
              }`}
            >
              <Navigation size={12} className={locatingGps ? 'animate-spin' : ''} />
              <span>{locatingGps ? t('nearby.locating') : t('nearby.currentGps')}</span>
            </button>
            <button
              type="button"
              onClick={() => setAreaPickerOpen((prev) => !prev)}
              className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-medium border inline-flex items-center gap-1.5 transition-colors ${
                originMode === 'custom' || areaPickerOpen
                  ? 'bg-teal-50 border-teal-200 text-[#0F766E]'
                  : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
              }`}
            >
              <MapPin size={12} />
              <span>{t('nearby.searchCityArea')}</span>
            </button>
          </div>

          <span className="text-xs text-slate-500 flex items-center gap-1.5">
            <MapPin className="w-3.5 h-3.5 text-primary-700" />
            <span>
              <strong>{originLabel}</strong>
              {' • '}
              {t('common:maps.distanceKmShort', { km: radiusKm, defaultValue: `${radiusKm} km` })}
            </span>
          </span>
        </div>

        {areaPickerOpen && (
          <div className="pt-2 border-t border-slate-100">
            <LocationPickerSwitch
              value={coords}
              onChange={(next) => {
                setCoords(next);
                setOriginMode('custom');
                setCustomPlaceName('');
              }}
              onAddressResolved={(parts) => {
                const place = parts?.area || parts?.city;
                if (place) {
                  setCustomPlaceName(
                    [place, parts?.district, parts?.state].filter(Boolean).join(', ')
                  );
                }
              }}
              height="h-48"
            />
          </div>
        )}

        <div className="relative flex-1 w-full border-t border-slate-100 pt-2">
          <Search className="w-4 h-4 text-text-muted absolute left-3 top-[60%] -translate-y-1/2" />
          <input
            type="text"
            placeholder={t('nearby.filterPlaceholder')}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full min-h-[38px] pl-9 pr-3 py-1.5 text-sm bg-transparent rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500/20"
          />
        </div>
      </div>

      {/* Mobile List / Map Switcher */}
      <div className="flex lg:hidden rounded-xl bg-slate-100 p-1 border border-slate-200">
        <button
          type="button"
          onClick={() => setMobileView('list')}
          className={`flex-1 min-h-[40px] rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
            mobileView === 'list' ? 'bg-white text-[#0F766E] shadow-xs' : 'text-slate-600'
          }`}
        >
          <ListIcon size={14} />
          <span>{t('nearby.listTab', { count: loading || error ? '—' : total })}</span>
        </button>
        <button
          type="button"
          onClick={() => setMobileView('map')}
          className={`flex-1 min-h-[40px] rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
            mobileView === 'map' ? 'bg-white text-[#0F766E] shadow-xs' : 'text-slate-600'
          }`}
        >
          <MapIcon size={14} />
          <span>{t('nearby.mapTab')}</span>
        </button>
      </div>

      {/* Map & Grid Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Interactive Map */}
        <div
          className={`lg:col-span-6 xl:col-span-5 lg:order-1 lg:sticky lg:top-6 ${
            mobileView === 'map' ? 'block' : 'hidden lg:block'
          }`}
        >
          <MapViewSwitch
            origin={coords}
            originLabel={originLabel}
            radiusKm={radiusKm}
            markers={mapMarkers}
            selectedId={selectedOrgId}
            onSelectMarker={handleSelectOrg}
            showCenterOnMe={true}
            onCenterOnMe={handleUseCurrentLocation}
            locating={locatingGps}
            height="h-[420px] sm:h-[460px]"
            ariaLabel={t('nearby.mapAria')}
            renderPopupContent={(marker) => {
              const org = marker.data;
              return (
                <div className="space-y-2 text-xs">
                  <div>
                    <p className="font-semibold text-slate-900">{org.name}</p>
                    <p className="text-[11px] text-slate-500 capitalize">
                      {org.type?.replace(/_/g, ' ')} • {org.city}
                    </p>
                    {org.distanceKm !== undefined && (
                      <p className="text-[11px] font-medium text-[#0F766E] mt-0.5">
                        {t('nearby.distanceAway', { km: org.distanceKm.toFixed(1) })}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => openNgoDrawer(org)}
                    className="w-full py-1.5 px-2.5 rounded-lg bg-[#0F766E] hover:bg-[#115E59] text-white font-semibold text-[11px] transition-colors"
                  >
                    {t('nearby.selectNgo')}
                  </button>
                </div>
              );
            }}
          />
          <p className="text-xs text-slate-500 mt-2 px-1 text-center">
            {t('nearby.mapHint')}
          </p>
        </div>

        {/* Organizations List */}
        <div
          className={`lg:col-span-6 xl:col-span-7 lg:order-2 space-y-4 ${
            mobileView === 'list' ? 'block' : 'hidden lg:block'
          }`}
        >
          <div className="flex items-center justify-between text-xs text-slate-500 px-1 font-semibold ">
            <span>{t('nearby.orgsCount', { count: loading || error ? '—' : total })}</span>
            <span>{t('nearby.sortedByDistance')}</span>
          </div>

          <WhyThisOrderBanner rankingExplanation={rankingExplanation} />

          {loading ? (
            <div className="py-24 flex flex-col items-center justify-center gap-2 text-text-muted">
              <Spinner size="lg" />
              <span className="text-xs">{t('nearby.searchingMsg', { radius: radiusKm })}</span>
            </div>
          ) : error ? (
            <RequestError title={t('nearby.loadErrorTitle')} message={error} onRetry={fetchNearby} />
          ) : organizations.length === 0 ? (
            (() => {
              const coveringRadius =
                nearestOrg && configuredRadii.length > 0
                  ? configuredRadii.find((r) => Number(r) >= Number(nearestOrg.distanceKm)) || maxRadius
                  : null;
              const nextStepRadius =
                configuredRadii.find((r) => Number(r) > Number(radiusKm)) || maxRadius;

              return (
                <EmptyState
                  icon={Building2}
                  title={t('nearby.emptyTitle', { radius: radiusKm })}
                  description={
                    nearestOrg
                      ? t('nearby.nearestDesc', {
                          name: nearestOrg.name,
                          city: nearestOrg.city,
                          km: nearestOrg.distanceKm,
                        })
                      : t('nearby.noneWithinMax', { max: maxRadius || 500 })
                  }
                  action={
                    nearestOrg && coveringRadius && Number(coveringRadius) > Number(radiusKm) ? (
                      <Button size="sm" variant="primary" onClick={() => setRadiusKm(coveringRadius)}>
                        {t('nearby.searchRadiusBtn', { radius: coveringRadius })}
                      </Button>
                    ) : Number(radiusKm) < Number(maxRadius) ? (
                      <Button size="sm" variant="outline" onClick={() => setRadiusKm(nextStepRadius)}>
                        {t('nearby.searchRadiusBtn', { radius: nextStepRadius })}
                      </Button>
                    ) : null
                  }
                />
              );
            })()
          ) : (
            <div className="space-y-3">
              {organizations.map((org) => {
                const isSelected = String(selectedOrgId) === String(org._id);
                return (
                <div
                  key={org._id}
                  ref={(el) => {
                    if (el) cardRefs.current[org._id] = el;
                  }}
                  onClick={() => openNgoDrawer(org)}
                  className={`bg-white rounded-xl p-4 sm:p-5 shadow-xs hover:shadow-sm transition cursor-pointer ${
                    isSelected
                      ? 'border-2 border-[#0F766E] ring-2 ring-[#0F766E]/10'
                      : 'border border-slate-200'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3 mb-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="text-base font-semibold text-slate-900">{org.name}</h3>
                        <DistanceBadge distanceKm={org.distanceKm} />
                      </div>
                      <p className="text-xs text-slate-500 capitalize mt-0.5">
                        {org.type?.replace('_', ' ')} • {org.city}, {org.state}
                      </p>
                      <div className="mt-1.5 flex items-center gap-2 flex-wrap">
                        <OrgRatingBadge ratingSummary={org.ratingSummary} />
                        <OrgResponsivenessBadge chipKey={org.responsivenessChip} />
                      </div>
                    </div>

                    <Button
                      size="sm"
                      variant="primary"
                      className="bg-primary-700 hover:bg-primary-800 font-semibold"
                      onClick={(e) => {
                        e.stopPropagation();
                        openNgoDrawer(org);
                      }}
                    >
                      {t('nearby.offerDonation')}
                    </Button>
                  </div>

                  {org.description && (
                    <p className="text-xs text-slate-600 line-clamp-2 my-2.5">
                      {org.description}
                    </p>
                  )}

                  {/* Services offered badges */}
                  {org.servicesOffered && org.servicesOffered.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 my-3">
                      {org.servicesOffered.map((s, idx) => (
                        <span
                          key={idx}
                          className="px-2 py-0.5 bg-slate-100 text-slate-600 rounded text-xs font-medium capitalize"
                        >
                          {s.replace(/_/g, ' ')}
                        </span>
                      ))}
                    </div>
                  )}

                  {/* Open Requirements Highlights */}
                  {org.openRequirements && org.openRequirements.length > 0 && (
                    <div className="mt-3 pt-3 border-t border-slate-100">
                      <span className="text-xs font-semibold text-slate-500  block mb-2">
                        {t('nearby.activeRequests', {
                          count: org.openRequirementsCount || org.openRequirements.length,
                        })}
                      </span>
                      <div className="space-y-1.5">
                        {org.openRequirements.slice(0, 3).map((req) => (
                          <div
                            key={req._id}
                            className="flex items-center justify-between text-xs bg-teal-50/50 border border-teal-100/70 p-2 rounded-lg"
                          >
                            <span className="font-semibold text-slate-800">{req.medicineName}</span>
                            <span className="text-xs text-teal-800 font-medium">
                              {t('nearby.needsUnit', { qty: req.quantityNeeded, unit: req.unit })}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="mt-3 pt-2 border-t border-slate-100 flex justify-end">
                    <ReportProblemButton
                      targetType="organization"
                      targetId={org._id}
                      defaultCategory="other"
                    />
                  </div>
                </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Selected NGO Drawer + Offer Flow + Next-Steps Stepper */}
      <SelectedNgoDrawer
        isOpen={ngoDrawerOpen}
        onClose={() => setNgoDrawerOpen(false)}
        organization={selectedOrg}
        donations={donorDonations}
        donationsLoading={donationsLoading}
        onOfferSuccess={loadDonorDonations}
      />
    </div>
  );
}

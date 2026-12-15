import { useState, useEffect, useCallback, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import {
  MapPin,
  Clock,
  Phone,
  ExternalLink,
  Navigation,
  Search,
  Recycle,
  Building2,
} from 'lucide-react';
import Card from '../../components/ui/Card';
import Badge from '../../components/ui/Badge';
import Button from '../../components/ui/Button';
import Spinner from '../../components/ui/Spinner';
import MapViewSwitch from '../../components/maps/MapViewSwitch';
import LocationPickerSwitch from '../../components/maps/LocationPickerSwitch';
import RadiusSelector from '../../components/matching/RadiusSelector';
import DistanceBadge from '../../components/matching/DistanceBadge';
import DisposalGuidanceCard from '../../components/disposal/DisposalGuidanceCard';
import ReportProblemButton from '../../components/safety/ReportProblemButton';
import usePublicConfig from '../../hooks/usePublicConfig';
import usePageMeta from '../../hooks/usePageMeta';
import { useAuth } from '../../context/AuthContext';
import { getPublicDisposalPoints } from '../../api/disposal.api';
import { watchCurrentIndiaLocation, isValidCoord } from '../../components/maps/indiaGeo';
import { formatDateIST } from '../../utils/format';

const DISPOSAL_POINT_TYPES = ['pharmacy', 'hospital', 'clinic', 'municipal', 'ngo', 'other'];

export default function DisposalPage() {
  const { t } = useTranslation('common');
  const { user } = useAuth();
  const { config } = usePublicConfig();
  usePageMeta({ title: t('disposal.page.pageTitle') });

  const enabled = config?.features?.disposal !== false;
  const [mode, setMode] = useState('directory'); // 'directory' | 'nearby'
  const [coords, setCoords] = useState(() =>
    isValidCoord(user?.location) ? user.location : { lat: 19.076, lng: 72.8777 }
  );
  const [radiusKm, setRadiusKm] = useState(config?.defaultRadiusKm || 10);
  const [typeFilter, setTypeFilter] = useState('');
  const [stateFilter, setStateFilter] = useState('');
  const [cityFilter, setCityFilter] = useState('');
  const [showPicker, setShowPicker] = useState(false);
  const [locating, setLocating] = useState(false);

  const [loading, setLoading] = useState(true);
  const [points, setPoints] = useState([]);
  const [selectedId, setSelectedId] = useState(null);

  useEffect(() => {
    if (config?.defaultRadiusKm) {
      setRadiusKm(config.defaultRadiusKm);
    }
  }, [config?.defaultRadiusKm]);

  const fetchPoints = useCallback(async () => {
    if (!enabled) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const params = { limit: 50 };
      if (typeFilter) params.type = typeFilter;
      if (stateFilter.trim()) params.state = stateFilter.trim();
      if (cityFilter.trim()) params.city = cityFilter.trim();
      if (mode === 'nearby' && isValidCoord(coords)) {
        params.lat = coords.lat;
        params.lng = coords.lng;
        params.radiusKm = radiusKm;
      }
      const res = await getPublicDisposalPoints(params);
      setPoints(res?.data?.points || []);
    } catch {
      setPoints([]);
    } finally {
      setLoading(false);
    }
  }, [enabled, mode, coords.lat, coords.lng, radiusKm, typeFilter, stateFilter, cityFilter]);

  useEffect(() => {
    fetchPoints();
  }, [fetchPoints]);

  const handleUseGps = () => {
    setLocating(true);
    watchCurrentIndiaLocation({
      onSuccess: (next) => {
        setLocating(false);
        setCoords({ lat: next.lat, lng: next.lng });
        setMode('nearby');
      },
      onError: (msg) => {
        setLocating(false);
        toast.error(msg);
      },
    });
  };

  const mapMarkers = useMemo(
    () =>
      points
        .filter((p) => p.location?.lat != null && p.location?.lng != null)
        .map((p) => ({
          _id: p._id,
          id: p._id,
          lat: p.location.lat,
          lng: p.location.lng,
          label: p.name,
          subtitle: `${t(`disposal.types.${p.type}`, { defaultValue: p.type })} • ${p.city}`,
        })),
    [points, t]
  );

  if (!enabled) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-12 text-center text-sm text-[#525252]">
        {t('disposal.disabledMessage')}
      </div>
    );
  }

  return (
    <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 text-xs font-medium text-[#0F766E]">
            <Recycle className="w-4 h-4" aria-hidden="true" />
            <span>{t('disposal.page.kicker')}</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-semibold text-[#171717] tracking-[-0.02em]">
            {t('disposal.page.title')}
          </h1>
          <p className="text-sm text-[#525252] max-w-2xl">{t('disposal.page.subtitle')}</p>
        </div>

        {user?.role === 'donor' && (
          <Link to="/donor/donations" className="shrink-0">
            <Button variant="primary" size="sm">
              {t('disposal.page.declareFromDonationsBtn')}
            </Button>
          </Link>
        )}
      </div>

      <DisposalGuidanceCard />

      <Card className="p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex rounded-lg border border-neutral-900/10 bg-[#F4F4F5] p-1">
            <button
              type="button"
              onClick={() => setMode('directory')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                mode === 'directory'
                  ? 'bg-white text-[#171717] shadow-sm'
                  : 'text-[#525252] hover:text-[#171717]'
              }`}
            >
              {t('disposal.page.modeAll')}
            </button>
            <button
              type="button"
              onClick={() => setMode('nearby')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                mode === 'nearby'
                  ? 'bg-white text-[#171717] shadow-sm'
                  : 'text-[#525252] hover:text-[#171717]'
              }`}
            >
              {t('disposal.page.modeNearby')}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="xs"
              variant="outline"
              loading={locating}
              onClick={handleUseGps}
            >
              <Navigation size={13} aria-hidden="true" />
              <span>{t('disposal.page.useMyLocationBtn')}</span>
            </Button>
            <Button
              type="button"
              size="xs"
              variant="outline"
              onClick={() => setShowPicker((prev) => !prev)}
            >
              <MapPin size={13} aria-hidden="true" />
              <span>{t('disposal.page.pickLocationBtn')}</span>
            </Button>
          </div>
        </div>

        {showPicker && (
          <div className="space-y-2 pt-1">
            <LocationPickerSwitch
              value={coords}
              onChange={(nextLoc) => {
                if (nextLoc) {
                  setCoords(nextLoc);
                  setMode('nearby');
                }
              }}
              height="h-64"
            />
          </div>
        )}

        {mode === 'nearby' && (
          <RadiusSelector value={radiusKm} onChange={setRadiusKm} />
        )}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label
              htmlFor="disposal-filter-type"
              className="block text-[11px] font-medium text-[#525252] mb-1"
            >
              {t('disposal.filters.type')}
            </label>
            <select
              id="disposal-filter-type"
              aria-label={t('disposal.filters.type')}
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className="w-full px-3 py-2 text-xs rounded-lg border border-neutral-900/15 bg-white text-[#171717]"
            >
              <option value="">{t('disposal.filters.allTypes')}</option>
              {DISPOSAL_POINT_TYPES.map((ptType) => (
                <option key={ptType} value={ptType}>
                  {t(`disposal.types.${ptType}`)}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="disposal-filter-state"
              className="block text-[11px] font-medium text-[#525252] mb-1"
            >
              {t('disposal.filters.state')}
            </label>
            <div className="relative">
              <Search
                size={13}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-[#525252]"
                aria-hidden="true"
              />
              <input
                id="disposal-filter-state"
                type="text"
                value={stateFilter}
                onChange={(e) => setStateFilter(e.target.value)}
                placeholder={t('disposal.filters.statePlaceholder')}
                className="w-full pl-8 pr-3 py-2 text-xs rounded-lg border border-neutral-900/15 bg-white text-[#171717]"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="disposal-filter-city"
              className="block text-[11px] font-medium text-[#525252] mb-1"
            >
              {t('disposal.filters.city')}
            </label>
            <input
              id="disposal-filter-city"
              type="text"
              value={cityFilter}
              onChange={(e) => setCityFilter(e.target.value)}
              placeholder={t('disposal.filters.cityPlaceholder')}
              className="w-full px-3 py-2 text-xs rounded-lg border border-neutral-900/15 bg-white text-[#171717]"
            />
          </div>
        </div>
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-6">
          <MapViewSwitch
            origin={mode === 'nearby' ? coords : null}
            radiusKm={mode === 'nearby' ? radiusKm : null}
            markers={mapMarkers}
            selectedId={selectedId}
            onSelectMarker={(m) => setSelectedId(m._id || m.id)}
            height="h-[360px] lg:h-[460px]"
            ariaLabel={t('disposal.page.mapAria')}
          />
        </div>

        <div className="lg:col-span-6 space-y-3">
          {loading ? (
            <Card className="p-10 flex justify-center">
              <Spinner size="md" />
            </Card>
          ) : points.length === 0 ? (
            <Card className="p-8 text-center space-y-2" data-testid="disposal-empty-state">
              <Recycle className="w-8 h-8 text-[#0F766E] mx-auto" aria-hidden="true" />
              <p className="text-sm font-medium text-[#171717]">{t('disposal.emptyState')}</p>
            </Card>
          ) : (
            points.map((pt) => {
              const lat = pt.location?.lat;
              const lng = pt.location?.lng;
              const isSelected = String(selectedId) === String(pt._id);

              return (
                <Card
                  key={pt._id}
                  onClick={() => setSelectedId(pt._id)}
                  className={`p-4 space-y-2.5 cursor-pointer transition border ${
                    isSelected
                      ? 'border-[#0F766E] ring-1 ring-[#0F766E]/20'
                      : 'border-neutral-900/10'
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-sm font-semibold text-[#171717]">{pt.name}</h2>
                        <Badge color="info">
                          {t(`disposal.types.${pt.type}`, { defaultValue: pt.type })}
                        </Badge>
                      </div>
                      <p className="text-xs text-[#525252] mt-1 flex items-start gap-1.5">
                        <MapPin size={13} className="shrink-0 mt-0.5" aria-hidden="true" />
                        <span>
                          {pt.address}, {pt.city}
                          {pt.district ? `, ${pt.district}` : ''}, {pt.state} - {pt.pincode}
                        </span>
                      </p>
                    </div>
                    {pt.distanceKm != null && <DistanceBadge distanceKm={pt.distanceKm} />}
                  </div>

                  {pt.optedInOrganization?.name && (
                    <p className="text-xs text-[#0F766E] flex items-center gap-1.5">
                      <Building2 size={13} aria-hidden="true" />
                      <span>
                        {t('disposal.optedInOrgLabel', { name: pt.optedInOrganization.name })}
                      </span>
                    </p>
                  )}

                  {pt.notes && <p className="text-xs text-[#262626]">{pt.notes}</p>}

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#525252]">
                    {pt.openingHours && (
                      <span className="inline-flex items-center gap-1">
                        <Clock size={12} aria-hidden="true" />
                        {pt.openingHours}
                      </span>
                    )}
                    {pt.contact && (
                      <span className="inline-flex items-center gap-1">
                        <Phone size={12} aria-hidden="true" />
                        {pt.contact}
                      </span>
                    )}
                    <span>
                      {t('disposal.lastVerifiedLabel', {
                        date: formatDateIST(pt.lastVerifiedAt),
                      })}
                    </span>
                  </div>

                  <div className="pt-2 border-t border-neutral-900/8 flex flex-wrap items-center justify-between gap-2">
                    {lat != null && lng != null ? (
                      <a
                        href={`https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}#map=16/${lat}/${lng}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        className="inline-flex items-center gap-1 text-xs font-medium text-[#0F766E] hover:underline"
                      >
                        <span>{t('disposal.openInMaps')}</span>
                        <ExternalLink size={12} aria-hidden="true" />
                      </a>
                    ) : (
                      <span />
                    )}

                    {user && (
                      <ReportProblemButton
                        targetType="disposalpoint"
                        targetId={pt._id}
                        defaultCategory="misleading_information"
                        label={t('disposal.reportIncorrectBtn')}
                      />
                    )}
                  </div>
                </Card>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}

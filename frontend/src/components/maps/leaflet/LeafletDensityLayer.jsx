import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { MapContainer, TileLayer, CircleMarker, Marker, Popup, Tooltip } from 'react-leaflet';
import { MapPin } from 'lucide-react';
import './leafletSetup';
import {
  OSM_ATTRIBUTION,
  OSM_TILE_URL,
  INDIA_MAX_BOUNDS,
  createTealTeardropIcon,
} from './leafletSetup';
import { INDIA_CENTER, toLatLng } from '../indiaGeo';

/**
 * Primary OpenStreetMap regional donation density map for Admin Analytics.
 * Uses rounded city aggregate coordinates and sqrt-scaled teal density circles.
 */
export default function LeafletDensityLayer({
  points = [],
  organizations = [],
  showOrganizations = false,
  height = 'h-[260px] sm:h-[320px]',
  ariaLabel,
}) {
  const { t } = useTranslation('common');
  const resolvedAria = ariaLabel || t('maps.defaultDensityAria');
  const containerRef = useRef(null);
  const [inView, setInView] = useState(typeof IntersectionObserver === 'undefined');

  useEffect(() => {
    if (inView || !containerRef.current || typeof IntersectionObserver === 'undefined') {
      return undefined;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setInView(true);
          observer.disconnect();
        }
      },
      { rootMargin: '120px' }
    );
    observer.observe(containerRef.current);
    return () => observer.disconnect();
  }, [inView]);

  const validPoints = useMemo(
    () =>
      (Array.isArray(points) ? points : [])
        .map((pt) => {
          const coords = toLatLng(pt);
          return coords
            ? {
                city: pt.city || t('maps.regionFallback'),
                count: Number(pt.count) || 0,
                lat: coords.lat,
                lng: coords.lng,
              }
            : null;
        })
        .filter(Boolean),
    [points, t]
  );

  const validOrgs = useMemo(() => {
    if (!showOrganizations) return [];
    return (Array.isArray(organizations) ? organizations : [])
      .map((org) => {
        const coords = toLatLng(org?.location || org);
        return coords
          ? {
              id: org._id || org.id || `${coords.lat},${coords.lng}`,
              name: org.name || t('maps.orgFallback'),
              city: org.city || '',
              lat: coords.lat,
              lng: coords.lng,
            }
          : null;
      })
      .filter(Boolean);
  }, [organizations, showOrganizations, t]);

  const orgIcon = useMemo(
    () => createTealTeardropIcon({ variant: 'organization', selected: false }),
    []
  );

  return (
    <div
      ref={containerRef}
      role="region"
      aria-label={resolvedAria}
      data-testid="leaflet-density-layer"
      className={`rounded-2xl overflow-hidden border border-teal-900/15 shadow-[0_8px_24px_-6px_rgba(15,118,110,0.14)] bg-[#F7F6F2] ${height}`}
    >
      {inView ? (
        <MapContainer
          center={[INDIA_CENTER.lat, INDIA_CENTER.lng]}
          zoom={4}
          minZoom={4}
          maxBounds={INDIA_MAX_BOUNDS}
          maxBoundsViscosity={0.8}
          className="mb-leaflet-map w-full h-full"
          scrollWheelZoom={false}
        >
          <TileLayer url={OSM_TILE_URL} attribution={OSM_ATTRIBUTION} />
          {validPoints.map((pt, i) => (
            <CircleMarker
              key={`${pt.city}-${i}`}
              center={[pt.lat, pt.lng]}
              radius={Math.min(28, 7 + Math.sqrt(pt.count) * 4)}
              pathOptions={{
                color: '#0F766E',
                fillColor: '#0D9488',
                fillOpacity: 0.42,
                weight: 1.5,
              }}
            >
              <Tooltip>
                <span className="font-medium text-xs">
                  {t('maps.densityDonations', { city: pt.city, count: pt.count })}
                </span>
              </Tooltip>
              <Popup>
                <div className="text-xs font-medium text-neutral-900">
                  {t('maps.densityDonations', { city: pt.city, count: pt.count })}
                </div>
              </Popup>
            </CircleMarker>
          ))}

          {validOrgs.map((org) => (
            <Marker key={org.id} position={[org.lat, org.lng]} icon={orgIcon}>
              <Popup>
                <div className="text-xs text-neutral-900">
                  <strong>{org.name}</strong>
                  {org.city ? <div>{org.city}</div> : null}
                </div>
              </Popup>
            </Marker>
          ))}
        </MapContainer>
      ) : (
        <div className="w-full h-full flex items-center justify-center text-xs text-[#525252] gap-2">
          <MapPin size={15} className="text-[#0F766E]" aria-hidden="true" />
          <span>{t('maps.loadingRegionalDensity')}</span>
        </div>
      )}
    </div>
  );
}

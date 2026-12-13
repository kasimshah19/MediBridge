import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { MapContainer, TileLayer, Marker, Popup, Circle, useMap } from 'react-leaflet';
import L from 'leaflet';
import { Crosshair, Move } from 'lucide-react';
import './leafletSetup';
import {
  OSM_ATTRIBUTION,
  OSM_TILE_URL,
  INDIA_MAX_BOUNDS,
  createTealTeardropIcon,
} from './leafletSetup';
import { INDIA_CENTER, toLatLng } from '../indiaGeo';

function BoundsFitter({ origin, circleCenter, markers, radiusKm, fitBounds }) {
  const map = useMap();

  useEffect(() => {
    if (!map || !fitBounds) return;
    const pts = [];
    const anchor = circleCenter || origin;
    if (anchor) pts.push([anchor.lat, anchor.lng]);

    if (anchor && radiusKm && Number(radiusKm) > 0) {
      const km = Number(radiusKm);
      const latDelta = km / 111.32;
      const lngDelta = km / Math.max(20, 111.32 * Math.cos((anchor.lat * Math.PI) / 180));
      pts.push([Math.min(38, anchor.lat + latDelta), anchor.lng]);
      pts.push([Math.max(6, anchor.lat - latDelta), anchor.lng]);
      pts.push([anchor.lat, Math.min(98, anchor.lng + lngDelta)]);
      pts.push([anchor.lat, Math.max(68, anchor.lng - lngDelta)]);
    }

    markers.forEach((m) => pts.push([m.lat, m.lng]));

    if (pts.length > 1) {
      map.fitBounds(L.latLngBounds(pts), { padding: [36, 36], maxZoom: 14, animate: false });
    } else if (pts.length === 1) {
      map.setView(pts[0], 11, { animate: false });
    }
  }, [map, origin, circleCenter, markers, radiusKm, fitBounds]);

  return null;
}

function TouchPanSync({ enabled }) {
  const map = useMap();
  useEffect(() => {
    if (!map?.dragging) return;
    if (enabled) {
      map.dragging.enable();
    } else {
      map.dragging.disable();
    }
  }, [map, enabled]);
  return null;
}

/**
 * Primary OpenStreetMap interactive explorer supporting markers, radius circle,
 * list/card syncing (`selectedId` / `onSelectMarker`), "Center on me", and touch scroll safety.
 */
export default function LeafletMapView({
  center = null,
  origin = null,
  originLabel,
  radiusKm = null,
  circle = null,
  fitBounds = true,
  markers = [],
  selectedId = null,
  onSelectMarker,
  onMarkerClick,
  renderPopupContent,
  showCenterOnMe = false,
  showMyLocation = false,
  onCenterOnMe,
  locating = false,
  interactive = true,
  height = 'h-80 sm:h-96',
  ariaLabel,
}) {
  const { t } = useTranslation('common');
  const resolvedOriginLabel = originLabel || t('maps.defaultOriginLabel');
  const resolvedAriaLabel = ariaLabel || t('maps.defaultMapViewAria');
  const originPoint = useMemo(() => toLatLng(origin), [origin]);
  const circleObj = circle && toLatLng(circle.center) ? circle : null;
  const effectiveRadiusKm = radiusKm ?? circleObj?.radiusKm ?? null;
  const centerPoint = useMemo(
    () => toLatLng(center) || originPoint || toLatLng(circleObj?.center) || INDIA_CENTER,
    [center, originPoint, circleObj]
  );

  const validMarkers = useMemo(
    () =>
      (Array.isArray(markers) ? markers : [])
        .map((m) => {
          const coords = toLatLng(m);
          return coords ? { ...m, lat: coords.lat, lng: coords.lng } : null;
        })
        .filter(Boolean)
        .slice(0, 100),
    [markers]
  );

  const isCoarseTouch = useMemo(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
    return Boolean(window.matchMedia('(pointer: coarse)')?.matches);
  }, []);

  const [touchPanEnabled, setTouchPanEnabled] = useState(!isCoarseTouch);

  useEffect(() => {
    if (!selectedId) return undefined;
    const handleKey = (e) => {
      if (e.key === 'Escape') {
        onSelectMarker?.(null);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [selectedId, onSelectMarker]);

  const userIcon = useMemo(() => createTealTeardropIcon({ variant: 'user' }), []);
  const circleCenter = originPoint || toLatLng(circleObj?.center) || toLatLng(center);
  const canShowCenterBtn = Boolean((showCenterOnMe || showMyLocation) && onCenterOnMe);

  const handleMarkerClick = (marker) => {
    onSelectMarker?.(marker);
    onMarkerClick?.(marker);
  };

  return (
    <div
      role="region"
      aria-label={resolvedAriaLabel}
      data-testid="leaflet-map-view"
      className={`relative rounded-2xl overflow-hidden border border-teal-900/15 shadow-[0_8px_24px_-6px_rgba(15,118,110,0.14)] bg-[#F7F6F2] ${height}`}
    >
      <MapContainer
        center={[centerPoint.lat, centerPoint.lng]}
        zoom={originPoint ? 11 : 5}
        minZoom={3}
        maxBounds={INDIA_MAX_BOUNDS}
        maxBoundsViscosity={0.8}
        className="mb-leaflet-map w-full h-full z-0"
        scrollWheelZoom={false}
        dragging={interactive ? touchPanEnabled : false}
        zoomControl={interactive}
      >
        <TileLayer attribution={OSM_ATTRIBUTION} url={OSM_TILE_URL} />

        <BoundsFitter
          origin={originPoint}
          circleCenter={circleCenter}
          markers={validMarkers}
          radiusKm={effectiveRadiusKm}
          fitBounds={fitBounds}
        />
        {interactive && <TouchPanSync enabled={touchPanEnabled} />}

        {circleCenter && effectiveRadiusKm && Number(effectiveRadiusKm) > 0 && (
          <Circle
            center={[circleCenter.lat, circleCenter.lng]}
            radius={Number(effectiveRadiusKm) * 1000}
            pathOptions={{
              color: '#0F766E',
              fillColor: '#0D9488',
              fillOpacity: 0.1,
              weight: 1.5,
              dashArray: '6, 6',
            }}
          />
        )}

        {originPoint && (
          <Marker position={[originPoint.lat, originPoint.lng]} icon={userIcon} title={resolvedOriginLabel || t('maps.searchOriginAlt')} alt={resolvedOriginLabel || t('maps.searchOriginAlt')}>
            <Popup>
              <div className="text-xs font-semibold text-neutral-900">{resolvedOriginLabel}</div>
            </Popup>
          </Marker>
        )}

        {validMarkers.map((marker) => {
          const isSelected = String(marker.id) === String(selectedId) || Boolean(marker.selected);
          const icon = createTealTeardropIcon({
            variant: marker.type || 'organization',
            selected: isSelected,
          });

          return (
            <Marker
              title={marker.label || t('maps.nearbyLocationAlt')}
              alt={marker.label || t('maps.nearbyLocationAlt')}
              key={marker.id}
              position={[marker.lat, marker.lng]}
              icon={icon}
              zIndexOffset={isSelected ? 500 : 100}
              eventHandlers={{
                click: () => handleMarkerClick(marker),
              }}
            >
              <Popup>
                <div className="min-w-[180px] text-xs text-neutral-900">
                  {renderPopupContent ? renderPopupContent(marker) : marker.label}
                </div>
              </Popup>
            </Marker>
          );
        })}
      </MapContainer>

      {canShowCenterBtn && (
        <button
          type="button"
          onClick={onCenterOnMe}
          disabled={locating}
          aria-label={t('maps.centerOnMe')}
          title={t('maps.centerOnMe')}
          className="absolute top-3 right-3 z-[400] min-h-[44px] px-3.5 py-2 rounded-xl bg-white/95 hover:bg-white border border-teal-900/15 shadow-sm text-xs font-medium text-[#171717] inline-flex items-center gap-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] disabled:opacity-60"
        >
          <Crosshair
            size={14}
            aria-hidden="true"
            className={`text-[#0F766E] ${locating ? 'animate-spin' : ''}`}
          />
          <span>{t('maps.centerOnMe')}</span>
        </button>
      )}

      {interactive && isCoarseTouch && (
        <button
          type="button"
          onClick={() => setTouchPanEnabled((prev) => !prev)}
          className="absolute bottom-8 left-3 z-[400] min-h-[44px] px-3 py-1.5 rounded-xl bg-white/95 border border-teal-900/15 shadow-sm text-[11px] font-medium text-[#171717] inline-flex items-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
        >
          <Move size={13} className="text-[#0F766E]" aria-hidden="true" />
          <span>{touchPanEnabled ? t('maps.lockPageScroll') : t('maps.tapToPan')}</span>
        </button>
      )}
    </div>
  );
}

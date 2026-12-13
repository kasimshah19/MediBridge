import { useState, useEffect, useRef, useMemo, useId } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Map,
  AdvancedMarker,
  InfoWindow,
  ColorScheme,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import { MarkerClusterer } from '@googlemaps/markerclusterer';
import { Crosshair, MapPin } from 'lucide-react';
import { useGoogleMapState } from './GoogleMapContext';
import { INDIA_CENTER, INDIA_BOUNDS, toLatLng } from './indiaGeo';

const PIN_STYLES = {
  organization: { bg: '#0F766E', border: '#115E59', glyph: '#FFFFFF' },
  'donation-approximate': { bg: '#4F46E5', border: '#3730A3', glyph: '#FFFFFF' },
  'handover-exact': { bg: '#059669', border: '#065F46', glyph: '#FFFFFF' },
  user: { bg: '#0284C7', border: '#075985', glyph: '#FFFFFF' },
};

function TeardropMarkerIcon({ kind = 'organization', selected = false }) {
  const palette = PIN_STYLES[kind] || PIN_STYLES.organization;
  const scaleClass = selected ? 'scale-125 drop-shadow-md' : 'hover:scale-110';

  return (
    <div
      className={`relative flex items-center justify-center transition-transform cursor-pointer ${scaleClass}`}
      aria-hidden="true"
    >
      {kind === 'donation-approximate' && (
        <span className="absolute -inset-2 rounded-full border-2 border-dashed border-indigo-400/70 bg-indigo-500/10" />
      )}
      {kind === 'user' && (
        <span className="absolute -inset-1.5 rounded-full bg-sky-500/20 animate-pulse" />
      )}
      <svg width="30" height="38" viewBox="0 0 30 38" fill="none" className="relative">
        <path
          d="M15 36.5C15 36.5 28 24.1 28 14.2C28 6.91 22.18 1 15 1C7.82 1 2 6.91 2 14.2C2 24.1 15 36.5 15 36.5Z"
          fill={palette.bg}
          stroke={palette.border}
          strokeWidth={selected ? '2.5' : '1.75'}
        />
        <circle cx="15" cy="14" r="5" fill={palette.glyph} />
      </svg>
    </div>
  );
}

function buildMarkerPinDomElement(kind, selected) {
  const palette = PIN_STYLES[kind] || PIN_STYLES.organization;
  const wrapper = document.createElement('div');
  wrapper.style.cursor = 'pointer';
  wrapper.style.transform = selected ? 'scale(1.2)' : 'scale(1)';
  wrapper.innerHTML = `<svg width="30" height="38" viewBox="0 0 30 38" fill="none"><path d="M15 36.5C15 36.5 28 24.1 28 14.2C28 6.91 22.18 1 15 1C7.82 1 2 6.91 2 14.2C2 24.1 15 36.5 15 36.5Z" fill="${palette.bg}" stroke="${palette.border}" stroke-width="${selected ? '2.5' : '1.75'}"/><circle cx="15" cy="14" r="5" fill="${palette.glyph}"/></svg>`;
  return wrapper;
}

function SearchCircleLayer({ map, center, radiusKm }) {
  const circleRef = useRef(null);

  useEffect(() => {
    if (!map || !center || !radiusKm || typeof window === 'undefined' || !window.google?.maps?.Circle) {
      return undefined;
    }

    const circle = new window.google.maps.Circle({
      map,
      center,
      radius: Number(radiusKm) * 1000,
      strokeColor: '#0F766E',
      strokeOpacity: 0.65,
      strokeWeight: 1.5,
      fillColor: '#0F766E',
      fillOpacity: 0.1,
      clickable: false,
    });
    circleRef.current = circle;

    return () => {
      circle.setMap(null);
      circleRef.current = null;
    };
  }, [map, center, radiusKm]);

  return null;
}

function MapBoundsController({ map, origin, markers, radiusKm }) {
  const signature = useMemo(() => {
    const o = origin ? `${origin.lat.toFixed(4)},${origin.lng.toFixed(4)}` : 'none';
    const pts = markers.map((m) => `${m.id}:${m.lat.toFixed(4)},${m.lng.toFixed(4)}`).join('|');
    return `${o}__r:${radiusKm || 0}__m:${pts}`;
  }, [origin, markers, radiusKm]);

  useEffect(() => {
    if (!map || typeof window === 'undefined' || !window.google?.maps?.LatLngBounds) return;

    const bounds = new window.google.maps.LatLngBounds();
    let count = 0;

    if (origin) {
      bounds.extend(origin);
      count += 1;
      if (radiusKm && Number(radiusKm) > 0) {
        const km = Number(radiusKm);
        const latDelta = km / 111.32;
        const lngDelta = km / Math.max(20, 111.32 * Math.cos((origin.lat * Math.PI) / 180));
        bounds.extend({ lat: origin.lat + latDelta, lng: origin.lng });
        bounds.extend({ lat: origin.lat - latDelta, lng: origin.lng });
        bounds.extend({ lat: origin.lat, lng: origin.lng + lngDelta });
        bounds.extend({ lat: origin.lat, lng: origin.lng - lngDelta });
        count += 1;
      }
    }

    markers.forEach((m) => {
      bounds.extend({ lat: m.lat, lng: m.lng });
      count += 1;
    });

    if (count === 0) {
      map.panTo(INDIA_CENTER);
      map.setZoom(5);
      return;
    }

    if (count === 1 && !radiusKm) {
      const target = origin || { lat: markers[0].lat, lng: markers[0].lng };
      map.panTo(target);
      map.setZoom(13);
      return;
    }

    map.fitBounds(bounds, { top: 48, right: 40, bottom: 48, left: 40 });
    if (window.google.maps.event?.addListenerOnce) {
      window.google.maps.event.addListenerOnce(map, 'idle', () => {
        const currentZoom = map.getZoom?.();
        if (typeof currentZoom === 'number' && currentZoom > 14) {
          map.setZoom(14);
        }
      });
    }
  }, [map, signature, origin, markers, radiusKm]);

  return null;
}

function ClusteredMarkersLayer({ map, markers, selectedId, onSelectMarker }) {
  const markerLib = useMapsLibrary('marker');
  const markerLibRef = useRef(markerLib);
  markerLibRef.current = markerLib;
  const onSelectRef = useRef(onSelectMarker);
  onSelectRef.current = onSelectMarker;

  const hasMarkerClass = Boolean(markerLib?.AdvancedMarkerElement);
  const markerSignature = useMemo(
    () =>
      markers
        .map((m) => `${m.id}:${m.lat.toFixed(4)},${m.lng.toFixed(4)}:${m.id === selectedId ? 1 : 0}`)
        .join('|'),
    [markers, selectedId]
  );

  useEffect(() => {
    const AdvancedMarkerElement = markerLibRef.current?.AdvancedMarkerElement;
    if (!map || !AdvancedMarkerElement) return undefined;

    const created = markers.map((marker) => {
      const advMarker = new AdvancedMarkerElement({
        position: { lat: marker.lat, lng: marker.lng },
        title: marker.label || 'Location',
        content: buildMarkerPinDomElement(marker.type, marker.id === selectedId),
      });
      advMarker.addListener('click', () => {
        onSelectRef.current?.(marker);
      });
      return advMarker;
    });

    const clusterer = new MarkerClusterer({
      map,
      markers: created,
    });

    return () => {
      clusterer.clearMarkers();
      created.forEach((m) => {
        m.map = null;
      });
    };
  }, [map, hasMarkerClass, markerSignature]);

  return null;
}

/**
 * Shared Google Maps Explorer view (`@vis.gl/react-google-maps`) supporting:
 * - Lazy IntersectionObserver mounting
 * - Teal radius search Circle overlay
 * - Typed custom SVG pins (`organization`, `donation-approximate`, `handover-exact`, `user`)
 * - In-map InfoWindow closing cleanly on Escape or close button
 * - Optional MarkerClusterer support for dense admin views
 * - Auto fitBounds with single-point zoom cap
 * - "Center on me" quick-focus button
 */
export default function GoogleMapView({
  center = null,
  origin = null,
  circle = null,
  originLabel,
  radiusKm = null,
  fitBounds = true,
  markers = [],
  selectedId = null,
  onSelectMarker,
  onMarkerClick,
  renderPopupContent,
  clustering = false,
  interactive = true,
  showCenterOnMe = false,
  showMyLocation = false,
  onCenterOnMe,
  locating = false,
  height = 'h-80 sm:h-96',
  ariaLabel,
}) {
  const { t } = useTranslation('common');
  const resolvedOriginLabel = originLabel || t('maps.defaultOriginLabel');
  const resolvedAriaLabel = ariaLabel || t('maps.defaultMapViewAria');
  const mapState = useGoogleMapState();
  const mapId = mapState?.mapId || (import.meta.env.VITE_GOOGLE_MAPS_MAP_ID || '').trim();
  const mapIdKey = useId();
  const map = useMap(mapIdKey);

  const containerRef = useRef(null);
  const [inView, setInView] = useState(typeof IntersectionObserver === 'undefined');

  useEffect(() => {
    if (inView || !containerRef.current || typeof IntersectionObserver === 'undefined') {
      return undefined;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setInView(true);
          observer.disconnect();
        }
      },
      { rootMargin: '120px' }
    );

    observer.observe(containerRef.current);
    return () => observer.disconnect();
  }, [inView]);

  const handleMarkerSelect = (markerOrNull) => {
    onSelectMarker?.(markerOrNull);
    if (markerOrNull) {
      onMarkerClick?.(markerOrNull);
    }
  };

  // Close active InfoWindow on Escape
  useEffect(() => {
    if (!selectedId || (!onSelectMarker && !onMarkerClick)) return undefined;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        onSelectMarker?.(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedId, onSelectMarker, onMarkerClick]);

  const originPoint = useMemo(() => toLatLng(circle?.center || origin), [circle?.center, origin]);
  const effectiveRadiusKm = circle?.radiusKm ?? radiusKm;
  const centerPoint = useMemo(() => toLatLng(center) || originPoint || INDIA_CENTER, [center, originPoint]);

  const validMarkers = useMemo(
    () =>
      (Array.isArray(markers) ? markers : [])
        .map((m) => {
          const coords = toLatLng(m);
          if (!coords) return null;
          return { ...m, lat: coords.lat, lng: coords.lng };
        })
        .filter(Boolean),
    [markers]
  );

  const activeMarker = useMemo(
    () => validMarkers.find((m) => String(m.id) === String(selectedId)) || null,
    [validMarkers, selectedId]
  );

  const circleCenter = originPoint || toLatLng(center);
  const canShowCenterBtn = Boolean((showCenterOnMe || showMyLocation) && onCenterOnMe);

  return (
    <div
      ref={containerRef}
      role="region"
      aria-label={resolvedAriaLabel}
      className={`relative rounded-2xl overflow-hidden border border-teal-900/15 shadow-[0_8px_24px_-6px_rgba(15,118,110,0.12)] bg-[#F7F6F2] ${height}`}
    >
      {inView ? (
        <Map
          id={mapIdKey}
          mapId={mapId}
          defaultCenter={centerPoint}
          defaultZoom={originPoint ? 11 : 5}
          minZoom={3}
          restriction={{ latLngBounds: INDIA_BOUNDS, strictBounds: false }}
          colorScheme={ColorScheme.LIGHT}
          gestureHandling={interactive ? 'cooperative' : 'none'}
          clickableIcons={false}
          mapTypeControl={false}
          streetViewControl={false}
          fullscreenControl={interactive}
          zoomControl={interactive}
          onClick={() => handleMarkerSelect(null)}
          className="w-full h-full"
          style={{ width: '100%', height: '100%' }}
        >
          {fitBounds && (
            <MapBoundsController
              map={map}
              origin={originPoint}
              markers={validMarkers}
              radiusKm={effectiveRadiusKm}
            />
          )}

          <SearchCircleLayer
            map={map}
            center={circleCenter}
            radiusKm={effectiveRadiusKm}
          />

          {originPoint && (
            <AdvancedMarker
              position={originPoint}
              title={resolvedOriginLabel}
              zIndex={40}
            >
              <TeardropMarkerIcon kind="user" selected={false} />
            </AdvancedMarker>
          )}

          {clustering ? (
            <ClusteredMarkersLayer
              map={map}
              markers={validMarkers}
              selectedId={selectedId}
              onSelectMarker={handleMarkerSelect}
            />
          ) : (
            validMarkers.map((marker) => {
              const isSelected = String(marker.id) === String(selectedId) || Boolean(marker.selected);
              return (
                <AdvancedMarker
                  key={marker.id}
                  position={{ lat: marker.lat, lng: marker.lng }}
                  title={marker.label || t('maps.nearbyLocationAlt')}
                  zIndex={isSelected ? 50 : 20}
                  onClick={() => handleMarkerSelect(marker)}
                >
                  <TeardropMarkerIcon kind={marker.type} selected={isSelected} />
                </AdvancedMarker>
              );
            })
          )}

          {activeMarker && (
            <InfoWindow
              position={{ lat: activeMarker.lat, lng: activeMarker.lng }}
              pixelOffset={[0, -34]}
              onCloseClick={() => onSelectMarker?.(null)}
            >
              <div className="min-w-[200px] max-w-[260px] text-neutral-900 p-0.5">
                {renderPopupContent ? (
                  renderPopupContent(activeMarker)
                ) : (
                  <div className="space-y-1">
                    <p className="text-xs font-semibold text-neutral-900">{activeMarker.label}</p>
                    {activeMarker.sublabel && (
                      <p className="text-[11px] text-neutral-600">{activeMarker.sublabel}</p>
                    )}
                  </div>
                )}
              </div>
            </InfoWindow>
          )}
        </Map>
      ) : (
        <div className="w-full h-full flex items-center justify-center text-xs text-[#525252] gap-2">
          <MapPin size={15} className="text-[#0F766E]" />
          <span>{t('maps.loadingMap')}</span>
        </div>
      )}

      {canShowCenterBtn && (
        <button
          type="button"
          onClick={onCenterOnMe}
          disabled={locating}
          aria-label={t('maps.centerOnMe')}
          title={t('maps.centerOnMe')}
          className="absolute top-3 left-3 z-10 min-h-[40px] px-3 py-1.5 rounded-xl bg-white/95 hover:bg-white border border-teal-900/15 shadow-sm text-xs font-medium text-[#171717] inline-flex items-center gap-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] disabled:opacity-60"
        >
          <Crosshair size={14} className={`text-[#0F766E] ${locating ? 'animate-spin' : ''}`} />
          <span>{t('maps.centerOnMe')}</span>
        </button>
      )}
    </div>
  );
}

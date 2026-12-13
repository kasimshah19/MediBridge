import { useState, useEffect, useRef, useMemo, useId } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Map,
  AdvancedMarker,
  InfoWindow,
  ColorScheme,
  useMap,
} from '@vis.gl/react-google-maps';
import { MapPin } from 'lucide-react';
import { useGoogleMapState } from './GoogleMapContext';
import { INDIA_CENTER, INDIA_BOUNDS, toLatLng } from './indiaGeo';

function DensityCirclesLayer({ map, points, onHoverPoint, onSelectPoint, activeCity }) {
  useEffect(() => {
    if (!map || !points.length || typeof window === 'undefined' || !window.google?.maps?.Circle) {
      return undefined;
    }

    const maxCount = Math.max(...points.map((p) => Number(p.count) || 1), 1);
    const created = points.map((pt) => {
      const ratio = Math.sqrt((Number(pt.count) || 1) / maxCount);
      const radiusMeters = Math.round(Math.min(90000, Math.max(18000, ratio * 85000)));
      const isHighlighted = activeCity && activeCity === pt.city;

      const circle = new window.google.maps.Circle({
        map,
        center: { lat: pt.lat, lng: pt.lng },
        radius: radiusMeters,
        strokeColor: '#0F766E',
        strokeOpacity: isHighlighted ? 0.9 : 0.7,
        strokeWeight: isHighlighted ? 2.5 : 1.5,
        fillColor: '#0D9488',
        fillOpacity: isHighlighted ? 0.55 : 0.35,
        clickable: true,
      });

      const overListener = circle.addListener('mouseover', () => {
        circle.setOptions({ fillOpacity: 0.6, strokeWeight: 2.5 });
        onHoverPoint?.(pt);
      });
      const outListener = circle.addListener('mouseout', () => {
        circle.setOptions({
          fillOpacity: isHighlighted ? 0.55 : 0.35,
          strokeWeight: isHighlighted ? 2.5 : 1.5,
        });
      });
      const clickListener = circle.addListener('click', () => {
        onSelectPoint?.(pt);
      });

      return { circle, overListener, outListener, clickListener };
    });

    return () => {
      created.forEach(({ circle, overListener, outListener, clickListener }) => {
        overListener?.remove?.();
        outListener?.remove?.();
        clickListener?.remove?.();
        circle.setMap(null);
      });
    };
  }, [map, points, onHoverPoint, onSelectPoint, activeCity]);

  return null;
}

/**
 * Interactive regional donation density layer using Google Maps Circles scaled by sqrt(count).
 * Never exposes donor exact coordinates or PII; InfoWindows show city name and count only.
 */
export default function GoogleDensityLayer({
  points = [],
  organizations = [],
  showOrganizations = false,
  height = 'h-[260px] sm:h-[320px]',
  ariaLabel,
}) {
  const { t } = useTranslation('common');
  const resolvedAriaLabel = ariaLabel || t('maps.defaultDensityAria');
  const mapState = useGoogleMapState();
  const mapId = mapState?.mapId || (import.meta.env.VITE_GOOGLE_MAPS_MAP_ID || '').trim();
  const mapIdKey = useId();
  const map = useMap(mapIdKey);

  const containerRef = useRef(null);
  const [inView, setInView] = useState(typeof IntersectionObserver === 'undefined');
  const [activePoint, setActivePoint] = useState(null);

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

  const validPoints = useMemo(
    () =>
      (Array.isArray(points) ? points : [])
        .map((pt) => {
          const coords = toLatLng(pt);
          if (!coords) return null;
          return {
            city: pt.city || 'Region',
            count: Number(pt.count) || 0,
            lat: coords.lat,
            lng: coords.lng,
          };
        })
        .filter(Boolean),
    [points]
  );

  const validOrgs = useMemo(
    () =>
      showOrganizations
        ? (Array.isArray(organizations) ? organizations : [])
            .map((org) => {
              const coords = toLatLng(org.location || org);
              if (!coords) return null;
              return { id: org._id || org.id || org.name, name: org.name, city: org.city, ...coords };
            })
            .filter(Boolean)
        : [],
    [organizations, showOrganizations]
  );

  return (
    <div
      ref={containerRef}
      role="region"
      aria-label={resolvedAriaLabel}
      className={`relative rounded-xl overflow-hidden border border-neutral-900/10 bg-[#F7F6F2] ${height}`}
    >
      {inView ? (
        <Map
          id={mapIdKey}
          mapId={mapId}
          defaultCenter={INDIA_CENTER}
          defaultZoom={4.5}
          minZoom={4}
          restriction={{ latLngBounds: INDIA_BOUNDS, strictBounds: false }}
          colorScheme={ColorScheme.LIGHT}
          gestureHandling="cooperative"
          clickableIcons={false}
          mapTypeControl={false}
          streetViewControl={false}
          fullscreenControl={true}
          zoomControl={true}
          onClick={() => setActivePoint(null)}
          className="w-full h-full"
          style={{ width: '100%', height: '100%' }}
        >
          <DensityCirclesLayer
            map={map}
            points={validPoints}
            activeCity={activePoint?.city}
            onHoverPoint={setActivePoint}
            onSelectPoint={setActivePoint}
          />

          {validOrgs.map((org) => (
            <AdvancedMarker
              key={org.id}
              position={{ lat: org.lat, lng: org.lng }}
              title={`${org.name || t('maps.orgFallback')}${org.city ? ` (${org.city})` : ''}`}
            >
              <span
                className="block w-3 h-3 rounded-full bg-emerald-700 border-2 border-white shadow-sm"
                aria-hidden="true"
              />
            </AdvancedMarker>
          ))}

          {activePoint && (
            <InfoWindow
              position={{ lat: activePoint.lat, lng: activePoint.lng }}
              onCloseClick={() => setActivePoint(null)}
            >
              <div className="px-1 py-0.5 text-neutral-900">
                <p className="font-semibold text-xs text-neutral-900">{activePoint.city}</p>
                <p className="text-[11px] text-[#0F766E] font-medium">
                  {t('maps.infoDonations', { count: activePoint.count })}
                </p>
              </div>
            </InfoWindow>
          )}
        </Map>
      ) : (
        <div className="w-full h-full flex items-center justify-center text-xs text-[#525252] gap-2">
          <MapPin size={15} className="text-[#0F766E]" />
          <span>{t('maps.loadingRegionalMap')}</span>
        </div>
      )}

      {/* Circle size legend */}
      <div className="absolute bottom-3 left-3 z-10 bg-white/95 border border-neutral-900/10 rounded-lg px-2.5 py-1.5 shadow-sm flex items-center gap-3 text-[11px] text-[#525252] pointer-events-none">
        <span className="font-medium text-[#171717]">{t('maps.volumeLegend')}</span>
        <span className="inline-flex items-center gap-1">
          <span className="w-2 h-2 rounded-full bg-[#0D9488]/60 border border-[#0F766E]" />
          1–5
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="w-3 h-3 rounded-full bg-[#0D9488]/60 border border-[#0F766E]" />
          6–20
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="w-4 h-4 rounded-full bg-[#0D9488]/60 border border-[#0F766E]" />
          20+
        </span>
      </div>
    </div>
  );
}

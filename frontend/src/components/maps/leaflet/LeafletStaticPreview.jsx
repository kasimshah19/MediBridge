import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { MapContainer, TileLayer, Marker } from 'react-leaflet';
import { ExternalLink, MapPin } from 'lucide-react';
import './leafletSetup';
import {
  OSM_ATTRIBUTION,
  OSM_TILE_URL,
  createTealTeardropIcon,
} from './leafletSetup';
import { isValidCoord, buildGoogleMapsSearchUrl } from '../indiaGeo';

/**
 * Primary read-only OpenStreetMap preview card with lazy viewport mounting
 * (IntersectionObserver) and external Google Maps deep-link.
 */
export default function LeafletStaticPreview({
  value,
  height = 'h-52',
  title,
  zoom = 15,
  showCoordinates = true,
}) {
  const { t } = useTranslation('common');
  const resolvedTitle = title || t('maps.defaultPreviewTitle');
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

  const pinIcon = useMemo(
    () => createTealTeardropIcon({ variant: 'pickup', selected: false }),
    []
  );

  if (!isValidCoord(value)) return null;

  const coords = { lat: Number(value.lat), lng: Number(value.lng) };
  const externalUrl = buildGoogleMapsSearchUrl(coords.lat, coords.lng);

  return (
    <div className="space-y-2" data-testid="leaflet-static-preview">
      <div
        ref={containerRef}
        role="region"
        aria-label={resolvedTitle}
        className={`rounded-2xl overflow-hidden border border-teal-900/15 shadow-[0_8px_24px_-6px_rgba(15,118,110,0.14)] bg-[#F7F6F2] ${height}`}
      >
        {inView ? (
          <MapContainer
            center={[coords.lat, coords.lng]}
            zoom={zoom}
            scrollWheelZoom={false}
            dragging={false}
            doubleClickZoom={false}
            touchZoom={false}
            zoomControl={false}
            className="mb-leaflet-map w-full h-full"
          >
            <TileLayer attribution={OSM_ATTRIBUTION} url={OSM_TILE_URL} />
            <Marker title={resolvedTitle} alt={resolvedTitle} keyboard={false} interactive={false} position={[coords.lat, coords.lng]} icon={pinIcon} />
          </MapContainer>
        ) : (
          <div className="w-full h-full flex items-center justify-center text-xs text-[#525252] gap-2">
            <MapPin size={15} className="text-[#0F766E]" aria-hidden="true" />
            <span>{t('maps.loadingPreview')}</span>
          </div>
        )}
      </div>

      <div className="flex items-center justify-between text-xs text-[#525252]">
        {showCoordinates ? (
          <span className="font-mono text-[11px] text-[#525252]">
            {coords.lat.toFixed(4)}° N, {coords.lng.toFixed(4)}° E
          </span>
        ) : (
          <span />
        )}
        <a
          href={externalUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 font-medium text-[#0F766E] hover:text-[#115E59] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] rounded min-h-[36px] px-1"
        >
          <span>{t('maps.openInGoogleMaps')}</span>
          <ExternalLink size={13} aria-hidden="true" />
        </a>
      </div>
    </div>
  );
}

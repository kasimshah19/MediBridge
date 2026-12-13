import { useState, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Map, AdvancedMarker, Pin, ColorScheme } from '@vis.gl/react-google-maps';
import { ExternalLink, MapPin } from 'lucide-react';
import { useGoogleMapState } from './GoogleMapContext';
import { isValidCoord, buildGoogleMapsSearchUrl } from './indiaGeo';

/**
 * Read-only Google Maps preview rendered lazily on scroll (`IntersectionObserver`)
 * using the loaded Maps JS API (`gestureHandling="none"`) plus an "Open in Google Maps" link.
 */
export default function GoogleStaticPreview({
  value,
  height = 'h-52',
  title,
  zoom = 15,
  showCoordinates = true,
}) {
  const { t } = useTranslation('common');
  const resolvedTitle = title || t('maps.defaultPreviewTitle');
  const mapState = useGoogleMapState();
  const mapId = mapState?.mapId || (import.meta.env.VITE_GOOGLE_MAPS_MAP_ID || '').trim();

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

  if (!isValidCoord(value)) return null;

  const coords = { lat: Number(value.lat), lng: Number(value.lng) };
  const externalUrl = buildGoogleMapsSearchUrl(coords.lat, coords.lng);

  return (
    <div ref={containerRef} className="space-y-2">
      <div
        role="region"
        aria-label={resolvedTitle}
        className={`rounded-2xl overflow-hidden border border-teal-900/15 shadow-[0_8px_24px_-6px_rgba(15,118,110,0.12)] bg-[#F7F6F2] ${height}`}
      >
        {inView ? (
          <Map
            mapId={mapId}
            defaultCenter={coords}
            center={coords}
            defaultZoom={zoom}
            zoom={zoom}
            colorScheme={ColorScheme.LIGHT}
            gestureHandling="none"
            disableDefaultUI={true}
            mapTypeControl={false}
            streetViewControl={false}
            zoomControl={false}
            fullscreenControl={false}
            clickableIcons={false}
            className="w-full h-full"
            style={{ width: '100%', height: '100%' }}
          >
            <AdvancedMarker position={coords} title={resolvedTitle}>
              <Pin
                background="#0F766E"
                borderColor="#115E59"
                glyphColor="#FFFFFF"
              />
            </AdvancedMarker>
          </Map>
        ) : (
          <div className="w-full h-full flex items-center justify-center text-xs text-[#525252] gap-2">
            <MapPin size={15} className="text-[#0F766E]" />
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
          className="inline-flex items-center gap-1.5 font-medium text-[#0F766E] hover:text-[#115E59] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] rounded"
        >
          <span>{t('maps.openInGoogleMaps')}</span>
          <ExternalLink size={13} aria-hidden="true" />
        </a>
      </div>
    </div>
  );
}

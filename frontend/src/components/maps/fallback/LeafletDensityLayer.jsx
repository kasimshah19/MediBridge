import { useMemo } from 'react';
import { MapContainer, TileLayer, CircleMarker, Tooltip } from 'react-leaflet';
import './leafletSetup';
import { OSM_ATTRIBUTION } from './leafletSetup';
import { INDIA_CENTER, toLatLng } from '../indiaGeo';

/**
 * Backup Leaflet density circle map used strictly when Google Maps is unavailable.
 */
export default function LeafletDensityLayer({
  points = [],
  height = 'h-[260px] sm:h-[320px]',
  ariaLabel = 'Regional Donation Density Backup Map',
}) {
  const validPoints = useMemo(
    () =>
      (Array.isArray(points) ? points : [])
        .map((pt) => {
          const coords = toLatLng(pt);
          return coords
            ? {
                city: pt.city || 'Region',
                count: Number(pt.count) || 0,
                lat: coords.lat,
                lng: coords.lng,
              }
            : null;
        })
        .filter(Boolean),
    [points]
  );

  return (
    <div
      role="region"
      aria-label={ariaLabel}
      data-testid="leaflet-density-fallback"
      className={`rounded-xl overflow-hidden border border-neutral-900/10 ${height}`}
    >
      <MapContainer
        center={[INDIA_CENTER.lat, INDIA_CENTER.lng]}
        zoom={4}
        className="w-full h-full"
        scrollWheelZoom={false}
      >
        <TileLayer
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          attribution={OSM_ATTRIBUTION}
        />
        {validPoints.map((pt, i) => (
          <CircleMarker
            key={`${pt.city}-${i}`}
            center={[pt.lat, pt.lng]}
            radius={Math.min(28, 7 + Math.sqrt(pt.count) * 4)}
            pathOptions={{
              color: '#0F766E',
              fillColor: '#0D9488',
              fillOpacity: 0.45,
              weight: 1.5,
            }}
          >
            <Tooltip>
              <span className="font-medium text-xs">
                {pt.city}: {pt.count} donation{pt.count === 1 ? '' : 's'}
              </span>
            </Tooltip>
          </CircleMarker>
        ))}
      </MapContainer>
    </div>
  );
}

import { MapContainer, TileLayer, Marker } from 'react-leaflet';
import { ExternalLink } from 'lucide-react';
import '../../utils/leafletSetup';
import { OSM_ATTRIBUTION } from '../../utils/leafletSetup';
import { isValidCoord, buildGoogleMapsSearchUrl } from './indiaGeo';

/**
 * Read-only Leaflet preview map used as a non-blocking backup when Google Maps
 * is unconfigured or unavailable.
 */
export default function LeafletMiniMap({
  value,
  height = 'h-52',
  title = 'Pickup location preview',
}) {
  if (!isValidCoord(value)) return null;

  const coords = { lat: Number(value.lat), lng: Number(value.lng) };
  const externalUrl = buildGoogleMapsSearchUrl(coords.lat, coords.lng);

  return (
    <div className="space-y-2">
      <div
        role="region"
        aria-label={title}
        className={`rounded-2xl overflow-hidden border border-slate-200 ${height}`}
      >
        <MapContainer
          center={[coords.lat, coords.lng]}
          zoom={14}
          scrollWheelZoom={false}
          dragging={false}
          doubleClickZoom={false}
          zoomControl={false}
          className="w-full h-full"
        >
          <TileLayer
            attribution={OSM_ATTRIBUTION}
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />
          <Marker position={[coords.lat, coords.lng]} />
        </MapContainer>
      </div>

      <div className="flex items-center justify-between text-xs text-[#525252]">
        <span className="font-mono text-[11px] text-[#525252]">
          {coords.lat.toFixed(4)}° N, {coords.lng.toFixed(4)}° E
        </span>
        <a
          href={externalUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 font-medium text-[#0F766E] hover:text-[#115E59] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] rounded"
        >
          <span>Open in Google Maps</span>
          <ExternalLink size={13} aria-hidden="true" />
        </a>
      </div>
    </div>
  );
}

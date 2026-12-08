import { useEffect, useMemo } from 'react';
import { MapContainer, TileLayer, Marker, Popup, Circle, useMap } from 'react-leaflet';
import L from 'leaflet';
import { Crosshair } from 'lucide-react';
import './leafletSetup';
import { OSM_ATTRIBUTION } from './leafletSetup';
import { INDIA_CENTER, toLatLng } from '../indiaGeo';

const createDivIcon = (bg, glyph) =>
  L.divIcon({
    className: 'custom-leaflet-marker',
    html: `<div style="width:28px;height:28px;border-radius:9999px;background:${bg};border:2px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,0.28);display:flex;align-items:center;justify-content:center;color:#fff;font-size:12px;">${glyph}</div>`,
    iconSize: [28, 28],
    iconAnchor: [14, 28],
    popupAnchor: [0, -28],
  });

const originIcon = createDivIcon('#0284C7', '●');
const orgIcon = createDivIcon('#0F766E', '🏥');
const medIcon = createDivIcon('#4F46E5', '💊');
const exactIcon = createDivIcon('#059669', '✓');

function BoundsFitter({ origin, markers }) {
  const map = useMap();

  useEffect(() => {
    if (!map) return;
    const pts = [];
    if (origin) pts.push([origin.lat, origin.lng]);
    markers.forEach((m) => pts.push([m.lat, m.lng]));

    if (pts.length > 1) {
      map.fitBounds(L.latLngBounds(pts), { padding: [44, 44], maxZoom: 14 });
    } else if (pts.length === 1) {
      map.setView(pts[0], 13);
    }
  }, [map, origin, markers]);

  return null;
}

/**
 * Backup Leaflet interactive explorer matching the `GoogleMapView` props API.
 */
export default function LeafletMapView({
  center = null,
  origin = null,
  originLabel = 'Your Location',
  radiusKm = null,
  markers = [],
  onSelectMarker,
  renderPopupContent,
  showCenterOnMe = false,
  onCenterOnMe,
  locating = false,
  height = 'h-80 sm:h-96',
  ariaLabel = 'Interactive locations backup map',
}) {
  const originPoint = useMemo(() => toLatLng(origin), [origin]);
  const centerPoint = useMemo(
    () => toLatLng(center) || originPoint || INDIA_CENTER,
    [center, originPoint]
  );

  const validMarkers = useMemo(
    () =>
      (Array.isArray(markers) ? markers : [])
        .map((m) => {
          const coords = toLatLng(m);
          return coords ? { ...m, lat: coords.lat, lng: coords.lng } : null;
        })
        .filter(Boolean),
    [markers]
  );

  const circleCenter = originPoint || toLatLng(center);

  return (
    <div
      role="region"
      aria-label={ariaLabel}
      data-testid="leaflet-map-view-fallback"
      className={`relative rounded-2xl overflow-hidden border border-slate-200 bg-slate-100 ${height}`}
    >
      <MapContainer
        center={[centerPoint.lat, centerPoint.lng]}
        zoom={originPoint ? 12 : 5}
        className="w-full h-full z-0"
        scrollWheelZoom={true}
      >
        <TileLayer
          attribution={OSM_ATTRIBUTION}
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />

        <BoundsFitter origin={originPoint} markers={validMarkers} />

        {circleCenter && radiusKm && Number(radiusKm) > 0 && (
          <Circle
            center={[circleCenter.lat, circleCenter.lng]}
            radius={Number(radiusKm) * 1000}
            pathOptions={{
              color: '#0F766E',
              fillColor: '#0F766E',
              fillOpacity: 0.08,
              weight: 1.5,
              dashArray: '6, 6',
            }}
          />
        )}

        {originPoint && (
          <Marker position={[originPoint.lat, originPoint.lng]} icon={originIcon}>
            <Popup>
              <div className="text-xs font-semibold text-slate-900">{originLabel}</div>
            </Popup>
          </Marker>
        )}

        {validMarkers.map((marker) => {
          const icon =
            marker.type === 'donation-approximate'
              ? medIcon
              : marker.type === 'handover-exact'
                ? exactIcon
                : orgIcon;

          return (
            <Marker
              key={marker.id}
              position={[marker.lat, marker.lng]}
              icon={icon}
              eventHandlers={{
                click: () => onSelectMarker?.(marker),
              }}
            >
              <Popup>
                <div className="min-w-[180px] text-xs">
                  {renderPopupContent ? renderPopupContent(marker) : marker.label}
                </div>
              </Popup>
            </Marker>
          );
        })}
      </MapContainer>

      {showCenterOnMe && onCenterOnMe && (
        <button
          type="button"
          onClick={onCenterOnMe}
          disabled={locating}
          aria-label="Center map on my location"
          className="absolute top-3 right-3 z-[400] min-h-[38px] px-3 py-1.5 rounded-xl bg-white/95 border border-slate-200 shadow-sm text-xs font-medium text-slate-800 inline-flex items-center gap-1.5"
        >
          <Crosshair size={14} className={`text-teal-600 ${locating ? 'animate-spin' : ''}`} />
          <span>Center on me</span>
        </button>
      )}
    </div>
  );
}

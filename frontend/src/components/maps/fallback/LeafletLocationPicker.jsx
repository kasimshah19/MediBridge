import { useState, useEffect } from 'react';
import { MapContainer, TileLayer, Marker, useMapEvents, useMap } from 'react-leaflet';
import { Navigation, MapPin, AlertCircle } from 'lucide-react';
import toast from 'react-hot-toast';
import Button from '../../ui/Button';
import './leafletSetup';
import { OSM_ATTRIBUTION } from './leafletSetup';
import { INDIA_CENTER, getCurrentIndiaLocation, toLatLng } from '../indiaGeo';

const BACKUP_CITIES = [
  { label: 'Mumbai', lat: 19.076, lng: 72.8777 },
  { label: 'New Delhi', lat: 28.6139, lng: 77.209 },
  { label: 'Bengaluru', lat: 12.9716, lng: 77.5946 },
  { label: 'Hyderabad', lat: 17.385, lng: 78.4867 },
  { label: 'Chennai', lat: 13.0827, lng: 80.2707 },
  { label: 'Pune', lat: 18.5204, lng: 73.8567 },
  { label: 'Kolkata', lat: 22.5726, lng: 88.3639 },
  { label: 'Ahmedabad', lat: 23.0225, lng: 72.5714 },
];

function MapClickHandler({ onMapClick, disabled }) {
  useMapEvents({
    click(e) {
      if (!disabled && e?.latlng) {
        onMapClick({ lat: e.latlng.lat, lng: e.latlng.lng });
      }
    },
  });
  return null;
}

function MapCenterUpdater({ center, zoom }) {
  const map = useMap();
  useEffect(() => {
    if (map && center) {
      map.setView([center.lat, center.lng], zoom || map.getZoom());
    }
  }, [center, zoom, map]);
  return null;
}

/**
 * Backup Leaflet location picker (no external geocoding API calls).
 */
export default function LeafletLocationPicker({
  value = null,
  location = null,
  onChange,
  onLocationChange,
  height = 'h-64 sm:h-72',
  disabled = false,
  error = null,
}) {
  const resolved = toLatLng(value) || toLatLng(location);
  const [markerPos, setMarkerPos] = useState(resolved);
  const [mapCenter, setMapCenter] = useState(resolved || INDIA_CENTER);
  const [zoom, setZoom] = useState(resolved ? 14 : 5);
  const [locating, setLocating] = useState(false);

  useEffect(() => {
    const next = toLatLng(value) || toLatLng(location);
    if (next) {
      setMarkerPos(next);
      setMapCenter(next);
      setZoom((prev) => (prev < 12 ? 14 : prev));
    }
  }, [value?.lat, value?.lng, location?.lat, location?.lng]);

  const emitChange = (coords, parts = null) => {
    setMarkerPos(coords);
    setMapCenter(coords);
    setZoom((prev) => (prev < 13 ? 15 : prev));
    onChange?.(coords);
    onLocationChange?.(coords, parts);
  };

  const handleUseCurrentLocation = () => {
    setLocating(true);
    getCurrentIndiaLocation({
      onSuccess: (coords) => {
        setLocating(false);
        emitChange(coords);
        toast.success('Current location detected');
      },
      onError: (msg) => {
        setLocating(false);
        toast.error(msg);
      },
    });
  };

  const handleCityJump = (e) => {
    const idx = e.target.value;
    if (idx === '') return;
    const city = BACKUP_CITIES[Number(idx)];
    if (city) {
      emitChange({ lat: city.lat, lng: city.lng }, { city: city.label });
    }
  };

  return (
    <div className="space-y-3" data-testid="leaflet-location-fallback">
      <div className="flex flex-col sm:flex-row gap-2 items-stretch sm:items-center">
        <select
          aria-label="Jump to city"
          disabled={disabled}
          defaultValue=""
          onChange={handleCityJump}
          className="flex-1 min-h-[42px] px-3 py-2 text-xs rounded-xl bg-white border border-neutral-900/15 text-[#171717] outline-none focus-visible:border-[#0F766E] focus-visible:ring-2 focus-visible:ring-[#0F766E]/25"
        >
          <option value="">Jump map to an Indian city...</option>
          {BACKUP_CITIES.map((c, idx) => (
            <option key={c.label} value={idx}>
              {c.label}
            </option>
          ))}
        </select>

        <Button
          type="button"
          variant="outline"
          onClick={handleUseCurrentLocation}
          disabled={disabled || locating}
          className="min-h-[42px] px-3 text-xs flex items-center justify-center gap-1.5 whitespace-nowrap bg-white"
        >
          <Navigation size={14} className={locating ? 'animate-spin text-[#0F766E]' : 'text-[#0F766E]'} />
          <span>{locating ? 'Locating...' : 'Use my current location'}</span>
        </Button>
      </div>

      <div
        role="region"
        aria-label="Backup interactive location map"
        className={`relative rounded-xl overflow-hidden border border-slate-200 bg-slate-50 ${height}`}
      >
        <MapContainer
          center={[mapCenter.lat, mapCenter.lng]}
          zoom={zoom}
          className="w-full h-full z-0"
          scrollWheelZoom={true}
        >
          <TileLayer attribution={OSM_ATTRIBUTION} url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
          <MapCenterUpdater center={mapCenter} zoom={zoom} />
          <MapClickHandler disabled={disabled} onMapClick={emitChange} />
          {markerPos && (
            <Marker
              position={[markerPos.lat, markerPos.lng]}
              draggable={!disabled}
              eventHandlers={{
                dragend: (e) => {
                  const pos = e.target.getLatLng();
                  emitChange({ lat: pos.lat, lng: pos.lng });
                },
              }}
            />
          )}
        </MapContainer>

        {!markerPos && (
          <div className="absolute bottom-3 left-3 z-[400] bg-white/95 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs text-slate-600 shadow-sm pointer-events-none flex items-center gap-1.5">
            <MapPin size={13} className="text-teal-600" />
            <span>Click map or choose a city to place pin</span>
          </div>
        )}
      </div>

      {error && (
        <div role="alert" className="flex items-center gap-1.5 text-xs text-[#DC2626] font-medium">
          <AlertCircle size={14} className="shrink-0" />
          <span>{error}</span>
        </div>
      )}
    </div>
  );
}

import { useState, useEffect, useRef, useId, useMemo, useCallback } from 'react';
import {
  MapContainer,
  TileLayer,
  Marker,
  Circle,
  useMapEvents,
  useMap,
} from 'react-leaflet';
import {
  Search,
  X,
  Navigation,
  MapPin,
  AlertCircle,
  AlertTriangle,
  Move,
  Loader2,
} from 'lucide-react';
import Button from '../../ui/Button';
import './leafletSetup';
import {
  OSM_ATTRIBUTION,
  OSM_TILE_URL,
  INDIA_MAX_BOUNDS,
  createTealTeardropIcon,
} from './leafletSetup';
import {
  INDIA_CENTER,
  isWithinIndiaBounds,
  toLatLng,
  watchCurrentIndiaLocation,
  getAccuracyWarning,
  mapNominatimToIndianAddress,
} from '../indiaGeo';
import { searchLocations, reverseGeocodeLocation } from '../../../api/geocode.api';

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

function MapViewportSync({ center, zoom }) {
  const map = useMap();
  useEffect(() => {
    if (map && center) {
      map.setView([center.lat, center.lng], zoom || map.getZoom());
    }
  }, [center?.lat, center?.lng, zoom, map]);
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
 * Primary OpenStreetMap + Nominatim interactive location picker.
 * Features:
 * - Nominatim place search (debounced, keyboard navigable, village/town/pincode support)
 * - Draggable teal teardrop SVG marker + click-to-move
 * - Reverse geocoding via backend Nominatim proxy on dragend, click, place select & GPS fix
 * - Accuracy-first watchPosition GPS detection + accuracy circle + >500m approximate warning
 * - Cooperative mobile touch handling (scroll never trapped)
 */
export default function LeafletLocationPicker({
  value = null,
  location = null,
  onChange,
  onAddressResolved,
  onLocationChange,
  height = 'h-64 sm:h-72',
  disabled = false,
  error = null,
}) {
  const resolved = toLatLng(value) || toLatLng(location);
  const [markerPos, setMarkerPos] = useState(resolved);
  const [mapCenter, setMapCenter] = useState(resolved || INDIA_CENTER);
  const [zoom, setZoom] = useState(resolved ? 15 : 5);

  const [query, setQuery] = useState('');
  const [suggestions, setSuggestions] = useState([]);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searching, setSearching] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [searchNotice, setSearchNotice] = useState(null);

  const [locating, setLocating] = useState(false);
  const [gpsAccuracy, setGpsAccuracy] = useState(null);
  const [localError, setLocalError] = useState(null);
  const [pincodeHint, setPincodeHint] = useState(false);
  const [touchPanEnabled, setTouchPanEnabled] = useState(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return true;
    return !window.matchMedia('(pointer: coarse)')?.matches;
  });

  const listboxId = useId();
  const inputId = useId();
  const searchDebounceRef = useRef(null);
  const lastReversedKeyRef = useRef('');
  const watchCancelRef = useRef(null);

  const pickupPinIcon = useMemo(
    () => createTealTeardropIcon({ variant: 'pickup', selected: true }),
    []
  );

  // Sync external value changes (e.g. draft resume or nearby saved chip)
  useEffect(() => {
    const next = toLatLng(value) || toLatLng(location);
    if (next) {
      setMarkerPos(next);
      setMapCenter(next);
      setZoom((prev) => (prev < 13 ? 15 : prev));
    }
  }, [value?.lat, value?.lng, location?.lat, location?.lng]);

  // Cleanup active timers and geolocation watches on unmount
  useEffect(() => {
    return () => {
      if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
      if (watchCancelRef.current) watchCancelRef.current();
    };
  }, []);

  const isCoarseTouch = useMemo(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
    return Boolean(window.matchMedia('(pointer: coarse)')?.matches);
  }, []);

  const triggerReverseGeocode = useCallback(
    async (lat, lng, extraMeta = {}) => {
      const coordKey = `${Number(lat).toFixed(4)},${Number(lng).toFixed(4)}`;
      if (lastReversedKeyRef.current === coordKey && !extraMeta.force) {
        return;
      }
      lastReversedKeyRef.current = coordKey;

      try {
        const rev = await reverseGeocodeLocation(lat, lng);
        if (!rev) return;
        const mapped = mapNominatimToIndianAddress(rev);
        const enriched = {
          ...mapped,
          postcodeMissing: !mapped.pincode || Boolean(rev.postcodeSearchedWithoutMatch),
        };
        setPincodeHint(enriched.postcodeMissing);
        onAddressResolved?.(enriched);
        onLocationChange?.({ lat, lng }, enriched);
      } catch {
        // Non-blocking: pin remains valid even if Nominatim temporarily fails
      }
    },
    [onAddressResolved, onLocationChange]
  );

  const commitValidCoordinate = useCallback(
    (coords, { reverse = true, preResolvedParts = null, keepAccuracy = false } = {}) => {
      if (!isWithinIndiaBounds(coords.lat, coords.lng)) {
        setLocalError('Selected coordinates are outside India (6°–38°N, 68°–98°E).');
        return false;
      }

      setLocalError(null);
      if (!keepAccuracy) {
        setGpsAccuracy(null);
      }

      const normalized = { lat: Number(coords.lat), lng: Number(coords.lng) };
      setMarkerPos(normalized);
      setMapCenter(normalized);
      setZoom((prev) => (prev < 14 ? 15 : prev));

      onChange?.(normalized);

      if (preResolvedParts) {
        setPincodeHint(!preResolvedParts.pincode);
        onAddressResolved?.(preResolvedParts);
        onLocationChange?.(normalized, preResolvedParts);
      } else {
        onLocationChange?.(normalized, null);
        if (reverse) {
          triggerReverseGeocode(normalized.lat, normalized.lng, { force: true });
        }
      }

      return true;
    },
    [onChange, onAddressResolved, onLocationChange, triggerReverseGeocode]
  );

  const handleSearchInputChange = (nextVal) => {
    setQuery(nextVal);
    setActiveIndex(-1);
    setSearchNotice(null);

    if (searchDebounceRef.current) {
      clearTimeout(searchDebounceRef.current);
    }

    const trimmed = nextVal.trim();
    if (trimmed.length < 2) {
      setSuggestions([]);
      setSearchOpen(false);
      setSearching(false);
      return;
    }

    searchDebounceRef.current = setTimeout(async () => {
      setSearching(true);
      try {
        const items = await searchLocations(trimmed);
        setSuggestions(Array.isArray(items) ? items : []);
        setSearchOpen(true);
        if (!items || items.length === 0) {
          setSearchNotice('No matching Indian places found. Try a nearby town, district, or pincode.');
        }
      } catch {
        setSuggestions([]);
        setSearchOpen(false);
        setSearchNotice('Place search is temporarily busy. Click on the map or enter your address below.');
      } finally {
        setSearching(false);
      }
    }, 350);
  };

  const handleSelectSuggestion = (item) => {
    if (!item) return;
    const mapped = mapNominatimToIndianAddress(item);
    const display = mapped.shortLabel || item.label || item.display_name || '';
    setQuery(display);
    setSuggestions([]);
    setSearchOpen(false);
    setActiveIndex(-1);
    setSearchNotice(null);

    if (Number.isFinite(Number(item.lat)) && Number.isFinite(Number(item.lng))) {
      commitValidCoordinate(
        { lat: Number(item.lat), lng: Number(item.lng) },
        { reverse: false, preResolvedParts: mapped }
      );
    }
  };

  const handleClearSearch = () => {
    if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
    setQuery('');
    setSuggestions([]);
    setSearchOpen(false);
    setSearchNotice(null);
    setActiveIndex(-1);
  };

  const handleSearchKeyDown = (e) => {
    if (!searchOpen || suggestions.length === 0) {
      if (e.key === 'Escape') setSearchOpen(false);
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1) % suggestions.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) => (prev <= 0 ? suggestions.length - 1 : prev - 1));
    } else if (e.key === 'Enter' && activeIndex >= 0) {
      e.preventDefault();
      handleSelectSuggestion(suggestions[activeIndex]);
    } else if (e.key === 'Escape') {
      setSearchOpen(false);
    }
  };

  const handleUseCurrentLocation = () => {
    if (watchCancelRef.current) {
      watchCancelRef.current();
    }
    setLocalError(null);
    setLocating(true);

    watchCancelRef.current = watchCurrentIndiaLocation({
      maxWaitMs: 15000,
      targetAccuracyM: 50,
      onProgress: (reading) => {
        if (reading?.accuracy != null) {
          setGpsAccuracy(reading.accuracy);
        }
      },
      onSuccess: ({ lat, lng, accuracy }) => {
        setLocating(false);
        setGpsAccuracy(accuracy ?? null);
        commitValidCoordinate(
          { lat, lng },
          { reverse: true, keepAccuracy: true }
        );
      },
      onError: (msg) => {
        setLocating(false);
        setLocalError(msg);
      },
    });
  };

  const accuracyWarning = getAccuracyWarning(gpsAccuracy);
  const displayedError = localError || error;

  return (
    <div className="space-y-3" data-testid="leaflet-location-picker">
      <div className="flex flex-col sm:flex-row gap-2 items-stretch sm:items-end">
        <div className="relative flex-1">
          <label
            htmlFor={inputId}
            className="block text-xs font-medium text-[#525252] mb-1"
          >
            Search village, town, area, or pincode
          </label>
          <div className="relative">
            <Search
              size={15}
              aria-hidden="true"
              className="absolute left-3 top-1/2 -translate-y-1/2 text-[#0F766E] pointer-events-none"
            />
            <input
              id={inputId}
              type="text"
              role="combobox"
              aria-label="Search pickup address or landmark"
              aria-expanded={searchOpen}
              aria-controls={listboxId}
              aria-autocomplete="list"
              aria-activedescendant={
                activeIndex >= 0 ? `${listboxId}-opt-${activeIndex}` : undefined
              }
              disabled={disabled}
              value={query}
              onChange={(e) => handleSearchInputChange(e.target.value)}
              onKeyDown={handleSearchKeyDown}
              onFocus={() => {
                if (suggestions.length > 0) setSearchOpen(true);
              }}
              placeholder="e.g. Dondaicha 425408, Andheri West, Dhule..."
              className="w-full min-h-[44px] pl-9 pr-11 py-2 text-xs rounded-xl bg-white border border-neutral-900/15 text-[#171717] placeholder:text-text-muted outline-none focus-visible:border-[#0F766E] focus-visible:ring-2 focus-visible:ring-[#0F766E]/25 disabled:bg-neutral-100"
            />
            {searching && (
              <Loader2
                size={15}
                aria-hidden="true"
                className="animate-spin text-[#0F766E] absolute right-10 top-1/2 -translate-y-1/2"
              />
            )}
            {query && !disabled && (
              <button
                type="button"
                aria-label="Clear address search"
                onClick={handleClearSearch}
                className="absolute right-0 top-1/2 -translate-y-1/2 min-h-[44px] min-w-[44px] flex items-center justify-center text-[#525252] hover:text-[#171717] rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
              >
                <X size={15} aria-hidden="true" />
              </button>
            )}
          </div>

          {searchOpen && suggestions.length > 0 && (
            <ul
              id={listboxId}
              role="listbox"
              aria-label="Place suggestions"
              className="absolute left-0 right-0 mt-1 z-[500] bg-white rounded-xl border border-teal-900/15 shadow-lg max-h-64 overflow-y-auto py-1"
            >
              {suggestions.map((item, idx) => {
                const mapped = mapNominatimToIndianAddress(item);
                const mainLabel = mapped.shortLabel || item.label || item.display_name;
                return (
                  <li
                    key={`${item.lat}-${item.lng}-${idx}`}
                    id={`${listboxId}-opt-${idx}`}
                    role="option"
                    aria-selected={idx === activeIndex}
                  >
                    <button
                      type="button"
                      onClick={() => handleSelectSuggestion(item)}
                      className={`w-full text-left px-3 py-2.5 text-xs flex items-start gap-2 transition-colors min-h-[44px] ${
                        idx === activeIndex
                          ? 'bg-teal-50 text-[#0F766E] font-medium'
                          : 'text-[#171717] hover:bg-neutral-50'
                      }`}
                    >
                      <MapPin size={14} className="text-[#0F766E] shrink-0 mt-0.5" aria-hidden="true" />
                      <span className="leading-snug">{mainLabel}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <Button
          type="button"
          variant="outline"
          onClick={handleUseCurrentLocation}
          disabled={disabled || locating}
          aria-busy={locating}
          className="min-h-[44px] px-4 text-xs flex items-center justify-center gap-1.5 whitespace-nowrap bg-white"
        >
          <Navigation
            size={14}
            aria-hidden="true"
            className={locating ? 'animate-spin text-[#0F766E]' : 'text-[#0F766E]'}
          />
          <span>{locating ? 'Getting your location...' : 'Use my current location'}</span>
        </Button>
      </div>

      {searchNotice && (
        <p className="text-xs text-[#525252]" role="status">
          {searchNotice}
        </p>
      )}

      <div
        role="region"
        aria-label="Interactive pickup location map"
        className={`relative rounded-2xl overflow-hidden border border-teal-900/15 shadow-[0_8px_24px_-6px_rgba(15,118,110,0.14)] bg-[#F7F6F2] ${height}`}
      >
        <MapContainer
          center={[mapCenter.lat, mapCenter.lng]}
          zoom={zoom}
          minZoom={4}
          maxBounds={INDIA_MAX_BOUNDS}
          maxBoundsViscosity={0.8}
          scrollWheelZoom={false}
          dragging={touchPanEnabled}
          className="mb-leaflet-map w-full h-full z-0"
        >
          <TileLayer attribution={OSM_ATTRIBUTION} url={OSM_TILE_URL} />
          <MapViewportSync center={mapCenter} zoom={zoom} />
          <TouchPanSync enabled={touchPanEnabled} />
          <MapClickHandler
            disabled={disabled}
            onMapClick={(coords) => {
              commitValidCoordinate(coords);
            }}
          />

          {markerPos && gpsAccuracy && Number.isFinite(gpsAccuracy) && gpsAccuracy > 0 && (
            <Circle
              center={[markerPos.lat, markerPos.lng]}
              radius={gpsAccuracy}
              pathOptions={{
                color: '#0F766E',
                fillColor: '#14B8A6',
                fillOpacity: 0.14,
                weight: 1.5,
              }}
            />
          )}

          {markerPos && (
            <Marker
              position={[markerPos.lat, markerPos.lng]}
              draggable={!disabled}
              icon={pickupPinIcon}
              eventHandlers={{
                dragend: (e) => {
                  const pos = e.target.getLatLng();
                  commitValidCoordinate({ lat: pos.lat, lng: pos.lng });
                },
              }}
            />
          )}
        </MapContainer>

        {isCoarseTouch && (
          <button
            type="button"
            onClick={() => setTouchPanEnabled((prev) => !prev)}
            className="absolute top-3 right-3 z-[400] min-h-[44px] px-3 py-1.5 rounded-xl bg-white/95 border border-teal-900/15 shadow-sm text-[11px] font-medium text-[#171717] inline-flex items-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
          >
            <Move size={13} className="text-[#0F766E]" aria-hidden="true" />
            <span>{touchPanEnabled ? 'Lock page scroll' : 'Tap to pan map'}</span>
          </button>
        )}

        <div className="hidden sm:flex absolute bottom-3 left-3 z-[400] bg-white/95 px-2.5 py-1.5 rounded-lg border border-teal-900/10 text-[11px] text-[#525252] shadow-sm pointer-events-none items-center gap-1.5">
          <MapPin size={13} className="text-[#0F766E] shrink-0" aria-hidden="true" />
          <span>Drag the pin or search to set the exact pickup point</span>
        </div>
      </div>

      <p className="sm:hidden text-[11px] text-[#525252] flex items-center gap-1.5">
        <MapPin size={12} className="text-[#0F766E] shrink-0" aria-hidden="true" />
        <span>Drag the pin or search to set the exact pickup point</span>
      </p>

      {gpsAccuracy !== null && Number.isFinite(gpsAccuracy) && (
        <p className="text-xs text-[#0F766E] font-medium" aria-live="polite">
          Accuracy about {gpsAccuracy} m
        </p>
      )}

      {accuracyWarning && (
        <div
          role="status"
          className="flex items-start gap-2 rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-xs text-amber-900"
        >
          <AlertTriangle size={14} className="text-amber-600 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{accuracyWarning}</span>
        </div>
      )}

      {pincodeHint && !displayedError && (
        <p className="text-xs text-amber-800 bg-amber-50/70 border border-amber-200/80 rounded-lg px-2.5 py-1.5">
          Please enter your pincode
        </p>
      )}

      {displayedError && (
        <div role="alert" className="flex items-center gap-1.5 text-xs text-[#DC2626] font-medium">
          <AlertCircle size={14} className="shrink-0" aria-hidden="true" />
          <span>{displayedError}</span>
        </div>
      )}
    </div>
  );
}

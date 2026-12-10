import { useState, useEffect, useRef, useCallback, useId } from 'react';
import {
  Map,
  AdvancedMarker,
  Pin,
  ColorScheme,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import {
  Search,
  Navigation,
  MapPin,
  AlertCircle,
  Loader2,
  X,
} from 'lucide-react';
import toast from 'react-hot-toast';
import Button from '../ui/Button';
import { useDebounce } from '../../hooks/useDebounce';
import { useGoogleMapState } from './GoogleMapContext';
import {
  INDIA_CENTER,
  INDIA_BOUNDS,
  isValidCoord,
  isWithinIndiaBounds,
  parseGoogleAddressComponents,
  getCurrentIndiaLocation,
} from './indiaGeo';

const extractLatLng = (latLngObj) => {
  if (!latLngObj) return null;
  const lat = typeof latLngObj.lat === 'function' ? latLngObj.lat() : latLngObj.lat;
  const lng = typeof latLngObj.lng === 'function' ? latLngObj.lng() : latLngObj.lng;
  if (!Number.isFinite(Number(lat)) || !Number.isFinite(Number(lng))) return null;
  return { lat: Number(lat), lng: Number(lng) };
};

/**
 * Interactive Google Maps pickup location picker with Places Autocomplete (New),
 * session tokens, India bounds restriction, draggable teal AdvancedMarker,
 * cached reverse geocoding, and geolocation fallback handling.
 */
export default function GoogleLocationPicker({
  value = null,
  onChange,
  onAddressResolved,
  height = 'h-64 sm:h-72',
  disabled = false,
  error = null,
  bounds = INDIA_BOUNDS,
}) {
  const mapState = useGoogleMapState();
  const mapId = mapState?.mapId || (import.meta.env.VITE_GOOGLE_MAPS_MAP_ID || '').trim();
  const markFallback = mapState?.markFallback;
  const mapIdKey = useId();
  const map = useMap(mapIdKey);
  const placesLib = useMapsLibrary('places');
  const geocodingLib = useMapsLibrary('geocoding');

  const inputId = useId();
  const listboxId = useId();

  const initialMarker = isValidCoord(value) ? { lat: Number(value.lat), lng: Number(value.lng) } : null;
  const [markerPos, setMarkerPos] = useState(initialMarker);
  const [searchQuery, setSearchQuery] = useState('');
  const [suggestions, setSuggestions] = useState([]);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [searching, setSearching] = useState(false);
  const [resolvingAddress, setResolvingAddress] = useState(false);
  const [locating, setLocating] = useState(false);
  const [localError, setLocalError] = useState(null);
  const [searchNotice, setSearchNotice] = useState(null);

  const debouncedQuery = useDebounce(searchQuery, 300);
  const sessionTokenRef = useRef(null);
  const geocoderRef = useRef(null);
  const reverseTimerRef = useRef(null);
  const geocodeCacheRef = useRef({});
  const lastPannedKeyRef = useRef(
    initialMarker ? `${initialMarker.lat.toFixed(5)},${initialMarker.lng.toFixed(5)}` : ''
  );

  // Clean up pending debounce timer on unmount
  useEffect(() => {
    return () => {
      if (reverseTimerRef.current) {
        clearTimeout(reverseTimerRef.current);
      }
    };
  }, []);

  // Sync marker position and map viewport when value changes externally (e.g. draft resume)
  const valueLat = value?.lat;
  const valueLng = value?.lng;
  useEffect(() => {
    const valid =
      valueLat !== '' &&
      valueLng !== '' &&
      valueLat !== undefined &&
      valueLng !== undefined &&
      Number.isFinite(Number(valueLat)) &&
      Number.isFinite(Number(valueLng));

    if (!valid) {
      setMarkerPos((prev) => (prev === null ? prev : null));
      return;
    }

    const next = { lat: Number(valueLat), lng: Number(valueLng) };
    setMarkerPos(next);

    const key = `${next.lat.toFixed(5)},${next.lng.toFixed(5)}`;
    if (map && lastPannedKeyRef.current !== key) {
      lastPannedKeyRef.current = key;
      map.panTo(next);
      if ((map.getZoom?.() ?? 5) < 13) {
        map.setZoom(15);
      }
    }
  }, [valueLat, valueLng, map]);

  // Trigger reverse geocode only after click/dragend/GPS (debounced & coordinate-cached)
  const scheduleReverseGeocode = useCallback(
    (lat, lng) => {
      if (!onAddressResolved) return;
      const cacheKey = `${lat.toFixed(5)},${lng.toFixed(5)}`;
      if (geocodeCacheRef.current[cacheKey]) {
        onAddressResolved(geocodeCacheRef.current[cacheKey]);
        return;
      }

      if (reverseTimerRef.current) {
        clearTimeout(reverseTimerRef.current);
      }

      reverseTimerRef.current = setTimeout(async () => {
        if (!geocodingLib?.Geocoder) return;
        try {
          setResolvingAddress(true);
          if (!geocoderRef.current) {
            geocoderRef.current = new geocodingLib.Geocoder();
          }
          const response = await geocoderRef.current.geocode({ location: { lat, lng } });
          const results = response?.results || [];
          const best = results[0];
          if (best) {
            const parsed = parseGoogleAddressComponents(
              best.address_components,
              best.formatted_address
            );
            geocodeCacheRef.current[cacheKey] = parsed;
            onAddressResolved(parsed);
          }
        } catch {
          // Non-fatal: donor can still edit address manually
        } finally {
          setResolvingAddress(false);
        }
      }, 250);
    },
    [geocodingLib, onAddressResolved]
  );

  // Places Autocomplete (New API) with per-session token reuse
  useEffect(() => {
    const trimmed = debouncedQuery.trim();
    if (!trimmed || trimmed.length < 3 || disabled) {
      setSuggestions((prev) => (prev.length ? [] : prev));
      setActiveIndex((prev) => (prev === -1 ? prev : -1));
      return;
    }

    if (!placesLib?.AutocompleteSuggestion) {
      return;
    }

    let cancelled = false;
    const fetchSuggestions = async () => {
      try {
        setSearching(true);
        setSearchNotice(null);
        if (!sessionTokenRef.current && placesLib.AutocompleteSessionToken) {
          sessionTokenRef.current = new placesLib.AutocompleteSessionToken();
        }

        const request = {
          input: trimmed,
          includedRegionCodes: ['in'],
          language: 'en',
          region: 'in',
          ...(sessionTokenRef.current ? { sessionToken: sessionTokenRef.current } : {}),
        };

        const res = await placesLib.AutocompleteSuggestion.fetchAutocompleteSuggestions(request);
        if (!cancelled) {
          const list = Array.isArray(res?.suggestions) ? res.suggestions : [];
          setSuggestions(list);
          setActiveIndex(list.length > 0 ? 0 : -1);
        }
      } catch (err) {
        if (!cancelled) {
          if (/ApiNotActivatedMapError|RefererNotAllowedMapError|InvalidKeyMapError/i.test(String(err?.message || ''))) {
            markFallback?.('auth_failure');
            return;
          }
          setSuggestions([]);
          setSearchNotice('Place suggestions could not be loaded. Click on the map or try again.');
        }
      } finally {
        if (!cancelled) {
          setSearching(false);
        }
      }
    };

    fetchSuggestions();
    return () => {
      cancelled = true;
    };
  }, [debouncedQuery, disabled, placesLib, markFallback]);

  const commitValidCoordinate = useCallback(
    (lat, lng, { shouldReverseGeocode = true, zoomTo = null } = {}) => {
      if (!isWithinIndiaBounds(lat, lng)) {
        setLocalError(
          'Pickup location must be inside India service bounds (6°–38°N, 68°–98°E). Pin was not moved outside India.'
        );
        // Reset visual marker to last valid parent value
        setMarkerPos(isValidCoord(value) ? { lat: Number(value.lat), lng: Number(value.lng) } : null);
        return false;
      }

      const next = { lat: Number(lat), lng: Number(lng) };
      setLocalError(null);
      setMarkerPos(next);
      lastPannedKeyRef.current = `${next.lat.toFixed(5)},${next.lng.toFixed(5)}`;

      if (map) {
        map.panTo(next);
        if (zoomTo && (map.getZoom?.() ?? 5) < zoomTo) {
          map.setZoom(zoomTo);
        }
      }

      onChange?.(next);
      if (shouldReverseGeocode) {
        scheduleReverseGeocode(next.lat, next.lng);
      }
      return true;
    },
    [map, onChange, scheduleReverseGeocode, value]
  );

  const handleSelectSuggestion = async (suggestion) => {
    const prediction = suggestion?.placePrediction;
    if (!prediction || typeof prediction.toPlace !== 'function') return;

    try {
      setSearching(true);
      setLocalError(null);
      const place = prediction.toPlace();
      await place.fetchFields({
        fields: ['location', 'formattedAddress', 'addressComponents'],
      });
      // End current session token once a place is chosen
      sessionTokenRef.current = null;

      const coords = extractLatLng(place.location);
      if (!coords) {
        setLocalError('Selected place has no map coordinates. Please try another address.');
        return;
      }

      const accepted = commitValidCoordinate(coords.lat, coords.lng, {
        shouldReverseGeocode: false,
        zoomTo: 16,
      });

      if (accepted) {
        const parsed = parseGoogleAddressComponents(
          place.addressComponents,
          place.formattedAddress || prediction.text?.text || ''
        );
        geocodeCacheRef.current[`${coords.lat.toFixed(5)},${coords.lng.toFixed(5)}`] = parsed;
        onAddressResolved?.(parsed);
        setSearchQuery(prediction.text?.text || place.formattedAddress || '');
        setSuggestions([]);
        setActiveIndex(-1);
      }
    } catch {
      setLocalError('Unable to fetch details for this place. Please try another suggestion or click the map.');
    } finally {
      setSearching(false);
    }
  };

  const handleClearSearch = () => {
    setSearchQuery('');
    setSuggestions([]);
    setActiveIndex(-1);
    setSearchNotice(null);
    sessionTokenRef.current = null;
  };

  const handleSearchKeyDown = (e) => {
    if (suggestions.length === 0) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1) % suggestions.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) => (prev <= 0 ? suggestions.length - 1 : prev - 1));
    } else if (e.key === 'Enter' && activeIndex >= 0 && suggestions[activeIndex]) {
      e.preventDefault();
      handleSelectSuggestion(suggestions[activeIndex]);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setSuggestions([]);
      setActiveIndex(-1);
    }
  };

  const handleMapClick = (e) => {
    if (disabled) return;
    const coords = extractLatLng(e?.detail?.latLng || e?.latLng);
    if (!coords) return;
    commitValidCoordinate(coords.lat, coords.lng, { shouldReverseGeocode: true, zoomTo: 15 });
  };

  const handleMarkerDragEnd = (e) => {
    if (disabled) return;
    const coords = extractLatLng(e?.latLng || e?.detail?.latLng);
    if (!coords) return;
    commitValidCoordinate(coords.lat, coords.lng, { shouldReverseGeocode: true });
  };

  const handleUseCurrentLocation = () => {
    if (disabled || locating) return;
    setLocating(true);
    setLocalError(null);
    getCurrentIndiaLocation({
      onSuccess: ({ lat, lng }) => {
        setLocating(false);
        const ok = commitValidCoordinate(lat, lng, { shouldReverseGeocode: true, zoomTo: 16 });
        if (ok) {
          toast.success('Current location pinpointed.');
        }
      },
      onError: (msg) => {
        setLocating(false);
        setLocalError(msg);
        toast.error(msg);
      },
    });
  };

  const activeError = localError || error;
  const isDropdownOpen = suggestions.length > 0;
  const activeOptionId =
    isDropdownOpen && activeIndex >= 0 ? `${listboxId}-opt-${activeIndex}` : undefined;

  return (
    <div className="space-y-3">
      {/* Search + Current Location Controls */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-end gap-2.5">
        <div className="relative flex-1 min-w-0">
          <label
            htmlFor={inputId}
            className="block text-xs font-medium text-[#171717] mb-1.5"
          >
            Search pickup address or landmark
          </label>
          <div className="relative">
            <Search
              size={15}
              aria-hidden="true"
              className="absolute left-3.5 top-1/2 -translate-y-1/2 text-text-muted pointer-events-none"
            />
            <input
              id={inputId}
              type="text"
              role="combobox"
              aria-expanded={isDropdownOpen}
              aria-controls={listboxId}
              aria-activedescendant={activeOptionId}
              aria-autocomplete="list"
              placeholder="Search street, area, city, or PIN in India..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={handleSearchKeyDown}
              disabled={disabled}
              className="w-full min-h-[44px] pl-10 pr-20 py-2 text-xs rounded-xl bg-white border border-neutral-900/15 text-[#171717] outline-none focus-visible:border-[#0F766E] focus-visible:ring-2 focus-visible:ring-[#0F766E]/25 disabled:bg-neutral-100 disabled:cursor-not-allowed"
            />
            <div className="absolute right-1.5 top-1/2 -translate-y-1/2 flex items-center gap-1">
              {searching && (
                <Loader2
                  size={14}
                  aria-label="Searching places"
                  className="animate-spin text-[#0F766E] mr-1"
                />
              )}
              {searchQuery && !disabled && (
                <button
                  type="button"
                  onClick={handleClearSearch}
                  aria-label="Clear address search"
                  className="min-h-[36px] min-w-[36px] px-2 rounded-lg text-[#525252] hover:text-[#171717] hover:bg-neutral-100 inline-flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
                >
                  <X size={14} />
                </button>
              )}
            </div>
          </div>

          {isDropdownOpen && (
            <ul
              id={listboxId}
              role="listbox"
              aria-label="Address suggestions"
              className="absolute left-0 right-0 top-full mt-1.5 bg-white rounded-xl shadow-lg border border-teal-900/10 z-50 overflow-hidden divide-y divide-neutral-100 max-h-60 overflow-y-auto"
            >
              {suggestions.map((suggestion, idx) => {
                const pred = suggestion?.placePrediction;
                const labelText =
                  pred?.text?.text ||
                  [pred?.mainText?.text, pred?.secondaryText?.text].filter(Boolean).join(', ') ||
                  'Suggested location';
                const isSelected = idx === activeIndex;
                return (
                  <li
                    key={pred?.placeId || idx}
                    id={`${listboxId}-opt-${idx}`}
                    role="option"
                    aria-selected={isSelected}
                  >
                    <button
                      type="button"
                      onClick={() => handleSelectSuggestion(suggestion)}
                      onMouseEnter={() => setActiveIndex(idx)}
                      className={`w-full min-h-[44px] px-3 py-2 text-left transition-colors flex items-start gap-2.5 focus-visible:outline-none focus-visible:bg-teal-50 ${
                        isSelected ? 'bg-teal-50/80' : 'hover:bg-teal-50/50'
                      }`}
                    >
                      <MapPin size={14} aria-hidden="true" className="text-[#0F766E] mt-0.5 shrink-0" />
                      <span className="text-xs text-[#171717] leading-snug">{labelText}</span>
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
          className="min-h-[44px] px-4 text-xs flex items-center justify-center gap-1.5 whitespace-nowrap bg-white shrink-0"
        >
          {locating ? (
            <Loader2 size={14} className="animate-spin text-[#0F766E]" />
          ) : (
            <Navigation size={14} className="text-[#0F766E]" />
          )}
          <span>{locating ? 'Locating...' : 'Use my current location'}</span>
        </Button>
      </div>

      {searchNotice && (
        <p role="status" className="text-xs text-[#525252] flex items-center gap-1.5">
          <AlertCircle size={13} className="text-amber-600 shrink-0" />
          <span>{searchNotice}</span>
        </p>
      )}

      {/* Map Viewport */}
      <div
        role="region"
        aria-label="Interactive pickup location map"
        className={`relative rounded-2xl overflow-hidden border border-teal-900/15 shadow-[0_8px_24px_-6px_rgba(15,118,110,0.14)] bg-[#F7F6F2] ${height}`}
      >
        <Map
          id={mapIdKey}
          mapId={mapId}
          defaultCenter={initialMarker || INDIA_CENTER}
          defaultZoom={initialMarker ? 15 : 5}
          minZoom={4}
          restriction={{ latLngBounds: bounds, strictBounds: false }}
          colorScheme={ColorScheme.LIGHT}
          gestureHandling="cooperative"
          zoomControl={!disabled}
          fullscreenControl={!disabled}
          mapTypeControl={false}
          streetViewControl={false}
          onClick={handleMapClick}
          className="w-full h-full"
          style={{ width: '100%', height: '100%' }}
        >
          {markerPos && (
            <AdvancedMarker
              position={markerPos}
              draggable={!disabled}
              onDragEnd={handleMarkerDragEnd}
              title="Selected location"
            >
              <Pin
                background="#0F766E"
                borderColor="#115E59"
                glyphColor="#FFFFFF"
              />
            </AdvancedMarker>
          )}
        </Map>

        {resolvingAddress && (
          <div
            role="status"
            className="absolute top-3 left-3 z-10 bg-white/95 px-2.5 py-1.5 rounded-lg border border-teal-900/10 text-[11px] text-[#171717] shadow-sm flex items-center gap-1.5 pointer-events-none"
          >
            <Loader2 size={12} className="animate-spin text-[#0F766E]" />
            <span>Looking up address...</span>
          </div>
        )}
      </div>

      {activeError && (
        <div
          role="alert"
          className="flex items-center gap-1.5 text-xs text-[#DC2626] font-medium mt-1"
        >
          <AlertCircle size={14} className="shrink-0" />
          <span>{activeError}</span>
        </div>
      )}
    </div>
  );
}

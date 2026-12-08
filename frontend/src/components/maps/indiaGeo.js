/**
 * Shared India geographic bounds, Google address parsing, and geolocation helpers
 * for the donor pickup location flow.
 */

export const INDIA_CENTER = { lat: 22.5, lng: 79 };
export const INDIA_BOUNDS = { north: 38, south: 6, west: 68, east: 98 };

export const isValidCoord = (loc) =>
  Boolean(
    loc &&
      loc.lat !== '' &&
      loc.lng !== '' &&
      Number.isFinite(Number(loc.lat)) &&
      Number.isFinite(Number(loc.lng))
  );

export const isWithinIndiaBounds = (lat, lng) => {
  const numLat = Number(lat);
  const numLng = Number(lng);
  if (!Number.isFinite(numLat) || !Number.isFinite(numLng)) return false;
  return (
    numLat >= INDIA_BOUNDS.south &&
    numLat <= INDIA_BOUNDS.north &&
    numLng >= INDIA_BOUNDS.west &&
    numLng <= INDIA_BOUNDS.east
  );
};

export const buildGoogleMapsSearchUrl = (lat, lng) => {
  const latStr = Number(lat).toFixed(6);
  const lngStr = Number(lng).toFixed(6);
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${latStr},${lngStr}`)}`;
};

/**
 * Normalizes `{ lat, lng }`, GeoJSON `{ coordinates: [lng, lat] }`, or `[lat, lng]` into `{ lat, lng }`.
 */
export const toLatLng = (input) => {
  if (!input) return null;
  if (Array.isArray(input) && input.length >= 2) {
    const lat = Number(input[0]);
    const lng = Number(input[1]);
    return Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null;
  }
  if (Array.isArray(input.coordinates) && input.coordinates.length >= 2) {
    const lng = Number(input.coordinates[0]);
    const lat = Number(input.coordinates[1]);
    return Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null;
  }
  if (isValidCoord(input)) {
    return { lat: Number(input.lat), lng: Number(input.lng) };
  }
  return null;
};

/**
 * Builds a plain Google Maps Directions URL (`https://www.google.com/maps/dir/?api=1&destination=...`)
 * accepting either coordinates or a street address string. No Directions API call required.
 */
export const buildGoogleMapsDirectionsUrl = (destination) => {
  const coords = toLatLng(destination);
  if (coords) {
    return `https://www.google.com/maps/dir/?api=1&destination=${coords.lat.toFixed(6)},${coords.lng.toFixed(6)}`;
  }
  if (typeof destination === 'string' && destination.trim()) {
    return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(destination.trim())}`;
  }
  return null;
};

/**
 * Normalizes address components from either the New Places API (`longText`/`types`)
 * or legacy Geocoding API (`long_name`/`types`) into `{ line1, city, state, pincode, formattedAddress }`.
 */
export const parseGoogleAddressComponents = (components = [], formattedAddress = '') => {
  const list = Array.isArray(components) ? components : [];

  const getByTypes = (candidateTypes) => {
    for (const type of candidateTypes) {
      const match = list.find((c) => Array.isArray(c?.types) && c.types.includes(type));
      if (match) {
        return (match.longText || match.long_name || match.shortText || match.short_name || '').trim();
      }
    }
    return '';
  };

  const premiseParts = [
    getByTypes(['subpremise']),
    getByTypes(['premise']),
    getByTypes(['street_number']),
    getByTypes(['route']),
    getByTypes(['sublocality_level_2', 'sublocality_level_3', 'neighborhood']),
    getByTypes(['sublocality_level_1']),
  ].filter(Boolean);

  const uniqueLineParts = [];
  for (const part of premiseParts) {
    if (!uniqueLineParts.includes(part)) {
      uniqueLineParts.push(part);
    }
  }

  let line1 = uniqueLineParts.join(', ');
  if (!line1 && formattedAddress) {
    line1 = formattedAddress
      .split(',')
      .slice(0, 2)
      .map((s) => s.trim())
      .filter(Boolean)
      .join(', ');
  }

  const city = getByTypes([
    'locality',
    'administrative_area_level_3',
    'administrative_area_level_2',
    'sublocality_level_1',
    'postal_town',
  ]);
  const state = getByTypes(['administrative_area_level_1']);
  const rawPin = getByTypes(['postal_code']);
  const pincode = /^\d{6}$/.test(rawPin.replace(/\s+/g, ''))
    ? rawPin.replace(/\s+/g, '')
    : '';

  return {
    line1,
    city,
    state,
    pincode,
    formattedAddress: formattedAddress || '',
  };
};

/**
 * Requests browser geolocation within India service bounds (high accuracy, 10s timeout).
 */
export const getCurrentIndiaLocation = ({ onSuccess, onError }) => {
  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    onError?.('Geolocation is not supported by your browser. Please search your address instead.');
    return;
  }

  navigator.geolocation.getCurrentPosition(
    (pos) => {
      const lat = pos?.coords?.latitude;
      const lng = pos?.coords?.longitude;
      if (!isWithinIndiaBounds(lat, lng)) {
        onError?.('Detected location appears to be outside India service bounds. Please search your pickup address.');
        return;
      }
      onSuccess?.({ lat, lng });
    },
    (err) => {
      if (err?.code === 1) {
        onError?.('Location access was denied. Please search your address or drag the pin on the map.');
      } else if (err?.code === 3) {
        onError?.('Location request timed out after 10 seconds. Please search your address instead.');
      } else {
        onError?.('Current position is unavailable right now. Please search your address on the map.');
      }
    },
    { enableHighAccuracy: true, timeout: 10000 }
  );
};

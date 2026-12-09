/**
 * Shared India geographic bounds, address mapping (Nominatim + Google fallback),
 * state normalization, URL helpers, and accuracy-first geolocation watch helper.
 */

export const INDIA_CENTER = { lat: 22.5, lng: 79 };
export const INDIA_BOUNDS = { north: 38, south: 6, west: 68, east: 98 };

export const INDIAN_STATES = [
  'Andaman and Nicobar Islands',
  'Andhra Pradesh',
  'Arunachal Pradesh',
  'Assam',
  'Bihar',
  'Chandigarh',
  'Chhattisgarh',
  'Dadra and Nagar Haveli and Daman and Diu',
  'Delhi',
  'Goa',
  'Gujarat',
  'Haryana',
  'Himachal Pradesh',
  'Jammu and Kashmir',
  'Jharkhand',
  'Karnataka',
  'Kerala',
  'Ladakh',
  'Lakshadweep',
  'Madhya Pradesh',
  'Maharashtra',
  'Manipur',
  'Meghalaya',
  'Mizoram',
  'Nagaland',
  'Odisha',
  'Puducherry',
  'Punjab',
  'Rajasthan',
  'Sikkim',
  'Tamil Nadu',
  'Telangana',
  'Tripura',
  'Uttar Pradesh',
  'Uttarakhand',
  'West Bengal',
];

const STATE_VARIANT_MAP = new Map([
  ...INDIAN_STATES.map((s) => [s.toLowerCase(), s]),
  ['nct of delhi', 'Delhi'],
  ['national capital territory of delhi', 'Delhi'],
  ['new delhi', 'Delhi'],
  ['delhi ncr', 'Delhi'],
  ['orissa', 'Odisha'],
  ['uttaranchal', 'Uttarakhand'],
  ['pondicherry', 'Puducherry'],
  ['andaman & nicobar islands', 'Andaman and Nicobar Islands'],
  ['andaman & nicobar', 'Andaman and Nicobar Islands'],
  ['andaman and nicobar', 'Andaman and Nicobar Islands'],
  ['jammu & kashmir', 'Jammu and Kashmir'],
  ['dadra & nagar haveli and daman & diu', 'Dadra and Nagar Haveli and Daman and Diu'],
  ['dadra and nagar haveli', 'Dadra and Nagar Haveli and Daman and Diu'],
  ['dadra & nagar haveli', 'Dadra and Nagar Haveli and Daman and Diu'],
  ['daman & diu', 'Dadra and Nagar Haveli and Daman and Diu'],
  ['daman and diu', 'Dadra and Nagar Haveli and Daman and Diu'],
  ['tamilnadu', 'Tamil Nadu'],
  ['telengana', 'Telangana'],
  ['chattisgarh', 'Chhattisgarh'],
]);

/**
 * Normalizes Nominatim / Google Indian state variants to exact `INDIAN_STATES` entry.
 */
export const normalizeIndianStateName = (rawState) => {
  if (!rawState || typeof rawState !== 'string') return '';
  const cleaned = rawState
    .trim()
    .replace(/^state\s+of\s+/i, '')
    .replace(/^union\s+territory\s+of\s+/i, '')
    .replace(/\s+/g, ' ');
  if (!cleaned) return '';
  const direct = STATE_VARIANT_MAP.get(cleaned.toLowerCase());
  if (direct) return direct;
  const ampNormalized = cleaned.replace(/\s*&\s*/g, ' and ').toLowerCase();
  return STATE_VARIANT_MAP.get(ampNormalized) || '';
};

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
 * Builds a plain external Directions URL (`https://www.google.com/maps/dir/?api=1&destination=...`).
 * Zero Directions API calls required.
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
 * Pure mapper converting OpenStreetMap Nominatim address fields into accurate Indian
 * hierarchical address components down to village/hamlet/town/taluka/district/pincode.
 *
 * Priority rules:
 * - area     = hamlet || village || suburb || neighbourhood || city_district
 * - city     = town || city || village || (county if nothing else)
 * - district = state_district || (county only if state_district is missing), removing " District"
 * - state    = canonical match in INDIAN_STATES (handles NCT of Delhi, Orissa, etc.)
 * - pincode  = digits only; accepts only 6-digit Indian values (first digit 1-9)
 * - line1    = house_number + road when present
 */
export const mapNominatimToIndianAddress = (input) => {
  if (!input || typeof input !== 'object') {
    return {
      line1: '',
      area: '',
      city: '',
      district: '',
      state: '',
      pincode: '',
      shortLabel: '',
      formattedAddress: '',
    };
  }

  // Accept either a raw OSM address object or a wrapped response containing `.address`
  const addr = input.address && typeof input.address === 'object' ? { ...input, ...input.address } : input;

  const clean = (v) => (typeof v === 'string' ? v.trim() : '');

  const area =
    clean(addr.hamlet) ||
    clean(addr.village) ||
    clean(addr.suburb) ||
    clean(addr.neighbourhood) ||
    clean(addr.city_district) ||
    '';

  const city =
    clean(addr.town) ||
    clean(addr.city) ||
    clean(addr.village) ||
    clean(addr.county) ||
    '';

  const rawDistrict = clean(addr.state_district) || clean(addr.county) || '';
  const district = rawDistrict
    .replace(/\s*\bDistrict\b\s*/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const state = normalizeIndianStateName(clean(addr.state));

  const postcodeDigits = String(addr.postcode || '').replace(/\D/g, '');
  const pincode = /^[1-9]\d{5}$/.test(postcodeDigits) ? postcodeDigits : '';

  const houseNumber = clean(addr.house_number);
  const road = clean(addr.road) || clean(addr.street);
  const line1 = [houseNumber, road].filter(Boolean).join(', ');

  const shortParts = [];
  const primaryPlace = area || city;
  if (primaryPlace) shortParts.push(primaryPlace);
  if (city && city.toLowerCase() !== primaryPlace.toLowerCase()) {
    shortParts.push(city);
  }
  if (
    district &&
    district.toLowerCase() !== primaryPlace.toLowerCase() &&
    district.toLowerCase() !== city.toLowerCase()
  ) {
    shortParts.push(district);
  }
  if (state) shortParts.push(state);
  const baseLabel = shortParts.join(', ');
  const shortLabel = baseLabel && pincode ? `${baseLabel} ${pincode}` : baseLabel || clean(addr.display_name);

  return {
    line1,
    area,
    city,
    district,
    state,
    pincode,
    shortLabel,
    formattedAddress: clean(addr.display_name) || clean(input.label) || shortLabel,
  };
};

/**
 * Normalizes address components from Google Places API / Geocoding API
 * into `{ line1, area, city, district, state, pincode, formattedAddress }`.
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

  const lineParts = [
    getByTypes(['subpremise']),
    getByTypes(['premise']),
    getByTypes(['street_number']),
    getByTypes(['route']),
  ].filter(Boolean);

  const area = getByTypes([
    'sublocality_level_2',
    'sublocality_level_3',
    'neighborhood',
    'sublocality_level_1',
  ]);
  const city = getByTypes([
    'locality',
    'administrative_area_level_3',
    'postal_town',
    'sublocality_level_1',
  ]);
  const district = getByTypes(['administrative_area_level_2'])
    .replace(/\s*\bDistrict\b\s*/gi, ' ')
    .trim();
  const state = normalizeIndianStateName(getByTypes(['administrative_area_level_1']));
  const rawPin = getByTypes(['postal_code']).replace(/\D/g, '');
  const pincode = /^[1-9]\d{5}$/.test(rawPin) ? rawPin : '';

  return {
    line1: lineParts.join(', '),
    area,
    city,
    district,
    state,
    pincode,
    formattedAddress: formattedAddress || '',
  };
};

export const HIGH_ACCURACY_THRESHOLD_M = 50;
export const APPROX_WARNING_THRESHOLD_M = 500;

export const CITY_SUGGESTIONS = [
  'Mumbai',
  'Pune',
  'Solapur',
  'Dhule',
  'Dondaicha',
  'Nashik',
  'Nagpur',
  'New Delhi',
  'Bengaluru',
  'Hyderabad',
  'Chennai',
  'Kolkata',
  'Ahmedabad',
  'Surat',
  'Jaipur',
  'Lucknow',
  'Indore',
  'Bhopal',
];

/**
 * Checks whether form `state` or `pincode` conflicts with the latest reverse-geocoded pin address.
 */
export const hasPinAddressMismatch = (formAddress, pinAddress) => {
  if (!formAddress || !pinAddress) return false;
  const formStateNorm = normalizeIndianStateName(formAddress.state) || (formAddress.state || '').trim().toLowerCase();
  const pinStateNorm = normalizeIndianStateName(pinAddress.state) || (pinAddress.state || '').trim().toLowerCase();
  const stateMismatch = Boolean(pinStateNorm && formStateNorm && pinStateNorm !== formStateNorm);

  const formPin = String(formAddress.pincode || '').trim();
  const pinCode = String(pinAddress.pincode || '').trim();
  const pincodeMismatch = Boolean(pinCode && formPin && pinCode !== formPin);

  return stateMismatch || pincodeMismatch;
};

export const getAccuracyWarning = (accuracyM) => {
  const num = Number(accuracyM);
  if (Number.isFinite(num) && num > APPROX_WARNING_THRESHOLD_M) {
    return "This device's location may be approximate. Drag the pin to your exact spot or search your area.";
  }
  return null;
};

/**
 * Accuracy-first geolocation:
 * - Requires HTTPS or localhost (checks `window.isSecureContext`).
 * - Watches position with `enableHighAccuracy: true` up to 15 seconds, keeps the smallest
 *   `coords.accuracy` reading, stops early as soon as `accuracy <= 50 m`, and cleans up watch.
 * - Falls back gracefully to getCurrentPosition if watchPosition is unavailable in an environment.
 * Returns a `cancel()` function to abort an in-progress watch on unmount.
 */
export const watchCurrentIndiaLocation = ({
  onProgress,
  onSuccess,
  onError,
  maxWaitMs = 15000,
  targetAccuracyM = HIGH_ACCURACY_THRESHOLD_M,
}) => {
  if (typeof window !== 'undefined') {
    const host = window.location?.hostname || '';
    const isLocalhost = host === 'localhost' || host === '127.0.0.1' || host === '[::1]';
    if (window.isSecureContext === false && !isLocalhost) {
      onError?.(
        'Location detection requires HTTPS or localhost. Please search your area or drag the pin on the map.'
      );
      return () => {};
    }
  }

  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    onError?.('Geolocation is not supported by your browser. Please search your address instead.');
    return () => {};
  }

  // Fallback for environments providing only getCurrentPosition
  if (typeof navigator.geolocation.watchPosition !== 'function') {
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos?.coords?.latitude;
        const lng = pos?.coords?.longitude;
        const accuracy = Number.isFinite(pos?.coords?.accuracy) ? Math.round(pos.coords.accuracy) : null;
        if (!isWithinIndiaBounds(lat, lng)) {
          onError?.(
            'Detected location appears to be outside India service bounds. Please search your address instead.'
          );
          return;
        }
        onSuccess?.({ lat, lng, accuracy });
      },
      (err) => {
        if (err?.code === 1) {
          onError?.('Location access was denied. Please search your address or drag the pin on the map.');
        } else if (err?.code === 3) {
          onError?.('Location request timed out. Please search your address or drag the pin.');
        } else {
          onError?.('Current position is unavailable right now. Please search your address on the map.');
        }
      },
      { enableHighAccuracy: true, timeout: maxWaitMs, maximumAge: 0 }
    );
    return () => {};
  }

  let settled = false;
  let bestReading = null;
  let watchId = null;
  let timerId = null;

  const cleanup = () => {
    if (watchId !== null && typeof navigator.geolocation.clearWatch === 'function') {
      navigator.geolocation.clearWatch(watchId);
      watchId = null;
    }
    if (timerId !== null) {
      clearTimeout(timerId);
      timerId = null;
    }
  };

  const finishSuccess = (reading) => {
    if (settled) return;
    settled = true;
    cleanup();
    onSuccess?.(reading);
  };

  const finishError = (msg) => {
    if (settled) return;
    settled = true;
    cleanup();
    onError?.(msg);
  };

  timerId = setTimeout(() => {
    if (bestReading) {
      finishSuccess(bestReading);
    } else {
      finishError(
        'Location request timed out after 15 seconds. Please search your address or drag the pin.'
      );
    }
  }, maxWaitMs);

  watchId = navigator.geolocation.watchPosition(
    (pos) => {
      if (settled) return;
      const lat = pos?.coords?.latitude;
      const lng = pos?.coords?.longitude;
      const rawAcc = pos?.coords?.accuracy;
      const accuracy = Number.isFinite(Number(rawAcc)) ? Math.round(Number(rawAcc)) : Infinity;

      if (!isWithinIndiaBounds(lat, lng)) {
        if (!bestReading) {
          finishError(
            'Detected location appears to be outside India service bounds (6°–38°N, 68°–98°E). Please search your address instead.'
          );
        }
        return;
      }

      const candidate = {
        lat,
        lng,
        accuracy: Number.isFinite(accuracy) ? accuracy : null,
      };

      const bestAcc = bestReading && bestReading.accuracy !== null ? bestReading.accuracy : Infinity;
      const candAcc = candidate.accuracy !== null ? candidate.accuracy : Infinity;
      if (!bestReading || candAcc <= bestAcc) {
        bestReading = candidate;
        onProgress?.(candidate);
      }

      if (candidate.accuracy !== null && candidate.accuracy <= targetAccuracyM) {
        finishSuccess(candidate);
      }
    },
    (err) => {
      if (settled) return;
      if (err?.code === 1) {
        finishError(
          'Location access was denied. Please search your area or drag the pin on the map.'
        );
        return;
      }
      // If we already captured a coarse reading (e.g. WiFi fix on laptop), return it on timeout
      if (bestReading) {
        finishSuccess(bestReading);
        return;
      }
      if (err?.code === 3) {
        finishError(
          'Location request timed out. Please search your address or drag the pin on the map.'
        );
      } else {
        finishError('Current position is unavailable right now. Please search your address on the map.');
      }
    },
    { enableHighAccuracy: true, maximumAge: 0, timeout: maxWaitMs }
  );

  return () => {
    if (!settled) {
      settled = true;
      cleanup();
    }
  };
};

/**
 * Legacy helper signature wrapping `watchCurrentIndiaLocation`.
 */
export const getCurrentIndiaLocation = ({ onSuccess, onError, onProgress }) =>
  watchCurrentIndiaLocation({ onSuccess, onError, onProgress });

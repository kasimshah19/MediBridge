/**
 * OpenStreetMap Nominatim Geocoding Proxy Controller
 * Respects Nominatim usage policy (1 req/sec throttle, User-Agent header, 10-minute cache).
 */
import axios from 'axios';
import asyncHandler from '../middleware/asyncHandler.js';
import ApiError from '../utils/ApiError.js';
import ApiResponse from '../utils/ApiResponse.js';

// In-memory cache with 10-minute TTL
const cache = new Map();
const CACHE_TTL_MS = 10 * 60 * 1000;

// Nominatim requires max 1 request per second to respect usage policy
let lastRequestTime = 0;
const THROTTLE_MS = 1050;
const NOMINATIM_HEADERS = {
  'User-Agent': 'MediBridge/1.0 (student project - medicine redistribution platform)',
  Accept: 'application/json',
  'Accept-Language': 'en',
};

/**
 * Throttle helper ensuring consecutive Nominatim requests wait at least 1 second.
 */
const throttleNominatim = async () => {
  const now = Date.now();
  const timeSinceLast = now - lastRequestTime;
  if (timeSinceLast < THROTTLE_MS) {
    const delay = THROTTLE_MS - timeSinceLast;
    await new Promise((resolve) => setTimeout(resolve, delay));
  }
  lastRequestTime = Date.now();
};

const haversineKm = (lat1, lng1, lat2, lng2) => {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
};

const extractSixDigitPin = (raw = '') => {
  const match = String(raw || '').match(/\b([1-9]\d{5})\b/);
  return match ? match[1] : '';
};

const pickUsefulAddressFields = (addr = {}) => ({
  house_number: addr.house_number || '',
  road: addr.road || addr.street || '',
  neighbourhood: addr.neighbourhood || '',
  suburb: addr.suburb || '',
  hamlet: addr.hamlet || '',
  village: addr.village || '',
  town: addr.town || '',
  city: addr.city || '',
  city_district: addr.city_district || '',
  county: addr.county || '',
  state_district: addr.state_district || '',
  state: addr.state || '',
  postcode: addr.postcode || '',
});

const buildShortLabel = (addr = {}, fallback = '') => {
  const areaOrTown =
    addr.hamlet ||
    addr.village ||
    addr.town ||
    addr.city ||
    addr.suburb ||
    addr.neighbourhood ||
    addr.county ||
    '';
  const districtRaw = addr.state_district || addr.county || '';
  const district = districtRaw.replace(/\s+district$/i, '').trim();
  const state = addr.state || '';
  const pin = extractSixDigitPin(addr.postcode);
  const primaryParts = [];
  if (areaOrTown) primaryParts.push(areaOrTown);
  if (district && district.toLowerCase() !== areaOrTown.toLowerCase()) {
    primaryParts.push(district);
  }
  if (state) primaryParts.push(state);
  const base = primaryParts.join(', ');
  if (base && pin) return `${base} ${pin}`;
  return base || fallback;
};

/**
 * Format raw Nominatim response into consistent location object with both raw Indian OSM
 * address fields and convenience normalized keys.
 */
const formatAddress = (item = {}, extra = {}) => {
  const raw = pickUsefulAddressFields(item.address || {});
  const area =
    raw.hamlet || raw.village || raw.suburb || raw.neighbourhood || raw.city_district || '';
  const city = raw.town || raw.city || raw.village || raw.county || raw.state_district || '';
  const district = (raw.state_district || raw.county || '').replace(/\s+district$/i, '').trim();
  const state = raw.state || '';
  const pincode = extractSixDigitPin(raw.postcode);

  return {
    ...raw,
    display_name: item.display_name || '',
    address: raw,
    label: buildShortLabel(raw, item.display_name || ''),
    shortLabel: buildShortLabel(raw, item.display_name || ''),
    lat: parseFloat(item.lat),
    lng: parseFloat(item.lon),
    area,
    city,
    district,
    state,
    pincode,
    postcodeSearchedWithoutMatch: Boolean(extra.postcodeSearchedWithoutMatch),
  };
};

/**
 * Search locations in India via OpenStreetMap Nominatim with caching & rate limiting.
 * @route GET /api/geocode/search?q=
 */
export const searchLocation = asyncHandler(async (req, res, next) => {
  const q = (req.query.q || '').trim();
  if (!q || q.length < 2) {
    return next(new ApiError(400, 'Search query must be at least 2 characters.'));
  }

  const cacheKey = `search:${q.toLowerCase()}`;
  const cached = cache.get(cacheKey);
  if (cached && Date.now() - cached.timestamp < CACHE_TTL_MS) {
    return res.status(200).json(
      new ApiResponse(200, { results: cached.data }, 'Location results (cached).')
    );
  }

  try {
    await throttleNominatim();

    const response = await axios.get('https://nominatim.openstreetmap.org/search', {
      params: {
        q,
        format: 'jsonv2',
        countrycodes: 'in',
        limit: 6,
        addressdetails: 1,
        'accept-language': 'en',
      },
      headers: NOMINATIM_HEADERS,
      timeout: 8000,
    });

    const results = (response.data || []).map((item) => formatAddress(item));

    cache.set(cacheKey, { data: results, timestamp: Date.now() });

    if (cache.size > 200) {
      const oldestKey = cache.keys().next().value;
      cache.delete(oldestKey);
    }

    res.status(200).json(
      new ApiResponse(200, { results }, 'Locations retrieved successfully.')
    );
  } catch (err) {
    console.error('⚠️ Nominatim Geocode Error:', err.message);
    return next(
      new ApiError(
        502,
        'Geocoding service is temporarily busy. Please enter your address details manually.'
      )
    );
  }
});

/**
 * Reverse geocode coordinates [lat, lng] to address details via Nominatim.
 * Uses zoom=18 with zoom=16 fallback and bounded missing-postcode lookup (<=15 km).
 * @route GET /api/geocode/reverse?lat=&lng=
 */
export const reverseGeocode = asyncHandler(async (req, res, next) => {
  const lat = parseFloat(req.query.lat);
  const lng = parseFloat(req.query.lng);

  if (isNaN(lat) || isNaN(lng)) {
    return next(new ApiError(400, 'Valid numeric latitude and longitude are required.'));
  }

  // India bounding box validation: Lat: 6-38, Lng: 68-98
  if (lat < 6 || lat > 38 || lng < 68 || lng > 98) {
    return next(
      new ApiError(
        400,
        'Coordinates are outside the supported service region (India: 6°-38°N, 68°-98°E).'
      )
    );
  }

  // Cache rounded to 4 decimals (~11 meters resolution)
  const cacheKey = `rev:${lat.toFixed(4)},${lng.toFixed(4)}`;
  const cached = cache.get(cacheKey);
  if (cached && Date.now() - cached.timestamp < CACHE_TTL_MS) {
    return res.status(200).json(
      new ApiResponse(200, { location: cached.data }, 'Location reverse details (cached).')
    );
  }

  try {
    await throttleNominatim();

    const response18 = await axios.get('https://nominatim.openstreetmap.org/reverse', {
      params: {
        lat,
        lon: lng,
        format: 'jsonv2',
        addressdetails: 1,
        zoom: 18,
        'accept-language': 'en',
      },
      headers: NOMINATIM_HEADERS,
      timeout: 8000,
    });

    let mergedItem = response18.data || {};
    let mergedAddress = { ...(mergedItem.address || {}) };

    // Fallback to zoom=16 when zoom=18 omits village/town/city/hamlet
    const hasSettlement = Boolean(
      mergedAddress.village ||
        mergedAddress.town ||
        mergedAddress.city ||
        mergedAddress.hamlet
    );

    if (!hasSettlement) {
      await throttleNominatim();
      const response16 = await axios
        .get('https://nominatim.openstreetmap.org/reverse', {
          params: {
            lat,
            lon: lng,
            format: 'jsonv2',
            addressdetails: 1,
            zoom: 16,
            'accept-language': 'en',
          },
          headers: NOMINATIM_HEADERS,
          timeout: 8000,
        })
        .catch(() => null);

      const addr16 = response16?.data?.address;
      if (addr16 && typeof addr16 === 'object') {
        mergedAddress = { ...addr16, ...mergedAddress };
        if (!mergedItem.display_name && response16.data.display_name) {
          mergedItem = { ...response16.data, address: mergedAddress };
        }
      }
    }

    let postcodeSearchedWithoutMatch = false;
    let validPin = extractSixDigitPin(mergedAddress.postcode);

    // If postcode is missing, make one bounded Nominatim search near the pin (within 15 km)
    if (!validPin) {
      const areaTerm =
        mergedAddress.hamlet ||
        mergedAddress.village ||
        mergedAddress.suburb ||
        mergedAddress.neighbourhood ||
        mergedAddress.city_district ||
        '';
      const cityTerm =
        mergedAddress.town ||
        mergedAddress.city ||
        mergedAddress.village ||
        mergedAddress.county ||
        '';
      const districtTerm = (mergedAddress.state_district || mergedAddress.county || '')
        .replace(/\s+district$/i, '')
        .trim();
      const stateTerm = mergedAddress.state || '';
      const q = [areaTerm, cityTerm, districtTerm, stateTerm].filter(Boolean).join(' ').trim();

      if (q) {
        postcodeSearchedWithoutMatch = true;
        await throttleNominatim();
        const delta = 0.18;
        const viewbox = `${(lng - delta).toFixed(4)},${(lat + delta).toFixed(4)},${(lng + delta).toFixed(4)},${(lat - delta).toFixed(4)}`;
        const pinRes = await axios
          .get('https://nominatim.openstreetmap.org/search', {
            params: {
              q,
              format: 'jsonv2',
              countrycodes: 'in',
              limit: 3,
              addressdetails: 1,
              'accept-language': 'en',
              viewbox,
              bounded: 1,
            },
            headers: NOMINATIM_HEADERS,
            timeout: 8000,
          })
          .catch(() => null);

        const candidates = Array.isArray(pinRes?.data) ? pinRes.data : [];
        for (const cand of candidates) {
          const candPin = extractSixDigitPin(cand?.address?.postcode);
          const candLat = parseFloat(cand?.lat);
          const candLng = parseFloat(cand?.lon);
          if (
            candPin &&
            Number.isFinite(candLat) &&
            Number.isFinite(candLng) &&
            haversineKm(lat, lng, candLat, candLng) <= 15
          ) {
            mergedAddress.postcode = candPin;
            validPin = candPin;
            postcodeSearchedWithoutMatch = false;
            break;
          }
        }
      }
    }

    const location = formatAddress(
      {
        ...mergedItem,
        lat: mergedItem.lat ?? lat,
        lon: mergedItem.lon ?? lng,
        address: mergedAddress,
      },
      { postcodeSearchedWithoutMatch }
    );

    cache.set(cacheKey, { data: location, timestamp: Date.now() });

    res.status(200).json(
      new ApiResponse(200, { location }, 'Location reverse details retrieved.')
    );
  } catch (err) {
    console.error('⚠️ Nominatim Reverse Geocode Error:', err.message);
    return next(
      new ApiError(
        502,
        'Reverse geocoding service is temporarily busy. Please enter city and state manually.'
      )
    );
  }
});

export const _resetGeocodeStateForTests = () => {
  cache.clear();
  lastRequestTime = 0;
};

export default {
  searchLocation,
  reverseGeocode,
  _resetGeocodeStateForTests,
};

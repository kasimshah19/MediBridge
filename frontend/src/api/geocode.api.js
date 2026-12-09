import api from './axios';

const reverseCache = new Map();
const searchCache = new Map();
const CACHE_TTL_MS = 10 * 60 * 1000;

/**
 * Search Indian places/villages/towns/pincodes via the backend Nominatim proxy.
 */
export const searchLocations = async (query) => {
  const q = (query || '').trim();
  if (q.length < 2) return [];

  const key = q.toLowerCase();
  const cached = searchCache.get(key);
  if (cached && Date.now() - cached.ts < CACHE_TTL_MS) {
    return cached.data;
  }

  const res = await api.get('/geocode/search', { params: { q } });
  const payload = res?.data?.data ?? res?.data ?? {};
  const results = Array.isArray(payload.results) ? payload.results : [];
  searchCache.set(key, { data: results, ts: Date.now() });
  return results;
};

/**
 * Reverse geocode [lat, lng] via the backend Nominatim proxy with client-side 4-decimal cache.
 */
export const reverseGeocodeLocation = async (lat, lng) => {
  const numLat = Number(lat);
  const numLng = Number(lng);
  if (!Number.isFinite(numLat) || !Number.isFinite(numLng)) return null;

  const key = `${numLat.toFixed(4)},${numLng.toFixed(4)}`;
  const cached = reverseCache.get(key);
  if (cached && Date.now() - cached.ts < CACHE_TTL_MS) {
    return cached.data;
  }

  const res = await api.get('/geocode/reverse', {
    params: { lat: numLat, lng: numLng },
  });
  const payload = res?.data?.data ?? res?.data ?? {};
  const loc = payload.location || null;
  if (loc) {
    reverseCache.set(key, { data: loc, ts: Date.now() });
  }
  return loc;
};

export const _clearGeocodeClientCache = () => {
  reverseCache.clear();
  searchCache.clear();
};

export default {
  searchLocations,
  reverseGeocodeLocation,
  _clearGeocodeClientCache,
};

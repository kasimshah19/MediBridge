import { createContext, useContext } from 'react';

export const GoogleMapStateContext = createContext(null);
export const GoogleMapHostContext = createContext(null);

export const getGoogleMapsEnv = () => ({
  apiKey: (import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '').trim(),
  mapId: (import.meta.env.VITE_GOOGLE_MAPS_MAP_ID || '').trim(),
});

export function useGoogleMapState() {
  return useContext(GoogleMapStateContext);
}

export function useGoogleMapHost() {
  return useContext(GoogleMapHostContext);
}

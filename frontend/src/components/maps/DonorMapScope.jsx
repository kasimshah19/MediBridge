import { Suspense, lazy, useEffect, useState } from 'react';
import { getGoogleMapsEnv } from './GoogleMapContext';

const LazyGoogleMapProvider = lazy(() => import('./GoogleMapProvider'));

/**
 * Keeps a single lazy GoogleMapProvider instance alive across steps
 * once a map has been shown (`active === true`), without loading Google Maps
 * beforehand when no map is visible or credentials are missing.
 */
export default function DonorMapScope({ active = true, children }) {
  const [activated, setActivated] = useState(Boolean(active));
  const env = getGoogleMapsEnv();
  const hasCredentials = Boolean(env.apiKey && env.mapId);

  useEffect(() => {
    if (active && !activated) {
      setActivated(true);
    }
  }, [active, activated]);

  if (!activated || !hasCredentials) {
    return children;
  }

  return (
    <Suspense fallback={children}>
      <LazyGoogleMapProvider>{children}</LazyGoogleMapProvider>
    </Suspense>
  );
}

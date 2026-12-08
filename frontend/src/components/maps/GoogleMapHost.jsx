import { Suspense, lazy, useState, useCallback, useMemo } from 'react';
import { GoogleMapHostContext, GoogleMapStateContext, getGoogleMapsEnv } from './GoogleMapContext';

const LazyGoogleMapLoader = lazy(() =>
  import('./GoogleMapProvider').then((mod) => ({ default: mod.GoogleMapHeadlessLoader }))
);

/**
 * Lightweight app-root host for the single global GoogleMapProvider.
 * Mounts the Google Maps loader as a SIBLING of `{children}` ONLY after a map Switch
 * activates on a route with configured credentials, so:
 * 1) Landing/public/auth/pharmacist routes download ZERO Google Maps code.
 * 2) `{children}` NEVER unmount or lose form state (e.g. DonateWizard, NgoOnboarding) when activated.
 */
export default function GoogleMapHost({ children }) {
  const [activated, setActivated] = useState(false);
  const [loadedState, setLoadedState] = useState(null);

  const requestActivation = useCallback(() => {
    const env = getGoogleMapsEnv();
    if (!env.apiKey || !env.mapId) return;
    setActivated(true);
  }, []);

  const hostValue = useMemo(
    () => ({
      activated,
      requestActivation,
    }),
    [activated, requestActivation]
  );

  const env = getGoogleMapsEnv();
  const isConfigured = Boolean(env.apiKey && env.mapId);

  const fallbackStateValue = useMemo(
    () => ({
      isConfigured,
      apiKey: env.apiKey,
      mapId: env.mapId,
      status: isConfigured ? 'NOT_LOADED' : 'UNCONFIGURED',
      isLoaded: false,
      shouldFallback: !isConfigured,
      fallbackReason: isConfigured ? null : 'missing_config',
      markFallback: () => {},
      apiContext: null,
    }),
    [isConfigured, env.apiKey, env.mapId]
  );

  const exposedState = loadedState || (!isConfigured ? fallbackStateValue : null);

  return (
    <GoogleMapHostContext.Provider value={hostValue}>
      <GoogleMapStateContext.Provider value={exposedState}>
        {children}
      </GoogleMapStateContext.Provider>
      {activated && (
        <Suspense fallback={null}>
          <LazyGoogleMapLoader onStateChange={setLoadedState} />
        </Suspense>
      )}
    </GoogleMapHostContext.Provider>
  );
}

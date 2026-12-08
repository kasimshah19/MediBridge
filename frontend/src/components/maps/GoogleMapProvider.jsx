import { useState, useEffect, useCallback, useMemo, useRef, useContext, memo } from 'react';
import {
  APIProvider,
  APIProviderContext,
  APILoadingStatus,
  useApiLoadingStatus,
} from '@vis.gl/react-google-maps';
import { GoogleMapStateContext, getGoogleMapsEnv } from './GoogleMapContext';

function GoogleApiStatusBridge({ onStatusChange }) {
  const status = useApiLoadingStatus();

  useEffect(() => {
    onStatusChange(status);
  }, [status, onStatusChange]);

  return null;
}

function HeadlessStateReporter({ baseState, onStateChange }) {
  const apiContext = useContext(APIProviderContext);
  const lastSigRef = useRef('');

  const loadedLibsKey = apiContext?.loadedLibraries
    ? Object.keys(apiContext.loadedLibraries).sort().join(',')
    : '';
  const sig = `${baseState.status}|${baseState.isLoaded}|${baseState.shouldFallback}|${baseState.fallbackReason || ''}|${Boolean(apiContext)}|${apiContext?.status || ''}|${loadedLibsKey}`;

  useEffect(() => {
    if (lastSigRef.current === sig) return;
    lastSigRef.current = sig;
    onStateChange?.({ ...baseState, apiContext: apiContext || null });
  }, [sig, baseState, apiContext, onStateChange]);

  return null;
}

/**
 * Wraps `@vis.gl/react-google-maps`'s `APIProviderContext.Provider` when hydrated
 * inside the sibling `GoogleMapHeadlessLoader` so child `<Map>` / `<AdvancedMarker>`
 * components read the single shared app-wide `APIProvider` instance.
 */
export function GoogleApiContextReprovider({ apiContext, children }) {
  if (!APIProviderContext || !apiContext) {
    return <>{children}</>;
  }
  return (
    <APIProviderContext.Provider value={apiContext}>
      {children}
    </APIProviderContext.Provider>
  );
}

/**
 * Sibling headless loader used by `GoogleMapHost` at app root so activating
 * `@vis.gl/react-google-maps` never remounts `{children}` routes/wizards.
 */
export function GoogleMapHeadlessLoader({ onStateChange }) {
  return <MemoGoogleMapLoader onStateChange={onStateChange} />;
}

const MemoGoogleMapLoader = memo(function MemoGoogleMapLoader({ onStateChange }) {
  return <GoogleMapProvider headlessStateCallback={onStateChange} />;
});

/**
 * Provides a single lazy Google Maps JS API loader instance
 * (`libraries: ['places', 'marker', 'geometry']`, `language: 'en'`, `region: 'IN'`)
 * and detects missing credentials, load errors, or `gm_authFailure`.
 */
export default function GoogleMapProvider({
  apiKey: apiKeyProp,
  mapId: mapIdProp,
  onError,
  headlessStateCallback,
  children,
}) {
  const env = getGoogleMapsEnv();
  const resolvedApiKey = (apiKeyProp ?? env.apiKey).trim();
  const resolvedMapId = (mapIdProp ?? env.mapId).trim();
  const isConfigured = Boolean(resolvedApiKey && resolvedMapId);

  const [fallbackReason, setFallbackReason] = useState(isConfigured ? null : 'missing_config');
  const [apiStatus, setApiStatus] = useState(
    isConfigured ? APILoadingStatus.NOT_LOADED : 'UNCONFIGURED'
  );
  const previousAuthHandlerRef = useRef(null);

  const markFallback = useCallback((reason = 'load_error') => {
    setFallbackReason((prev) => prev || reason);
  }, []);

  // Re-evaluate if explicit props change
  useEffect(() => {
    if (!isConfigured) {
      setFallbackReason('missing_config');
      setApiStatus('UNCONFIGURED');
    } else if (fallbackReason === 'missing_config') {
      setFallbackReason(null);
      setApiStatus(APILoadingStatus.NOT_LOADED);
    }
  }, [isConfigured, fallbackReason]);

  // Subscribe to Google global auth failure callback and script load errors
  useEffect(() => {
    if (typeof window === 'undefined' || !isConfigured) return undefined;

    const prevHandler = window.gm_authFailure;
    previousAuthHandlerRef.current = typeof prevHandler === 'function' ? prevHandler : null;

    window.gm_authFailure = () => {
      markFallback('auth_failure');
      setApiStatus(APILoadingStatus.AUTH_FAILURE);
      if (previousAuthHandlerRef.current) {
        try {
          previousAuthHandlerRef.current();
        } catch {
          // Ignore external handler error
        }
      }
    };

    const handleScriptError = (event) => {
      const src = event?.target?.src || '';
      if (typeof src === 'string' && src.includes('maps.googleapis.com')) {
        markFallback('script_error');
        setApiStatus(APILoadingStatus.FAILED);
      }
    };

    window.addEventListener('error', handleScriptError, true);
    return () => {
      window.removeEventListener('error', handleScriptError, true);
      if (window.gm_authFailure && previousAuthHandlerRef.current) {
        window.gm_authFailure = previousAuthHandlerRef.current;
      } else {
        delete window.gm_authFailure;
      }
    };
  }, [isConfigured, markFallback]);

  const handleStatusChange = useCallback(
    (nextStatus) => {
      setApiStatus(nextStatus);
      if (nextStatus === APILoadingStatus.AUTH_FAILURE) {
        markFallback('auth_failure');
      } else if (nextStatus === APILoadingStatus.FAILED) {
        markFallback('load_error');
      }
    },
    [markFallback]
  );

  const handleProviderLoad = useCallback(() => {
    setApiStatus(APILoadingStatus.LOADED);
  }, []);

  const handleProviderError = useCallback(
    (err) => {
      markFallback('load_error');
      setApiStatus(APILoadingStatus.FAILED);
      onError?.(err);
    },
    [markFallback, onError]
  );

  const shouldFallback = !isConfigured || Boolean(fallbackReason);
  const isLoaded = apiStatus === APILoadingStatus.LOADED && !shouldFallback;

  const contextValue = useMemo(
    () => ({
      isConfigured,
      apiKey: resolvedApiKey,
      mapId: resolvedMapId,
      status: apiStatus,
      isLoaded,
      shouldFallback,
      fallbackReason,
      markFallback,
    }),
    [isConfigured, resolvedApiKey, resolvedMapId, apiStatus, isLoaded, shouldFallback, fallbackReason, markFallback]
  );

  if (shouldFallback) {
    if (headlessStateCallback) {
      return (
        <HeadlessStateReporter
          baseState={contextValue}
          onStateChange={headlessStateCallback}
        />
      );
    }
    return (
      <GoogleMapStateContext.Provider value={contextValue}>
        {children}
      </GoogleMapStateContext.Provider>
    );
  }

  return (
    <GoogleMapStateContext.Provider value={contextValue}>
      <APIProvider
        apiKey={resolvedApiKey}
        libraries={['places', 'marker', 'geometry']}
        language="en"
        region="IN"
        onLoad={handleProviderLoad}
        onError={handleProviderError}
      >
        <GoogleApiStatusBridge onStatusChange={handleStatusChange} />
        {headlessStateCallback ? (
          <HeadlessStateReporter
            baseState={contextValue}
            onStateChange={headlessStateCallback}
          />
        ) : (
          children
        )}
      </APIProvider>
    </GoogleMapStateContext.Provider>
  );
}

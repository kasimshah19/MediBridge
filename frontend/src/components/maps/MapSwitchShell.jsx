import { Suspense, lazy, useEffect } from 'react';
import { getGoogleMapsEnv, useGoogleMapHost, useGoogleMapState } from './GoogleMapContext';
import BackupMapNotice from './BackupMapNotice';

const LazyGoogleMapProvider = lazy(() => import('./GoogleMapProvider'));
const LazyGoogleApiReprovider = lazy(() =>
  import('./GoogleMapProvider').then((mod) => ({ default: mod.GoogleApiContextReprovider }))
);

/**
 * Resolves map provider status for any Switch wrapper (`location`, `preview`, `view`, `density`):
 * - Uses Leaflet + OpenStreetMap as the primary default renderer silently when Google Maps
 *   credentials (`VITE_GOOGLE_MAPS_API_KEY` + `VITE_GOOGLE_MAPS_MAP_ID`) are absent.
 * - Activates Google Maps only if credentials exist (and shows the backup notice strictly if
 *   configured Google Maps fails to load or hits auth failure).
 */
export function MapSwitchFrame({
  height = 'h-64 sm:h-72',
  skeletonTestId = 'map-switch-loading',
  renderGoogle,
  renderLeaflet,
  renderFallback,
  hideBackupNotice = false,
}) {
  const existingState = useGoogleMapState();
  const host = useGoogleMapHost();
  const env = getGoogleMapsEnv();
  const envHasCredentials = Boolean(env.apiKey && env.mapId);
  const hasCredentials = existingState ? Boolean(existingState.isConfigured) : envHasCredentials;
  const renderPrimaryLeaflet = renderLeaflet || renderFallback;

  useEffect(() => {
    if (envHasCredentials && host && !host.activated) {
      host.requestActivation();
    }
  }, [envHasCredentials, host]);

  const skeleton = (
    <div
      data-testid={skeletonTestId}
      className={`rounded-2xl border border-teal-900/10 bg-[#F7F6F2] animate-pulse ${height}`}
    />
  );

  // Primary free path: when Google credentials are absent, render Leaflet directly & silently.
  if (!hasCredentials) {
    return <Suspense fallback={skeleton}>{renderPrimaryLeaflet()}</Suspense>;
  }

  // Wait for app-root GoogleMapHost sibling loader when credentials are present
  if (!existingState && host) {
    return skeleton;
  }

  // Standalone usage outside GoogleMapHost with credentials configured
  if (!existingState && !host) {
    return (
      <Suspense fallback={skeleton}>
        <LazyGoogleMapProvider>
          <MapSwitchInnerFrame
            skeleton={skeleton}
            renderGoogle={renderGoogle}
            renderLeaflet={renderPrimaryLeaflet}
            hideBackupNotice={hideBackupNotice}
          />
        </LazyGoogleMapProvider>
      </Suspense>
    );
  }

  return (
    <MapSwitchInnerFrame
      skeleton={skeleton}
      renderGoogle={renderGoogle}
      renderLeaflet={renderPrimaryLeaflet}
      hideBackupNotice={hideBackupNotice}
    />
  );
}

function MapSwitchInnerFrame({
  skeleton,
  renderGoogle,
  renderLeaflet,
  hideBackupNotice,
}) {
  const mapState = useGoogleMapState();
  const isMissingConfig = !mapState?.isConfigured || mapState?.fallbackReason === 'missing_config';
  const isGoogleRuntimeFailure = Boolean(
    mapState?.isConfigured && mapState?.shouldFallback && mapState?.fallbackReason !== 'missing_config'
  );

  if (isMissingConfig) {
    return <Suspense fallback={skeleton}>{renderLeaflet()}</Suspense>;
  }

  if (isGoogleRuntimeFailure) {
    return (
      <div className="space-y-2">
        {!hideBackupNotice && <BackupMapNotice />}
        <Suspense fallback={skeleton}>{renderLeaflet()}</Suspense>
      </div>
    );
  }

  return (
    <Suspense fallback={skeleton}>
      {mapState?.apiContext ? (
        <LazyGoogleApiReprovider apiContext={mapState.apiContext}>
          {renderGoogle()}
        </LazyGoogleApiReprovider>
      ) : (
        renderGoogle()
      )}
    </Suspense>
  );
}

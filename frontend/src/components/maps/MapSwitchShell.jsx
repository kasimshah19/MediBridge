import { Suspense, lazy, useEffect } from 'react';
import { getGoogleMapsEnv, useGoogleMapHost, useGoogleMapState } from './GoogleMapContext';
import BackupMapNotice from './BackupMapNotice';

const LazyGoogleMapProvider = lazy(() => import('./GoogleMapProvider'));
const LazyGoogleApiReprovider = lazy(() =>
  import('./GoogleMapProvider').then((mod) => ({ default: mod.GoogleApiContextReprovider }))
);

/**
 * Resolves map provider status for any Switch wrapper (`location`, `preview`, `view`, `density`):
 * - Uses existing GoogleMapProvider state when present (e.g. under app-root GoogleMapHost).
 * - Requests lazy activation at app root when credentials exist.
 * - Falls back to local LazyGoogleMapProvider only if rendered standalone outside GoogleMapHost.
 */
export function MapSwitchFrame({
  height = 'h-64 sm:h-72',
  skeletonTestId = 'map-switch-loading',
  renderGoogle,
  renderFallback,
  hideBackupNotice = false,
}) {
  const existingState = useGoogleMapState();
  const host = useGoogleMapHost();
  const env = getGoogleMapsEnv();
  const hasCredentials = Boolean(env.apiKey && env.mapId);

  useEffect(() => {
    if (hasCredentials && host && !host.activated) {
      host.requestActivation();
    }
  }, [hasCredentials, host]);

  const skeleton = (
    <div
      data-testid={skeletonTestId}
      className={`rounded-2xl border border-teal-900/10 bg-[#F7F6F2] animate-pulse ${height}`}
    />
  );

  // If credentials are absent, immediately render the Leaflet backup without loading Google SDK
  if (!hasCredentials && (!existingState || existingState.shouldFallback)) {
    return (
      <div className="space-y-2">
        {!hideBackupNotice && <BackupMapNotice />}
        <Suspense fallback={skeleton}>{renderFallback()}</Suspense>
      </div>
    );
  }

  // Wait for app-root GoogleMapHost sibling loader to mount LazyGoogleMapLoader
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
            renderFallback={renderFallback}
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
      renderFallback={renderFallback}
      hideBackupNotice={hideBackupNotice}
    />
  );
}

function MapSwitchInnerFrame({
  skeleton,
  renderGoogle,
  renderFallback,
  hideBackupNotice,
}) {
  const mapState = useGoogleMapState();
  const shouldUseBackup = !mapState?.isConfigured || Boolean(mapState?.shouldFallback);

  if (shouldUseBackup) {
    return (
      <div className="space-y-2">
        {!hideBackupNotice && <BackupMapNotice />}
        <Suspense fallback={skeleton}>{renderFallback()}</Suspense>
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

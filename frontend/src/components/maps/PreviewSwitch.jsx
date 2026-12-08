import { Suspense, lazy } from 'react';
import { getGoogleMapsEnv, useGoogleMapState } from './GoogleMapContext';
import { isValidCoord } from './indiaGeo';
import BackupMapNotice from './BackupMapNotice';

const LazyGoogleMapProvider = lazy(() => import('./GoogleMapProvider'));
const LazyGoogleStaticPreview = lazy(() => import('./GoogleStaticPreview'));
const LazyLeafletMiniMap = lazy(() => import('./LeafletMiniMap'));

function PreviewSwitchInner({
  value,
  height = 'h-52',
  title = 'Pickup location preview',
}) {
  const mapState = useGoogleMapState();

  if (!isValidCoord(value)) return null;

  const shouldUseBackup = !mapState?.isConfigured || Boolean(mapState?.shouldFallback);

  if (shouldUseBackup) {
    return (
      <div className="space-y-2">
        <BackupMapNotice />
        <Suspense
          fallback={
            <div className={`rounded-2xl border border-neutral-900/10 bg-[#F7F6F2] animate-pulse ${height}`} />
          }
        >
          <LazyLeafletMiniMap value={value} height={height} title={title} />
        </Suspense>
      </div>
    );
  }

  return (
    <Suspense
      fallback={
        <div className={`rounded-2xl border border-teal-900/10 bg-[#F7F6F2] animate-pulse ${height}`} />
      }
    >
      <LazyGoogleStaticPreview value={value} height={height} title={title} />
    </Suspense>
  );
}

/**
 * Selects GoogleStaticPreview when Google Maps is configured and healthy,
 * or transparently falls back to LeafletMiniMap.
 */
export default function PreviewSwitch(props) {
  const existingState = useGoogleMapState();
  const env = getGoogleMapsEnv();
  const hasCredentials = Boolean(env.apiKey && env.mapId);

  if (existingState || !hasCredentials) {
    return <PreviewSwitchInner {...props} />;
  }

  return (
    <Suspense
      fallback={
        <div
          className={`rounded-2xl border border-teal-900/10 bg-[#F7F6F2] animate-pulse ${
            props.height || 'h-52'
          }`}
        />
      }
    >
      <LazyGoogleMapProvider>
        <PreviewSwitchInner {...props} />
      </LazyGoogleMapProvider>
    </Suspense>
  );
}

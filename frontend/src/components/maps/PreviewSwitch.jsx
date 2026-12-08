import { lazy } from 'react';
import { isValidCoord } from './indiaGeo';
import { MapSwitchFrame } from './MapSwitchShell';

const LazyGoogleStaticPreview = lazy(() => import('./GoogleStaticPreview'));
const LazyLeafletStaticPreview = lazy(() => import('./fallback/LeafletStaticPreview'));

/**
 * Selects GoogleStaticPreview when Google Maps is configured and healthy,
 * or transparently falls back to LeafletStaticPreview under `maps/fallback/`.
 */
export default function PreviewSwitch({
  value,
  height = 'h-52',
  title = 'Pickup location preview',
  zoom = 15,
  showCoordinates = true,
}) {
  if (!isValidCoord(value)) return null;

  return (
    <MapSwitchFrame
      height={height}
      renderGoogle={() => (
        <LazyGoogleStaticPreview
          value={value}
          height={height}
          title={title}
          zoom={zoom}
          showCoordinates={showCoordinates}
        />
      )}
      renderFallback={() => (
        <LazyLeafletStaticPreview
          value={value}
          height={height}
          title={title}
          showCoordinates={showCoordinates}
        />
      )}
    />
  );
}

import { lazy } from 'react';
import { isValidCoord } from './indiaGeo';
import { MapSwitchFrame } from './MapSwitchShell';

const LazyGoogleStaticPreview = lazy(() => import('./GoogleStaticPreview'));
const LazyLeafletStaticPreview = lazy(() => import('./leaflet/LeafletStaticPreview'));

/**
 * Primary read-only map preview switcher:
 * Renders LeafletStaticPreview (OpenStreetMap) by default, or GoogleStaticPreview
 * when optional Google Maps credentials are configured and healthy.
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
      renderLeaflet={() => (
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

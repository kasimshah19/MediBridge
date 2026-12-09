import { lazy } from 'react';
import { MapSwitchFrame } from './MapSwitchShell';

const LazyGoogleDensityLayer = lazy(() => import('./GoogleDensityLayer'));
const LazyLeafletDensityLayer = lazy(() => import('./leaflet/LeafletDensityLayer'));

/**
 * Primary analytics density map switcher:
 * Renders LeafletDensityLayer (OpenStreetMap) by default, or GoogleDensityLayer
 * when optional Google Maps credentials are configured and healthy.
 */
export default function DensitySwitch(props) {
  const height = props.height || 'h-[260px] sm:h-[320px]';

  return (
    <MapSwitchFrame
      height={height}
      renderGoogle={() => <LazyGoogleDensityLayer {...props} />}
      renderLeaflet={() => <LazyLeafletDensityLayer {...props} />}
    />
  );
}

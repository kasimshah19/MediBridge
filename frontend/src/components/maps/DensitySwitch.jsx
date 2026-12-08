import { lazy } from 'react';
import { MapSwitchFrame } from './MapSwitchShell';

const LazyGoogleDensityLayer = lazy(() => import('./GoogleDensityLayer'));
const LazyLeafletDensityLayer = lazy(() => import('./fallback/LeafletDensityLayer'));

/**
 * Selects GoogleDensityLayer for regional admin analytics density circles
 * or falls back to LeafletDensityLayer under `maps/fallback/`.
 */
export default function DensitySwitch(props) {
  const height = props.height || 'h-[260px] sm:h-[320px]';

  return (
    <MapSwitchFrame
      height={height}
      renderGoogle={() => <LazyGoogleDensityLayer {...props} />}
      renderFallback={() => <LazyLeafletDensityLayer {...props} />}
    />
  );
}

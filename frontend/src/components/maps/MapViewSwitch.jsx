import { lazy } from 'react';
import { MapSwitchFrame } from './MapSwitchShell';

const LazyGoogleMapView = lazy(() => import('./GoogleMapView'));
const LazyLeafletMapView = lazy(() => import('./fallback/LeafletMapView'));

/**
 * Selects GoogleMapView (Markers, Radius Circle, InfoWindows, optional Clustering)
 * or falls back to LeafletMapView under `maps/fallback/`.
 */
export default function MapViewSwitch(props) {
  const height = props.height || 'h-80 sm:h-96';

  return (
    <MapSwitchFrame
      height={height}
      renderGoogle={() => <LazyGoogleMapView {...props} />}
      renderFallback={() => <LazyLeafletMapView {...props} />}
    />
  );
}

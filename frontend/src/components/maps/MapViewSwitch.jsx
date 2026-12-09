import { lazy } from 'react';
import { MapSwitchFrame } from './MapSwitchShell';

const LazyGoogleMapView = lazy(() => import('./GoogleMapView'));
const LazyLeafletMapView = lazy(() => import('./leaflet/LeafletMapView'));

/**
 * Primary interactive explorer map switcher:
 * Renders LeafletMapView (OpenStreetMap) by default, or GoogleMapView
 * when optional Google Maps credentials are configured and healthy.
 */
export default function MapViewSwitch(props) {
  const height = props.height || 'h-80 sm:h-96';

  return (
    <MapSwitchFrame
      height={height}
      renderGoogle={() => <LazyGoogleMapView {...props} />}
      renderLeaflet={() => <LazyLeafletMapView {...props} />}
    />
  );
}

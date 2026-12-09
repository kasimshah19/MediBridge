import { lazy, useCallback } from 'react';
import { isValidCoord } from './indiaGeo';
import { MapSwitchFrame } from './MapSwitchShell';

const LazyGoogleLocationPicker = lazy(() => import('./GoogleLocationPicker'));
const LazyLeafletLocationPicker = lazy(() => import('./leaflet/LeafletLocationPicker'));

/**
 * Primary interactive location switcher:
 * Renders LeafletLocationPicker (OpenStreetMap + Nominatim) by default,
 * or GoogleLocationPicker when Google Maps credentials are configured and healthy.
 */
export default function LocationPickerSwitch(props) {
  const {
    value: valueProp,
    location: legacyLocationProp,
    onChange,
    onLocationChange,
    onAddressResolved,
    height = 'h-64 sm:h-72',
    disabled = false,
    error = null,
  } = props;

  const resolvedValue = isValidCoord(valueProp)
    ? valueProp
    : isValidCoord(legacyLocationProp)
      ? legacyLocationProp
      : null;

  const handleLeafletChange = useCallback(
    (newLoc, addressParts) => {
      if (newLoc) onChange?.(newLoc);
      if (addressParts) onAddressResolved?.(addressParts);
      onLocationChange?.(newLoc, addressParts);
    },
    [onChange, onAddressResolved, onLocationChange]
  );

  const handleGoogleChange = useCallback(
    (newLoc) => {
      onChange?.(newLoc);
      onLocationChange?.(newLoc, null);
    },
    [onChange, onLocationChange]
  );

  const handleGoogleAddress = useCallback(
    (addressParts) => {
      onAddressResolved?.(addressParts);
      if (resolvedValue && onLocationChange) {
        onLocationChange(resolvedValue, addressParts);
      }
    },
    [onAddressResolved, onLocationChange, resolvedValue]
  );

  return (
    <MapSwitchFrame
      height={height}
      skeletonTestId="location-picker-loading"
      renderGoogle={() => (
        <LazyGoogleLocationPicker
          value={resolvedValue}
          onChange={handleGoogleChange}
          onAddressResolved={handleGoogleAddress}
          height={height}
          disabled={disabled}
          error={error}
        />
      )}
      renderLeaflet={() => (
        <LazyLeafletLocationPicker
          value={resolvedValue}
          location={resolvedValue}
          onChange={onChange}
          onAddressResolved={onAddressResolved}
          onLocationChange={handleLeafletChange}
          height={height}
          disabled={disabled}
          error={error}
        />
      )}
    />
  );
}

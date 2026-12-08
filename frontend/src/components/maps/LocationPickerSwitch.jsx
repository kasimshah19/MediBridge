import { lazy, useCallback } from 'react';
import { isValidCoord } from './indiaGeo';
import { MapSwitchFrame } from './MapSwitchShell';

const LazyGoogleLocationPicker = lazy(() => import('./GoogleLocationPicker'));
const LazyLeafletLocationPicker = lazy(() => import('./fallback/LeafletLocationPicker'));

/**
 * Selects GoogleLocationPicker when Google Maps is configured and healthy,
 * or transparently falls back to LeafletLocationPicker under `maps/fallback/`.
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
      renderFallback={() => (
        <LazyLeafletLocationPicker
          value={resolvedValue}
          location={resolvedValue}
          onChange={onChange}
          onLocationChange={handleLeafletChange}
          height={height}
          disabled={disabled}
          error={error}
        />
      )}
    />
  );
}

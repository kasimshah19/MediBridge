import { Suspense, lazy, useCallback } from 'react';
import { getGoogleMapsEnv, useGoogleMapState } from './GoogleMapContext';
import { isValidCoord } from './indiaGeo';
import BackupMapNotice from './BackupMapNotice';

const LazyGoogleMapProvider = lazy(() => import('./GoogleMapProvider'));
const LazyGoogleLocationPicker = lazy(() => import('./GoogleLocationPicker'));
const LazyLeafletLocationPicker = lazy(() => import('../common/LocationPicker'));

function PickerSwitchInner(props) {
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

  const mapState = useGoogleMapState();
  const resolvedValue = isValidCoord(valueProp)
    ? valueProp
    : isValidCoord(legacyLocationProp)
      ? legacyLocationProp
      : null;

  const shouldUseBackup = !mapState?.isConfigured || Boolean(mapState?.shouldFallback);

  const handleLeafletChange = useCallback(
    (newLoc, addressParts) => {
      if (newLoc) {
        onChange?.(newLoc);
      }
      if (addressParts) {
        onAddressResolved?.(addressParts);
      }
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

  if (shouldUseBackup) {
    return (
      <div className="space-y-2">
        <BackupMapNotice />
        <Suspense
          fallback={
            <div className={`rounded-2xl border border-neutral-900/10 bg-[#F7F6F2] animate-pulse ${height}`} />
          }
        >
          <LazyLeafletLocationPicker
            location={resolvedValue}
            onLocationChange={handleLeafletChange}
            disabled={disabled}
            error={error}
          />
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
      <LazyGoogleLocationPicker
        value={resolvedValue}
        onChange={handleGoogleChange}
        onAddressResolved={handleGoogleAddress}
        height={height}
        disabled={disabled}
        error={error}
      />
    </Suspense>
  );
}

/**
 * Selects GoogleLocationPicker when Google Maps is configured and healthy,
 * or transparently falls back to the Leaflet LocationPicker.
 */
export default function LocationPickerSwitch(props) {
  const existingState = useGoogleMapState();
  const env = getGoogleMapsEnv();
  const hasCredentials = Boolean(env.apiKey && env.mapId);

  if (existingState) {
    return <PickerSwitchInner {...props} />;
  }

  if (!hasCredentials) {
    return <PickerSwitchInner {...props} />;
  }

  return (
    <Suspense
      fallback={
        <div
          className={`rounded-2xl border border-teal-900/10 bg-[#F7F6F2] animate-pulse ${
            props.height || 'h-64 sm:h-72'
          }`}
        />
      }
    >
      <LazyGoogleMapProvider>
        <PickerSwitchInner {...props} />
      </LazyGoogleMapProvider>
    </Suspense>
  );
}

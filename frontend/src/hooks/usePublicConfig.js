import { useState, useEffect } from 'react';
import { getPublicConfig } from '../api/public.api';

let cachedConfig = null;
let inflightPromise = null;

/**
 * Fetches and caches `/api/public/config` across components (e.g. geoRadiiKm, shelf-life rules).
 */
export function usePublicConfig() {
  const [config, setConfig] = useState(cachedConfig);
  const [loading, setLoading] = useState(!cachedConfig);

  useEffect(() => {
    if (cachedConfig) {
      setConfig(cachedConfig);
      setLoading(false);
      return undefined;
    }

    let active = true;
    if (!inflightPromise) {
      inflightPromise = getPublicConfig()
        .then((res) => {
          const data = res?.data || null;
          cachedConfig = data;
          return data;
        })
        .catch(() => null)
        .finally(() => {
          inflightPromise = null;
        });
    }

    inflightPromise.then((data) => {
      if (!active) return;
      if (data) setConfig(data);
      setLoading(false);
    });

    return () => {
      active = false;
    };
  }, []);

  return { config, loading };
}

/**
 * Checks whether a feature flag is enabled in a `/api/public/config` payload.
 * Defaults to `true` while config is not yet loaded to preserve backward compatibility.
 *
 * @param {object|null} config
 * @param {string} featureKey
 * @returns {boolean}
 */
export function isFeatureEnabled(config, featureKey) {
  if (!config?.features || !(featureKey in config.features)) {
    return true;
  }
  return Boolean(config.features[featureKey]);
}

/**
 * Convenience hook returning `{ enabled, loading }` for a named feature flag.
 *
 * @param {string} featureKey - One of push, emailDigest, pickups, inventory, ratings, abuseReports, disposal, impactPublic
 */
export function useFeatureEnabled(featureKey) {
  const { config, loading } = usePublicConfig();
  return {
    enabled: isFeatureEnabled(config, featureKey),
    loading,
  };
}

export default usePublicConfig;

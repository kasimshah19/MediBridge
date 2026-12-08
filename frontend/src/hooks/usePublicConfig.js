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

export default usePublicConfig;

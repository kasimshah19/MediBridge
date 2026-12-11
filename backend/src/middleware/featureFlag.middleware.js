import env from '../config/env.js';
import ApiError from '../utils/ApiError.js';

/**
 * Maps public feature keys (exposed via /api/public/config under `features`)
 * to their corresponding environment flags in `config/env.js`.
 */
export const FEATURE_ENV_KEYS = {
  push: 'FEATURE_PUSH',
  emailDigest: 'FEATURE_EMAIL_DIGEST',
  pickups: 'FEATURE_PICKUPS',
  inventory: 'FEATURE_INVENTORY',
  ratings: 'FEATURE_RATINGS',
  abuseReports: 'FEATURE_ABUSE_REPORTS',
  disposal: 'FEATURE_DISPOSAL',
  impactPublic: 'FEATURE_IMPACT_PUBLIC',
};

/**
 * Checks whether a feature flag is enabled (accepts either public key like 'push'
 * or env key like 'FEATURE_PUSH').
 *
 * @param {string} flagKey
 * @returns {boolean}
 */
export function isFeatureEnabled(flagKey) {
  const envKey = FEATURE_ENV_KEYS[flagKey] || flagKey;
  return Boolean(env[envKey]);
}

/**
 * Express middleware returning 404 Not Found when a feature flag is disabled.
 *
 * @param {string} flagKey - e.g. 'push' or 'FEATURE_PUSH'
 */
export function requireFeature(flagKey) {
  return (_req, _res, next) => {
    if (!isFeatureEnabled(flagKey)) {
      return next(new ApiError(404, 'Requested feature is not enabled.'));
    }
    return next();
  };
}

export default requireFeature;

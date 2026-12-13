import i18n from '../i18n';

/**
 * Known backend error codes mapped to `errors:<CODE>` translation keys.
 */
export const KNOWN_API_ERROR_CODES = [
  'VALIDATION_ERROR',
  'INVALID_ID',
  'DUPLICATE_KEY',
  'BAD_REQUEST',
  'UNPROCESSABLE_ENTITY',
  'AUTH_UNAUTHORIZED',
  'AUTH_FORBIDDEN',
  'AUTH_INVALID_CREDENTIALS',
  'AUTH_LOCKED',
  'AUTH_EMAIL_EXISTS',
  'AUTH_RESET_INVALID',
  'AUTH_CURRENT_PASSWORD_INVALID',
  'AUTH_FORBIDDEN_ADMIN_REGISTER',
  'ACCOUNT_SUSPENDED',
  'ACCOUNT_BLOCKED',
  'ACCOUNT_NOT_APPROVED',
  'JWT_INVALID',
  'JWT_EXPIRED',
  'ORIGIN_NOT_ALLOWED',
  'RATE_LIMIT_EXCEEDED',
  'FEATURE_DISABLED',
  'ORG_ALREADY_EXISTS',
  'ORG_NOT_FOUND',
  'ORG_NOT_VERIFIED',
  'DONATION_NOT_FOUND',
  'DONATION_NOT_DRAFT',
  'MEDICINE_NOT_FOUND',
  'FILE_UPLOAD_ERROR',
  'VERIFICATION_LOCKED',
  'VERIFICATION_NOT_CLAIMED',
  'CLAIM_CONFLICT',
  'CLAIM_LIMIT_REACHED',
  'CLAIM_DISTANCE_EXCEEDED',
  'GEOCODE_FAILED',
  'TRANSFER_NOT_FOUND',
  'HANDOVER_INVALID_OR_EXPIRED',
  'HANDOVER_ATTEMPTS_EXHAUSTED',
  'HANDOVER_ALREADY_USED',
  'HANDOVER_SCAN_TIMED_OUT',
  'HANDOVER_WRONG_ORGANIZATION',
  'HANDOVER_CHECKLIST_INCOMPLETE',
  'FORECAST_DISABLED',
  'NOT_FOUND',
  'CONFLICT',
  'SERVICE_UNAVAILABLE',
  'INTERNAL_SERVER_ERROR',
];

/**
 * Resolves a localized user-facing error message from an Axios/API error object.
 * Checks `err.response?.data?.code` (or `error.code` / `errors[0].code`), translates via
 * `errors:<CODE>` if mapped, and cleanly falls back to the server's English message.
 *
 * @param {any} err
 * @param {string} [fallbackMessage]
 * @returns {string}
 */
export function getApiErrorMessage(err, fallbackMessage = '') {
  const data = err?.response?.data;
  const serverMessage = data?.message || data?.error?.message || err?.message || '';
  const code =
    data?.code ||
    data?.error?.code ||
    (Array.isArray(data?.errors) ? data.errors[0]?.code : null) ||
    null;

  if (code && i18n.exists(`errors:${code}`)) {
    // For dynamic parameterized messages (like lock durations or attempt counts), prefer server detail if custom count/hours present when in English, otherwise translated code text
    if (i18n.language === 'en' && serverMessage) {
      return serverMessage;
    }
    return i18n.t(`errors:${code}`, { defaultValue: serverMessage || fallbackMessage });
  }

  return serverMessage || fallbackMessage || i18n.t('errors:INTERNAL_SERVER_ERROR', { defaultValue: 'Something went wrong. Please try again.' });
}

/**
 * Utility for audit reporting: counts how many codes in a list lack a translation key in `errors`.
 */
export function getUnmappedErrorCodes(codes = KNOWN_API_ERROR_CODES, lng = 'en') {
  return codes.filter((c) => !i18n.exists(`errors:${c}`, { lng }));
}

export default getApiErrorMessage;

/**
 * Centralized machine-readable API error codes for backend responses
 * and frontend localized error mapping.
 */
export const ERROR_CODES = {
  // Validation & Request Shape
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  INVALID_ID: 'INVALID_ID',
  DUPLICATE_KEY: 'DUPLICATE_KEY',
  BAD_REQUEST: 'BAD_REQUEST',
  UNPROCESSABLE_ENTITY: 'UNPROCESSABLE_ENTITY',

  // Auth & Account Security
  AUTH_UNAUTHORIZED: 'AUTH_UNAUTHORIZED',
  AUTH_FORBIDDEN: 'AUTH_FORBIDDEN',
  AUTH_INVALID_CREDENTIALS: 'AUTH_INVALID_CREDENTIALS',
  AUTH_LOCKED: 'AUTH_LOCKED',
  AUTH_EMAIL_EXISTS: 'AUTH_EMAIL_EXISTS',
  AUTH_RESET_INVALID: 'AUTH_RESET_INVALID',
  AUTH_CURRENT_PASSWORD_INVALID: 'AUTH_CURRENT_PASSWORD_INVALID',
  AUTH_FORBIDDEN_ADMIN_REGISTER: 'AUTH_FORBIDDEN_ADMIN_REGISTER',
  ACCOUNT_SUSPENDED: 'ACCOUNT_SUSPENDED',
  ACCOUNT_BLOCKED: 'ACCOUNT_BLOCKED',
  ACCOUNT_NOT_APPROVED: 'ACCOUNT_NOT_APPROVED',
  JWT_INVALID: 'JWT_INVALID',
  JWT_EXPIRED: 'JWT_EXPIRED',
  ORIGIN_NOT_ALLOWED: 'ORIGIN_NOT_ALLOWED',
  RATE_LIMIT_EXCEEDED: 'RATE_LIMIT_EXCEEDED',

  // Feature Flags
  FEATURE_DISABLED: 'FEATURE_DISABLED',

  // Organizations
  ORG_ALREADY_EXISTS: 'ORG_ALREADY_EXISTS',
  ORG_NOT_FOUND: 'ORG_NOT_FOUND',
  ORG_NOT_VERIFIED: 'ORG_NOT_VERIFIED',

  // Donations & Medicines
  DONATION_NOT_FOUND: 'DONATION_NOT_FOUND',
  DONATION_NOT_DRAFT: 'DONATION_NOT_DRAFT',
  MEDICINE_NOT_FOUND: 'MEDICINE_NOT_FOUND',
  FILE_UPLOAD_ERROR: 'FILE_UPLOAD_ERROR',

  // Verification
  VERIFICATION_LOCKED: 'VERIFICATION_LOCKED',
  VERIFICATION_NOT_CLAIMED: 'VERIFICATION_NOT_CLAIMED',

  // Geo, Matching & Claims
  CLAIM_CONFLICT: 'CLAIM_CONFLICT',
  CLAIM_LIMIT_REACHED: 'CLAIM_LIMIT_REACHED',
  CLAIM_DISTANCE_EXCEEDED: 'CLAIM_DISTANCE_EXCEEDED',
  GEOCODE_FAILED: 'GEOCODE_FAILED',

  // Transfers & Handover QR
  TRANSFER_NOT_FOUND: 'TRANSFER_NOT_FOUND',
  HANDOVER_INVALID_OR_EXPIRED: 'HANDOVER_INVALID_OR_EXPIRED',
  HANDOVER_ATTEMPTS_EXHAUSTED: 'HANDOVER_ATTEMPTS_EXHAUSTED',
  HANDOVER_ALREADY_USED: 'HANDOVER_ALREADY_USED',
  HANDOVER_SCAN_TIMED_OUT: 'HANDOVER_SCAN_TIMED_OUT',
  HANDOVER_WRONG_ORGANIZATION: 'HANDOVER_WRONG_ORGANIZATION',
  HANDOVER_CHECKLIST_INCOMPLETE: 'HANDOVER_CHECKLIST_INCOMPLETE',

  // Forecast & Misc
  FORECAST_DISABLED: 'FORECAST_DISABLED',
  NOT_FOUND: 'NOT_FOUND',
  CONFLICT: 'CONFLICT',
  SERVICE_UNAVAILABLE: 'SERVICE_UNAVAILABLE',
  INTERNAL_SERVER_ERROR: 'INTERNAL_SERVER_ERROR',
};

const HANDOVER_REASON_MAP = {
  invalid_or_expired: ERROR_CODES.HANDOVER_INVALID_OR_EXPIRED,
  attempts_exhausted: ERROR_CODES.HANDOVER_ATTEMPTS_EXHAUSTED,
  already_used: ERROR_CODES.HANDOVER_ALREADY_USED,
  scan_timed_out: ERROR_CODES.HANDOVER_SCAN_TIMED_OUT,
  wrong_organization: ERROR_CODES.HANDOVER_WRONG_ORGANIZATION,
};

const MESSAGE_MATCHERS = [
  [/Requested feature is not enabled/i, ERROR_CODES.FEATURE_DISABLED],
  [/Registration as administrator/i, ERROR_CODES.AUTH_FORBIDDEN_ADMIN_REGISTER],
  [/account with this email address already exists/i, ERROR_CODES.AUTH_EMAIL_EXISTS],
  [/Invalid email or password/i, ERROR_CODES.AUTH_INVALID_CREDENTIALS],
  [/temporarily locked|Too many failed|failed login attempts/i, ERROR_CODES.AUTH_LOCKED],
  [/account has been blocked/i, ERROR_CODES.ACCOUNT_BLOCKED],
  [/account is currently suspended/i, ERROR_CODES.ACCOUNT_SUSPENDED],
  [/Password reset link is invalid|expired/i, ERROR_CODES.AUTH_RESET_INVALID],
  [/Current password is incorrect/i, ERROR_CODES.AUTH_CURRENT_PASSWORD_INVALID],
  [/account is not approved/i, ERROR_CODES.ACCOUNT_NOT_APPROVED],
  [/CORS|origin not allowed/i, ERROR_CODES.ORIGIN_NOT_ALLOWED],
  [/organization profile already exists/i, ERROR_CODES.ORG_ALREADY_EXISTS],
  [/Organization.*not found/i, ERROR_CODES.ORG_NOT_FOUND],
  [/Verified organization.*required|not verified/i, ERROR_CODES.ORG_NOT_VERIFIED],
  [/Only draft donations/i, ERROR_CODES.DONATION_NOT_DRAFT],
  [/Donation.*not found/i, ERROR_CODES.DONATION_NOT_FOUND],
  [/Medicine.*not found/i, ERROR_CODES.MEDICINE_NOT_FOUND],
  [/already claimed|locked by another pharmacist/i, ERROR_CODES.VERIFICATION_LOCKED],
  [/claim.*before reviewing|must be claimed/i, ERROR_CODES.VERIFICATION_NOT_CLAIMED],
  [/pending claim limit|open requirements limit/i, ERROR_CODES.CLAIM_LIMIT_REACHED],
  [/within.*km|distance exceeds|maximum radius/i, ERROR_CODES.CLAIM_DISTANCE_EXCEEDED],
  [/Transfer.*not found/i, ERROR_CODES.TRANSFER_NOT_FOUND],
  [/checklist|4 physical verification/i, ERROR_CODES.HANDOVER_CHECKLIST_INCOMPLETE],
  [/Demand forecast/i, ERROR_CODES.FORECAST_DISABLED],
  [/Validation failed/i, ERROR_CODES.VALIDATION_ERROR],
  [/Too many requests|rate limit/i, ERROR_CODES.RATE_LIMIT_EXCEEDED],
];

const STATUS_FALLBACKS = {
  400: ERROR_CODES.BAD_REQUEST,
  401: ERROR_CODES.AUTH_UNAUTHORIZED,
  403: ERROR_CODES.AUTH_FORBIDDEN,
  404: ERROR_CODES.NOT_FOUND,
  409: ERROR_CODES.CONFLICT,
  422: ERROR_CODES.UNPROCESSABLE_ENTITY,
  429: ERROR_CODES.RATE_LIMIT_EXCEEDED,
  503: ERROR_CODES.SERVICE_UNAVAILABLE,
};

/**
 * Resolves a deterministic machine-readable error code for any backend error.
 * Never returns empty/undefined.
 */
export function resolveErrorCode({ err, statusCode = 500, message = '', reason = null } = {}) {
  if (err?.code && typeof err.code === 'string' && !/^E\d+$/.test(err.code)) {
    return err.code;
  }

  if (reason && HANDOVER_REASON_MAP[reason]) {
    return HANDOVER_REASON_MAP[reason];
  }

  if (err?.name === 'ValidationError' || err?.name === 'ZodError') {
    return ERROR_CODES.VALIDATION_ERROR;
  }
  if (err?.code === 11000) {
    return ERROR_CODES.DUPLICATE_KEY;
  }
  if (err?.name === 'CastError') {
    return ERROR_CODES.INVALID_ID;
  }
  if (err?.name === 'JsonWebTokenError') {
    return ERROR_CODES.JWT_INVALID;
  }
  if (err?.name === 'TokenExpiredError') {
    return ERROR_CODES.JWT_EXPIRED;
  }
  if (err?.name === 'MulterError') {
    return ERROR_CODES.FILE_UPLOAD_ERROR;
  }

  for (const [pattern, code] of MESSAGE_MATCHERS) {
    if (pattern.test(message)) {
      return code;
    }
  }

  if (statusCode >= 500 && statusCode !== 503) {
    return ERROR_CODES.INTERNAL_SERVER_ERROR;
  }

  return STATUS_FALLBACKS[statusCode] || ERROR_CODES.BAD_REQUEST;
}

export default ERROR_CODES;

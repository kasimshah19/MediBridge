import rateLimit from 'express-rate-limit';
import env from './env.js';

const isTest = env.NODE_ENV === 'test';
const isProd = env.NODE_ENV === 'production';

// Helper to standardise responses
export const createLimiter = (options) => {
  return rateLimit({
    standardHeaders: true,
    legacyHeaders: false,
    skip: () => isTest,
    ...options,
    message: {
      success: false,
      code: 'RATE_LIMIT_EXCEEDED',
      error: {
        code: 'RATE_LIMIT_EXCEEDED',
        message: options.customMessage || 'Too many requests. Please try again later.',
      },
      message: options.customMessage || 'Too many requests. Please try again later.',
    },
  });
};

// Global API limiter: 300 requests per minute in production, high headroom in dev/E2E
// Skip per-transfer status polling GET /api/transfers/:id (handled by dedicated transferPollLimiter)
export const globalLimiter = createLimiter({
  windowMs: 60 * 1000,
  max: isProd ? 300 : 5000,
  skip: (req) =>
    isTest ||
    (req.method === 'GET' && /^\/transfers\/[0-9a-fA-F]{24}$/.test(req.path || '')),
  customMessage: 'Too many requests from this IP, please try again shortly.',
});

// Authentication endpoints: 15 per 15 min in prod, high headroom in dev/E2E
export const authLimiter = createLimiter({
  windowMs: 15 * 60 * 1000,
  max: isProd ? 15 : 500,
  customMessage: 'Too many authentication attempts from this IP, please try again after 15 minutes.',
});

// Password forgot / reset: 5 per hour
export const passwordResetLimiter = createLimiter({
  windowMs: 60 * 60 * 1000,
  max: isProd ? 5 : 50,
  customMessage: 'Too many password reset requests. Please check your inbox or try again in an hour.',
});

// Uploads (documents and photos): 30 per 15 min
export const uploadLimiter = createLimiter({
  windowMs: 15 * 60 * 1000,
  max: isProd ? 30 : 200,
  customMessage: 'Upload rate limit reached. Please wait a few minutes before uploading more files.',
});

// Donation submissions: 20 per hour
export const donationSubmitLimiter = createLimiter({
  windowMs: 60 * 60 * 1000,
  max: isProd ? 20 : 100,
  customMessage: 'Too many donation submissions in a short period. Please try again later.',
});

// Claims: 30 per 15 min
export const claimsLimiter = createLimiter({
  windowMs: 15 * 60 * 1000,
  max: isProd ? 30 : 150,
  customMessage: 'Claim action rate limit reached. Please try again in a few minutes.',
});

// Handover token generation / QR issuance: 20 per 15 min
export const tokenLimiter = createLimiter({
  windowMs: 15 * 60 * 1000,
  max: isProd ? 20 : 100,
  customMessage: 'Too many token generation attempts. Please wait before requesting another token.',
});

// Handover lookup: 30 per 15 min
export const lookupLimiter = createLimiter({
  windowMs: 15 * 60 * 1000,
  max: isProd ? 30 : 150,
  customMessage: 'Lookup rate limit exceeded. Please wait a few minutes before trying again.',
});

// Handover status polling: 60 per minute per user (supports 2s polling cleanly without 429)
export const transferPollLimiter = createLimiter({
  windowMs: 60 * 1000,
  max: isProd ? 60 : 600,
  keyGenerator: (req) => (req.user?._id ? `user:${req.user._id}` : String(req.ip)),
  validate: { default: false },
  customMessage: 'Too many handover status checks. Please wait a moment.',
});

// Public verify / QR verify endpoints: 60 per 15 min
export const publicVerifyLimiter = createLimiter({
  windowMs: 15 * 60 * 1000,
  max: isProd ? 60 : 300,
  customMessage: 'Too many verification lookups. Please try again later.',
});

// Geocoding / distance endpoints: 60 per minute
export const geocodeLimiter = createLimiter({
  windowMs: 60 * 1000,
  max: isProd ? 60 : 300,
  customMessage: 'Too many location lookups. Please slow down.',
});

// Reports generation: 20 per hour per admin/IP
export const reportLimiter = createLimiter({
  windowMs: 60 * 60 * 1000,
  max: isProd ? 20 : 100,
  customMessage: 'Report generation limit reached (20 reports per hour). Please try again later.',
});

// Admin Analytics queries: 120 per minute per admin/IP
export const analyticsLimiter = createLimiter({
  windowMs: 60 * 1000,
  max: isProd ? 120 : 500,
  customMessage: 'Analytics query rate limit reached. Please slow down your requests.',
});

// Admin Risk Monitor queries & review actions
export const riskLimiter = createLimiter({
  windowMs: 60 * 1000,
  max: isProd ? 120 : 500,
  customMessage: 'Risk monitor query rate limit reached. Please slow down your requests.',
});

export const riskActionLimiter = createLimiter({
  windowMs: 15 * 60 * 1000,
  max: isProd ? 60 : 300,
  customMessage: 'Too many risk review/recompute requests. Please wait a few minutes.',
});

// Statistical Demand Forecast endpoints: 60 per minute per user/IP
export const forecastLimiter = createLimiter({
  windowMs: 60 * 1000,
  max: isProd ? 60 : 300,
  customMessage: 'Demand forecast rate limit reached. Please slow down your requests.',
});

// Medicine name / manufacturer autocomplete suggestions: 60 per minute per donor/IP
export const medicineSuggestLimiter = createLimiter({
  windowMs: 60 * 1000,
  max: isProd ? 60 : 300,
  customMessage: 'Too many autocomplete lookups. Please slow down your requests.',
});

// Donor early duplicate check: 60 per minute per user/IP
export const duplicateCheckLimiter = createLimiter({
  windowMs: 60 * 1000,
  max: isProd ? 60 : 300,
  customMessage: 'Too many duplicate checks. Please slow down your edits.',
});

// Pharmacist verification assist audit log (counts only): 60 per minute per user/IP
export const assistAuditLimiter = createLimiter({
  windowMs: 60 * 1000,
  max: isProd ? 60 : 300,
  keyGenerator: (req) => (req.user?._id ? `user:${req.user._id}` : String(req.ip)),
  customMessage: 'Too many verification assist audit requests. Please slow down.',
});

// Rule-based Help Assistant asks & feedback: 30 per minute per user/IP
export const helpAskLimiter = createLimiter({
  windowMs: 60 * 1000,
  max: isProd ? 30 : 300,
  keyGenerator: (req) => (req.user?._id ? `user:${req.user._id}` : String(req.ip)),
  validate: { default: false },
  customMessage: 'Too many help assistant requests. Please wait a moment before trying again.',
});

// Donor verification appeals: 10 per hour per user/IP
export const appealLimiter = createLimiter({
  windowMs: 60 * 60 * 1000,
  max: isProd ? 10 : 100,
  keyGenerator: (req) => (req.user?._id ? `user:${req.user._id}` : String(req.ip)),
  validate: { default: false },
  customMessage: 'Too many verification appeal requests. Please try again later.',
});

export default {
  globalLimiter,
  authLimiter,
  passwordResetLimiter,
  uploadLimiter,
  donationSubmitLimiter,
  claimsLimiter,
  tokenLimiter,
  lookupLimiter,
  transferPollLimiter,
  publicVerifyLimiter,
  geocodeLimiter,
  reportLimiter,
  analyticsLimiter,
  riskLimiter,
  riskActionLimiter,
  forecastLimiter,
  medicineSuggestLimiter,
  duplicateCheckLimiter,
  assistAuditLimiter,
  helpAskLimiter,
  appealLimiter,
};

import { z } from 'zod';
import env from '../config/env.js';
import {
  CLAIM_STATUS_ARRAY,
  DONATION_STATUS_ARRAY,
  GEO_RADII_KM,
  MEDICINE_TYPE_ARRAY,
  NOTIFICATION_TYPES_ARRAY,
  ORG_STATUS_ARRAY,
  PRIORITY_LEVELS_ARRAY,
  REQUEST_STATUS_ARRAY,
  THERAPEUTIC_CATEGORY_ARRAY,
  TRANSFER_STATUS_ARRAY,
  VERIFICATION_DECISION_ARRAY,
} from '../config/constants.js';

/**
 * Normalizes empty strings / null query params to `undefined` so optional enums & defaults work seamlessly.
 */
export const emptyToUndefined = (value) =>
  value === '' || value === null || value === undefined ? undefined : value;

export const coercePage = (defaultValue = 1) =>
  z.preprocess(
    emptyToUndefined,
    z.coerce
      .number()
      .int('page must be a whole number')
      .min(1, 'page must be at least 1')
      .optional()
      .default(defaultValue)
  );

export const coerceLimit = (defaultValue = 10, maxLimit = 50) =>
  z.preprocess(
    emptyToUndefined,
    z.coerce
      .number()
      .int('limit must be a whole number')
      .min(1, 'limit must be at least 1')
      .max(maxLimit, `limit cannot exceed ${maxLimit}`)
      .optional()
      .default(defaultValue)
  );

export const optionalSearch = (maxLength = 60) =>
  z.preprocess(emptyToUndefined, z.string().trim().max(maxLength).optional());

export const optionalStatusEnum = (values, aliases = []) => {
  const allowed = Array.from(new Set(['all', ...values, ...aliases]));
  return z.preprocess(emptyToUndefined, z.enum(allowed).optional());
};

/**
 * Tolerant query schema for GET /api/donations/my
 */
export const myDonationsQuerySchema = z.object({
  page: coercePage(1),
  limit: coerceLimit(10, 50),
  status: optionalStatusEnum(DONATION_STATUS_ARRAY, ['needs_response', 'active']),
  search: optionalSearch(60),
});

/**
 * Tolerant query schema for GET /api/claims/my
 */
export const myClaimsQuerySchema = z.object({
  page: coercePage(1),
  limit: coerceLimit(10, 50),
  tab: z.preprocess(
    emptyToUndefined,
    z.enum(['all', 'incoming', 'outgoing', 'accepted', 'closed']).optional().default('all')
  ),
  status: optionalStatusEnum(CLAIM_STATUS_ARRAY),
});

/**
 * Tolerant query schema for GET /api/transfers/my
 */
export const myTransfersQuerySchema = z.object({
  page: coercePage(1),
  limit: coerceLimit(10, 50),
  status: optionalStatusEnum(TRANSFER_STATUS_ARRAY),
});

/**
 * Tolerant query schema for GET /api/requirements/my
 */
export const myRequirementsQuerySchema = z.object({
  page: coercePage(1),
  limit: coerceLimit(10, 50),
  status: optionalStatusEnum(REQUEST_STATUS_ARRAY),
  urgency: optionalStatusEnum(['routine', 'urgent', 'critical']),
});

/**
 * Tolerant query schema for GET /api/notifications
 */
export const notificationsQuerySchema = z.object({
  page: coercePage(1),
  limit: coerceLimit(20, 100),
  unread: optionalStatusEnum(['true', 'false']),
  unreadOnly: optionalStatusEnum(['true', 'false']),
  type: optionalStatusEnum(NOTIFICATION_TYPES_ARRAY),
});

/**
 * Tolerant query schema for GET /api/ngo/available
 */
export const ngoAvailableQuerySchema = z.object({
  page: coercePage(1),
  limit: coerceLimit(10, 100),
  radiusKm: z.preprocess(
    emptyToUndefined,
    z.coerce
      .number()
      .optional()
      .superRefine((r, ctx) => {
        if (r === undefined) return;
        const allowed = env.GEO_RADII_KM?.length ? env.GEO_RADII_KM : GEO_RADII_KM;
        if (!allowed.includes(r)) {
          ctx.addIssue({
            code: 'custom',
            message: `Radius must be one of: ${allowed.join(', ')} km`,
          });
        }
      })
  ),
  search: optionalSearch(80),
  type: optionalStatusEnum(MEDICINE_TYPE_ARRAY),
  priority: optionalStatusEnum(PRIORITY_LEVELS_ARRAY),
  category: optionalStatusEnum(THERAPEUTIC_CATEGORY_ARRAY),
  matchOnly: z.preprocess(emptyToUndefined, z.enum(['true', 'false']).optional()),
  expiringSoon: z.preprocess(emptyToUndefined, z.enum(['true', 'false']).optional()),
  sort: z.preprocess(
    emptyToUndefined,
    z.enum(['best_match', 'nearest', 'expiry_soonest', 'newest']).optional().default('best_match')
  ),
  lat: z.preprocess(emptyToUndefined, z.coerce.number().min(6).max(38).optional()),
  lng: z.preprocess(emptyToUndefined, z.coerce.number().min(68).max(98).optional()),
});

/**
 * Reusable tolerant query schema for admin list endpoints.
 */
export const adminListQuerySchema = z.object({
  page: coercePage(1),
  limit: coerceLimit(15, 100),
  status: optionalSearch(40),
  role: optionalSearch(30),
  approvalStatus: optionalSearch(30),
  accountStatus: optionalSearch(60),
  type: optionalSearch(40),
  urgency: optionalSearch(30),
  decision: optionalStatusEnum(VERIFICATION_DECISION_ARRAY),
  action: optionalSearch(60),
  userId: optionalSearch(64),
  pharmacistId: optionalSearch(64),
  search: optionalSearch(100),
  from: optionalSearch(40),
  to: optionalSearch(40),
});

export const adminDonationsQuerySchema = z.object({
  page: coercePage(1),
  limit: coerceLimit(15, 50),
  status: optionalStatusEnum(DONATION_STATUS_ARRAY, ['needs_response', 'active']),
  search: optionalSearch(60),
  from: optionalSearch(40),
  to: optionalSearch(40),
});

export { ORG_STATUS_ARRAY };

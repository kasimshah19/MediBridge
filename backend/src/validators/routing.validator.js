import { z } from 'zod';
import env from '../config/env.js';

const objectIdRegex = /^[0-9a-fA-F]{24}$/;

export const routingSuggestionsParamsSchema = z.object({
  donationId: z.string().regex(objectIdRegex, 'Invalid donation id.'),
});

export const routingSuggestionsQuerySchema = z.object({
  radiusKm: z.preprocess(
    (v) => (v === '' || v === null || v === undefined ? undefined : v),
    z.coerce
      .number()
      .min(1)
      .max(env.MAX_RADIUS_KM || 500)
      .optional()
  ),
  maxResults: z.preprocess(
    (v) => (v === '' || v === null || v === undefined ? undefined : v),
    z.coerce.number().int().min(1).max(5).optional().default(3)
  ),
});

export const adminRoutingWorklistQuerySchema = z.object({
  page: z.preprocess(
    (v) => (v === '' || v === null || v === undefined ? undefined : v),
    z.coerce.number().int().min(1).optional().default(1)
  ),
  limit: z.preprocess(
    (v) => (v === '' || v === null || v === undefined ? undefined : v),
    z.coerce.number().int().min(1).max(100).optional().default(20)
  ),
});

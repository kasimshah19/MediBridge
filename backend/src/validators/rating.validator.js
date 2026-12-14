import { z } from 'zod';
import { RATING_TAGS_ARRAY } from '../config/constants.js';

export const createRatingSchema = z.object({
  transferId: z
    .string({ message: 'Valid transferId is required' })
    .regex(/^[0-9a-fA-F]{24}$/, 'Invalid transferId'),
  stars: z.coerce
    .number({ message: 'Star rating (1-5) is required' })
    .int('Star rating must be a whole number')
    .min(1, 'Rating must be between 1 and 5 stars')
    .max(5, 'Rating must be between 1 and 5 stars'),
  tags: z
    .array(z.enum(RATING_TAGS_ARRAY))
    .max(10, 'Too many tags selected')
    .optional()
    .default([]),
  comment: z
    .string()
    .trim()
    .max(300, 'Comment cannot exceed 300 characters')
    .optional()
    .default(''),
});

export const updateRatingSchema = z.object({
  stars: z.coerce
    .number({ message: 'Star rating (1-5) is required' })
    .int('Star rating must be a whole number')
    .min(1, 'Rating must be between 1 and 5 stars')
    .max(5, 'Rating must be between 1 and 5 stars'),
  tags: z
    .array(z.enum(RATING_TAGS_ARRAY))
    .max(10, 'Too many tags selected')
    .optional()
    .default([]),
  comment: z
    .string()
    .trim()
    .max(300, 'Comment cannot exceed 300 characters')
    .optional()
    .default(''),
});

export const adminRatingsQuerySchema = z.object({
  status: z.preprocess(
    (v) => (v === '' ? undefined : v),
    z.enum(['all', 'visible', 'hidden']).optional().default('all')
  ),
  direction: z.preprocess(
    (v) => (v === '' || v === 'all' ? undefined : v),
    z.enum(['donor_to_org', 'ngo_to_donor']).optional()
  ),
  page: z.preprocess(
    (v) => (v === '' ? undefined : v),
    z.coerce.number().int().min(1).optional().default(1)
  ),
  limit: z.preprocess(
    (v) => (v === '' ? undefined : v),
    z.coerce.number().int().min(1).max(50).optional().default(20)
  ),
});

export const hideRatingSchema = z.object({
  hidden: z.boolean().optional().default(true),
  reason: z.preprocess(
    (v) => (v === undefined || v === null ? '' : v),
    z.string().trim().max(300, 'Reason cannot exceed 300 characters')
  ),
});

import { z } from 'zod';
import {
  ABUSE_REPORT_CATEGORIES_ARRAY,
  ABUSE_REPORT_STATUSES_ARRAY,
  ABUSE_REPORT_TARGET_TYPES_ARRAY,
} from '../config/constants.js';

export const createAbuseReportSchema = z.object({
  targetType: z.enum(ABUSE_REPORT_TARGET_TYPES_ARRAY, {
    message: 'Valid targetType is required',
  }),
  targetId: z
    .string({ message: 'Valid targetId is required' })
    .regex(/^[0-9a-fA-F]{24}$/, 'Invalid targetId'),
  category: z.enum(ABUSE_REPORT_CATEGORIES_ARRAY, {
    message: 'Please choose a valid report category',
  }),
  description: z
    .string({ message: 'Please describe the issue (at least 20 characters)' })
    .trim()
    .min(20, 'Description must be at least 20 characters')
    .max(1000, 'Description cannot exceed 1000 characters'),
});

export const adminAbuseReportsQuerySchema = z.object({
  status: z.preprocess(
    (v) => (v === '' || v === 'all' ? undefined : v),
    z.enum(ABUSE_REPORT_STATUSES_ARRAY).optional()
  ),
  category: z.preprocess(
    (v) => (v === '' || v === 'all' ? undefined : v),
    z.enum(ABUSE_REPORT_CATEGORIES_ARRAY).optional()
  ),
  targetType: z.preprocess(
    (v) => (v === '' || v === 'all' ? undefined : v),
    z.enum(ABUSE_REPORT_TARGET_TYPES_ARRAY).optional()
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

export const adminUpdateAbuseReportSchema = z.object({
  status: z.enum(ABUSE_REPORT_STATUSES_ARRAY).optional(),
  note: z.string().trim().max(500, 'Internal note cannot exceed 500 characters').optional(),
});

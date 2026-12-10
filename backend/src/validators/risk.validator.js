import { z } from 'zod';
import {
  RISK_LEVELS_ARRAY,
  RISK_REVIEW_DECISIONS_ARRAY,
  RISK_SIGNAL_CODES_ARRAY,
} from '../config/constants.js';
import {
  emptyToUndefined,
  coercePage,
  coerceLimit,
  optionalSearch,
} from './listQuery.validator.js';

const REVIEW_FILTER_VALUES = [
  'all',
  'pending',
  'unreviewed',
  'reviewed',
  ...RISK_REVIEW_DECISIONS_ARRAY,
];

export const adminRiskListQuerySchema = z.object({
  level: z.preprocess(
    emptyToUndefined,
    z.enum(['all', 'flagged', ...RISK_LEVELS_ARRAY]).optional().default('flagged')
  ),
  review: z.preprocess(emptyToUndefined, z.enum(REVIEW_FILTER_VALUES).optional()),
  reviewState: z.preprocess(emptyToUndefined, z.enum(REVIEW_FILTER_VALUES).optional()),
  signal: z.preprocess(
    emptyToUndefined,
    z.enum(['all', ...RISK_SIGNAL_CODES_ARRAY]).optional().default('all')
  ),
  from: optionalSearch(40),
  to: optionalSearch(40),
  search: optionalSearch(60),
  page: coercePage(1),
  limit: coerceLimit(20, 50),
});

export const adminRiskReviewSchema = z.object({
  decision: z.enum(RISK_REVIEW_DECISIONS_ARRAY, {
    errorMap: () => ({
      message: 'Decision must be cleared, concern_confirmed, or escalated',
    }),
  }),
  note: z
    .string()
    .trim()
    .min(10, 'Please enter a review note of at least 10 characters explaining your decision')
    .max(500, 'Review note cannot exceed 500 characters'),
});

export default {
  adminRiskListQuerySchema,
  adminRiskReviewSchema,
};

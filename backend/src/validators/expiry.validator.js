import { z } from 'zod';
import { PRIORITY_LEVELS_ARRAY, MEDICINE_STATUS_ARRAY } from '../config/constants.js';
import { coerceLimit, coercePage, emptyToUndefined } from './listQuery.validator.js';

export const expiryQuerySchema = z.object({
  priority: z.preprocess(emptyToUndefined, z.enum([...PRIORITY_LEVELS_ARRAY, 'all', 'expired']).optional()),
  status: z.preprocess(emptyToUndefined, z.enum([...MEDICINE_STATUS_ARRAY, 'all']).optional()),
  search: z.preprocess(emptyToUndefined, z.string().trim().max(100).optional()),
  sort: z.preprocess(
    emptyToUndefined,
    z.enum(['expiryDate', 'createdAt', 'name', 'priority', 'daysLeft']).optional().default('expiryDate')
  ),
  order: z.preprocess(emptyToUndefined, z.enum(['asc', 'desc']).optional().default('asc')),
  page: coercePage(1),
  limit: coerceLimit(20, 100),
});

export const runJobSchema = z.object({
  dryRun: z.boolean().optional().default(false),
  asOf: z.string().datetime().optional().or(z.string().regex(/^\d{4}-\d{2}-\d{2}/).optional()),
});


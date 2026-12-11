import { z } from 'zod';
import {
  emptyToUndefined,
  coerceLimit,
  optionalSearch,
} from './listQuery.validator.js';

export const ngoForecastMedicinesQuerySchema = z.object({
  granularity: z.preprocess(
    emptyToUndefined,
    z.enum(['month', 'week']).optional().default('month')
  ),
  limit: coerceLimit(20, 50),
});

export const ngoForecastDetailQuerySchema = z.object({
  granularity: z.preprocess(
    emptyToUndefined,
    z.enum(['month', 'week']).optional().default('month')
  ),
});

export const adminForecastMedicinesQuerySchema = z.object({
  granularity: z.preprocess(
    emptyToUndefined,
    z.enum(['month', 'week']).optional().default('month')
  ),
  limit: coerceLimit(25, 50),
  search: optionalSearch(60),
});

export const adminForecastExportQuerySchema = z.object({
  granularity: z.preprocess(
    emptyToUndefined,
    z.enum(['month', 'week']).optional().default('month')
  ),
});

export default {
  ngoForecastMedicinesQuerySchema,
  ngoForecastDetailQuerySchema,
  adminForecastMedicinesQuerySchema,
  adminForecastExportQuerySchema,
};

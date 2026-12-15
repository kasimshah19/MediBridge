import { z } from 'zod';
import {
  ANOMALY_TYPES_ARRAY,
  ANOMALY_SEVERITIES_ARRAY,
  ANOMALY_STATUSES_ARRAY,
} from '../config/constants.js';

const objectIdRegex = /^[0-9a-fA-F]{24}$/;
const emptyToUndefined = (v) => (v === '' || v === null || v === undefined ? undefined : v);

export const adminAnomaliesQuerySchema = z.object({
  type: z.preprocess(emptyToUndefined, z.enum(ANOMALY_TYPES_ARRAY).optional()),
  severity: z.preprocess(emptyToUndefined, z.enum(ANOMALY_SEVERITIES_ARRAY).optional()),
  status: z.preprocess(emptyToUndefined, z.enum(ANOMALY_STATUSES_ARRAY).optional()),
  page: z.preprocess(emptyToUndefined, z.coerce.number().int().min(1).optional().default(1)),
  limit: z.preprocess(emptyToUndefined, z.coerce.number().int().min(1).max(100).optional().default(20)),
});

export const anomalyParamsSchema = z.object({
  id: z.string().regex(objectIdRegex, 'Invalid anomaly alert ID.'),
});

export const anomalyUpdateSchema = z.object({
  action: z.enum(['acknowledge', 'resolve']),
  note: z.string().trim().max(300).optional().default(''),
});

import { z } from 'zod';
import {
  VERIFICATION_DECISION_ARRAY,
  REJECTION_REASON_CODES_ARRAY,
  MORE_INFO_REQUEST_TYPES_ARRAY,
} from '../config/constants.js';
import { coerceLimit, coercePage, emptyToUndefined, optionalSearch } from './listQuery.validator.js';

export const decisionSchema = z.object({
  decision: z.enum(VERIFICATION_DECISION_ARRAY, {
    errorMap: () => ({ message: 'A valid verification decision is required (approved, rejected, more_info_requested).' }),
  }),
  checklist: z
    .object({
      packagingIntact: z.boolean().optional().default(false),
      batchReadable: z.boolean().optional().default(false),
      expiryValid: z.boolean().optional().default(false),
      storageReliable: z.boolean().optional().default(false),
      authenticityEstablished: z.boolean().optional().default(false),
      policyEligible: z.boolean().optional().default(false),
    })
    .optional()
    .default({}),
  reasonCode: z
    .enum(REJECTION_REASON_CODES_ARRAY, {
      errorMap: () => ({ message: 'A valid rejection reason code is required for rejected medicines.' }),
    })
    .optional()
    .nullable(),
  reason: z.string().max(500, 'Rejection note cannot exceed 500 characters.').optional().nullable(),
  requestedTypes: z.array(z.enum(MORE_INFO_REQUEST_TYPES_ARRAY)).optional().default([]),
  question: z.string().max(500, 'Clarification question cannot exceed 500 characters.').optional().nullable(),
});

export const donorRespondSchema = z.object({
  message: z
    .string({ required_error: 'Clarification message is required.' })
    .min(5, 'Clarification response must be at least 5 characters.')
    .max(500, 'Clarification response cannot exceed 500 characters.'),
  storageHistory: z.string().max(300).optional().nullable(),
  batchNumber: z
    .string()
    .min(3, 'Batch number must be at least 3 characters.')
    .max(50)
    .optional()
    .nullable(),
});

export const queueQuerySchema = z.object({
  tab: z.preprocess(
    emptyToUndefined,
    z.enum(['awaiting', 'mine', 'needs_info', 'all']).optional().default('awaiting')
  ),
  priority: z.preprocess(
    emptyToUndefined,
    z.enum(['all', 'normal', 'medium', 'high', 'critical']).optional()
  ),
  risk: z.preprocess(
    emptyToUndefined,
    z.enum(['all', 'flagged']).optional().default('all')
  ),
  sla: z.preprocess(
    emptyToUndefined,
    z.enum(['all', 'overdue', 'due_soon', 'on_track', 'paused']).optional().default('all')
  ),
  overdue: z.preprocess(
    (v) => (v === true || v === 'true' ? true : undefined),
    z.boolean().optional().default(false)
  ),
  due_soon: z.preprocess(
    (v) => (v === true || v === 'true' ? true : undefined),
    z.boolean().optional().default(false)
  ),
  search: optionalSearch(60),
  sort: z.preprocess(
    emptyToUndefined,
    z.enum(['oldest', 'expiry_soonest', 'newest', 'risk_first', 'sla_first']).optional().default('oldest')
  ),
  page: coercePage(1),
  limit: coerceLimit(10, 50),
});

export const historyQuerySchema = z.object({
  decision: z.preprocess(emptyToUndefined, z.enum(['all', ...VERIFICATION_DECISION_ARRAY]).optional()),
  search: optionalSearch(60),
  from: optionalSearch(40),
  to: optionalSearch(40),
  page: coercePage(1),
  limit: coerceLimit(10, 50),
});

export const assistUsedSchema = z.object({
  donationId: z.string().regex(/^[0-9a-fA-F]{24}$/, 'Valid donationId is required.'),
  photoCount: z.number().int().min(1).max(10).optional(),
});

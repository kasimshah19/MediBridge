import { z } from 'zod';
import {
  PICKUP_NO_SHOW_REASONS_ARRAY,
  PICKUP_POLICY,
  PICKUP_STATUS_ARRAY,
} from '../config/constants.js';

const slotInputSchema = z.object({
  startAt: z.coerce.date({ message: 'Valid slot startAt ISO timestamp is required' }),
  endAt: z.coerce.date({ message: 'Valid slot endAt ISO timestamp is required' }),
});

export const proposeSlotsSchema = z.object({
  slots: z
    .array(slotInputSchema)
    .min(1, 'Please propose at least 1 meeting slot')
    .max(PICKUP_POLICY.MAX_SLOTS_PER_PROPOSAL, 'You may propose at most 3 slots at a time'),
  note: z.string().trim().max(300).optional(),
});

export const confirmSlotSchema = z.object({
  slotId: z
    .string({ required_error: 'slotId is required' })
    .regex(/^[0-9a-fA-F]{24}$/, 'Invalid slotId'),
});

export const declineSlotsSchema = z.object({
  note: z.string().trim().max(300).optional().default(''),
  slots: z
    .array(slotInputSchema)
    .min(1)
    .max(PICKUP_POLICY.MAX_SLOTS_PER_PROPOSAL)
    .optional(),
});

export const reschedulePickupSchema = z.object({
  reason: z.string().trim().max(300).optional().default(''),
  slots: z
    .array(slotInputSchema)
    .min(1)
    .max(PICKUP_POLICY.MAX_SLOTS_PER_PROPOSAL)
    .optional(),
});

export const reportNoShowSchema = z.object({
  reasonCode: z.enum(PICKUP_NO_SHOW_REASONS_ARRAY, {
    required_error: 'Please select a no-show reason code',
  }),
  note: z
    .string({ required_error: 'Please describe what happened (at least 10 characters)' })
    .trim()
    .min(10, 'Description must be at least 10 characters long')
    .max(400, 'Description cannot exceed 400 characters'),
});

export const myPickupsQuerySchema = z.object({
  page: z.preprocess(
    (v) => (v === '' ? undefined : v),
    z.coerce.number().int().min(1).optional().default(1)
  ),
  limit: z.preprocess(
    (v) => (v === '' ? undefined : v),
    z.coerce.number().int().min(1).max(50).optional().default(10)
  ),
  status: z.preprocess(
    (v) => (v === '' ? undefined : v),
    z.enum(['all', 'upcoming', ...PICKUP_STATUS_ARRAY]).optional().default('all')
  ),
});

export const adminPickupsQuerySchema = z.object({
  page: z.preprocess(
    (v) => (v === '' ? undefined : v),
    z.coerce.number().int().min(1).optional().default(1)
  ),
  limit: z.preprocess(
    (v) => (v === '' ? undefined : v),
    z.coerce.number().int().min(1).max(50).optional().default(15)
  ),
  status: z.preprocess(
    (v) => (v === '' || v === 'all' ? undefined : v),
    z.enum(PICKUP_STATUS_ARRAY).optional()
  ),
  noShow: z.preprocess(
    (v) => (v === '' ? undefined : v),
    z.enum(['true', 'false']).optional()
  ),
});

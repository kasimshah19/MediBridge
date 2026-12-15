import { z } from 'zod';
import {
  INVENTORY_AGE_BANDS,
  INVENTORY_AGE_BANDS_ARRAY,
  INVENTORY_DISPENSE_PURPOSES_ARRAY,
  INVENTORY_LOT_STATUS_ARRAY,
  INVENTORY_WRITE_OFF_REASONS_ARRAY,
  DISPOSAL_METHODS_ARRAY,
  PRIORITY_LEVELS_ARRAY,
} from '../config/constants.js';

export const dispenseSchema = z.object({
  quantity: z.coerce
    .number({ message: 'Quantity must be a positive whole number' })
    .int('Quantity must be a whole number')
    .min(1, 'Quantity must be at least 1'),
  purpose: z.enum(INVENTORY_DISPENSE_PURPOSES_ARRAY, {
    message: 'Please select a valid dispensing purpose',
  }),
  ageBand: z.preprocess(
    (v) => (v === '' || v === undefined || v === null ? INVENTORY_AGE_BANDS.UNSPECIFIED : v),
    z.enum(INVENTORY_AGE_BANDS_ARRAY)
  ),
  practitionerConfirmed: z.literal(true, {
    errorMap: () => ({
      message: 'Licensed practitioner oversight confirmation is required to dispense.',
    }),
  }),
  dispensedAt: z.preprocess(
    (v) => (v === '' || v === null || v === undefined ? undefined : v),
    z.coerce.date({ message: 'Invalid dispense timestamp' }).optional()
  ),
  note: z.string().trim().max(200, 'Note cannot exceed 200 characters').optional().default(''),
});

export const writeOffSchema = z.object({
  quantity: z.coerce
    .number({ message: 'Quantity must be a positive whole number' })
    .int('Quantity must be a whole number')
    .min(1, 'Quantity must be at least 1'),
  reasonCode: z.enum(INVENTORY_WRITE_OFF_REASONS_ARRAY, {
    message: 'Please select a valid write-off reason',
  }),
  disposalRecordId: z.preprocess(
    (v) => (v === '' || v === undefined ? null : v),
    z
      .string()
      .regex(/^[0-9a-fA-F]{24}$/, 'Invalid disposalRecordId')
      .nullable()
  ),
  createDisposalRecord: z.boolean().optional().default(false),
  disposalMethod: z.enum(DISPOSAL_METHODS_ARRAY).optional(),
  disposalPointId: z.preprocess(
    (v) => (v === '' || v === null || v === undefined ? undefined : v),
    z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid disposalPointId').optional()
  ),
  writtenOffAt: z.preprocess(
    (v) => (v === '' || v === null || v === undefined ? undefined : v),
    z.coerce.date({ message: 'Invalid write-off timestamp' }).optional()
  ),
  note: z.string().trim().max(200, 'Note cannot exceed 200 characters').optional().default(''),
});

export const reverseMovementSchema = z.object({
  note: z.string().trim().max(200, 'Note cannot exceed 200 characters').optional().default(''),
});

export const inventoryLotsQuerySchema = z.object({
  status: z.preprocess(
    (v) => (v === '' ? undefined : v),
    z
      .enum(['all', 'expiring_soon', 'expired', ...INVENTORY_LOT_STATUS_ARRAY])
      .optional()
      .default('all')
  ),
  search: z.string().trim().max(100).optional().default(''),
  priority: z.preprocess(
    (v) => (v === '' || v === 'all' ? undefined : v),
    z.enum(PRIORITY_LEVELS_ARRAY).optional()
  ),
  page: z.preprocess(
    (v) => (v === '' ? undefined : v),
    z.coerce.number().int().min(1).optional().default(1)
  ),
  limit: z.preprocess(
    (v) => (v === '' ? undefined : v),
    z.coerce.number().int().min(1).max(50).optional().default(15)
  ),
});

export const inventoryReportQuerySchema = z.object({
  from: z.preprocess(
    (v) => (v === '' || v === undefined ? undefined : v),
    z.coerce.date({ message: 'Invalid start date' }).optional()
  ),
  to: z.preprocess(
    (v) => (v === '' || v === undefined ? undefined : v),
    z.coerce.date({ message: 'Invalid end date' }).optional()
  ),
  format: z.preprocess(
    (v) => (v === '' || v === undefined ? 'csv' : String(v).toLowerCase()),
    z.enum(['csv', 'pdf']).optional().default('csv')
  ),
});

export const adminInventoryQuerySchema = z.object({
  search: z.string().trim().max(100).optional().default(''),
  page: z.preprocess(
    (v) => (v === '' ? undefined : v),
    z.coerce.number().int().min(1).optional().default(1)
  ),
  limit: z.preprocess(
    (v) => (v === '' ? undefined : v),
    z.coerce.number().int().min(1).max(50).optional().default(20)
  ),
});

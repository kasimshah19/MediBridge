import { z } from 'zod';
import {
  DISPOSAL_METHODS_ARRAY,
  DISPOSAL_POINT_STATUSES_ARRAY,
  DISPOSAL_POINT_TYPES_ARRAY,
} from '../config/constants.js';
import env from '../config/env.js';

const objectIdRegex = /^[0-9a-fA-F]{24}$/;

export const publicDisposalQuerySchema = z
  .object({
    lat: z.preprocess(
      (v) => (v === '' || v === undefined ? undefined : v),
      z.coerce.number().min(-90).max(90).optional()
    ),
    lng: z.preprocess(
      (v) => (v === '' || v === undefined ? undefined : v),
      z.coerce.number().min(-180).max(180).optional()
    ),
    radiusKm: z.preprocess(
      (v) => (v === '' || v === undefined ? undefined : v),
      z.coerce
        .number()
        .refine((val) => env.GEO_RADII_KM.includes(val), {
          message: `radiusKm must be one of: ${env.GEO_RADII_KM.join(', ')}`,
        })
        .optional()
    ),
    type: z.preprocess(
      (v) => (v === '' || v === 'all' ? undefined : v),
      z.enum(DISPOSAL_POINT_TYPES_ARRAY).optional()
    ),
    state: z.preprocess(
      (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v),
      z.string().trim().max(80).optional()
    ),
    city: z.preprocess(
      (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v),
      z.string().trim().max(80).optional()
    ),
    page: z.preprocess(
      (v) => (v === '' || v === undefined ? undefined : v),
      z.coerce.number().int().min(1).optional().default(1)
    ),
    limit: z.preprocess(
      (v) => (v === '' || v === undefined ? undefined : v),
      z.coerce.number().int().min(1).max(50).optional().default(50)
    ),
  })
  .refine((data) => (data.lat === undefined) === (data.lng === undefined), {
    message: 'Both lat and lng must be provided together.',
  });

const coordinatesSchema = z.object({
  lat: z.coerce.number().min(-90).max(90),
  lng: z.coerce.number().min(-180).max(180),
});

export const adminCreateDisposalPointSchema = z.object({
  name: z.string().trim().min(2).max(140),
  type: z.enum(DISPOSAL_POINT_TYPES_ARRAY),
  address: z.string().trim().min(4).max(250),
  city: z.string().trim().min(2).max(80),
  district: z.string().trim().max(80).optional().default(''),
  state: z.string().trim().min(2).max(80),
  pincode: z.string().trim().regex(/^\d{6}$/, 'Pincode must be a 6-digit number'),
  location: z.union([
    coordinatesSchema,
    z.object({
      type: z.literal('Point').optional(),
      coordinates: z.tuple([z.coerce.number().min(-180).max(180), z.coerce.number().min(-90).max(90)]),
    }),
  ]),
  openingHours: z.string().trim().max(140).optional().default(''),
  notes: z.string().trim().max(500).optional().default(''),
  contact: z.string().trim().max(30).optional().default(''),
  status: z.enum(DISPOSAL_POINT_STATUSES_ARRAY).optional().default('active'),
  verificationNotes: z.string().trim().min(4).max(400),
  optedInOrganizationId: z
    .preprocess((v) => (v === '' || v === null ? undefined : v), z.string().regex(objectIdRegex).optional()),
  lastVerifiedAt: z.preprocess(
    (v) => (v === '' || v === undefined ? undefined : v),
    z.coerce.date().optional()
  ),
});

export const adminUpdateDisposalPointSchema = adminCreateDisposalPointSchema
  .partial()
  .refine((obj) => Object.keys(obj).length > 0, {
    message: 'Provide at least one field to update.',
  });

export const adminDisposalPointsQuerySchema = z.object({
  status: z.preprocess(
    (v) => (v === '' || v === 'all' ? undefined : v),
    z.enum(DISPOSAL_POINT_STATUSES_ARRAY).optional()
  ),
  type: z.preprocess(
    (v) => (v === '' || v === 'all' ? undefined : v),
    z.enum(DISPOSAL_POINT_TYPES_ARRAY).optional()
  ),
  staleOnly: z.preprocess(
    (v) => v === 'true' || v === true,
    z.boolean().optional().default(false)
  ),
  page: z.preprocess((v) => (v === '' ? undefined : v), z.coerce.number().int().min(1).optional().default(1)),
  limit: z.preprocess((v) => (v === '' ? undefined : v), z.coerce.number().int().min(1).max(50).optional().default(20)),
});

export const createDisposalRecordSchema = z.object({
  medicineIds: z
    .array(z.string().regex(objectIdRegex, 'Invalid medicine ID'))
    .min(1, 'Select at least one eligible medicine item')
    .max(50, 'Cannot submit more than 50 items per disposal declaration'),
  method: z.enum(DISPOSAL_METHODS_ARRAY),
  disposalPointId: z.preprocess(
    (v) => (v === '' || v === null ? undefined : v),
    z.string().regex(objectIdRegex, 'Invalid disposalPointId').optional()
  ),
  note: z.string().trim().max(300).optional().default(''),
  confirmed: z.boolean().optional().default(true),
});

export const myDisposalRecordsQuerySchema = z.object({
  page: z.preprocess((v) => (v === '' ? undefined : v), z.coerce.number().int().min(1).optional().default(1)),
  limit: z.preprocess((v) => (v === '' ? undefined : v), z.coerce.number().int().min(1).max(50).optional().default(20)),
});

export const adminDisposalSummaryQuerySchema = z.object({
  actorType: z.preprocess(
    (v) => (v === '' || v === 'all' ? undefined : v),
    z.enum(['donor', 'organization']).optional()
  ),
  page: z.preprocess((v) => (v === '' ? undefined : v), z.coerce.number().int().min(1).optional().default(1)),
  limit: z.preprocess((v) => (v === '' ? undefined : v), z.coerce.number().int().min(1).max(50).optional().default(20)),
});

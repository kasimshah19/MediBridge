import { z } from 'zod';

export const adminNameAliasesQuerySchema = z.object({
  search: z.string().trim().max(80).optional().default(''),
  status: z.enum(['all', 'active', 'inactive']).optional().default('all'),
  source: z.enum(['all', 'curated_file', 'admin', 'learned_approved']).optional().default('all'),
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(100).optional().default(20),
});

export const adminUnmappedNamesQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).optional().default(50),
});

export const createNameAliasSchema = z.object({
  aliasKey: z.string().trim().min(2, 'Alias name is required').max(120),
  canonicalKey: z.string().trim().min(2).max(120).optional(),
  genericKey: z.string().trim().max(120).nullable().optional(),
  displayName: z.string().trim().min(2, 'Display name is required').max(140),
  source: z.enum(['curated_file', 'admin', 'learned_approved']).optional().default('admin'),
  note: z.string().trim().min(3, 'Review note (min 3 characters) is required').max(300),
});

export const updateNameAliasSchema = z.object({
  canonicalKey: z.string().trim().min(2).max(120).optional(),
  genericKey: z.string().trim().max(120).nullable().optional(),
  displayName: z.string().trim().min(2).max(140).optional(),
  status: z.enum(['active', 'inactive']).optional(),
  note: z.string().trim().min(3, 'Review note (min 3 characters) is required').max(300),
});

export const toggleNameAliasStatusSchema = z.object({
  status: z.enum(['active', 'inactive']),
  note: z.string().trim().min(3, 'Review note (min 3 characters) is required').max(300),
});

export default {
  adminNameAliasesQuerySchema,
  adminUnmappedNamesQuerySchema,
  createNameAliasSchema,
  updateNameAliasSchema,
  toggleNameAliasStatusSchema,
};

import { z } from 'zod';

export const medicineSuggestQuerySchema = z.object({
  q: z.string().trim().max(80, 'Search query must not exceed 80 characters').optional().default(''),
});

export const categorySuggestQuerySchema = z.object({
  name: z.string().trim().max(120).optional().default(''),
  genericName: z.string().trim().max(120).optional().default(''),
  genericKey: z.string().trim().max(120).optional().default(''),
});

export default {
  medicineSuggestQuerySchema,
  categorySuggestQuerySchema,
};

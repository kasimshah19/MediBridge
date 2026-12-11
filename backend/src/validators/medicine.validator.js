import { z } from 'zod';

export const medicineSuggestQuerySchema = z.object({
  q: z.string().trim().max(80, 'Search query must not exceed 80 characters').optional().default(''),
});

export default {
  medicineSuggestQuerySchema,
};

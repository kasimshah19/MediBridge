import { z } from 'zod';

export const publicImpactQuerySchema = z.object({
  months: z.coerce.number().int().min(1).max(36).default(12),
});

import { z } from 'zod';
import { APPEAL_STATUSES_ARRAY } from '../config/constants.js';
import { coerceLimit, coercePage, emptyToUndefined } from './listQuery.validator.js';

export const submitAppealSchema = z.object({
  reason: z
    .string({ required_error: 'Please explain why you are requesting a review appeal.' })
    .trim()
    .min(20, 'Appeal reason must be at least 20 characters.')
    .max(1000, 'Appeal reason cannot exceed 1000 characters.'),
});

export const adminAppealsQuerySchema = z.object({
  status: z.preprocess(
    emptyToUndefined,
    z.enum(['all', ...APPEAL_STATUSES_ARRAY]).optional().default('all')
  ),
  page: coercePage(1),
  limit: coerceLimit(15, 50),
});

export const updateAppealEligibilitySchema = z.object({
  outcome: z.enum(['reapproval_eligible', 'closed_ineligible'], {
    errorMap: () => ({
      message:
        'Outcome must strictly be "reapproval_eligible" or "closed_ineligible". Administrators cannot approve medicines directly.',
    }),
  }),
  note: z
    .string({ required_error: 'Administrator review note is required.' })
    .trim()
    .min(5, 'Administrator review note must be at least 5 characters.')
    .max(500, 'Administrator review note cannot exceed 500 characters.'),
});

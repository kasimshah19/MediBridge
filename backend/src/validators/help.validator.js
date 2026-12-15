import { z } from 'zod';
import { HELP_MAX_INPUT_LEN } from '../utils/helpMatcher.js';

const objectIdRegex = /^[0-9a-fA-F]{24}$/;

export const askHelpSchema = z.object({
  text: z
    .string({ message: 'Please enter a short question (up to 200 characters)' })
    .trim()
    .min(1, 'Please enter a question or pick a topic')
    .max(HELP_MAX_INPUT_LEN, `Question cannot exceed ${HELP_MAX_INPUT_LEN} characters`),
  context: z
    .object({
      donationId: z.string().regex(objectIdRegex).optional().nullable(),
      transferId: z.string().regex(objectIdRegex).optional().nullable(),
      language: z.enum(['en', 'hi', 'mr']).optional(),
      intentId: z.string().trim().max(80).optional(),
    })
    .optional(),
});

export const helpFeedbackSchema = z.object({
  intentId: z
    .string({ message: 'intentId is required' })
    .trim()
    .regex(/^[a-z0-9_]{2,80}$/, 'Invalid intentId'),
  helpful: z.boolean({ message: 'helpful must be true or false' }),
});

export const adminHelpStatsQuerySchema = z.object({
  days: z.preprocess(
    (v) => (v === '' || v === undefined || v === null ? undefined : v),
    z.coerce.number().int().min(1).max(365).optional().default(30)
  ),
});

export default {
  askHelpSchema,
  helpFeedbackSchema,
  adminHelpStatsQuerySchema,
};

import { Router } from 'express';
import { protect } from '../middleware/auth.middleware.js';
import { authorizeRoles } from '../middleware/role.middleware.js';
import { validate } from '../middleware/validate.middleware.js';
import { requireFeature } from '../middleware/featureFlag.middleware.js';
import { analyticsLimiter } from '../config/rateLimits.js';
import { ROLES } from '../config/constants.js';
import {
  routingSuggestionsParamsSchema,
  routingSuggestionsQuerySchema,
} from '../validators/routing.validator.js';
import { getRoutingSuggestions } from '../controllers/routing.controller.js';

const router = Router();

router.use(protect, requireFeature('routingSuggestions'), analyticsLimiter);

router.get(
  '/suggestions/:donationId',
  authorizeRoles(ROLES.DONOR, ROLES.ADMIN),
  validate(routingSuggestionsParamsSchema, 'params'),
  validate(routingSuggestionsQuerySchema, 'query'),
  getRoutingSuggestions
);

export default router;

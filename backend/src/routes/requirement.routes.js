import express from 'express';
import { authenticate } from '../middleware/auth.middleware.js';
import { requireVerifiedNgo } from '../middleware/role.middleware.js';
import { validate } from '../middleware/validate.middleware.js';
import { requireFeature } from '../middleware/featureFlag.middleware.js';
import { idempotentPost } from '../middleware/idempotency.middleware.js';
import { medicineSuggestLimiter } from '../config/rateLimits.js';
import { medicineSuggestQuerySchema } from '../validators/medicine.validator.js';
import {
  createRequirementSchema,
  updateRequirementSchema,
  closeRequirementSchema,
} from '../validators/matching.validator.js';
import { myRequirementsQuerySchema } from '../validators/listQuery.validator.js';
import {
  createRequirement,
  getMyRequirements,
  getRequirementById,
  updateRequirement,
  closeRequirement,
  suggestRequirements,
} from '../controllers/requirement.controller.js';

const router = express.Router();

router.get(
  '/suggest',
  requireFeature('nameNormalization'),
  medicineSuggestLimiter,
  authenticate,
  requireVerifiedNgo,
  validate(medicineSuggestQuerySchema, 'query'),
  suggestRequirements
);

router.post(
  '/',
  authenticate,
  requireVerifiedNgo,
  idempotentPost(),
  validate(createRequirementSchema, 'body'),
  createRequirement
);

router.get(
  '/my',
  authenticate,
  requireVerifiedNgo,
  validate(myRequirementsQuerySchema, 'query'),
  getMyRequirements
);

router.get('/:id', authenticate, getRequirementById);

router.patch(
  '/:id',
  authenticate,
  requireVerifiedNgo,
  validate(updateRequirementSchema, 'body'),
  updateRequirement
);

router.post(
  '/:id/close',
  authenticate,
  requireVerifiedNgo,
  validate(closeRequirementSchema, 'body'),
  closeRequirement
);

export default router;

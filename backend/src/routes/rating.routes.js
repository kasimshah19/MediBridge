import { Router } from 'express';
import { protect } from '../middleware/auth.middleware.js';
import { authorizeRoles } from '../middleware/role.middleware.js';
import { requireFeature } from '../middleware/featureFlag.middleware.js';
import { validate } from '../middleware/validate.middleware.js';
import { idempotentPost } from '../middleware/idempotency.middleware.js';
import { ROLES } from '../config/constants.js';
import { createRatingSchema, updateRatingSchema } from '../validators/rating.validator.js';
import {
  editRating,
  getMyOrgFeedback,
  getPendingRatings,
  getTransferRating,
  submitRating,
} from '../controllers/rating.controller.js';

const router = Router();

router.use(protect, requireFeature('ratings'));

router.get('/pending', getPendingRatings);
router.get('/my-organization', authorizeRoles(ROLES.NGO), getMyOrgFeedback);
router.get('/transfer/:transferId', getTransferRating);
router.post('/', authorizeRoles(ROLES.DONOR, ROLES.NGO), idempotentPost(), validate(createRatingSchema), submitRating);
router.patch('/:id', authorizeRoles(ROLES.DONOR, ROLES.NGO), validate(updateRatingSchema), editRating);

export default router;

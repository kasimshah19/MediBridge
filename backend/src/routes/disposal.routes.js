import { Router } from 'express';
import { protect } from '../middleware/auth.middleware.js';
import { authorizeRoles } from '../middleware/role.middleware.js';
import { validate } from '../middleware/validate.middleware.js';
import { requireFeature } from '../middleware/featureFlag.middleware.js';
import { idempotentPost } from '../middleware/idempotency.middleware.js';
import { ROLES } from '../config/constants.js';
import {
  createDisposalRecordSchema,
  myDisposalRecordsQuerySchema,
} from '../validators/disposal.validator.js';
import {
  getEligibleDisposal,
  getMyDisposalRecords,
  postDisposalRecord,
} from '../controllers/disposal.controller.js';

const router = Router();

router.use(requireFeature('disposal'));
router.use(protect);

router.get('/eligible', authorizeRoles(ROLES.DONOR), getEligibleDisposal);
router.get(
  '/records/my',
  authorizeRoles(ROLES.DONOR, ROLES.NGO),
  validate(myDisposalRecordsQuerySchema, 'query'),
  getMyDisposalRecords
);
router.post(
  '/records',
  authorizeRoles(ROLES.DONOR),
  idempotentPost(),
  validate(createDisposalRecordSchema),
  postDisposalRecord
);

export default router;

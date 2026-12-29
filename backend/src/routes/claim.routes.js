import express from 'express';
import { authenticate } from '../middleware/auth.middleware.js';
import { validate } from '../middleware/validate.middleware.js';
import { idempotentPost } from '../middleware/idempotency.middleware.js';
import {
  createClaimSchema,
  claimAcceptSchema,
  claimDeclineSchema,
  claimCancelSchema,
} from '../validators/matching.validator.js';
import { myClaimsQuerySchema } from '../validators/listQuery.validator.js';
import {
  createClaim,
  acceptClaim,
  declineClaim,
  withdrawClaim,
  cancelClaim,
  getMyClaims,
  getClaimById,
  getHandoverDetails,
} from '../controllers/claim.controller.js';

const router = express.Router();

router.post('/', authenticate, idempotentPost(), validate(createClaimSchema, 'body'), createClaim);
router.get('/my', authenticate, validate(myClaimsQuerySchema, 'query'), getMyClaims);
router.get('/:id', authenticate, getClaimById);
router.get('/:id/handover-details', authenticate, getHandoverDetails);
router.post('/:id/accept', authenticate, idempotentPost(), validate(claimAcceptSchema, 'body'), acceptClaim);
router.post('/:id/decline', authenticate, idempotentPost(), validate(claimDeclineSchema, 'body'), declineClaim);
router.post('/:id/withdraw', authenticate, withdrawClaim);
router.post('/:id/cancel', authenticate, idempotentPost(), validate(claimCancelSchema, 'body'), cancelClaim);

export default router;

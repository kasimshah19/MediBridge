import { Router } from 'express';
import { protect } from '../middleware/auth.middleware.js';
import { requireApprovedPharmacist } from '../middleware/role.middleware.js';
import { validate } from '../middleware/validate.middleware.js';
import { requireFeature } from '../middleware/featureFlag.middleware.js';
import { assistAuditLimiter } from '../config/rateLimits.js';
import { idempotentPost } from '../middleware/idempotency.middleware.js';
import {
  decisionSchema,
  queueQuerySchema,
  historyQuerySchema,
  assistUsedSchema,
} from '../validators/verification.validator.js';
import {
  getSummary,
  getQueue,
  getDonationDetail,
  claim,
  release,
  decide,
  getHistory,
  logAssistUsed,
} from '../controllers/verification.controller.js';

const router = Router();

// Strict RBAC: All verification routes require authentication and APPROVED pharmacist status
router.use(protect, requireApprovedPharmacist);

router.get('/summary', getSummary);
router.get('/queue', validate(queueQuerySchema, 'query'), getQueue);
router.get('/donations/:id', getDonationDetail);
router.post('/donations/:id/claim', idempotentPost(), claim);
router.post('/donations/:id/release', release);
router.post('/items/:medicineId/decision', idempotentPost(), validate(decisionSchema), decide);
router.get('/history', validate(historyQuerySchema, 'query'), getHistory);
router.post(
  '/assist-used',
  requireFeature('pharmacistAssist'),
  assistAuditLimiter,
  validate(assistUsedSchema),
  logAssistUsed
);

export default router;

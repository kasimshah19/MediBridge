import { Router } from 'express';
import {
  getPublicStats,
  getPublicImpact,
  downloadPublicImpactCsv,
  getPublicOrganizations,
  getPublicConfig,
  verifyMedicinePublic,
  unsubscribeDailyDigest,
} from '../controllers/public.controller.js';
import { getPublicDisposalPoints } from '../controllers/disposal.controller.js';
import { validate } from '../middleware/validate.middleware.js';
import { requireFeature } from '../middleware/featureFlag.middleware.js';
import { publicVerifyLimiter } from '../config/rateLimits.js';
import { publicDisposalQuerySchema } from '../validators/disposal.validator.js';
import { publicImpactQuerySchema } from '../validators/impact.validator.js';

const router = Router();

// Public routes (no authentication required)
router.get('/stats', getPublicStats);
router.get(
  '/impact',
  requireFeature('impactPublic'),
  publicVerifyLimiter,
  validate(publicImpactQuerySchema, 'query'),
  getPublicImpact
);
router.get(
  '/impact.csv',
  requireFeature('impactPublic'),
  publicVerifyLimiter,
  validate(publicImpactQuerySchema, 'query'),
  downloadPublicImpactCsv
);
router.get('/organizations', getPublicOrganizations);
router.get('/config', getPublicConfig);
router.get(
  '/disposal-points',
  requireFeature('disposal'),
  publicVerifyLimiter,
  validate(publicDisposalQuerySchema, 'query'),
  getPublicDisposalPoints
);
router.get('/verify/:medicineId', verifyMedicinePublic);
router.get('/digest/unsubscribe', unsubscribeDailyDigest);
router.post('/digest/unsubscribe', unsubscribeDailyDigest);

export default router;

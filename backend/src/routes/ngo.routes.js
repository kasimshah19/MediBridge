import express from 'express';
import { authenticate } from '../middleware/auth.middleware.js';
import { requireVerifiedNgo } from '../middleware/role.middleware.js';
import { validate } from '../middleware/validate.middleware.js';
import { ngoAvailableQuerySchema } from '../validators/listQuery.validator.js';
import { getNgoSummary, getAvailableMedicines } from '../controllers/ngo.controller.js';

const router = express.Router();

router.get('/summary', authenticate, requireVerifiedNgo, getNgoSummary);
router.get(
  '/available',
  authenticate,
  requireVerifiedNgo,
  validate(ngoAvailableQuerySchema, 'query'),
  getAvailableMedicines
);

export default router;

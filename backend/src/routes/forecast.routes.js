import { Router } from 'express';
import { protect } from '../middleware/auth.middleware.js';
import { requireVerifiedNgo } from '../middleware/role.middleware.js';
import { validate } from '../middleware/validate.middleware.js';
import { forecastLimiter } from '../config/rateLimits.js';
import {
  ngoForecastMedicinesQuerySchema,
  ngoForecastDetailQuerySchema,
} from '../validators/forecast.validator.js';
import {
  getNgoSummary,
  getNgoMedicines,
  getNgoMedicineDetail,
} from '../controllers/forecast.controller.js';

const router = Router();

// Strictly verified NGO only (donor, pharmacist, unverified NGO get 403)
router.use(protect, requireVerifiedNgo, forecastLimiter);

router.get('/ngo/summary', getNgoSummary);
router.get(
  '/ngo/medicines',
  validate(ngoForecastMedicinesQuerySchema, 'query'),
  getNgoMedicines
);
router.get(
  '/ngo/medicines/:nameKey',
  validate(ngoForecastDetailQuerySchema, 'query'),
  getNgoMedicineDetail
);

export default router;

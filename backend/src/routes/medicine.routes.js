import { Router } from 'express';
import { authenticate } from '../middleware/auth.middleware.js';
import { authorizeRoles } from '../middleware/role.middleware.js';
import { validate } from '../middleware/validate.middleware.js';
import { ROLES } from '../config/constants.js';
import { medicineSuggestLimiter } from '../config/rateLimits.js';
import { medicineSuggestQuerySchema } from '../validators/medicine.validator.js';
import {
  suggestMedicines,
  getMedicineQr,
  getMedicineById,
} from '../controllers/medicine.controller.js';

const router = Router();

router.use(authenticate);

// Donor-only autocomplete from previously approved medicines (must come before /:medicineId)
router.get(
  '/suggest',
  medicineSuggestLimiter,
  authorizeRoles(ROLES.DONOR),
  validate(medicineSuggestQuerySchema, 'query'),
  suggestMedicines
);

// QR details & images
router.get('/:medicineId/qr', getMedicineQr);

// Medicine details
router.get('/:medicineId', getMedicineById);

export default router;

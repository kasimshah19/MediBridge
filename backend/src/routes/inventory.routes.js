import { Router } from 'express';
import { protect } from '../middleware/auth.middleware.js';
import { requireFeature } from '../middleware/featureFlag.middleware.js';
import { authorizeRoles } from '../middleware/role.middleware.js';
import { validate } from '../middleware/validate.middleware.js';
import { idempotentPost } from '../middleware/idempotency.middleware.js';
import { ROLES } from '../config/constants.js';
import {
  dispenseSchema,
  inventoryLotsQuerySchema,
  inventoryReportQuerySchema,
  reverseMovementSchema,
  writeOffSchema,
} from '../validators/inventory.validator.js';
import {
  dispenseLot,
  downloadReport,
  getLotDetail,
  getLots,
  getSummary,
  reverseMovement,
  writeOffStock,
} from '../controllers/inventory.controller.js';

const router = Router();

router.use(protect, requireFeature('inventory'), authorizeRoles(ROLES.NGO));

router.get('/summary', getSummary);
router.get('/report', validate(inventoryReportQuerySchema, 'query'), downloadReport);
router.get('/lots', validate(inventoryLotsQuerySchema, 'query'), getLots);
router.get('/lots/:id', getLotDetail);
router.post('/lots/:id/dispense', idempotentPost(), validate(dispenseSchema), dispenseLot);
router.post('/lots/:id/write-off', idempotentPost(), validate(writeOffSchema), writeOffStock);
router.post('/movements/:id/reverse', idempotentPost(), validate(reverseMovementSchema), reverseMovement);

export default router;

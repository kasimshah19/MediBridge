import { Router } from 'express';
import { protect } from '../middleware/auth.middleware.js';
import { requireFeature } from '../middleware/featureFlag.middleware.js';
import { validate } from '../middleware/validate.middleware.js';
import { idempotentPost } from '../middleware/idempotency.middleware.js';
import {
  confirmSlotSchema,
  declineSlotsSchema,
  myPickupsQuerySchema,
  proposeSlotsSchema,
  reportNoShowSchema,
  reschedulePickupSchema,
} from '../validators/pickup.validator.js';
import {
  confirmSlot,
  declineProposals,
  downloadPickupIcs,
  getMyPickups,
  getPickupDetail,
  proposeSlots,
  reportNoShow,
  rescheduleSlot,
} from '../controllers/pickup.controller.js';

const router = Router();

router.use(protect, requireFeature('pickups'));

router.get('/my', validate(myPickupsQuerySchema, 'query'), getMyPickups);

router.get('/:transferId/calendar.ics', downloadPickupIcs);
router.get('/:transferId', getPickupDetail);
router.post('/:transferId/propose', idempotentPost(), validate(proposeSlotsSchema), proposeSlots);
router.post('/:transferId/confirm', idempotentPost(), validate(confirmSlotSchema), confirmSlot);
router.post('/:transferId/decline', idempotentPost(), validate(declineSlotsSchema), declineProposals);
router.post('/:transferId/reschedule', idempotentPost(), validate(reschedulePickupSchema), rescheduleSlot);
router.post('/:transferId/no-show', idempotentPost(), validate(reportNoShowSchema), reportNoShow);

export default router;

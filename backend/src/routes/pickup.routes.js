import { Router } from 'express';
import { protect } from '../middleware/auth.middleware.js';
import { requireFeature } from '../middleware/featureFlag.middleware.js';
import { validate } from '../middleware/validate.middleware.js';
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
router.post('/:transferId/propose', validate(proposeSlotsSchema), proposeSlots);
router.post('/:transferId/confirm', validate(confirmSlotSchema), confirmSlot);
router.post('/:transferId/decline', validate(declineSlotsSchema), declineProposals);
router.post('/:transferId/reschedule', validate(reschedulePickupSchema), rescheduleSlot);
router.post('/:transferId/no-show', validate(reportNoShowSchema), reportNoShow);

export default router;

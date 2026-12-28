import { Router } from 'express';
import { protect } from '../middleware/auth.middleware.js';
import { requireFeature } from '../middleware/featureFlag.middleware.js';
import { validate } from '../middleware/validate.middleware.js';
import { idempotentPost } from '../middleware/idempotency.middleware.js';
import { createAbuseReportSchema } from '../validators/abuseReport.validator.js';
import { getMyReports, submitAbuseReport } from '../controllers/abuseReport.controller.js';

const router = Router();

router.use(protect, requireFeature('abuseReports'));

router.get('/my', getMyReports);
router.post('/', idempotentPost(), validate(createAbuseReportSchema), submitAbuseReport);

export default router;

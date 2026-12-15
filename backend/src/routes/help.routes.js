import { Router } from 'express';
import { authenticate } from '../middleware/auth.middleware.js';
import { validate } from '../middleware/validate.middleware.js';
import { requireFeature } from '../middleware/featureFlag.middleware.js';
import { helpAskLimiter } from '../config/rateLimits.js';
import { askHelpSchema, helpFeedbackSchema } from '../validators/help.validator.js';
import { askHelp, postHelpFeedback } from '../controllers/help.controller.js';

const router = Router();

router.use(authenticate);
router.use(requireFeature('helpAssistant'));

router.post('/ask', helpAskLimiter, validate(askHelpSchema), askHelp);
router.post('/feedback', helpAskLimiter, validate(helpFeedbackSchema), postHelpFeedback);

export default router;

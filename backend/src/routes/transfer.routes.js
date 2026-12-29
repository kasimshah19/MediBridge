import { Router } from 'express';
import { authenticate } from '../middleware/auth.middleware.js';
import { validate } from '../middleware/validate.middleware.js';
import { idempotentPost } from '../middleware/idempotency.middleware.js';
import { myTransfersQuerySchema } from '../validators/listQuery.validator.js';
import {
  tokenLimiter,
  lookupLimiter,
  transferPollLimiter,
} from '../middleware/rateLimiter.js';
import {
  getMyTransfers,
  getTransferById,
  generateHandoverTokenController,
  lookupHandoverController,
  releaseHandoverController,
  receiveTransferItemsController,
  downloadReceiptPdfController,
} from '../controllers/transfer.controller.js';

const router = Router();

router.use(authenticate);

// List transfers for current user (Donor or NGO)
router.get('/my', validate(myTransfersQuerySchema, 'query'), getMyTransfers);

// NGO token lookup & verification (strict rate limit)
router.post('/handover/lookup', idempotentPost(), lookupLimiter, lookupHandoverController);

// NGO releases / cancels an active scan hold
router.post('/handover/release', releaseHandoverController);

// Details for a single transfer (polling-friendly per-user rate limit)
router.get('/:id', transferPollLimiter, getTransferById);

// Donor generates 15-min ephemeral handover token (strict rate limit; no replay under same key)
router.post(
  '/:id/handover-token',
  idempotentPost({ handoverTokenIssue: true }),
  tokenLimiter,
  generateHandoverTokenController
);

// NGO marks items received / rejected
router.post('/:id/receive', idempotentPost(), receiveTransferItemsController);

// Download PDF receipt
router.get('/:id/receipt.pdf', downloadReceiptPdfController);

export default router;

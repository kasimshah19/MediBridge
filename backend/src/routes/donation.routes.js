import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import env from '../config/env.js';
import { protect } from '../middleware/auth.middleware.js';
import { authorizeRoles } from '../middleware/role.middleware.js';
import { validate } from '../middleware/validate.middleware.js';
import { uploadPhotoMiddleware } from '../middleware/upload.middleware.js';
import { requireFeature } from '../middleware/featureFlag.middleware.js';
import { idempotentPost } from '../middleware/idempotency.middleware.js';
import { duplicateCheckLimiter, appealLimiter } from '../config/rateLimits.js';
import {
  createDraftDonation,
  getMyDonations,
  getMyDonationsSummary,
  getDonationById,
  updateDraftDonation,
  deleteDraftDonation,
  uploadItemPhoto,
  deleteItemPhoto,
  streamItemPhoto,
  submitDonation,
  cancelDonation,
  respondToMoreInfo,
  getNearbyOrganizationsForDonation,
  downloadLabelsPdf,
  checkDuplicateWarnings,
  submitItemAppeal,
} from '../controllers/donation.controller.js';
import {
  createDonationSchema,
  updateDonationSchema,
  submitDonationSchema,
  cancelDonationSchema,
  duplicateCheckSchema,
} from '../validators/donation.validator.js';
import { myDonationsQuerySchema } from '../validators/listQuery.validator.js';
import { donationNearbyQuerySchema } from '../validators/matching.validator.js';
import { donorRespondSchema } from '../validators/verification.validator.js';
import { submitAppealSchema } from '../validators/appeal.validator.js';
import { ROLES } from '../config/constants.js';

const router = Router();

// Rate limiters
const photoUploadLimiter = rateLimit({
  windowMs: 10 * 60 * 1000, // 10 minutes
  max: 60,
  skip: () => env.NODE_ENV === 'test',
  message: {
    success: false,
    message: 'Too many photo uploads. Please wait a few minutes before trying again.',
  },
  standardHeaders: true,
  legacyHeaders: false,
});

const submitLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  max: 10,
  skip: () => env.NODE_ENV === 'test',
  message: {
    success: false,
    message: 'Too many donation submissions. Please wait before submitting more.',
  },
  standardHeaders: true,
  legacyHeaders: false,
});

// 1. Donor-specific literal routes MUST be declared before parameterized /:id routes
router.get('/my/summary', protect, authorizeRoles(ROLES.DONOR), getMyDonationsSummary);
router.get(
  '/my',
  protect,
  authorizeRoles(ROLES.DONOR),
  validate(myDonationsQuerySchema, 'query'),
  getMyDonations
);
router.post(
  '/duplicate-check',
  requireFeature('dupWarning'),
  duplicateCheckLimiter,
  protect,
  authorizeRoles(ROLES.DONOR),
  validate(duplicateCheckSchema),
  checkDuplicateWarnings
);

// 2. Streaming photo (Allowed for owner donor, admin, or approved pharmacist - authorization verified inside controller)
router.get(
  '/:donationId/items/:itemId/photos/:photoId/file',
  protect,
  streamItemPhoto
);

// 3. Fetch specific donation details (Owner, Admin, or Approved Pharmacist with visibility & PII rules)
router.get('/:id', protect, getDonationById);
router.get('/:id/labels.pdf', protect, downloadLabelsPdf);
router.get(
  '/:id/nearby-organizations',
  protect,
  validate(donationNearbyQuerySchema, 'query', 422),
  getNearbyOrganizationsForDonation
);

// 4. Donor-only management routes
router.use(protect, authorizeRoles(ROLES.DONOR));

// Draft operations
router.post('/', idempotentPost(), validate(createDonationSchema), createDraftDonation);
router.patch('/:id', validate(updateDonationSchema), updateDraftDonation);
router.delete('/:id', deleteDraftDonation);

// Photo upload & deletion
router.post(
  '/:id/items/:itemId/photos',
  photoUploadLimiter,
  uploadPhotoMiddleware('photo'),
  uploadItemPhoto
);
router.delete('/:id/items/:itemId/photos/:photoId', deleteItemPhoto);

// Submission & cancellation
router.post('/:id/submit', idempotentPost(), submitLimiter, submitDonation);
router.post('/:id/cancel', idempotentPost(), validate(cancelDonationSchema), cancelDonation);

// Clarification response for more_info_required items
router.post(
  '/:id/items/:itemId/respond',
  idempotentPost(),
  validate(donorRespondSchema),
  respondToMoreInfo
);

// Appeal request for eligible pharmacist-rejected items (does not change medicine status)
router.post(
  '/:id/items/:itemId/appeal',
  idempotentPost(),
  appealLimiter,
  validate(submitAppealSchema),
  submitItemAppeal
);

export default router;

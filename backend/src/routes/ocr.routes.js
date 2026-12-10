import { Router } from 'express';
import env from '../config/env.js';
import ApiError from '../utils/ApiError.js';
import { protect } from '../middleware/auth.middleware.js';
import { authorizeRoles } from '../middleware/role.middleware.js';
import { uploadPhotoMiddleware } from '../middleware/upload.middleware.js';
import { ocrGeminiLimiter } from '../config/rateLimits.js';
import { ROLES } from '../config/constants.js';
import { scanWithGemini } from '../controllers/ocr.controller.js';

const router = Router();

const ensureGeminiEnabled = (_req, _res, next) => {
  if (!env.OCR_GEMINI_ENABLED) {
    return next(
      new ApiError(
        403,
        'Cloud vision upgrade is disabled on this server. Please use the free on-device reader.'
      )
    );
  }
  if (!env.GEMINI_API_KEY || !env.GEMINI_MODEL) {
    return next(
      new ApiError(
        503,
        'Cloud vision upgrade is not configured on this server. Please use the free on-device reader.'
      )
    );
  }
  return next();
};

router.post(
  '/gemini',
  protect,
  authorizeRoles(ROLES.DONOR),
  ocrGeminiLimiter,
  ensureGeminiEnabled,
  uploadPhotoMiddleware('image'),
  scanWithGemini
);

export default router;

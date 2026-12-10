import { z } from 'zod';
import ApiError from '../utils/ApiError.js';
import ApiResponse from '../utils/ApiResponse.js';
import asyncHandler from '../middleware/asyncHandler.js';
import { scanMedicineImageWithGemini } from '../services/ocr.service.js';

const consentSchema = z.object({
  consent: z.preprocess(
    (val) => val === true || val === 'true',
    z.literal(true, {
      errorMap: () => ({
        message: 'Explicit user consent is required before sending an image to cloud vision.',
      }),
    })
  ),
});

/**
 * Scan medicine packaging photo using optional server-side Gemini Vision API.
 * Strictly requires authenticated donor, explicit consent, and in-memory EXIF-stripped image.
 *
 * @route POST /api/ocr/gemini
 */
export const scanWithGemini = asyncHandler(async (req, res) => {
  const consentParsed = consentSchema.safeParse(req.body || {});
  if (!consentParsed.success) {
    throw new ApiError(
      422,
      consentParsed.error.issues?.[0]?.message ||
        'Explicit user consent is required before sending an image to cloud vision.'
    );
  }

  const result = await scanMedicineImageWithGemini({
    userId: req.user._id,
    buffer: req.file.buffer,
  });

  res.status(200).json(
    new ApiResponse(
      200,
      result,
      'Cloud vision suggestions extracted successfully.'
    )
  );
});

export default { scanWithGemini };

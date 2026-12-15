import asyncHandler from '../middleware/asyncHandler.js';
import ApiResponse from '../utils/ApiResponse.js';
import {
  askHelpAssistant,
  recordHelpFeedback,
  getAdminHelpStats,
} from '../services/help.service.js';

/**
 * POST /api/help/ask
 * Rule-based assistant strictly reading only the signed-in user's records.
 * Never logs or persists user message text.
 */
export const askHelp = asyncHandler(async (req, res) => {
  const { text, context } = req.body;
  const result = await askHelpAssistant({
    user: req.user,
    text,
    context: context || {},
  });
  return res.status(200).json(new ApiResponse(200, result, 'Help response ready.'));
});

/**
 * POST /api/help/feedback
 * Records anonymous helpful / not-helpful counts per matched intentId.
 */
export const postHelpFeedback = asyncHandler(async (req, res) => {
  const { intentId, helpful } = req.body;
  const result = await recordHelpFeedback({
    user: req.user,
    intentId,
    helpful,
  });
  return res.status(200).json(new ApiResponse(200, result, 'Feedback recorded.'));
});

/**
 * GET /api/admin/help/stats
 * Counts-only analytics across matched help intents and helpfulness ratios.
 */
export const getHelpStats = asyncHandler(async (req, res) => {
  const days = req.validatedQuery?.days ?? 30;
  const result = await getAdminHelpStats({ days });
  return res.status(200).json(new ApiResponse(200, result, 'Help assistant stats retrieved.'));
});

export default {
  askHelp,
  postHelpFeedback,
  getHelpStats,
};

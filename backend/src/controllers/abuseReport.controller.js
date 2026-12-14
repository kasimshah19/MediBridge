import asyncHandler from '../middleware/asyncHandler.js';
import ApiResponse from '../utils/ApiResponse.js';
import {
  createAbuseReport,
  getAdminAbuseReportDetail,
  getMyAbuseReports,
  listAdminAbuseReports,
  updateAdminAbuseReport,
} from '../services/abuseReport.service.js';

export const submitAbuseReport = asyncHandler(async (req, res) => {
  const result = await createAbuseReport({
    user: req.user,
    payload: req.body,
    req,
  });
  res.status(201).json(
    new ApiResponse(
      201,
      result,
      'Safety report received. Thank you for helping keep MediBridge safe.'
    )
  );
});

export const getMyReports = asyncHandler(async (req, res) => {
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.min(50, Math.max(1, parseInt(req.query.limit, 10) || 20));
  const result = await getMyAbuseReports({ user: req.user, page, limit });
  res.status(200).json(new ApiResponse(200, result, 'Your safety reports retrieved.'));
});

export const getAdminSafetyReports = asyncHandler(async (req, res) => {
  const query = req.validatedQuery || req.query;
  const result = await listAdminAbuseReports({ query });
  res.status(200).json(new ApiResponse(200, result, 'Safety reports retrieved.'));
});

export const getAdminSafetyReportDetail = asyncHandler(async (req, res) => {
  const result = await getAdminAbuseReportDetail({ reportId: req.params.id });
  res.status(200).json(new ApiResponse(200, result, 'Safety report detail retrieved.'));
});

export const patchAdminSafetyReport = asyncHandler(async (req, res) => {
  const result = await updateAdminAbuseReport({
    reportId: req.params.id,
    adminUser: req.user,
    payload: req.body,
    req,
  });
  res.status(200).json(new ApiResponse(200, result, 'Safety report updated.'));
});

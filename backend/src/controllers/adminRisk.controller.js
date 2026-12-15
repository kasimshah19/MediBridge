import mongoose from 'mongoose';
import asyncHandler from '../middleware/asyncHandler.js';
import ApiError from '../utils/ApiError.js';
import ApiResponse from '../utils/ApiResponse.js';
import User from '../models/User.js';
import { ROLES } from '../config/constants.js';
import riskService from '../services/risk.service.js';

export const getRiskSummary = asyncHandler(async (_req, res) => {
  const summary = await riskService.getAdminRiskSummary();
  res.status(200).json(new ApiResponse(200, summary, 'Risk summary retrieved successfully.'));
});

export const getRiskDonations = asyncHandler(async (req, res) => {
  const querySource = req.validatedQuery || req.query;
  const result = await riskService.getAdminRiskDonations(querySource);
  res.status(200).json(new ApiResponse(200, result, 'Risk-flagged donations retrieved successfully.'));
});

export const getRiskDonationDetail = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new ApiError(404, 'Donation record not found.');
  }

  const detail = await riskService.getAdminRiskDonationDetail(id);
  if (!detail) {
    throw new ApiError(404, 'Donation record not found.');
  }

  res.status(200).json(new ApiResponse(200, detail, 'Donation risk detail retrieved successfully.'));
});

export const getRiskDonationSimilarPhotos = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new ApiError(404, 'Donation record not found.');
  }

  const result = await riskService.getAdminRiskSimilarPhotos(id, { limit: 6 });
  if (!result) {
    throw new ApiError(404, 'Donation record not found.');
  }

  res
    .status(200)
    .json(new ApiResponse(200, result, 'Similar photo matches retrieved successfully.'));
});

export const reviewRiskDonation = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new ApiError(404, 'Donation record not found.');
  }

  const { decision, note } = req.body;
  const detail = await riskService.reviewAdminRiskDonation({
    donationId: id,
    decision,
    note,
    adminId: req.user._id,
    req,
  });

  if (!detail) {
    throw new ApiError(404, 'Donation record not found.');
  }

  res.status(200).json(new ApiResponse(200, detail, 'Risk review decision recorded.'));
});

export const recomputeRiskDonation = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new ApiError(404, 'Donation record not found.');
  }

  const existing = await riskService.getAdminRiskDonationDetail(id);
  if (!existing) {
    throw new ApiError(404, 'Donation record not found.');
  }

  await riskService.assessAndSaveDonationRisk({
    donationId: id,
    trigger: 'recompute',
    actorId: req.user._id,
  });

  const updated = await riskService.getAdminRiskDonationDetail(id);
  res.status(200).json(new ApiResponse(200, updated, 'Risk score recomputed successfully.'));
});

export const getDonorRiskHistory = asyncHandler(async (req, res) => {
  const { donorId } = req.params;
  if (!mongoose.Types.ObjectId.isValid(donorId)) {
    throw new ApiError(404, 'Donor account not found.');
  }

  const donor = await User.findById(donorId).select('name email role accountStatus createdAt').lean();
  if (!donor || donor.role !== ROLES.DONOR) {
    throw new ApiError(404, 'Donor account not found.');
  }

  const aggregate = await riskService.getDonorRiskAggregate(donorId);
  res.status(200).json(
    new ApiResponse(
      200,
      {
        donor,
        ...aggregate,
      },
      'Donor risk aggregate retrieved successfully.'
    )
  );
});

export default {
  getRiskSummary,
  getRiskDonations,
  getRiskDonationDetail,
  getRiskDonationSimilarPhotos,
  reviewRiskDonation,
  recomputeRiskDonation,
  getDonorRiskHistory,
};

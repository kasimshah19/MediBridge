import asyncHandler from '../middleware/asyncHandler.js';
import ApiResponse from '../utils/ApiResponse.js';
import {
  createRating,
  getMyOrganizationFeedback,
  getMyTransferRatingContext,
  getPendingRatingsForUser,
  listAdminRatings,
  moderateRatingVisibility,
  updateRating,
} from '../services/rating.service.js';

export const submitRating = asyncHandler(async (req, res) => {
  const result = await createRating({
    user: req.user,
    payload: req.body,
    req,
  });
  res.status(201).json(new ApiResponse(201, result, 'Thank you! Your rating has been submitted.'));
});

export const editRating = asyncHandler(async (req, res) => {
  const result = await updateRating({
    ratingId: req.params.id,
    user: req.user,
    payload: req.body,
    req,
  });
  res.status(200).json(new ApiResponse(200, result, 'Rating updated successfully.'));
});

export const getPendingRatings = asyncHandler(async (req, res) => {
  const result = await getPendingRatingsForUser({ user: req.user });
  res.status(200).json(new ApiResponse(200, result, 'Pending ratings retrieved.'));
});

export const getTransferRating = asyncHandler(async (req, res) => {
  const result = await getMyTransferRatingContext({
    transferId: req.params.transferId,
    user: req.user,
  });
  res.status(200).json(new ApiResponse(200, result, 'Transfer rating context retrieved.'));
});

export const getMyOrgFeedback = asyncHandler(async (req, res) => {
  const result = await getMyOrganizationFeedback({ user: req.user });
  res.status(200).json(new ApiResponse(200, result, 'Organization feedback retrieved.'));
});

export const getAdminRatings = asyncHandler(async (req, res) => {
  const query = req.validatedQuery || req.query;
  const result = await listAdminRatings({ query });
  res.status(200).json(new ApiResponse(200, result, 'Ratings moderation list retrieved.'));
});

export const hideAdminRating = asyncHandler(async (req, res) => {
  const result = await moderateRatingVisibility({
    ratingId: req.params.id,
    adminUser: req.user,
    payload: req.body,
    req,
  });
  res.status(200).json(new ApiResponse(200, result, 'Rating visibility updated.'));
});

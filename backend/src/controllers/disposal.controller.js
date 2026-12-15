import asyncHandler from '../middleware/asyncHandler.js';
import ApiResponse from '../utils/ApiResponse.js';
import {
  createAdminDisposalPoint,
  createDonorDisposalRecord,
  deleteAdminDisposalPoint,
  getAdminDisposalSummary,
  getEligibleDonorDisposalItems,
  listAdminDisposalPoints,
  listMyDisposalRecords,
  searchPublicDisposalPoints,
  updateAdminDisposalPoint,
} from '../services/disposal.service.js';

export const getPublicDisposalPoints = asyncHandler(async (req, res) => {
  const result = await searchPublicDisposalPoints(req.query);
  res
    .status(200)
    .json(new ApiResponse(200, result, 'Active disposal points retrieved successfully.'));
});

export const getAdminDisposalPoints = asyncHandler(async (req, res) => {
  const result = await listAdminDisposalPoints(req.query);
  res
    .status(200)
    .json(new ApiResponse(200, result, 'Admin disposal points retrieved successfully.'));
});

export const postAdminDisposalPoint = asyncHandler(async (req, res) => {
  const result = await createAdminDisposalPoint({
    adminUser: req.user,
    payload: req.body,
    req,
  });
  res.status(201).json(new ApiResponse(201, result, 'Disposal point added successfully.'));
});

export const patchAdminDisposalPoint = asyncHandler(async (req, res) => {
  const result = await updateAdminDisposalPoint({
    pointId: req.params.id,
    adminUser: req.user,
    payload: req.body,
    req,
  });
  res.status(200).json(new ApiResponse(200, result, 'Disposal point updated successfully.'));
});

export const removeAdminDisposalPoint = asyncHandler(async (req, res) => {
  const result = await deleteAdminDisposalPoint({
    pointId: req.params.id,
    adminUser: req.user,
    req,
  });
  res.status(200).json(new ApiResponse(200, result, 'Disposal point removed successfully.'));
});

export const getDisposalSummary = asyncHandler(async (req, res) => {
  const result = await getAdminDisposalSummary(req.query);
  res
    .status(200)
    .json(new ApiResponse(200, result, 'Disposal summary retrieved successfully.'));
});

export const getEligibleDisposal = asyncHandler(async (req, res) => {
  const result = await getEligibleDonorDisposalItems({ donorId: req.user._id });
  res
    .status(200)
    .json(new ApiResponse(200, result, 'Eligible disposal items retrieved successfully.'));
});

export const postDisposalRecord = asyncHandler(async (req, res) => {
  const result = await createDonorDisposalRecord({
    user: req.user,
    payload: req.body,
    req,
  });
  res
    .status(201)
    .json(new ApiResponse(201, result, 'Self-declared disposal record logged successfully.'));
});

export const getMyDisposalRecords = asyncHandler(async (req, res) => {
  const result = await listMyDisposalRecords({
    user: req.user,
    query: req.query,
  });
  res
    .status(200)
    .json(new ApiResponse(200, result, 'Disposal records retrieved successfully.'));
});

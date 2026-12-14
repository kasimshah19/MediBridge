import asyncHandler from '../middleware/asyncHandler.js';
import ApiResponse from '../utils/ApiResponse.js';
import {
  dispenseFromLot,
  generateInventoryReport,
  getAdminInventoryOverview,
  getInventoryLotDetail,
  getInventorySummary,
  listInventoryLots,
  resolveVerifiedOrgForUser,
  reverseInventoryMovement,
  writeOffLot,
} from '../services/inventory.service.js';

export const getSummary = asyncHandler(async (req, res) => {
  const org = await resolveVerifiedOrgForUser(req.user);
  const summary = await getInventorySummary({ organizationId: org._id });
  res.status(200).json(new ApiResponse(200, { summary }, 'Inventory summary retrieved.'));
});

export const getLots = asyncHandler(async (req, res) => {
  const org = await resolveVerifiedOrgForUser(req.user);
  const query = req.validatedQuery || req.query;
  const result = await listInventoryLots({ organizationId: org._id, query });
  res.status(200).json(new ApiResponse(200, result, 'Inventory lots retrieved.'));
});

export const getLotDetail = asyncHandler(async (req, res) => {
  const org = await resolveVerifiedOrgForUser(req.user);
  const result = await getInventoryLotDetail({
    organizationId: org._id,
    lotId: req.params.id,
  });
  res.status(200).json(new ApiResponse(200, result, 'Inventory lot detail retrieved.'));
});

export const dispenseLot = asyncHandler(async (req, res) => {
  const org = await resolveVerifiedOrgForUser(req.user);
  const result = await dispenseFromLot({
    lotId: req.params.id,
    organizationId: org._id,
    user: req.user,
    payload: req.body,
  });
  res.status(201).json(new ApiResponse(201, result, 'Medicine units dispensed from lot.'));
});

export const writeOffStock = asyncHandler(async (req, res) => {
  const org = await resolveVerifiedOrgForUser(req.user);
  const result = await writeOffLot({
    lotId: req.params.id,
    organizationId: org._id,
    user: req.user,
    payload: req.body,
  });
  res.status(201).json(new ApiResponse(201, result, 'Stock units written off from lot.'));
});

export const reverseMovement = asyncHandler(async (req, res) => {
  const org = await resolveVerifiedOrgForUser(req.user);
  const result = await reverseInventoryMovement({
    movementId: req.params.id,
    organizationId: org._id,
    user: req.user,
    payload: req.body,
  });
  res.status(201).json(new ApiResponse(201, result, 'Inventory movement reversed.'));
});

export const downloadReport = asyncHandler(async (req, res) => {
  const org = await resolveVerifiedOrgForUser(req.user);
  const query = req.validatedQuery || req.query;
  await generateInventoryReport({
    organization: org,
    user: req.user,
    from: query.from,
    to: query.to,
    format: query.format || 'csv',
    res,
  });
});

export const getAdminOverview = asyncHandler(async (req, res) => {
  const query = req.validatedQuery || req.query;
  const overview = await getAdminInventoryOverview({ query });
  res.status(200).json(new ApiResponse(200, overview, 'Platform inventory overview retrieved.'));
});

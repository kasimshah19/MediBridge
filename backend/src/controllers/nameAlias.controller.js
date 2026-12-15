import asyncHandler from '../middleware/asyncHandler.js';
import ApiResponse from '../utils/ApiResponse.js';
import {
  listNameAliases,
  createNameAlias,
  updateNameAlias,
  toggleNameAliasStatus,
  getUnmappedNamesWorklist,
  getNameAliasAuditLogs,
  buildNameAliasesCsv,
} from '../services/nameAlias.service.js';

export const getAdminNameAliases = asyncHandler(async (req, res) => {
  const query = req.validatedQuery || req.query;
  const result = await listNameAliases(query);
  res.status(200).json(new ApiResponse(200, result, 'Medicine name aliases retrieved.'));
});

export const postAdminNameAlias = asyncHandler(async (req, res) => {
  const created = await createNameAlias({
    ...req.body,
    userId: req.user._id,
    req,
  });
  res.status(201).json(new ApiResponse(201, { alias: created }, 'Medicine name alias created.'));
});

export const patchAdminNameAlias = asyncHandler(async (req, res) => {
  const updated = await updateNameAlias({
    id: req.params.id,
    ...req.body,
    userId: req.user._id,
    req,
  });
  res.status(200).json(new ApiResponse(200, { alias: updated }, 'Medicine name alias updated.'));
});

export const patchAdminNameAliasStatus = asyncHandler(async (req, res) => {
  const updated = await toggleNameAliasStatus({
    id: req.params.id,
    status: req.body.status,
    note: req.body.note,
    userId: req.user._id,
    req,
  });
  res.status(200).json(new ApiResponse(200, { alias: updated }, 'Medicine name alias status updated.'));
});

export const getAdminUnmappedNames = asyncHandler(async (req, res) => {
  const query = req.validatedQuery || req.query;
  const unmapped = await getUnmappedNamesWorklist({ limit: query.limit });
  res.status(200).json(new ApiResponse(200, { unmapped }, 'Unmapped medicine names retrieved.'));
});

export const getAdminNameAliasAudit = asyncHandler(async (_req, res) => {
  const logs = await getNameAliasAuditLogs({ limit: 30 });
  res.status(200).json(new ApiResponse(200, { logs }, 'Medicine name alias audit history retrieved.'));
});

export const exportAdminNameAliasesCsv = asyncHandler(async (req, res) => {
  const csv = await buildNameAliasesCsv({ userId: req.user._id, req });
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="medibridge-medicine-aliases.csv"');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.status(200).send(csv);
});

export default {
  getAdminNameAliases,
  postAdminNameAlias,
  patchAdminNameAlias,
  patchAdminNameAliasStatus,
  getAdminUnmappedNames,
  getAdminNameAliasAudit,
  exportAdminNameAliasesCsv,
};

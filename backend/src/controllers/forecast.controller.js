import asyncHandler from '../middleware/asyncHandler.js';
import ApiError from '../utils/ApiError.js';
import ApiResponse from '../utils/ApiResponse.js';
import env from '../config/env.js';
import forecastService from '../services/forecast.service.js';

const ensureForecastEnabled = () => {
  if (!env.FORECAST_ENABLED) {
    throw new ApiError(503, 'Demand forecast is temporarily disabled.');
  }
};

// ---------------------------------------------------------------------------
// NGO CONTROLLERS (verified NGO, own organization only)
// ---------------------------------------------------------------------------

export const getNgoSummary = asyncHandler(async (req, res) => {
  ensureForecastEnabled();
  const orgId = req.organization?._id || req.user?.organizationId;
  if (!orgId) {
    throw new ApiError(403, 'Verified organization required.');
  }

  const cacheKey = `ngo:${String(orgId)}:summary`;
  const data = await forecastService.getForecastCached(cacheKey, () =>
    forecastService.getNgoForecastSummary(orgId)
  );

  res.status(200).json(new ApiResponse(200, data, 'Organization demand summary retrieved.'));
});

export const getNgoMedicines = asyncHandler(async (req, res) => {
  ensureForecastEnabled();
  const orgId = req.organization?._id || req.user?.organizationId;
  if (!orgId) {
    throw new ApiError(403, 'Verified organization required.');
  }

  const querySource = req.validatedQuery || req.query;
  const { granularity = 'month', limit = 20 } = querySource;

  const cacheKey = `ngo:${String(orgId)}:medicines:${granularity}:${limit}`;
  const data = await forecastService.getForecastCached(cacheKey, () =>
    forecastService.getNgoForecastMedicines(orgId, { granularity, limit })
  );

  res.status(200).json(new ApiResponse(200, data, 'Organization demand forecast retrieved.'));
});

export const getNgoMedicineDetail = asyncHandler(async (req, res) => {
  ensureForecastEnabled();
  const orgId = req.organization?._id || req.user?.organizationId;
  if (!orgId) {
    throw new ApiError(403, 'Verified organization required.');
  }

  const { nameKey } = req.params;
  const querySource = req.validatedQuery || req.query;
  const { granularity = 'month' } = querySource;

  const cacheKey = `ngo:${String(orgId)}:detail:${nameKey}:${granularity}`;
  const detail = await forecastService.getForecastCached(cacheKey, () =>
    forecastService.getNgoForecastMedicineDetail(orgId, nameKey, { granularity })
  );

  if (!detail) {
    throw new ApiError(404, 'No requirement history found for this medicine.');
  }

  res.status(200).json(new ApiResponse(200, detail, 'Medicine demand detail retrieved.'));
});

// ---------------------------------------------------------------------------
// ADMIN CONTROLLERS (platform-wide demand, supply, gap, safe geo)
// ---------------------------------------------------------------------------

export const getAdminSummary = asyncHandler(async (_req, res) => {
  ensureForecastEnabled();
  const cacheKey = 'admin:forecast:summary';
  const data = await forecastService.getForecastCached(cacheKey, () =>
    forecastService.getAdminForecastSummary()
  );

  res.status(200).json(new ApiResponse(200, data, 'Platform demand summary retrieved.'));
});

export const getAdminMedicines = asyncHandler(async (req, res) => {
  ensureForecastEnabled();
  const querySource = req.validatedQuery || req.query;
  const { granularity = 'month', limit = 25, search = '' } = querySource;

  const cacheKey = `admin:forecast:medicines:${granularity}:${limit}:${search}`;
  const data = await forecastService.getForecastCached(cacheKey, () =>
    forecastService.getAdminForecastMedicines({ granularity, limit, search })
  );

  res.status(200).json(new ApiResponse(200, data, 'Platform medicine forecast retrieved.'));
});

export const getAdminMedicineDetail = asyncHandler(async (req, res) => {
  ensureForecastEnabled();
  const { nameKey } = req.params;
  const querySource = req.validatedQuery || req.query;
  const { granularity = 'month' } = querySource;

  const cacheKey = `admin:forecast:detail:${nameKey}:${granularity}`;
  const detail = await forecastService.getForecastCached(cacheKey, () =>
    forecastService.getAdminForecastMedicineDetail(nameKey, { granularity })
  );

  if (!detail) {
    throw new ApiError(404, 'No demand history found for this medicine.');
  }

  res.status(200).json(new ApiResponse(200, detail, 'Platform medicine forecast detail retrieved.'));
});

export const getAdminGeo = asyncHandler(async (_req, res) => {
  ensureForecastEnabled();
  const cacheKey = 'admin:forecast:geo';
  const data = await forecastService.getForecastCached(cacheKey, () =>
    forecastService.getAdminForecastGeo()
  );

  res.status(200).json(new ApiResponse(200, data, 'City-level demand overview retrieved.'));
});

export const exportAdminForecastCsv = asyncHandler(async (req, res) => {
  ensureForecastEnabled();
  const querySource = req.validatedQuery || req.query;
  const { granularity = 'month' } = querySource;

  const csvContent = await forecastService.buildAdminForecastCsv({
    granularity,
    adminId: req.user._id,
    req,
  });

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="medibridge-demand-forecast-${granularity}.csv"`
  );
  res.status(200).send(csvContent);
});

export default {
  getNgoSummary,
  getNgoMedicines,
  getNgoMedicineDetail,
  getAdminSummary,
  getAdminMedicines,
  getAdminMedicineDetail,
  getAdminGeo,
  exportAdminForecastCsv,
};

import { Router } from 'express';
import {
  getOrganizations,
  getOrganizationById,
  reviewOrganization,
  getUsers,
  getAllUsers,
  updateUserStatus,
  getAuditLogs,
  exportAuditLogsCsv,
  reviewUser,
  getOverview,
  forceReleaseDonation,
  getVerificationLog,
  getVerificationSummary,
  getVerificationAppeals,
  updateVerificationAppealEligibility,
  getMatchingSummary,
  getAdminClaims,
  cancelAdminClaim,
  getAdminRequirements,
  getOrganizationsMap,
  getAdminTransfers,
  getAdminTransfersSummary,
  getAdminCustodyTrace,
  verifyAllCustodyChains,
  getAdminDonations,
  getAdminDonationById,
  getSystemStorage,
  triggerSentryTestError,
} from '../controllers/admin.controller.js';
import { protect } from '../middleware/auth.middleware.js';
import { authorizeRoles } from '../middleware/role.middleware.js';
import { validate } from '../middleware/validate.middleware.js';
import {
  reviewOrgSchema,
  reviewUserSchema,
  updateUserStatusSchema,
  forceReleaseSchema,
} from '../validators/admin.validator.js';
import { runJobSchema } from '../validators/expiry.validator.js';
import { claimCancelSchema } from '../validators/matching.validator.js';
import { adminDonationsQuerySchema, adminListQuerySchema } from '../validators/listQuery.validator.js';
import {
  adminAppealsQuerySchema,
  updateAppealEligibilitySchema,
} from '../validators/appeal.validator.js';
import { adminRiskListQuerySchema, adminRiskReviewSchema } from '../validators/risk.validator.js';
import { getAdminJobRuns, runAdminExpiryCheck } from '../controllers/expiry.controller.js';
import { riskLimiter, riskActionLimiter, forecastLimiter, analyticsLimiter } from '../config/rateLimits.js';
import {
  adminForecastMedicinesQuerySchema,
  ngoForecastDetailQuerySchema,
  adminForecastExportQuerySchema,
} from '../validators/forecast.validator.js';
import {
  getAdminSummary as getAdminForecastSummary,
  getAdminMedicines as getAdminForecastMedicines,
  getAdminMedicineDetail as getAdminForecastMedicineDetail,
  getAdminGeo as getAdminForecastGeo,
  exportAdminForecastCsv,
} from '../controllers/forecast.controller.js';
import {
  getRiskSummary,
  getRiskDonations,
  getRiskDonationDetail,
  getRiskDonationSimilarPhotos,
  reviewRiskDonation,
  recomputeRiskDonation,
  getDonorRiskHistory,
} from '../controllers/adminRisk.controller.js';
import { streamItemPhoto } from '../controllers/donation.controller.js';
import { ROLES } from '../config/constants.js';
import { requireFeature } from '../middleware/featureFlag.middleware.js';
import { adminPickupsQuerySchema } from '../validators/pickup.validator.js';
import { getAdminPickups } from '../controllers/pickup.controller.js';
import { adminInventoryQuerySchema } from '../validators/inventory.validator.js';
import { getAdminOverview as getAdminInventoryOverview } from '../controllers/inventory.controller.js';
import { adminRatingsQuerySchema, hideRatingSchema } from '../validators/rating.validator.js';
import { getAdminRatings, hideAdminRating } from '../controllers/rating.controller.js';
import {
  adminAbuseReportsQuerySchema,
  adminUpdateAbuseReportSchema,
} from '../validators/abuseReport.validator.js';
import {
  getAdminSafetyReportDetail,
  getAdminSafetyReports,
  patchAdminSafetyReport,
} from '../controllers/abuseReport.controller.js';
import {
  adminCreateDisposalPointSchema,
  adminDisposalPointsQuerySchema,
  adminDisposalSummaryQuerySchema,
  adminUpdateDisposalPointSchema,
} from '../validators/disposal.validator.js';
import {
  adminNameAliasesQuerySchema,
  adminUnmappedNamesQuerySchema,
  createNameAliasSchema,
  updateNameAliasSchema,
  toggleNameAliasStatusSchema,
} from '../validators/nameAlias.validator.js';
import {
  getAdminNameAliases,
  postAdminNameAlias,
  patchAdminNameAlias,
  patchAdminNameAliasStatus,
  getAdminUnmappedNames,
  getAdminNameAliasAudit,
  exportAdminNameAliasesCsv,
} from '../controllers/nameAlias.controller.js';
import {
  getAdminDisposalPoints,
  getDisposalSummary,
  patchAdminDisposalPoint,
  postAdminDisposalPoint,
  removeAdminDisposalPoint,
} from '../controllers/disposal.controller.js';
import { adminRoutingWorklistQuerySchema } from '../validators/routing.validator.js';
import { getRoutingWorklist } from '../controllers/routing.controller.js';
import {
  adminAnomaliesQuerySchema,
  anomalyParamsSchema,
  anomalyUpdateSchema,
} from '../validators/anomaly.validator.js';
import { getAdminAnomalies, patchAdminAnomaly } from '../controllers/anomaly.controller.js';
import { adminHelpStatsQuerySchema } from '../validators/help.validator.js';
import { getHelpStats } from '../controllers/help.controller.js';

const router = Router();

// Strict RBAC: All admin routes require authentication and ADMIN role
router.use(protect, authorizeRoles(ROLES.ADMIN));

router.get('/overview', getOverview);

// Donations oversight (privacy-redacted, read-only)
router.get('/donations', validate(adminDonationsQuerySchema, 'query'), getAdminDonations);
router.get('/donations/:id', getAdminDonationById);

// Organization management
router.get('/organizations/map', getOrganizationsMap);
router.get('/organizations', validate(adminListQuerySchema, 'query'), getOrganizations);
router.get('/organizations/:id', getOrganizationById);
router.patch('/organizations/:id/review', validate(reviewOrgSchema), reviewOrganization);

// User / Pharmacist management
router.get('/users/all', validate(adminListQuerySchema, 'query'), getAllUsers);
router.patch('/users/:id/status', validate(updateUserStatusSchema), updateUserStatus);
router.get('/users', validate(adminListQuerySchema, 'query'), getUsers);
router.patch('/users/:id/review', validate(reviewUserSchema), reviewUser);

// Audit log viewer and export
router.get('/audit/export.csv', validate(adminListQuerySchema, 'query'), exportAuditLogsCsv);
router.get('/audit', validate(adminListQuerySchema, 'query'), getAuditLogs);

// Expiry scheduled job management
router.get('/jobs/expiry', validate(adminListQuerySchema, 'query'), getAdminJobRuns);
router.post('/jobs/expiry/run', validate(runJobSchema), runAdminExpiryCheck);

// Verification monitoring & claim force-release
router.get('/verification/summary', getVerificationSummary);
router.get('/verification/log', validate(adminListQuerySchema, 'query'), getVerificationLog);
router.post('/verification/donations/:id/force-release', validate(forceReleaseSchema), forceReleaseDonation);
router.get(
  '/verification/appeals',
  validate(adminAppealsQuerySchema, 'query'),
  getVerificationAppeals
);
router.patch(
  '/verification/appeals/:appealId/eligibility',
  validate(updateAppealEligibilitySchema),
  updateVerificationAppealEligibility
);

// Phase 6 Matching & Claims
router.get('/matching/summary', getMatchingSummary);
router.get('/claims', validate(adminListQuerySchema, 'query'), getAdminClaims);
router.post('/claims/:id/cancel', validate(claimCancelSchema), cancelAdminClaim);
router.get('/requirements', validate(adminListQuerySchema, 'query'), getAdminRequirements);

// Phase 7 Transfers & Custody Audit
router.get('/transfers/summary', getAdminTransfersSummary);
router.get('/transfers', validate(adminListQuerySchema, 'query'), getAdminTransfers);
router.get('/pickups', requireFeature('pickups'), validate(adminPickupsQuerySchema, 'query'), getAdminPickups);
router.get(
  '/inventory/overview',
  requireFeature('inventory'),
  validate(adminInventoryQuerySchema, 'query'),
  getAdminInventoryOverview
);

// Part 6: Ratings Moderation & Safety / Abuse Reports
router.get(
  '/ratings',
  requireFeature('ratings'),
  validate(adminRatingsQuerySchema, 'query'),
  getAdminRatings
);
router.patch(
  '/ratings/:id/hide',
  requireFeature('ratings'),
  validate(hideRatingSchema),
  hideAdminRating
);
router.get(
  '/abuse-reports',
  requireFeature('abuseReports'),
  validate(adminAbuseReportsQuerySchema, 'query'),
  getAdminSafetyReports
);
router.get(
  '/abuse-reports/:id',
  requireFeature('abuseReports'),
  getAdminSafetyReportDetail
);
router.patch(
  '/abuse-reports/:id',
  requireFeature('abuseReports'),
  validate(adminUpdateAbuseReportSchema),
  patchAdminSafetyReport
);
router.get(
  '/safety-reports',
  requireFeature('abuseReports'),
  validate(adminAbuseReportsQuerySchema, 'query'),
  getAdminSafetyReports
);
router.get(
  '/safety-reports/:id',
  requireFeature('abuseReports'),
  getAdminSafetyReportDetail
);
router.patch(
  '/safety-reports/:id',
  requireFeature('abuseReports'),
  validate(adminUpdateAbuseReportSchema),
  patchAdminSafetyReport
);

// Part 7: Safe Disposal / Take-Back Admin Points & Summary
router.get(
  '/disposal-points',
  requireFeature('disposal'),
  validate(adminDisposalPointsQuerySchema, 'query'),
  getAdminDisposalPoints
);
router.post(
  '/disposal-points',
  requireFeature('disposal'),
  validate(adminCreateDisposalPointSchema),
  postAdminDisposalPoint
);
router.patch(
  '/disposal-points/:id',
  requireFeature('disposal'),
  validate(adminUpdateDisposalPointSchema),
  patchAdminDisposalPoint
);
router.delete(
  '/disposal-points/:id',
  requireFeature('disposal'),
  removeAdminDisposalPoint
);
router.get(
  '/disposal/summary',
  requireFeature('disposal'),
  validate(adminDisposalSummaryQuerySchema, 'query'),
  getDisposalSummary
);
router.get('/custody/:medicineId', getAdminCustodyTrace);
router.post('/custody/verify', verifyAllCustodyChains);

// Smart Fraud Detection — Admin Risk Monitor
router.get('/risk/summary', riskLimiter, getRiskSummary);
router.get('/risk/donations', riskLimiter, validate(adminRiskListQuerySchema, 'query'), getRiskDonations);
router.get('/risk/donations/:id', riskLimiter, getRiskDonationDetail);
router.get(
  '/risk/donations/:id/similar-photos',
  requireFeature('photoCompare'),
  riskLimiter,
  getRiskDonationSimilarPhotos
);
router.get(
  '/risk/donations/:donationId/items/:itemId/photos/:photoId/file',
  requireFeature('photoCompare'),
  riskLimiter,
  streamItemPhoto
);
router.patch('/risk/donations/:id/review', riskActionLimiter, validate(adminRiskReviewSchema), reviewRiskDonation);
router.post('/risk/donations/:id/review', riskActionLimiter, validate(adminRiskReviewSchema), reviewRiskDonation);
router.post('/risk/donations/:id/recompute', riskActionLimiter, recomputeRiskDonation);
router.get('/risk/donors/:donorId', riskLimiter, getDonorRiskHistory);

// Statistical Demand Forecast (Admin Platform Outlook & Gap Analysis)
router.get('/forecast/summary', forecastLimiter, getAdminForecastSummary);
router.get(
  '/forecast/medicines',
  forecastLimiter,
  validate(adminForecastMedicinesQuerySchema, 'query'),
  getAdminForecastMedicines
);
router.get(
  '/forecast/medicines/:nameKey',
  forecastLimiter,
  validate(ngoForecastDetailQuerySchema, 'query'),
  getAdminForecastMedicineDetail
);
router.get('/forecast/geo', forecastLimiter, getAdminForecastGeo);
router.get(
  '/forecast/export.csv',
  forecastLimiter,
  validate(adminForecastExportQuerySchema, 'query'),
  exportAdminForecastCsv
);

// AI Assist Pack Part 1 — Medicine Name Normalization & Alias Dictionary (admin-curated only)
router.get(
  '/name-aliases',
  requireFeature('nameNormalization'),
  validate(adminNameAliasesQuerySchema, 'query'),
  getAdminNameAliases
);
router.get(
  '/name-aliases/unmapped',
  requireFeature('nameNormalization'),
  validate(adminUnmappedNamesQuerySchema, 'query'),
  getAdminUnmappedNames
);
router.get(
  '/name-aliases/audit',
  requireFeature('nameNormalization'),
  getAdminNameAliasAudit
);
router.get(
  '/name-aliases/export.csv',
  requireFeature('nameNormalization'),
  exportAdminNameAliasesCsv
);
router.post(
  '/name-aliases',
  requireFeature('nameNormalization'),
  validate(createNameAliasSchema),
  postAdminNameAlias
);
router.patch(
  '/name-aliases/:id',
  requireFeature('nameNormalization'),
  validate(updateNameAliasSchema),
  patchAdminNameAlias
);
router.patch(
  '/name-aliases/:id/status',
  requireFeature('nameNormalization'),
  validate(toggleNameAliasStatusSchema),
  patchAdminNameAliasStatus
);

// AI Assist Pack Part 6 — Expiry-Aware Routing Suggestions Worklist (read-only, codes/counts only)
router.get(
  '/routing/worklist',
  requireFeature('routingSuggestions'),
  analyticsLimiter,
  validate(adminRoutingWorklistQuerySchema, 'query'),
  getRoutingWorklist
);

// AI Assist Pack Part 7 — Admin Anomaly Alerts (flag-only, zero automatic enforcement)
router.get(
  '/anomalies',
  requireFeature('anomalyAlerts'),
  analyticsLimiter,
  validate(adminAnomaliesQuerySchema, 'query'),
  getAdminAnomalies
);
router.patch(
  '/anomalies/:id',
  requireFeature('anomalyAlerts'),
  riskActionLimiter,
  validate(anomalyParamsSchema, 'params'),
  validate(anomalyUpdateSchema),
  patchAdminAnomaly
);

// AI Assist Pack Part 10 — Rule-based Help Assistant counts-only stats (zero text, zero PII)
router.get(
  '/help/stats',
  requireFeature('helpAssistant'),
  analyticsLimiter,
  validate(adminHelpStatsQuerySchema, 'query'),
  getHelpStats
);

// Phase C — Atlas M0 (512 MB) storage & TTL index visibility
router.get('/system/storage', analyticsLimiter, getSystemStorage);

// Phase C Step 5 — Hidden Admin-only Sentry test trigger (non-production or SENTRY_TEST_ROUTE=true only)
router.post('/system/sentry-test', triggerSentryTestError);

export default router;

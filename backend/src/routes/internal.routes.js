import express from 'express';
import crypto from 'crypto';
import rateLimit from 'express-rate-limit';
import env from '../config/env.js';
import { AUDIT_ACTIONS } from '../config/constants.js';
import ApiError from '../utils/ApiError.js';
import ApiResponse from '../utils/ApiResponse.js';
import recordAuditLog from '../services/audit.service.js';
import { runExpiryCheck } from '../services/expiry.service.js';
import { runDailyDigestJob } from '../services/digest.service.js';
import { runHourlyMaintenanceJob } from '../services/hourly.service.js';
import { runVerificationSlaJob } from '../jobs/verificationSla.job.js';
import Request from '../models/Request.js';
import Donation from '../models/Donation.js';
import { initSlaForDonation } from '../services/verificationSla.service.js';
import { clearForecastCache } from '../services/forecast.service.js';

const router = express.Router();

// Strict rate limiter for internal job endpoints (10 requests per hour per IP)
const internalJobLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 10,
  message: {
    success: false,
    statusCode: 429,
    message: 'Too many internal job trigger requests. Maximum 10 per hour allowed.',
  },
  standardHeaders: true,
  legacyHeaders: false,
});

/**
 * Timing-safe secret verification middleware for external cron callers (GitHub Actions).
 */
const verifyCronSecret = async (req, res, next) => {
  try {
    const clientSecret = req.headers['x-cron-secret'];
    const expectedSecret = env.CRON_SECRET;

    if (!clientSecret || typeof clientSecret !== 'string' || !expectedSecret) {
      await recordAuditLog({
        action: AUDIT_ACTIONS.EXPIRY_JOB_RUN,
        actorType: 'system',
        req,
        meta: { status: 'rejected_missing_cron_secret' },
      });
      return next(new ApiError(401, 'Unauthorized: Missing or invalid x-cron-secret header'));
    }

    const clientBuffer = Buffer.from(clientSecret);
    const expectedBuffer = Buffer.from(expectedSecret);

    if (
      clientBuffer.length !== expectedBuffer.length ||
      !crypto.timingSafeEqual(clientBuffer, expectedBuffer)
    ) {
      await recordAuditLog({
        action: AUDIT_ACTIONS.EXPIRY_JOB_RUN,
        actorType: 'system',
        req,
        meta: { status: 'rejected_invalid_cron_secret' },
      });
      return next(new ApiError(401, 'Unauthorized: Invalid cron secret'));
    }

    next();
  } catch (err) {
    return next(new ApiError(401, 'Unauthorized: Secret verification error'));
  }
};

/**
 * POST /api/internal/jobs/expiry
 * Triggered by GitHub Actions or external monitoring services.
 */
router.post('/jobs/expiry', internalJobLimiter, verifyCronSecret, async (req, res, next) => {
  try {
    const { dryRun = false, asOf } = req.body || {};

    let executionAsOf = new Date();
    // Allow dev time travel only if explicitly enabled in non-production environments
    if (env.NODE_ENV !== 'production' && env.ALLOW_DEV_TIME_TRAVEL && asOf) {
      const parsedDate = new Date(asOf);
      if (!isNaN(parsedDate.getTime())) {
        executionAsOf = parsedDate;
      }
    }

    const result = await runExpiryCheck({
      now: executionAsOf,
      dryRun: Boolean(dryRun),
      trigger: 'github_actions',
    });

    if (result.skipped) {
      return next(new ApiError(409, 'An expiry check job is already running'));
    }

    return res.status(200).json(
      new ApiResponse(
        200,
        {
          jobRunId: result.jobRunId,
          dryRun: result.dryRun,
          stats: result.stats,
          durationMs: result.durationMs,
          sampleChanges: result.sampleChanges,
        },
        'Expiry check completed successfully'
      )
    );
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/internal/jobs/daily-digest
 * Sends actionable, idempotent daily summary emails at ~08:00 IST.
 */
router.post('/jobs/daily-digest', internalJobLimiter, verifyCronSecret, async (req, res, next) => {
  try {
    const { dryRun = false, asOf } = req.body || {};

    let executionAsOf = new Date();
    if (env.NODE_ENV !== 'production' && env.ALLOW_DEV_TIME_TRAVEL && asOf) {
      const parsedDate = new Date(asOf);
      if (!isNaN(parsedDate.getTime())) {
        executionAsOf = parsedDate;
      }
    }

    const result = await runDailyDigestJob({
      now: executionAsOf,
      dryRun: Boolean(dryRun),
      trigger: 'github_actions',
    });

    if (result.skipped) {
      return next(new ApiError(409, 'A daily digest job is already running'));
    }

    return res.status(200).json(
      new ApiResponse(
        200,
        {
          jobRunId: result.jobRunId || null,
          dryRun: result.dryRun,
          stats: result.stats,
          durationMs: result.durationMs || 0,
        },
        'Daily digest job completed successfully'
      )
    );
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/internal/jobs/hourly
 * Runs hourly push retries, quiet-hour flush, and scheduled reminders.
 */
router.post('/jobs/hourly', internalJobLimiter, verifyCronSecret, async (req, res, next) => {
  try {
    const { dryRun = false, asOf } = req.body || {};

    let executionAsOf = new Date();
    if (env.NODE_ENV !== 'production' && env.ALLOW_DEV_TIME_TRAVEL && asOf) {
      const parsedDate = new Date(asOf);
      if (!isNaN(parsedDate.getTime())) {
        executionAsOf = parsedDate;
      }
    }

    const result = await runHourlyMaintenanceJob({
      now: executionAsOf,
      dryRun: Boolean(dryRun),
      trigger: 'github_actions',
    });

    if (result.skipped) {
      return next(new ApiError(409, 'An hourly maintenance job is already running'));
    }

    return res.status(200).json(
      new ApiResponse(
        200,
        {
          jobRunId: result.jobRunId,
          dryRun: result.dryRun,
          stats: result.stats,
          durationMs: result.durationMs,
        },
        'Hourly maintenance job completed successfully'
      )
    );
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/internal/jobs/verification-sla
 * Runs verification SLA escalation sweep (visibility & notifications only; never changes status).
 */
router.post('/jobs/verification-sla', internalJobLimiter, verifyCronSecret, async (req, res, next) => {
  try {
    const { dryRun = false, asOf } = req.body || {};

    let executionAsOf = new Date();
    if (env.NODE_ENV !== 'production' && env.ALLOW_DEV_TIME_TRAVEL && asOf) {
      const parsedDate = new Date(asOf);
      if (!isNaN(parsedDate.getTime())) {
        executionAsOf = parsedDate;
      }
    }

    const result = await runVerificationSlaJob({
      now: executionAsOf,
      dryRun: Boolean(dryRun),
      trigger: 'github_actions',
    });

    if (result.skipped) {
      return next(new ApiError(409, 'A verification SLA escalation job is already running'));
    }

    return res.status(200).json(
      new ApiResponse(
        200,
        {
          jobRunId: result.jobRunId,
          dryRun: result.dryRun,
          stats: result.stats,
          durationMs: result.durationMs,
        },
        'Verification SLA job completed successfully'
      )
    );
  } catch (err) {
    next(err);
  }
});

// Test/dev-only requirement date override (NEVER active in production or without ALLOW_DEV_TIME_TRAVEL=true)
if (env.NODE_ENV !== 'production') {
  router.post('/test/backdate-requirement', verifyCronSecret, async (req, res, next) => {
    try {
      if (!env.ALLOW_DEV_TIME_TRAVEL) {
        return next(new ApiError(404, 'Not found'));
      }
      const { requirementId, createdAt } = req.body || {};
      const parsedDate = new Date(createdAt);
      if (!requirementId || Number.isNaN(parsedDate.getTime())) {
        return next(new ApiError(400, 'Valid requirementId and createdAt required'));
      }
      const existing = await Request.findById(requirementId);
      if (!existing) {
        return next(new ApiError(404, 'Requirement not found'));
      }
      await Request.collection.updateOne(
        { _id: existing._id },
        { $set: { createdAt: parsedDate } }
      );
      const updated = await Request.findById(requirementId);
      clearForecastCache();
      return res.status(200).json(new ApiResponse(200, updated, 'Requirement date updated for test.'));
    } catch (err) {
      next(err);
    }
  });

  router.post('/test/backdate-donation', verifyCronSecret, async (req, res, next) => {
    try {
      if (!env.ALLOW_DEV_TIME_TRAVEL) {
        return next(new ApiError(404, 'Not found'));
      }
      const { donationId, submittedAt } = req.body || {};
      const parsedDate = new Date(submittedAt);
      if (!donationId || Number.isNaN(parsedDate.getTime())) {
        return next(new ApiError(400, 'Valid donationId and submittedAt required'));
      }
      const existing = await Donation.findById(donationId);
      if (!existing) {
        return next(new ApiError(404, 'Donation not found'));
      }
      existing.submittedAt = parsedDate;
      initSlaForDonation(existing, parsedDate);
      await Donation.collection.updateOne(
        { _id: existing._id },
        {
          $set: {
            submittedAt: parsedDate,
            slaDeadline: existing.slaDeadline,
            slaState: existing.slaState,
          },
        }
      );
      const updated = await Donation.findById(donationId);
      return res.status(200).json(new ApiResponse(200, updated, 'Donation SLA timestamps updated for test.'));
    } catch (err) {
      next(err);
    }
  });
}

export default router;


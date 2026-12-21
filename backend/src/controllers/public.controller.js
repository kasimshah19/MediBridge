import fs from 'node:fs';
import asyncHandler from '../middleware/asyncHandler.js';
import Organization from '../models/Organization.js';
import User from '../models/User.js';
import Medicine from '../models/Medicine.js';
import Transfer from '../models/Transfer.js';
import ApiResponse from '../utils/ApiResponse.js';
import ApiError from '../utils/ApiError.js';
import {
  ORG_STATUS,
  ROLES,
  APPROVAL_STATUS,
  EXPIRY_THRESHOLDS,
  ALERT_DAYS,
  TRANSFER_STATUS,
  MEDICINE_STATUS,
  MAX_RADIUS_KM,
} from '../config/constants.js';
import env from '../config/env.js';
import { verifyMedicineToken } from '../services/qr.service.js';
import { buildTrace } from '../services/custody.service.js';
import {
  getVapidConfig,
  isPushConfigured,
  isPushEffectivelyEnabled,
} from '../services/push.service.js';
import { verifyDigestUnsubscribeToken } from '../services/digest.service.js';
import { getDigestDictionary } from '../i18n/digestDictionaries.js';
import { getPublicImpactMetrics, formatImpactCsv } from '../services/impact.service.js';

const BASE_PACKAGE_VERSION = (() => {
  try {
    const pkg = JSON.parse(fs.readFileSync(new URL('../../package.json', import.meta.url), 'utf8'));
    return pkg.version || '1.0.0';
  } catch {
    return '1.0.0';
  }
})();

export const getCurrentAppVersion = () => {
  if (process.env.APP_VERSION) {
    return process.env.APP_VERSION;
  }
  const sha = process.env.RENDER_GIT_COMMIT || process.env.GITHUB_SHA || '';
  return sha ? `${BASE_PACKAGE_VERSION}+${String(sha).slice(0, 7)}` : BASE_PACKAGE_VERSION;
};

/**
 * Get real, verified public impact statistics.
 * No fake data or hardcoded numbers.
 * @route GET /api/public/stats
 */
export const getPublicStats = asyncHandler(async (_req, res) => {
  const [
    verifiedOrganizations,
    registeredDonors,
    verifiedPharmacists,
    distinctCities,
    completedHandovers,
    transferredMedsCount,
  ] = await Promise.all([
    Organization.countDocuments({ verificationStatus: ORG_STATUS.VERIFIED }),
    User.countDocuments({ role: ROLES.DONOR }),
    User.countDocuments({
      role: ROLES.PHARMACIST,
      approvalStatus: APPROVAL_STATUS.APPROVED,
    }),
    Organization.distinct('city', { verificationStatus: ORG_STATUS.VERIFIED }),
    Transfer.countDocuments({ status: TRANSFER_STATUS.COMPLETED }),
    Medicine.countDocuments({ status: MEDICINE_STATUS.TRANSFERRED }),
  ]);

  res.status(200).json(
    new ApiResponse(
      200,
      {
        verifiedOrganizations,
        registeredDonors,
        verifiedPharmacists,
        citiesCovered: distinctCities.length,
        completedHandovers,
        medicinesTransferred: transferredMedsCount,
      },
      'Public statistics retrieved successfully.'
    )
  );
});

/**
 * Get privacy-safe real public impact aggregates and IST monthly series.
 * Cached for 10 minutes, zero fake numbers, zero small-cell (<3) breakdowns.
 * @route GET /api/public/impact
 */
export const getPublicImpact = asyncHandler(async (req, res) => {
  const months = req.validated?.months ?? Number(req.query.months || 12);
  const impact = await getPublicImpactMetrics({ months });

  res.setHeader('Cache-Control', 'public, max-age=600');
  res.status(200).json(
    new ApiResponse(200, impact, 'Public impact aggregates retrieved successfully.')
  );
});

/**
 * Download injection-safe CSV of public impact aggregates and monthly IST series.
 * @route GET /api/public/impact.csv
 */
export const downloadPublicImpactCsv = asyncHandler(async (req, res) => {
  const months = req.validated?.months ?? Number(req.query.months || 12);
  const impact = await getPublicImpactMetrics({ months });
  const csv = formatImpactCsv(impact);

  res.setHeader('Cache-Control', 'public, max-age=600');
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="medibridge-public-impact.csv"');
  res.status(200).send(csv);
});

/**
 * Get verified partner organizations list for the public showcase.
 * Only returns verified organizations with sanitized, public fields.
 * @route GET /api/public/organizations
 */
export const getPublicOrganizations = asyncHandler(async (req, res) => {
  const limit = Math.min(parseInt(req.query.limit, 10) || 6, 20);

  const organizations = await Organization.find({
    verificationStatus: ORG_STATUS.VERIFIED,
  })
    .select('name type city state servicesOffered createdAt')
    .sort({ verifiedAt: -1, createdAt: -1 })
    .limit(limit);

  res.status(200).json(
    new ApiResponse(
      200,
      { organizations },
      'Verified partner organizations retrieved successfully.'
    )
  );
});

/**
 * Get public platform policies and donation configuration limits.
 * @route GET /api/public/config
 */
export const getPublicConfig = asyncHandler(async (_req, res) => {
  res.status(200).json(
    new ApiResponse(
      200,
      {
        appVersion: getCurrentAppVersion(),
        minShelfLifeDays: env.MIN_REMAINING_SHELF_LIFE_DAYS,
        maxItems: env.MAX_ITEMS_PER_DONATION,
        maxPhotos: env.MAX_PHOTOS_PER_MEDICINE,
        priorityThresholds: EXPIRY_THRESHOLDS,
        alertDays: ALERT_DAYS,
        geoRadiiKm: env.GEO_RADII_KM,
        defaultRadiusKm: env.DEFAULT_RADIUS_KM,
        maxRadiusKm: env.MAX_RADIUS_KM || MAX_RADIUS_KM,
        claimResponseTtlHours: env.CLAIM_RESPONSE_TTL_HOURS,
        maxPendingClaimsPerOrg: env.MAX_PENDING_CLAIMS_PER_ORG,
        maxOpenRequirementsPerOrg: env.MAX_OPEN_REQUIREMENTS_PER_ORG,
        handoverTokenTtlMinutes: env.HANDOVER_TOKEN_TTL_MINUTES || 15,
        handoverScanHoldMinutes: env.HANDOVER_SCAN_HOLD_MINUTES || 10,
        handoverReminderDays: env.HANDOVER_REMINDER_DAYS || 3,
        handoverAutoCancelDays: env.HANDOVER_AUTO_CANCEL_DAYS || 14,
        rememberMeDays: env.REMEMBER_ME_DAYS || 30,
        ratingMinPublic: env.RATING_MIN_PUBLIC ?? 3,
        ratingWindowDays: env.RATING_WINDOW_DAYS ?? 14,
        ratingEditHours: env.RATING_EDIT_WINDOW_HOURS ?? 24,
        abuseReportDailyLimit: env.ABUSE_REPORT_DAILY_LIMIT ?? 5,
        disposalStaleDays: env.DISPOSAL_POINT_STALE_DAYS ?? 180,
        disposalReminderDays: env.DISPOSAL_REMINDER_AFTER_DAYS ?? 14,
        forecast: {
          minMonths: env.FORECAST_MIN_MONTHS,
          minWeeks: env.FORECAST_MIN_WEEKS,
        },
        verificationSla: {
          targetHours: env.VERIFICATION_SLA_HOURS,
          dueSoonHours: env.VERIFICATION_DUE_SOON_HOURS,
        },
        ocr: {
          engines: ['device'],
          // Flip only when the Gemini engine is implemented
          geminiAvailable: false,
        },
        features: {
          push: isPushEffectivelyEnabled(),
          emailDigest: env.FEATURE_EMAIL_DIGEST,
          pickups: env.FEATURE_PICKUPS,
          inventory: env.FEATURE_INVENTORY,
          ratings: env.FEATURE_RATINGS,
          abuseReports: env.FEATURE_ABUSE_REPORTS,
          disposal: env.FEATURE_DISPOSAL,
          impactPublic: env.FEATURE_IMPACT_PUBLIC,
          nameNormalization: env.FEATURE_NAME_NORMALIZATION,
          dupWarning: env.FEATURE_DUP_WARNING,
          pharmacistAssist: env.FEATURE_PHARMACIST_ASSIST,
          imageQuality: env.FEATURE_IMAGE_QUALITY,
          matchRanking: env.FEATURE_MATCH_RANKING,
          routingSuggestions: env.FEATURE_ROUTING_SUGGESTIONS,
          anomalyAlerts: env.FEATURE_ANOMALY_ALERTS,
          labelLang: env.FEATURE_LABEL_LANG,
          categories: env.FEATURE_CATEGORIES,
          helpAssistant: env.FEATURE_HELP_ASSISTANT,
          photoCompare: env.FEATURE_PHOTO_COMPARE,
        },
        vapidPublicKey: isPushConfigured() ? getVapidConfig().publicKey : null,
      },
      'Public platform configuration retrieved successfully.'
    )
  );
});

/**
 * Public verification endpoint for medicine QR codes.
 * Returns public-safe medicine profile and immutable hash-chained custody trail.
 * Strictly no donor or pharmacist PII (email, phone, home address).
 * @route GET /api/public/verify/:medicineId
 */
export const verifyMedicinePublic = asyncHandler(async (req, res) => {
  const { medicineId } = req.params;
  const token = req.query.t || req.query.token;

  const medicine = await Medicine.findOne({
    $or: [
      { medicineId },
      { _id: medicineId.match(/^[0-9a-fA-F]{24}$/) ? medicineId : null },
    ],
  });

  if (!medicine) {
    throw new ApiError(404, 'Medicine code not recognized in the MediBridge registry.');
  }

  // Token authenticity verification
  let tokenValid = false;
  if (token && typeof token === 'string') {
    tokenValid = verifyMedicineToken(
      token,
      medicine.medicineId,
      medicine.qr?.issuedAt || null
    );
  }

  // Fetch verified custody trail (role = 'public' sanitizes PII)
  const custodyTrace = await buildTrace(medicine._id, 'public');

  const sanitizedMedicine = {
    medicineId: medicine.medicineId,
    name: medicine.name,
    genericName: medicine.genericName,
    manufacturer: medicine.manufacturer,
    batchNumber: medicine.batchNumber,
    expiryDate: medicine.expiryDate,
    quantity: medicine.quantity,
    unit: medicine.unit,
    status: medicine.status,
    currentHolder: medicine.currentHolder || null,
    qrIssuedAt: medicine.qr?.issuedAt || null,
  };

  res.status(200).json(
    new ApiResponse(
      200,
      {
        medicine: sanitizedMedicine,
        custody: custodyTrace,
        tokenValid,
      },
      tokenValid
        ? 'Medicine verified successfully with genuine QR security token.'
        : 'Medicine registry record retrieved (no valid security token provided).'
    )
  );
});

/**
 * One-click HMAC-signed unsubscribe from daily email digests (no login required).
 * @route GET /api/public/digest/unsubscribe
 */
export const unsubscribeDailyDigest = asyncHandler(async (req, res, next) => {
  const token = String(req.query?.token || req.body?.token || '').trim();
  const verified = verifyDigestUnsubscribeToken(token);
  const acceptsJson = req.headers.accept && req.headers.accept.includes('application/json');
  const prefsUrl = `${(env.CLIENT_URL || 'https://medi-bridge-taupe.vercel.app').replace(/\/+$/, '')}/profile?tab=notifications`;

  if (!verified.valid) {
    if (acceptsJson) {
      return next(
        new ApiError(
          400,
          'Invalid or expired unsubscribe link.',
          'AUTH_RESET_INVALID'
        )
      );
    }
    const d = getDigestDictionary('en');
    return res
      .status(400)
      .set('Content-Type', 'text/html; charset=utf-8')
      .send(
        `<!DOCTYPE html><html lang="en"><body style="font-family:sans-serif;background:#F0FDFA;padding:32px;"><div style="max-width:520px;margin:0 auto;background:#fff;padding:28px;border-radius:12px;border:1px solid #CCFBF1;"><h2>${d.unsubErrorTitle}</h2><p>${d.unsubErrorBody}</p><a href="${prefsUrl}">${d.managePrefsLink}</a></div></body></html>`
      );
  }

  const user = await User.findById(verified.userId).select('preferredLanguage notificationPrefs');
  if (!user) {
    return next(new ApiError(404, 'User account not found', 'NOT_FOUND'));
  }

  if (!user.notificationPrefs) user.notificationPrefs = {};
  if (!user.notificationPrefs.emailDigest) user.notificationPrefs.emailDigest = { frequency: 'daily' };
  user.notificationPrefs.emailDigest.enabled = false;
  await user.save();

  const lang = user.preferredLanguage || 'en';
  const d = getDigestDictionary(lang);

  if (acceptsJson) {
    return res.status(200).json(
      new ApiResponse(200, { emailDigestEnabled: false }, d.unsubSuccessTitle)
    );
  }

  return res
    .status(200)
    .set('Content-Type', 'text/html; charset=utf-8')
    .send(
      `<!DOCTYPE html><html lang="${lang}"><body style="font-family:sans-serif;background:#F0FDFA;padding:32px;"><div style="max-width:520px;margin:0 auto;background:#fff;padding:28px;border-radius:12px;border:1px solid #CCFBF1;"><h2 style="color:#0F766E;">${d.unsubSuccessTitle}</h2><p style="color:#334155;">${d.unsubSuccessBody}</p><p><a href="${prefsUrl}" style="color:#0D9488;font-weight:600;">${d.managePrefsLink}</a></p></div></body></html>`
    );
});

export default {
  getPublicStats,
  getPublicOrganizations,
  getPublicConfig,
  verifyMedicinePublic,
  unsubscribeDailyDigest,
};

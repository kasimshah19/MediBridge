import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import { z } from 'zod';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Load .env from backend directory reliably regardless of execution working directory
dotenv.config({ path: path.resolve(__dirname, '../../.env') });
dotenv.config(); // fallback to current working directory

/**
 * Environment variables schema validation using Zod.
 * Exits the process with a clear error message if required variables are missing.
 */
const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.string().default('5000').transform(Number),
  MONGODB_URI: z.string().min(1, 'MONGODB_URI is required'),
  JWT_SECRET: z.string().min(1, 'JWT_SECRET is required'),
  JWT_EXPIRES_IN: z.string().default('7d'),
  REMEMBER_ME_DAYS: z.string().default('30').transform(Number),
  SESSION_TOKEN_HOURS: z.string().default('24').transform(Number),
  REMEMBER_RENEW_THRESHOLD_DAYS: z.string().default('15').transform(Number),
  CLIENT_URL: z.string().default('http://localhost:5173'),
  CRON_SECRET: z.string().optional(),
  ENABLE_INTERNAL_CRON: z
    .string()
    .default('true')
    .transform((val) => val === 'true'),
  EXPIRY_CRON_SCHEDULE: z.string().default('10 0 * * *'),
  ALLOW_DEV_TIME_TRAVEL: z
    .string()
    .default('false')
    .transform((val) => val === 'true'),
  VERIFICATION_CLAIM_TTL_MINUTES: z.string().default('60').transform(Number),
  // Demo SLA thresholds (NOT clinically validated; visibility/escalation only)
  VERIFICATION_SLA_HOURS: z
    .string()
    .default('24')
    .transform(Number)
    .refine((n) => Number.isFinite(n) && n > 0, {
      message: 'VERIFICATION_SLA_HOURS must be a positive number',
    }),
  VERIFICATION_DUE_SOON_HOURS: z
    .string()
    .default('4')
    .transform(Number)
    .refine((n) => Number.isFinite(n) && n >= 0, {
      message: 'VERIFICATION_DUE_SOON_HOURS must be >= 0',
    }),
  APPEAL_WINDOW_DAYS: z
    .string()
    .default('14')
    .transform(Number)
    .refine((n) => Number.isFinite(n) && n >= 1, {
      message: 'APPEAL_WINDOW_DAYS must be >= 1',
    }),

  // Geo Matching & Claims (Phase 6)
  CLAIM_RESPONSE_TTL_HOURS: z.string().default('72').transform(Number),
  MAX_OPEN_REQUIREMENTS_PER_ORG: z.string().default('10').transform(Number),
  MAX_PENDING_CLAIMS_PER_ORG: z.string().default('5').transform(Number),
  GEO_RADII_KM: z
    .string()
    .default('5,10,20,50,100,150,200,300,400,500')
    .transform((val) =>
      Array.from(
        new Set(
          val
            .split(',')
            .map((s) => Number(s.trim()))
            .filter((n) => !isNaN(n) && n > 0 && n <= 1000)
        )
      ).sort((a, b) => a - b)
    )
    .refine((arr) => arr.length > 0, {
      message: 'GEO_RADII_KM must contain at least one positive radius in km',
    }),
  DEFAULT_RADIUS_KM: z.string().default('10').transform(Number),

  // QR & Chain of Custody (Phase 7)
  QR_SIGNING_SECRET: z
    .string()
    .default('medibridge_qr_signing_secret_dev_key_32bytes_long!!'),
  HANDOVER_TOKEN_TTL_MINUTES: z.string().default('15').transform(Number),
  HANDOVER_SCAN_HOLD_MINUTES: z.string().default('10').transform(Number),
  HANDOVER_REMINDER_DAYS: z.string().default('3').transform(Number),
  HANDOVER_AUTO_CANCEL_DAYS: z.string().default('14').transform(Number),
  HANDOVER_TOKEN_MAX_ATTEMPTS: z.string().default('5').transform(Number),

  // Admin Seeding credentials
  ADMIN_NAME: z.string().default('System Administrator'),
  ADMIN_EMAIL: z.string().email().default('admin@medibridge.local'),
  ADMIN_PASSWORD: z.string().min(8).default('Admin@12345'),

  // Cookies & Security
  COOKIE_SECURE: z
    .string()
    .optional()
    .transform((val) => val === 'true'),

  // Donation & Medicine Screening Limits
  MIN_REMAINING_SHELF_LIFE_DAYS: z.string().default('90').transform(Number),
  MAX_ITEMS_PER_DONATION: z.string().default('10').transform(Number),
  MAX_PHOTOS_PER_MEDICINE: z.string().default('4').transform(Number),

  // Email notifications
  EMAIL_FROM: z.string().default('MediBridge <no-reply@medibridge.local>'),
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.string().optional().transform((val) => (val ? Number(val) : undefined)),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),

  // Storage Driver & Optimization (Phase 8)
  STORAGE_DRIVER: z
    .enum(['local', 'gridfs'])
    .default(process.env.NODE_ENV === 'production' ? 'gridfs' : 'local'),

  // Networking & Reverse Proxy
  TRUST_PROXY_HOPS: z.string().default('2').transform(Number),

  // Analytics & Reports
  ANALYTICS_CACHE_SECONDS: z.string().default('60').transform(Number),
  REPORT_MAX_ROWS_CSV: z.string().default('5000').transform(Number),
  REPORT_MAX_ROWS_PDF: z.string().default('500').transform(Number),

  // Data Retention, Atlas M0 Storage Awareness & Logging
  NOTIFICATION_RETENTION_DAYS: z.string().default('90').transform(Number),
  AUDIT_LOG_RETENTION_DAYS: z
    .string()
    .default('365')
    .transform(Number)
    .refine((n) => Number.isFinite(n) && n >= 30, {
      message: 'AUDIT_LOG_RETENTION_DAYS must be >= 30',
    }),
  JOBRUN_RETENTION_DAYS: z
    .string()
    .default('90')
    .transform(Number)
    .refine((n) => Number.isFinite(n) && n >= 7, {
      message: 'JOBRUN_RETENTION_DAYS must be >= 7',
    }),
  HELPSTAT_RETENTION_DAYS: z
    .string()
    .default('400')
    .transform(Number)
    .refine((n) => Number.isFinite(n) && n >= 30, {
      message: 'HELPSTAT_RETENTION_DAYS must be >= 30',
    }),
  STORAGE_PLAN_LIMIT_MB: z
    .string()
    .default('512')
    .transform(Number)
    .refine((n) => Number.isFinite(n) && n > 0, {
      message: 'STORAGE_PLAN_LIMIT_MB must be positive',
    }),
  STORAGE_WARN_PERCENT: z
    .string()
    .default('70')
    .transform(Number)
    .refine((n) => Number.isFinite(n) && n > 0 && n < 100, {
      message: 'STORAGE_WARN_PERCENT must be between 1 and 99',
    }),
  STORAGE_CRITICAL_PERCENT: z
    .string()
    .default('85')
    .transform(Number)
    .refine((n) => Number.isFinite(n) && n > 0 && n <= 100, {
      message: 'STORAGE_CRITICAL_PERCENT must be between 1 and 100',
    }),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),

  // Optional free error monitoring (strictly disabled unless SENTRY_DSN is set)
  SENTRY_DSN: z.string().trim().optional().default(''),
  SENTRY_ENVIRONMENT: z.string().trim().optional().default(''),
  SENTRY_TRACES_SAMPLE_RATE: z
    .string()
    .optional()
    .default('0')
    .transform((val) => {
      const n = Number(val);
      return Number.isFinite(n) && n >= 0 && n <= 1 ? n : 0;
    }),
  SENTRY_RELEASE: z.string().trim().optional().default(''),
  SENTRY_TEST_ROUTE: z
    .string()
    .optional()
    .default('false')
    .transform((val) => val === 'true'),

  // Future optional Gemini OCR (NOT USED YET, reserved for a future optional feature)
  OCR_GEMINI_ENABLED: z
    .string()
    .optional()
    .default('false')
    .transform((val) => val === 'true'),
  GEMINI_API_KEY: z.string().trim().optional().default(''),
  GEMINI_MODEL: z.string().trim().optional().default(''),
  OCR_GEMINI_DAILY_LIMIT_PER_USER: z
    .string()
    .optional()
    .default('10')
    .transform((val) => (val ? Number(val) : 10)),
  OCR_GEMINI_DAILY_LIMIT_GLOBAL: z
    .string()
    .optional()
    .default('200')
    .transform((val) => (val ? Number(val) : 200)),
  OCR_GEMINI_TIMEOUT_MS: z
    .string()
    .optional()
    .default('20000')
    .transform((val) => (val ? Number(val) : 20000)),

  // Smart Fraud Detection (Rule-based Risk Scoring, fail-safe heuristic flags only)
  RISK_ENABLED: z
    .string()
    .optional()
    .default('true')
    .transform((val) => val !== 'false'),
  RISK_LEVEL_MEDIUM: z.string().optional().default('30').transform(Number),
  RISK_LEVEL_HIGH: z.string().optional().default('60').transform(Number),
  RISK_MODEL_VERSION: z.string().optional().default('1').transform(Number),
  RISK_LOOKBACK_DAYS: z.string().optional().default('30').transform(Number),
  RISK_PHOTO_LOOKBACK_DAYS: z.string().optional().default('180').transform(Number),
  RISK_PHASH_MAX_DISTANCE: z.string().optional().default('5').transform(Number),
  RISK_VELOCITY_24H_MED: z.string().optional().default('3').transform(Number),
  RISK_VELOCITY_24H_HIGH: z.string().optional().default('5').transform(Number),
  RISK_VELOCITY_7D_MED: z.string().optional().default('8').transform(Number),
  RISK_REJECTION_MIN_ITEMS: z.string().optional().default('5').transform(Number),
  RISK_REJECTION_RATIO_MED: z.string().optional().default('0.5').transform(Number),
  RISK_REJECTION_RATIO_HIGH: z.string().optional().default('0.75').transform(Number),
  RISK_RESTRICTED_MED: z.string().optional().default('2').transform(Number),
  RISK_RESTRICTED_HIGH: z.string().optional().default('4').transform(Number),
  RISK_CONTROLLED_WEIGHT: z.string().optional().default('1.5').transform(Number),
  RISK_NEW_ACCT_24H_ITEMS: z.string().optional().default('5').transform(Number),
  RISK_NEW_ACCT_24H_QTY: z.string().optional().default('100').transform(Number),
  RISK_NEW_ACCT_7D_ITEMS: z.string().optional().default('8').transform(Number),
  RISK_SHARED_BATCH_DONORS_MED: z.string().optional().default('3').transform(Number),
  RISK_SHARED_BATCH_DONORS_HIGH: z.string().optional().default('5').transform(Number),
  RISK_SHARED_BATCH_DAYS: z.string().optional().default('14').transform(Number),
  RISK_PHARM_REJECTIONS_MED: z.string().optional().default('3').transform(Number),
  RISK_MAX_NORMAL_QUANTITY: z.string().optional().default('60').transform(Number),

  // Statistical Demand Forecast (MediBridge internal activity only, no external data/ML)
  FORECAST_ENABLED: z
    .string()
    .optional()
    .default('true')
    .transform((val) => val !== 'false'),
  FORECAST_MIN_MONTHS: z.string().optional().default('6').transform(Number),
  FORECAST_MIN_NONZERO_MONTHS: z.string().optional().default('4').transform(Number),
  FORECAST_MIN_WEEKS: z.string().optional().default('8').transform(Number),
  FORECAST_MIN_NONZERO_WEEKS: z.string().optional().default('5').transform(Number),
  FORECAST_SEASONAL_MIN_MONTHS: z.string().optional().default('24').transform(Number),
  FORECAST_MAX_MEDICINES: z.string().optional().default('50').transform(Number),
  FORECAST_CACHE_SECONDS: z.string().optional().default('300').transform(Number),
  FORECAST_MIN_CITY_CONTRIBUTORS: z.string().optional().default('3').transform(Number),

  // Platform Feature Flags (Part 0 baseline; toggle per deployment)
  FEATURE_PUSH: z
    .string()
    .optional()
    .default('true')
    .transform((val) => val !== 'false'),
  FEATURE_EMAIL_DIGEST: z
    .string()
    .optional()
    .default('true')
    .transform((val) => val !== 'false'),
  FEATURE_PICKUPS: z
    .string()
    .optional()
    .default('true')
    .transform((val) => val !== 'false'),
  FEATURE_INVENTORY: z
    .string()
    .optional()
    .default('true')
    .transform((val) => val !== 'false'),
  FEATURE_RATINGS: z
    .string()
    .optional()
    .default('true')
    .transform((val) => val !== 'false'),
  FEATURE_ABUSE_REPORTS: z
    .string()
    .optional()
    .default('true')
    .transform((val) => val !== 'false'),
  FEATURE_DISPOSAL: z
    .string()
    .optional()
    .default('true')
    .transform((val) => val !== 'false'),
  FEATURE_IMPACT_PUBLIC: z
    .string()
    .optional()
    .default('true')
    .transform((val) => val !== 'false'),

  // Part 3: Web Push (VAPID, free, optional) & Email Digest Limits
  VAPID_PUBLIC_KEY: z.string().optional().default(''),
  VAPID_PRIVATE_KEY: z.string().optional().default(''),
  VAPID_SUBJECT: z.string().optional().default('mailto:support@medibridge.org'),
  PUSH_MAX_DEVICES_PER_USER: z.string().optional().default('5').transform(Number),
  EMAIL_DAILY_LIMIT: z.string().optional().default('250').transform(Number),
  DIGEST_SEND_HOUR_IST: z.string().optional().default('8').transform(Number),

  // Part 6: Ratings & Abuse/Safety Reports
  RATING_MIN_PUBLIC: z.string().optional().default('3').transform(Number),
  RATING_WINDOW_DAYS: z.string().optional().default('14').transform(Number),
  RATING_EDIT_WINDOW_HOURS: z.string().optional().default('24').transform(Number),
  ABUSE_REPORT_DAILY_LIMIT: z.string().optional().default('5').transform(Number),

  // Part 7: Disposal / Take-Back Flow
  DISPOSAL_POINT_STALE_DAYS: z.string().optional().default('180').transform(Number),
  DISPOSAL_REMINDER_AFTER_DAYS: z.string().optional().default('14').transform(Number),

  // AI Assist Pack Feature Flags (Part 0 foundation; all default true, disabled => 404 & UI hidden)
  ASSIST_TIMEOUT_MS: z.string().optional().default('300').transform(Number),
  // Part 5: Behaviour-aware match ranking weights & OrgStats cache controls
  MATCH_WEIGHT_NAME: z.string().optional().default('45').transform(Number),
  MATCH_WEIGHT_URGENCY: z.string().optional().default('15').transform(Number),
  MATCH_WEIGHT_DISTANCE: z.string().optional().default('15').transform(Number),
  MATCH_WEIGHT_SHELF_LIFE: z.string().optional().default('15').transform(Number),
  MATCH_WEIGHT_RESPONSIVENESS: z.string().optional().default('10').transform(Number),
  MATCH_RESPONSIVENESS_MIN_SAMPLE: z.string().optional().default('5').transform(Number),
  MATCH_STATS_WINDOW_DAYS: z.string().optional().default('180').transform(Number),
  MATCH_STATS_STALE_HOURS: z.string().optional().default('6').transform(Number),
  // Part 6: Expiry-aware routing suggestions
  ROUTING_URGENT_DAYS: z.string().optional().default('45').transform(Number),
  ROUTING_PICKUP_MARGIN_HOURS: z.string().optional().default('24').transform(Number),
  // Part 7: Admin anomaly alert thresholds & baseline windows
  ANOMALY_BASELINE_DAYS: z.string().optional().default('28').transform(Number),
  ANOMALY_MIN_BASELINE_DAYS: z.string().optional().default('14').transform(Number),
  ANOMALY_Z_THRESHOLD: z.string().optional().default('3').transform(Number),
  ANOMALY_QUEUE_BACKLOG_HOURS: z.string().optional().default('48').transform(Number),
  ANOMALY_RESOLVED_TTL_DAYS: z.string().optional().default('180').transform(Number),
  FEATURE_NAME_NORMALIZATION: z
    .string()
    .optional()
    .default('true')
    .transform((val) => val !== 'false'),
  FEATURE_DUP_WARNING: z
    .string()
    .optional()
    .default('true')
    .transform((val) => val !== 'false'),
  FEATURE_PHARMACIST_ASSIST: z
    .string()
    .optional()
    .default('true')
    .transform((val) => val !== 'false'),
  FEATURE_IMAGE_QUALITY: z
    .string()
    .optional()
    .default('true')
    .transform((val) => val !== 'false'),
  FEATURE_MATCH_RANKING: z
    .string()
    .optional()
    .default('true')
    .transform((val) => val !== 'false'),
  FEATURE_ROUTING_SUGGESTIONS: z
    .string()
    .optional()
    .default('true')
    .transform((val) => val !== 'false'),
  FEATURE_ANOMALY_ALERTS: z
    .string()
    .optional()
    .default('true')
    .transform((val) => val !== 'false'),
  FEATURE_LABEL_LANG: z
    .string()
    .optional()
    .default('true')
    .transform((val) => val !== 'false'),
  FEATURE_CATEGORIES: z
    .string()
    .optional()
    .default('true')
    .transform((val) => val !== 'false'),
  FEATURE_HELP_ASSISTANT: z
    .string()
    .optional()
    .default('true')
    .transform((val) => val !== 'false'),
  FEATURE_PHOTO_COMPARE: z
    .string()
    .optional()
    .default('true')
    .transform((val) => val !== 'false'),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('❌ Environment variable validation failed:');
  console.error(parsed.error.issues || parsed.error.message);
  process.exit(1);
}

const env = {
  ...parsed.data,
  MAX_RADIUS_KM:
    parsed.data.GEO_RADII_KM.length > 0
      ? Math.max(...parsed.data.GEO_RADII_KM)
      : 500,
};

// In production, ensure secrets are not placeholders and meet length requirements
if (env.NODE_ENV === 'production') {
  if (
    !env.JWT_SECRET ||
    env.JWT_SECRET.toLowerCase().includes('change_this') ||
    env.JWT_SECRET.toLowerCase().includes('placeholder') ||
    env.JWT_SECRET.toLowerCase().includes('replace_with') ||
    env.JWT_SECRET.length < 32
  ) {
    console.error(
      '❌ Fatal: JWT_SECRET must be configured with a secure random string of at least 32 characters in production.'
    );
    process.exit(1);
  }

  if (
    !env.CRON_SECRET ||
    env.CRON_SECRET.toLowerCase().includes('change_this') ||
    env.CRON_SECRET.toLowerCase().includes('placeholder') ||
    env.CRON_SECRET.length < 24
  ) {
    console.error(
      '❌ Fatal: CRON_SECRET must be configured with a secure random string of at least 24 characters in production.'
    );
    process.exit(1);
  }

  if (
    !env.QR_SIGNING_SECRET ||
    env.QR_SIGNING_SECRET.toLowerCase().includes('change_this') ||
    env.QR_SIGNING_SECRET.toLowerCase().includes('placeholder') ||
    env.QR_SIGNING_SECRET.toLowerCase().includes('replace_with') ||
    env.QR_SIGNING_SECRET.length < 32
  ) {
    console.error(
      '❌ Fatal: QR_SIGNING_SECRET must be configured with a secure random string of at least 32 characters in production.'
    );
    process.exit(1);
  }
}

export default env;

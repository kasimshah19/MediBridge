/**
 * Application-wide enumerations and constants.
 * These values are shared across models, controllers, and validators.
 */

// User roles
export const ROLES = {
  DONOR: 'donor',
  PHARMACIST: 'pharmacist',
  NGO: 'ngo',
  ADMIN: 'admin',
};

export const ROLES_ARRAY = Object.values(ROLES);

// Supported interface / notification languages (Part 1 i18n)
export const SUPPORTED_LANGUAGES = ['en', 'hi', 'mr'];
export const DEFAULT_LANGUAGE = 'en';

// Account status
export const ACCOUNT_STATUS = {
  ACTIVE: 'active',
  SUSPENDED: 'suspended',
  BLOCKED: 'blocked',
};

export const ACCOUNT_STATUS_ARRAY = Object.values(ACCOUNT_STATUS);

// Role approval status (pharmacist/ngo)
export const APPROVAL_STATUS = {
  NOT_REQUIRED: 'not_required',
  PENDING: 'pending',
  APPROVED: 'approved',
  REJECTED: 'rejected',
};

export const APPROVAL_STATUS_ARRAY = Object.values(APPROVAL_STATUS);

// Organization types & verification status
export const ORG_TYPE = {
  NGO: 'ngo',
  CHARITABLE_CLINIC: 'charitable_clinic',
};

export const ORG_TYPE_ARRAY = Object.values(ORG_TYPE);

export const ORG_STATUS = {
  DRAFT: 'draft',
  PENDING: 'pending',
  VERIFIED: 'verified',
  REJECTED: 'rejected',
};

export const ORG_STATUS_ARRAY = Object.values(ORG_STATUS);

// Organization document types
export const ORG_DOC_TYPES = {
  REGISTRATION_CERTIFICATE: 'registration_certificate',
  ID_PROOF: 'id_proof',
  TAX_EXEMPTION_12A_80G: 'tax_exemption_12a_80g',
  CLINIC_LICENSE: 'clinic_license',
  OTHER: 'other',
};

export const ORG_DOC_TYPES_ARRAY = Object.values(ORG_DOC_TYPES);

// Organization services offered
export const ORG_SERVICES = {
  GENERAL_MEDICINE: 'general_medicine',
  PEDIATRICS: 'pediatrics',
  CHRONIC_CARE: 'chronic_care',
  ELDERLY_CARE: 'elderly_care',
  MATERNAL_HEALTH: 'maternal_health',
  OTHER: 'other',
};

export const ORG_SERVICES_ARRAY = Object.values(ORG_SERVICES);

// Donation statuses
export const DONATION_STATUS = {
  DRAFT: 'draft',
  SUBMITTED: 'submitted',
  SCREENING_REJECTED: 'screening_rejected',
  UNDER_VERIFICATION: 'under_verification',
  MORE_INFO_REQUIRED: 'more_info_required',
  APPROVED: 'approved',
  REJECTED: 'rejected',
  MATCHED: 'matched',
  HANDED_OVER: 'handed_over',
  COMPLETED: 'completed',
  CANCELLED: 'cancelled',
};

export const DONATION_STATUS_ARRAY = Object.values(DONATION_STATUS);

// Medicine statuses (inventory)
export const MEDICINE_STATUS = {
  PENDING: 'pending',
  MORE_INFO_REQUIRED: 'more_info_required',
  APPROVED: 'approved',
  REJECTED: 'rejected',
  EXPIRED: 'expired',
  RESERVED: 'reserved',
  TRANSFERRED: 'transferred',
  DISPOSED: 'disposed',
};

export const MEDICINE_STATUS_ARRAY = Object.values(MEDICINE_STATUS);

// Medicine types
export const MEDICINE_TYPE = {
  TABLET: 'tablet',
  CAPSULE: 'capsule',
  SYRUP: 'syrup',
  OINTMENT: 'ointment',
  DROPS: 'drops',
  INHALER: 'inhaler',
  POWDER: 'powder',
  INJECTION: 'injection',
  OTHER: 'other',
};

export const MEDICINE_TYPE_ARRAY = Object.values(MEDICINE_TYPE);

// Packaging conditions (compliance check)
export const PACKAGING_CONDITION = {
  SEALED: 'sealed',
  OPENED: 'opened',
  DAMAGED: 'damaged',
  LOOSE_TABLETS: 'loose_tablets',
};

export const PACKAGING_CONDITION_ARRAY = Object.values(PACKAGING_CONDITION);

// Storage conditions
export const STORAGE_CONDITION = {
  ROOM_TEMPERATURE: 'room_temperature',
  REFRIGERATED: 'refrigerated',
  UNKNOWN: 'unknown',
  EXPOSED_HEAT_OR_MOISTURE: 'exposed_heat_or_moisture',
};

export const STORAGE_CONDITION_ARRAY = Object.values(STORAGE_CONDITION);

// Medicine units
export const MEDICINE_UNIT = {
  STRIP: 'strip',
  BOTTLE: 'bottle',
  TUBE: 'tube',
  VIAL: 'vial',
  BOX: 'box',
  PACK: 'pack',
};

export const MEDICINE_UNIT_ARRAY = Object.values(MEDICINE_UNIT);

// Screening rule codes
export const SCREENING_CODES = {
  EXPIRED: 'EXPIRED',
  SHELF_LIFE_TOO_SHORT: 'SHELF_LIFE_TOO_SHORT',
  PACKAGING_NOT_SEALED: 'PACKAGING_NOT_SEALED',
  LOOSE_TABLETS: 'LOOSE_TABLETS',
  INJECTION_NOT_ACCEPTED: 'INJECTION_NOT_ACCEPTED',
  COLD_CHAIN_NOT_ACCEPTED: 'COLD_CHAIN_NOT_ACCEPTED',
  CONTROLLED_SUBSTANCE: 'CONTROLLED_SUBSTANCE',
  BAD_STORAGE: 'BAD_STORAGE',
  UNREADABLE_BATCH: 'UNREADABLE_BATCH',
  DUPLICATE_ITEM: 'DUPLICATE_ITEM',
  MISSING_PHOTO: 'MISSING_PHOTO',
};

export const SCREENING_CODES_ARRAY = Object.values(SCREENING_CODES);

export const AUTO_SCREENING_REJECTION_REASONS = {
  [SCREENING_CODES.EXPIRED]: 'Expired medicine',
  [SCREENING_CODES.SHELF_LIFE_TOO_SHORT]: 'Remaining shelf life too short',
  [SCREENING_CODES.PACKAGING_NOT_SEALED]: 'Packaging is opened or unsealed',
  [SCREENING_CODES.LOOSE_TABLETS]: 'Loose strips or unpacked tablets',
  [SCREENING_CODES.INJECTION_NOT_ACCEPTED]: 'Injections or vials not accepted for safety',
  [SCREENING_CODES.COLD_CHAIN_NOT_ACCEPTED]: 'Cold-chain medicines not accepted',
  [SCREENING_CODES.CONTROLLED_SUBSTANCE]: 'Controlled narcotic or psychotropic substance',
  [SCREENING_CODES.BAD_STORAGE]: 'Improper or hazardous storage condition reported',
  [SCREENING_CODES.UNREADABLE_BATCH]: 'Batch number or expiry unreadable from photos',
  [SCREENING_CODES.DUPLICATE_ITEM]: 'Duplicate donation listing detected',
  [SCREENING_CODES.MISSING_PHOTO]: 'Missing packaging verification photos',
};

// Controlled substances keywords (Schedule X / Narcotic / Psychotropic items)
export const CONTROLLED_SUBSTANCE_KEYWORDS = [
  'morphine',
  'codeine',
  'fentanyl',
  'tramadol',
  'alprazolam',
  'diazepam',
  'clonazepam',
  'zolpidem',
  'methadone',
  'buprenorphine',
  'phenobarbital',
  'lorazepam',
  'nitrazepam',
  'oxycodone',
  'tapentadol',
  'ketamine',
  'midazolam',
  'chlordiazepoxide',
  'clobazam',
  'pentazocine',
];

// Cold-chain keywords (Vaccines, insulins, biologics requiring 2-8°C)
export const COLD_CHAIN_KEYWORDS = [
  'insulin',
  'vaccine',
  'vaccin',
  'interferon',
  'heparin',
  'erythropoietin',
  'filgrastim',
  'botox',
  'somatropin',
  'adalimumab',
  'etanercept',
  'infliximab',
  'rituximab',
  'trastuzumab',
];

// Rejection sources
export const REJECTION_SOURCES = {
  AUTO_SCREENING: 'auto_screening',
  PHARMACIST: 'pharmacist',
  DONOR_CANCELLED: 'donor_cancelled',
  RECEIVING_ORG: 'receiving_org',
};

export const REJECTION_SOURCES_ARRAY = Object.values(REJECTION_SOURCES);

// Priority levels
export const PRIORITY_LEVELS = {
  NORMAL: 'normal',
  MEDIUM: 'medium',
  HIGH: 'high',
  CRITICAL: 'critical',
};

export const PRIORITY_LEVELS_ARRAY = Object.values(PRIORITY_LEVELS);

// Phase 4: Expiry thresholds in days (Asia/Kolkata calendar days)
export const EXPIRY_THRESHOLDS = {
  medium: 180,
  high: 90,
  critical: 30,
};

// Days before expiry to trigger alert notifications
export const ALERT_DAYS = [90, 30, 7];

// Statuses of medicines that are actively tracked for expiry
export const TRACKED_STATUSES = [
  MEDICINE_STATUS.PENDING,
  MEDICINE_STATUS.APPROVED,
  MEDICINE_STATUS.RESERVED,
  MEDICINE_STATUS.MORE_INFO_REQUIRED,
];

// Notification types
export const NOTIFICATION_TYPES = {
  SYSTEM: 'system',
  VERIFICATION: 'verification',
  DONATION: 'donation',
  TRANSFER: 'transfer',
  ALERT: 'alert',
  EXPIRY_WARNING: 'expiry_warning',
  EXPIRY_CRITICAL: 'expiry_critical',
  EXPIRY_EXPIRED: 'expiry_expired',
  VERIFICATION_APPROVED: 'verification_approved',
  VERIFICATION_REJECTED: 'verification_rejected',
  VERIFICATION_MORE_INFO: 'verification_more_info',
  VERIFICATION_NEW_REQUEST: 'verification_new_request',
  MATCH_REQUEST_RECEIVED: 'match_request_received',
  MATCH_OFFER_RECEIVED: 'match_offer_received',
  MATCH_ACCEPTED: 'match_accepted',
  MATCH_DECLINED: 'match_declined',
  MATCH_CANCELLED: 'match_cancelled',
  MATCH_EXPIRED: 'match_expired',
  REQUIREMENT_FULFILLED: 'requirement_fulfilled',
  HANDOVER_SCHEDULED: 'handover_scheduled',
  HANDOVER_QR_SCANNED: 'handover_qr_scanned',
  HANDOVER_QR_CANCELLED: 'handover_qr_cancelled',
  HANDOVER_RECEIVED: 'handover_received',
  HANDOVER_COMPLETED: 'handover_completed',
  HANDOVER_ITEM_REJECTED: 'handover_item_rejected',
  HANDOVER_REMINDER: 'handover_reminder',
  HANDOVER_CANCELLED: 'handover_cancelled',
  PICKUP_PROPOSED: 'pickup_proposed',
  PICKUP_CONFIRMED: 'pickup_confirmed',
  PICKUP_DECLINED: 'pickup_declined',
  PICKUP_RESCHEDULED: 'pickup_rescheduled',
  PICKUP_REMINDER: 'pickup_reminder',
  PICKUP_PROMPT: 'pickup_prompt',
  PICKUP_NO_SHOW: 'pickup_no_show',
  INVENTORY_EXPIRING: 'inventory_expiring',
  INVENTORY_EXPIRED: 'inventory_expired',
  RATING_REQUESTED: 'rating_requested',
  RATING_RECEIVED: 'rating_received',
  SAFETY_REPORT_NEW: 'safety_report_new',
  SAFETY_REPORT_UPDATE: 'safety_report_update',
  DISPOSAL_RECORDED: 'disposal_recorded',
  DISPOSAL_REMINDER: 'disposal_reminder',
  RISK_HIGH: 'risk_high',
  ANOMALY_ALERT: 'anomaly_alert',
  VERIFICATION_SLA_ESCALATION: 'verification_sla_escalation',
  VERIFICATION_APPEAL: 'verification_appeal',
};

export const NOTIFICATION_TYPES_ARRAY = Object.values(NOTIFICATION_TYPES);

// Part 3: Web Push & Email Digest Notification Categories
export const NOTIFICATION_CATEGORIES = {
  MATCH: 'match',
  HANDOVER: 'handover',
  VERIFICATION: 'verification',
  EXPIRY: 'expiry',
  SAFETY: 'safety',
  SYSTEM: 'system',
};

export const NOTIFICATION_CATEGORIES_ARRAY = Object.values(NOTIFICATION_CATEGORIES);

export const NOTIFICATION_TYPE_TO_CATEGORY = {
  [NOTIFICATION_TYPES.SYSTEM]: NOTIFICATION_CATEGORIES.SYSTEM,
  [NOTIFICATION_TYPES.VERIFICATION]: NOTIFICATION_CATEGORIES.VERIFICATION,
  [NOTIFICATION_TYPES.VERIFICATION_APPROVED]: NOTIFICATION_CATEGORIES.VERIFICATION,
  [NOTIFICATION_TYPES.VERIFICATION_REJECTED]: NOTIFICATION_CATEGORIES.VERIFICATION,
  [NOTIFICATION_TYPES.VERIFICATION_MORE_INFO]: NOTIFICATION_CATEGORIES.VERIFICATION,
  [NOTIFICATION_TYPES.VERIFICATION_NEW_REQUEST]: NOTIFICATION_CATEGORIES.VERIFICATION,
  [NOTIFICATION_TYPES.VERIFICATION_SLA_ESCALATION]: NOTIFICATION_CATEGORIES.VERIFICATION,
  [NOTIFICATION_TYPES.VERIFICATION_APPEAL]: NOTIFICATION_CATEGORIES.VERIFICATION,
  [NOTIFICATION_TYPES.DONATION]: NOTIFICATION_CATEGORIES.VERIFICATION,
  [NOTIFICATION_TYPES.MATCH_REQUEST_RECEIVED]: NOTIFICATION_CATEGORIES.MATCH,
  [NOTIFICATION_TYPES.MATCH_OFFER_RECEIVED]: NOTIFICATION_CATEGORIES.MATCH,
  [NOTIFICATION_TYPES.MATCH_ACCEPTED]: NOTIFICATION_CATEGORIES.MATCH,
  [NOTIFICATION_TYPES.MATCH_DECLINED]: NOTIFICATION_CATEGORIES.MATCH,
  [NOTIFICATION_TYPES.MATCH_CANCELLED]: NOTIFICATION_CATEGORIES.MATCH,
  [NOTIFICATION_TYPES.MATCH_EXPIRED]: NOTIFICATION_CATEGORIES.MATCH,
  [NOTIFICATION_TYPES.REQUIREMENT_FULFILLED]: NOTIFICATION_CATEGORIES.MATCH,
  [NOTIFICATION_TYPES.TRANSFER]: NOTIFICATION_CATEGORIES.HANDOVER,
  [NOTIFICATION_TYPES.HANDOVER_SCHEDULED]: NOTIFICATION_CATEGORIES.HANDOVER,
  [NOTIFICATION_TYPES.HANDOVER_QR_SCANNED]: NOTIFICATION_CATEGORIES.HANDOVER,
  [NOTIFICATION_TYPES.HANDOVER_QR_CANCELLED]: NOTIFICATION_CATEGORIES.HANDOVER,
  [NOTIFICATION_TYPES.HANDOVER_RECEIVED]: NOTIFICATION_CATEGORIES.HANDOVER,
  [NOTIFICATION_TYPES.HANDOVER_COMPLETED]: NOTIFICATION_CATEGORIES.HANDOVER,
  [NOTIFICATION_TYPES.HANDOVER_ITEM_REJECTED]: NOTIFICATION_CATEGORIES.HANDOVER,
  [NOTIFICATION_TYPES.HANDOVER_REMINDER]: NOTIFICATION_CATEGORIES.HANDOVER,
  [NOTIFICATION_TYPES.HANDOVER_CANCELLED]: NOTIFICATION_CATEGORIES.HANDOVER,
  [NOTIFICATION_TYPES.PICKUP_PROPOSED]: NOTIFICATION_CATEGORIES.HANDOVER,
  [NOTIFICATION_TYPES.PICKUP_CONFIRMED]: NOTIFICATION_CATEGORIES.HANDOVER,
  [NOTIFICATION_TYPES.PICKUP_DECLINED]: NOTIFICATION_CATEGORIES.HANDOVER,
  [NOTIFICATION_TYPES.PICKUP_RESCHEDULED]: NOTIFICATION_CATEGORIES.HANDOVER,
  [NOTIFICATION_TYPES.PICKUP_REMINDER]: NOTIFICATION_CATEGORIES.HANDOVER,
  [NOTIFICATION_TYPES.PICKUP_PROMPT]: NOTIFICATION_CATEGORIES.HANDOVER,
  [NOTIFICATION_TYPES.PICKUP_NO_SHOW]: NOTIFICATION_CATEGORIES.SAFETY,
  [NOTIFICATION_TYPES.EXPIRY_WARNING]: NOTIFICATION_CATEGORIES.EXPIRY,
  [NOTIFICATION_TYPES.EXPIRY_CRITICAL]: NOTIFICATION_CATEGORIES.EXPIRY,
  [NOTIFICATION_TYPES.EXPIRY_EXPIRED]: NOTIFICATION_CATEGORIES.EXPIRY,
  [NOTIFICATION_TYPES.INVENTORY_EXPIRING]: NOTIFICATION_CATEGORIES.EXPIRY,
  [NOTIFICATION_TYPES.INVENTORY_EXPIRED]: NOTIFICATION_CATEGORIES.EXPIRY,
  [NOTIFICATION_TYPES.RATING_REQUESTED]: NOTIFICATION_CATEGORIES.MATCH,
  [NOTIFICATION_TYPES.RATING_RECEIVED]: NOTIFICATION_CATEGORIES.MATCH,
  [NOTIFICATION_TYPES.SAFETY_REPORT_NEW]: NOTIFICATION_CATEGORIES.SAFETY,
  [NOTIFICATION_TYPES.SAFETY_REPORT_UPDATE]: NOTIFICATION_CATEGORIES.SAFETY,
  [NOTIFICATION_TYPES.DISPOSAL_RECORDED]: NOTIFICATION_CATEGORIES.SYSTEM,
  [NOTIFICATION_TYPES.DISPOSAL_REMINDER]: NOTIFICATION_CATEGORIES.EXPIRY,
  [NOTIFICATION_TYPES.ALERT]: NOTIFICATION_CATEGORIES.SAFETY,
  [NOTIFICATION_TYPES.RISK_HIGH]: NOTIFICATION_CATEGORIES.SAFETY,
  [NOTIFICATION_TYPES.ANOMALY_ALERT]: NOTIFICATION_CATEGORIES.SAFETY,
};

// Verification decision
export const VERIFICATION_DECISION = {
  APPROVED: 'approved',
  REJECTED: 'rejected',
  MORE_INFO_REQUESTED: 'more_info_requested',
};

export const VERIFICATION_DECISION_ARRAY = Object.values(VERIFICATION_DECISION);

// Pharmacist Rejection Reason Codes
export const REJECTION_REASON_CODES = {
  PACKAGING_COMPROMISED: 'PACKAGING_COMPROMISED',
  BATCH_UNVERIFIABLE: 'BATCH_UNVERIFIABLE',
  EXPIRY_INVALID_OR_UNREADABLE: 'EXPIRY_INVALID_OR_UNREADABLE',
  STORAGE_UNRELIABLE: 'STORAGE_UNRELIABLE',
  SUSPECTED_COUNTERFEIT_OR_TAMPERED: 'SUSPECTED_COUNTERFEIT_OR_TAMPERED',
  POLICY_INELIGIBLE: 'POLICY_INELIGIBLE',
  OTHER: 'OTHER',
};

export const REJECTION_REASON_CODES_ARRAY = Object.values(REJECTION_REASON_CODES);

export const REJECTION_REASON_LABELS = {
  [REJECTION_REASON_CODES.PACKAGING_COMPROMISED]: 'Packaging compromised or opened',
  [REJECTION_REASON_CODES.BATCH_UNVERIFIABLE]: 'Batch number unverifiable or missing',
  [REJECTION_REASON_CODES.EXPIRY_INVALID_OR_UNREADABLE]: 'Expiry date invalid or unreadable',
  [REJECTION_REASON_CODES.STORAGE_UNRELIABLE]: 'Storage history unreliable or exposed to adverse conditions',
  [REJECTION_REASON_CODES.SUSPECTED_COUNTERFEIT_OR_TAMPERED]: 'Suspected counterfeit or tampered',
  [REJECTION_REASON_CODES.POLICY_INELIGIBLE]: 'Ineligible under medicine donation policy',
  [REJECTION_REASON_CODES.OTHER]: 'Other quality or safety concern',
};

// More info request types
export const MORE_INFO_REQUEST_TYPES = {
  CLEARER_BATCH_PHOTO: 'clearer_batch_photo',
  CLEARER_EXPIRY_PHOTO: 'clearer_expiry_photo',
  PACKAGING_PHOTOS: 'packaging_photos',
  STORAGE_DETAILS: 'storage_details',
  SOURCE_DETAILS: 'source_details',
  OTHER: 'other',
};

export const MORE_INFO_REQUEST_TYPES_ARRAY = Object.values(MORE_INFO_REQUEST_TYPES);

export const MORE_INFO_REQUEST_LABELS = {
  [MORE_INFO_REQUEST_TYPES.CLEARER_BATCH_PHOTO]: 'Clearer batch number photo',
  [MORE_INFO_REQUEST_TYPES.CLEARER_EXPIRY_PHOTO]: 'Clearer expiry date photo',
  [MORE_INFO_REQUEST_TYPES.PACKAGING_PHOTOS]: 'Full packaging photos (all sides)',
  [MORE_INFO_REQUEST_TYPES.STORAGE_DETAILS]: 'Storage history / storage details',
  [MORE_INFO_REQUEST_TYPES.SOURCE_DETAILS]: 'Source / purchase details',
  [MORE_INFO_REQUEST_TYPES.OTHER]: 'Other information',
};

// 6-Point verification checklist keys
export const CHECKLIST_KEYS = [
  'packagingIntact',
  'batchReadable',
  'expiryValid',
  'storageReliable',
  'authenticityEstablished',
  'policyEligible',
];

export const CHECKLIST_DESCRIPTIONS = {
  packagingIntact: 'Packaging intact and unopened',
  batchReadable: 'Batch number readable and matches photo',
  expiryValid: 'Expiry valid and readable',
  storageReliable: 'Storage history reliable',
  authenticityEstablished: 'Source and authenticity established',
  policyEligible: 'Eligible under donation policy',
};

// Verification SLA states (Visibility & escalation only; NEVER auto-approves/rejects)
export const VERIFICATION_SLA_STATES = {
  ON_TRACK: 'on_track',
  DUE_SOON: 'due_soon',
  OVERDUE: 'overdue',
  PAUSED: 'paused',
  RESOLVED: 'resolved',
};

export const VERIFICATION_SLA_STATES_ARRAY = Object.values(VERIFICATION_SLA_STATES);

export const APPEAL_STATUSES = {
  REQUESTED: 'requested',
  CLOSED_INELIGIBLE: 'closed_ineligible',
  UNDER_REVIEW: 'under_review',
  UPHELD: 'upheld',
  REAPPROVAL_ELIGIBLE: 'reapproval_eligible',
};

export const APPEAL_STATUSES_ARRAY = Object.values(APPEAL_STATUSES);

// Requirement urgency levels
export const REQUIREMENT_URGENCY = {
  ROUTINE: 'routine',
  SOON: 'soon',
  URGENT: 'urgent',
};

export const REQUIREMENT_URGENCY_ARRAY = Object.values(REQUIREMENT_URGENCY);

// Request status
export const REQUEST_STATUS = {
  OPEN: 'open',
  FULFILLED: 'fulfilled',
  CLOSED: 'closed',
  EXPIRED: 'expired',
};

export const REQUEST_STATUS_ARRAY = Object.values(REQUEST_STATUS);

// Claim status
export const CLAIM_STATUS = {
  PENDING: 'pending',
  ACCEPTED: 'accepted',
  DECLINED: 'declined',
  WITHDRAWN: 'withdrawn',
  CANCELLED: 'cancelled',
  EXPIRED: 'expired',
  SUPERSEDED: 'superseded',
  COMPLETED: 'completed',
};

export const CLAIM_STATUS_ARRAY = Object.values(CLAIM_STATUS);

// Claim initiator
export const CLAIM_INITIATOR = {
  NGO: 'ngo',
  DONOR: 'donor',
};

export const CLAIM_INITIATOR_ARRAY = Object.values(CLAIM_INITIATOR);

// Geospatial search radii (km)
export const GEO_RADII_KM = [5, 10, 20, 50, 100, 150, 200, 300, 400, 500];
export const DEFAULT_RADIUS_KM = 10;
export const MAX_RADIUS_KM = 500;

// Phase 6 Matching policy limits
export const MAX_OPEN_REQUIREMENTS_PER_ORG = 10;
export const MAX_PENDING_CLAIMS_PER_ORG = 5;
export const CLAIM_RESPONSE_TTL_HOURS = 72;

// Part 5 Behaviour-Aware Match Ranking weights (both sets sum strictly to 100)
export const MATCH_WEIGHTS_LEGACY = Object.freeze({
  name: 50,
  urgency: 20,
  distance: 15,
  shelfLife: 15,
  responsiveness: 0,
});

export const MATCH_WEIGHTS_BEHAVIOURAL_DEFAULT = Object.freeze({
  name: 45,
  urgency: 15,
  distance: 15,
  shelfLife: 15,
  responsiveness: 10,
});

// Transfer / chain of custody status (Phase 7)
export const TRANSFER_STATUS = {
  SCHEDULED: 'scheduled',
  PARTIALLY_COMPLETED: 'partially_completed',
  COMPLETED: 'completed',
  CANCELLED: 'cancelled',
};

export const TRANSFER_STATUS_ARRAY = Object.values(TRANSFER_STATUS);

// Transfer item statuses
export const TRANSFER_ITEM_STATUS = {
  PENDING: 'pending',
  RECEIVED: 'received',
  REJECTED: 'rejected',
  EXPIRED: 'expired',
  CANCELLED: 'cancelled',
};

export const TRANSFER_ITEM_STATUS_ARRAY = Object.values(TRANSFER_ITEM_STATUS);

// Handover receipt decisions
export const RECEIPT_DECISION = {
  RECEIVED: 'received',
  REJECTED: 'rejected',
  NOT_PRESENTED: 'not_presented',
};

export const RECEIPT_DECISION_ARRAY = Object.values(RECEIPT_DECISION);

// Handover rejection codes & labels
export const RECEIPT_REJECTION_CODES = {
  PACKAGING_DAMAGED: 'PACKAGING_DAMAGED',
  BATCH_MISMATCH: 'BATCH_MISMATCH',
  EXPIRED_AT_RECEIPT: 'EXPIRED_AT_RECEIPT',
  DETAILS_MISMATCH: 'DETAILS_MISMATCH',
  QUANTITY_MISMATCH: 'QUANTITY_MISMATCH',
  OTHER: 'OTHER',
};

export const RECEIPT_REJECTION_CODES_ARRAY = Object.values(RECEIPT_REJECTION_CODES);

export const RECEIPT_REJECTION_LABELS = {
  [RECEIPT_REJECTION_CODES.PACKAGING_DAMAGED]: 'Packaging damaged or unsealed',
  [RECEIPT_REJECTION_CODES.BATCH_MISMATCH]: 'Batch number does not match label',
  [RECEIPT_REJECTION_CODES.EXPIRED_AT_RECEIPT]: 'Medicine expired before or at handover',
  [RECEIPT_REJECTION_CODES.DETAILS_MISMATCH]: 'Physical details mismatch declared listing',
  [RECEIPT_REJECTION_CODES.QUANTITY_MISMATCH]: 'Quantity significantly different than expected',
  [RECEIPT_REJECTION_CODES.OTHER]: 'Other safety or verification concern',
};

// 4-Point handover receipt checklist keys & descriptions
export const RECEIPT_CHECKLIST_KEYS = [
  'packagingIntact',
  'batchMatches',
  'expiryMatches',
  'quantityMatches',
];

export const RECEIPT_CHECKLIST_DESCRIPTIONS = {
  packagingIntact: 'Packaging intact and factory seal unbroken',
  batchMatches: 'Batch number matches verified record',
  expiryMatches: 'Expiry date is valid and matches record',
  quantityMatches: 'Physical count matches received quantity',
};

// Custody event types (Append-only hash-chained ledger)
export const CUSTODY_EVENT_TYPES = {
  SUBMITTED: 'SUBMITTED',
  AUTO_SCREENED: 'AUTO_SCREENED',
  PHARMACIST_APPROVED: 'PHARMACIST_APPROVED',
  PHARMACIST_REJECTED: 'PHARMACIST_REJECTED',
  QR_ISSUED: 'QR_ISSUED',
  MATCH_ACCEPTED: 'MATCH_ACCEPTED',
  HANDOVER_SCHEDULED: 'HANDOVER_SCHEDULED',
  HANDOVER_QR_SCANNED: 'HANDOVER_QR_SCANNED',
  HANDOVER_QR_RELEASED: 'HANDOVER_QR_RELEASED',
  HANDOVER_RECEIVED: 'HANDOVER_RECEIVED',
  HANDOVER_REJECTED_AT_RECEIPT: 'HANDOVER_REJECTED_AT_RECEIPT',
  DISPENSED: 'DISPENSED',
  WRITTEN_OFF: 'WRITTEN_OFF',
  DISPOSED: 'DISPOSED',
  MATCH_CANCELLED: 'MATCH_CANCELLED',
  EXPIRED: 'EXPIRED',
  DONOR_CANCELLED: 'DONOR_CANCELLED',
};

export const CUSTODY_EVENT_TYPES_ARRAY = Object.values(CUSTODY_EVENT_TYPES);

// Handover token state machine
export const HANDOVER_TOKEN_STATE = {
  NONE: 'none',
  ACTIVE: 'active',
  SCANNED: 'scanned',
  USED: 'used',
  EXPIRED: 'expired',
  CANCELLED: 'cancelled',
};

export const HANDOVER_TOKEN_STATE_ARRAY = Object.values(HANDOVER_TOKEN_STATE);

// Handover token & policy constants
export const HANDOVER_TOKEN_TTL_MINUTES = 15;
export const HANDOVER_SCAN_HOLD_MINUTES = 10;
export const HANDOVER_REMINDER_DAYS = 3;
export const HANDOVER_AUTO_CANCEL_DAYS = 14;
export const HANDOVER_TOKEN_MAX_ATTEMPTS = 5;

// Audit log action types
export const AUDIT_ACTIONS = {
  REGISTER: 'REGISTER',
  LOGIN_SUCCESS: 'LOGIN_SUCCESS',
  LOGIN_FAILED: 'LOGIN_FAILED',
  LOGOUT: 'LOGOUT',
  PASSWORD_RESET_REQUESTED: 'PASSWORD_RESET_REQUESTED',
  PASSWORD_RESET_DONE: 'PASSWORD_RESET_DONE',
  PASSWORD_CHANGED: 'PASSWORD_CHANGED',
  PROFILE_UPDATED: 'PROFILE_UPDATED',
  ORG_CREATED: 'ORG_CREATED',
  ORG_UPDATED: 'ORG_UPDATED',
  ORG_DOCUMENT_UPLOADED: 'ORG_DOCUMENT_UPLOADED',
  ORG_DOCUMENT_DELETED: 'ORG_DOCUMENT_DELETED',
  ORG_SUBMITTED: 'ORG_SUBMITTED',
  ORG_VERIFIED: 'ORG_VERIFIED',
  ORG_REJECTED: 'ORG_REJECTED',
  USER_APPROVED: 'USER_APPROVED',
  USER_REJECTED: 'USER_REJECTED',
  DONATION_CREATED: 'DONATION_CREATED',
  DONATION_UPDATED: 'DONATION_UPDATED',
  DONATION_PHOTO_UPLOADED: 'DONATION_PHOTO_UPLOADED',
  DONATION_PHOTO_DELETED: 'DONATION_PHOTO_DELETED',
  DONATION_SUBMITTED: 'DONATION_SUBMITTED',
  DONATION_SCREENING_REJECTED: 'DONATION_SCREENING_REJECTED',
  DONATION_CANCELLED: 'DONATION_CANCELLED',
  DONATION_DELETED: 'DONATION_DELETED',
  EXPIRY_JOB_RUN: 'EXPIRY_JOB_RUN',
  MEDICINE_AUTO_EXPIRED: 'MEDICINE_AUTO_EXPIRED',
  DONATION_AUTO_CLOSED_EXPIRED: 'DONATION_AUTO_CLOSED_EXPIRED',
  VERIFICATION_CLAIMED: 'VERIFICATION_CLAIMED',
  VERIFICATION_RELEASED: 'VERIFICATION_RELEASED',
  VERIFICATION_CLAIM_EXPIRED_TAKEOVER: 'VERIFICATION_CLAIM_EXPIRED_TAKEOVER',
  VERIFICATION_APPROVED: 'VERIFICATION_APPROVED',
  VERIFICATION_REJECTED: 'VERIFICATION_REJECTED',
  VERIFICATION_MORE_INFO_REQUESTED: 'VERIFICATION_MORE_INFO_REQUESTED',
  DONOR_MORE_INFO_RESPONDED: 'DONOR_MORE_INFO_RESPONDED',
  VERIFICATION_ADMIN_FORCE_RELEASE: 'VERIFICATION_ADMIN_FORCE_RELEASE',
  VERIFICATION_ASSIST_USED: 'VERIFICATION_ASSIST_USED',
  REQUIREMENT_CREATED: 'REQUIREMENT_CREATED',
  REQUIREMENT_UPDATED: 'REQUIREMENT_UPDATED',
  REQUIREMENT_CLOSED: 'REQUIREMENT_CLOSED',
  CLAIM_CREATED: 'CLAIM_CREATED',
  CLAIM_ACCEPTED: 'CLAIM_ACCEPTED',
  CLAIM_DECLINED: 'CLAIM_DECLINED',
  CLAIM_WITHDRAWN: 'CLAIM_WITHDRAWN',
  CLAIM_CANCELLED: 'CLAIM_CANCELLED',
  CLAIM_EXPIRED: 'CLAIM_EXPIRED',
  CLAIM_AUTO_CANCELLED_EXPIRY: 'CLAIM_AUTO_CANCELLED_EXPIRY',
  CLAIM_CONTACT_REVEALED: 'CLAIM_CONTACT_REVEALED',
  CLAIM_ADMIN_CANCELLED: 'CLAIM_ADMIN_CANCELLED',
  QR_ISSUED: 'QR_ISSUED',
  LABELS_DOWNLOADED: 'LABELS_DOWNLOADED',
  TRANSFER_CREATED: 'TRANSFER_CREATED',
  HANDOVER_TOKEN_ISSUED: 'HANDOVER_TOKEN_ISSUED',
  HANDOVER_QR_SCANNED: 'HANDOVER_QR_SCANNED',
  HANDOVER_QR_RELEASED: 'HANDOVER_QR_RELEASED',
  HANDOVER_LOOKUP_FAILED: 'HANDOVER_LOOKUP_FAILED',
  HANDOVER_ITEM_RECEIVED: 'HANDOVER_ITEM_RECEIVED',
  HANDOVER_ITEM_REJECTED: 'HANDOVER_ITEM_REJECTED',
  HANDOVER_COMPLETED: 'HANDOVER_COMPLETED',
  TRANSFER_CANCELLED: 'TRANSFER_CANCELLED',
  TRANSFER_AUTO_CANCELLED: 'TRANSFER_AUTO_CANCELLED',
  TRANSFER_REMINDER_SENT: 'TRANSFER_REMINDER_SENT',
  RECEIPT_DOWNLOADED: 'RECEIPT_DOWNLOADED',
  CUSTODY_INTEGRITY_CHECK: 'CUSTODY_INTEGRITY_CHECK',
  USER_SUSPENDED: 'USER_SUSPENDED',
  USER_REACTIVATED: 'USER_REACTIVATED',
  USER_BLOCKED: 'USER_BLOCKED',
  REPORT_GENERATED: 'REPORT_GENERATED',
  STORAGE_MIGRATED: 'STORAGE_MIGRATED',
  ORIGIN_CHECK_FAILED: 'ORIGIN_CHECK_FAILED',
  ADMIN_AUDIT_EXPORTED: 'ADMIN_AUDIT_EXPORTED',
  RISK_FLAGGED: 'RISK_FLAGGED',
  RISK_RECOMPUTED: 'RISK_RECOMPUTED',
  RISK_REVIEWED: 'RISK_REVIEWED',
  PICKUP_PROPOSED: 'PICKUP_PROPOSED',
  PICKUP_CONFIRMED: 'PICKUP_CONFIRMED',
  PICKUP_DECLINED: 'PICKUP_DECLINED',
  PICKUP_RESCHEDULED: 'PICKUP_RESCHEDULED',
  PICKUP_NO_SHOW_REPORTED: 'PICKUP_NO_SHOW_REPORTED',
  PICKUP_NO_SHOW_FLAGGED: 'PICKUP_NO_SHOW_FLAGGED',
  PICKUP_CANCELLED: 'PICKUP_CANCELLED',
  PICKUP_COMPLETED: 'PICKUP_COMPLETED',
  INVENTORY_DISPENSED: 'INVENTORY_DISPENSED',
  INVENTORY_WRITTEN_OFF: 'INVENTORY_WRITTEN_OFF',
  INVENTORY_REVERSED: 'INVENTORY_REVERSED',
  INVENTORY_BACKFILLED: 'INVENTORY_BACKFILLED',
  RATING_SUBMITTED: 'RATING_SUBMITTED',
  RATING_EDITED: 'RATING_EDITED',
  RATING_HIDDEN: 'RATING_HIDDEN',
  RATING_UNHIDDEN: 'RATING_UNHIDDEN',
  SAFETY_REPORT_CREATED: 'SAFETY_REPORT_CREATED',
  SAFETY_REPORT_UPDATED: 'SAFETY_REPORT_UPDATED',
  DISPOSAL_POINT_CREATED: 'DISPOSAL_POINT_CREATED',
  DISPOSAL_POINT_UPDATED: 'DISPOSAL_POINT_UPDATED',
  DISPOSAL_POINT_DELETED: 'DISPOSAL_POINT_DELETED',
  DISPOSAL_RECORD_CREATED: 'DISPOSAL_RECORD_CREATED',
  NAME_ALIAS_CREATED: 'NAME_ALIAS_CREATED',
  NAME_ALIAS_UPDATED: 'NAME_ALIAS_UPDATED',
  NAME_ALIAS_TOGGLED: 'NAME_ALIAS_TOGGLED',
  NAME_ALIAS_EXPORTED: 'NAME_ALIAS_EXPORTED',
  ANOMALY_ALERT_ACKNOWLEDGED: 'ANOMALY_ALERT_ACKNOWLEDGED',
  ANOMALY_ALERT_RESOLVED: 'ANOMALY_ALERT_RESOLVED',
  VERIFICATION_SLA_DUE_SOON: 'VERIFICATION_SLA_DUE_SOON',
  VERIFICATION_SLA_OVERDUE: 'VERIFICATION_SLA_OVERDUE',
  VERIFICATION_APPEAL_SUBMITTED: 'VERIFICATION_APPEAL_SUBMITTED',
  VERIFICATION_APPEAL_ELIGIBILITY_UPDATED: 'VERIFICATION_APPEAL_ELIGIBILITY_UPDATED',
};

export const AUDIT_ACTIONS_ARRAY = Object.values(AUDIT_ACTIONS);

// Session & Remember-Me Lifetimes
export const REMEMBER_ME_DAYS = 30;
export const SESSION_TOKEN_HOURS = 24;
export const REMEMBER_RENEW_THRESHOLD_DAYS = 15;

// AI Vision Screening field provenance (on-device OCR only in this release)
export const FIELD_SOURCES = {
  MANUAL: 'manual',
  SCAN_DEVICE: 'scan_device',
  SCAN_EDITED: 'scan_edited',
};

export const FIELD_SOURCES_ARRAY = Object.values(FIELD_SOURCES);

// Smart Fraud Detection — rule-based explainable risk levels & decisions
export const RISK_LEVELS = {
  LOW: 'low',
  MEDIUM: 'medium',
  HIGH: 'high',
};

export const RISK_LEVELS_ARRAY = Object.values(RISK_LEVELS);

export const RISK_REVIEW_DECISIONS = {
  CLEARED: 'cleared',
  CONCERN_CONFIRMED: 'concern_confirmed',
  ESCALATED: 'escalated',
};

export const RISK_REVIEW_DECISIONS_ARRAY = Object.values(RISK_REVIEW_DECISIONS);

export const RISK_SIGNAL_CODES = {
  HIGH_SUBMISSION_VELOCITY: 'HIGH_SUBMISSION_VELOCITY',
  REPEATED_SCREENING_REJECTIONS: 'REPEATED_SCREENING_REJECTIONS',
  RESTRICTED_ITEM_ATTEMPTS: 'RESTRICTED_ITEM_ATTEMPTS',
  NEW_ACCOUNT_LARGE_DONATION: 'NEW_ACCOUNT_LARGE_DONATION',
  DUPLICATE_PHOTO_CROSS_ACCOUNT: 'DUPLICATE_PHOTO_CROSS_ACCOUNT',
  DUPLICATE_PHOTO_SAME_DONOR: 'DUPLICATE_PHOTO_SAME_DONOR',
  SHARED_BATCH_PATTERN: 'SHARED_BATCH_PATTERN',
  PHARMACIST_COUNTERFEIT_HISTORY: 'PHARMACIST_COUNTERFEIT_HISTORY',
  UNUSUAL_QUANTITY: 'UNUSUAL_QUANTITY',
};

export const RISK_SIGNAL_CODES_ARRAY = Object.values(RISK_SIGNAL_CODES);

export const DIGEST_JOB_AUDIT_ACTIONS = {
  DAILY_DIGEST_RUN: 'DAILY_DIGEST_RUN',
  HOURLY_JOB_RUN: 'HOURLY_JOB_RUN',
};

// Part 4: Pickup Scheduling
export const PICKUP_STATUS = {
  PROPOSED: 'proposed',
  CONFIRMED: 'confirmed',
  RESCHEDULE_REQUESTED: 'reschedule_requested',
  COMPLETED: 'completed',
  CANCELLED: 'cancelled',
  NO_SHOW_DONOR: 'no_show_donor',
  NO_SHOW_ORG: 'no_show_org',
  EXPIRED: 'expired',
};

export const PICKUP_STATUS_ARRAY = Object.values(PICKUP_STATUS);

export const PICKUP_PROPOSED_BY = {
  DONOR: 'donor',
  ORG: 'org',
};

export const PICKUP_PROPOSED_BY_ARRAY = Object.values(PICKUP_PROPOSED_BY);

export const PICKUP_NO_SHOW_REASONS = {
  NOT_AT_LOCATION: 'NOT_AT_LOCATION',
  UNREACHABLE: 'UNREACHABLE',
  WRONG_TIMING: 'WRONG_TIMING',
  CLOSED_PREMISES: 'CLOSED_PREMISES',
  OTHER: 'OTHER',
};

export const PICKUP_NO_SHOW_REASONS_ARRAY = Object.values(PICKUP_NO_SHOW_REASONS);

export const PICKUP_POLICY = {
  MIN_DURATION_MINUTES: 30,
  MAX_DURATION_MINUTES: 180,
  START_HOUR_IST: 7,
  END_HOUR_IST: 21,
  MIN_LEAD_HOURS: 2,
  WINDOW_DAYS: 14,
  MAX_SLOTS_PER_PROPOSAL: 3,
  MAX_PROPOSAL_ROUNDS: 3,
  MAX_RESCHEDULE_COUNT: 2,
  NO_SHOW_PROMPT_AFTER_HOURS: 2,
  NO_SHOW_LOOKBACK_DAYS: 60,
  NO_SHOW_FLAG_THRESHOLD: 3,
};

// Part 5: NGO Inventory & Anonymized Dispensing Log
export const INVENTORY_LOT_STATUS = {
  IN_STOCK: 'in_stock',
  EMPTY: 'empty',
  EXPIRED_STOCK: 'expired_stock',
};

export const INVENTORY_LOT_STATUS_ARRAY = Object.values(INVENTORY_LOT_STATUS);

export const INVENTORY_MOVEMENT_TYPES = {
  RECEIVED: 'received',
  DISPENSED: 'dispensed',
  WRITTEN_OFF: 'written_off',
  REVERSAL: 'reversal',
};

export const INVENTORY_MOVEMENT_TYPES_ARRAY = Object.values(INVENTORY_MOVEMENT_TYPES);

export const INVENTORY_DISPENSE_PURPOSES = {
  OUTPATIENT: 'outpatient',
  CAMP: 'camp',
  REFERRAL: 'referral',
  EMERGENCY: 'emergency',
  OTHER: 'other',
};

export const INVENTORY_DISPENSE_PURPOSES_ARRAY = Object.values(INVENTORY_DISPENSE_PURPOSES);

export const INVENTORY_AGE_BANDS = {
  CHILD: 'child',
  ADULT: 'adult',
  SENIOR: 'senior',
  UNSPECIFIED: 'unspecified',
};

export const INVENTORY_AGE_BANDS_ARRAY = Object.values(INVENTORY_AGE_BANDS);

export const INVENTORY_WRITE_OFF_REASONS = {
  EXPIRED: 'expired',
  DAMAGED: 'damaged',
  RECALLED: 'recalled',
  RETURNED: 'returned',
  OTHER: 'other',
};

export const INVENTORY_WRITE_OFF_REASONS_ARRAY = Object.values(INVENTORY_WRITE_OFF_REASONS);

export const INVENTORY_REVERSAL_WINDOW_HOURS = 48;

// Part 6: Ratings & Abuse/Safety Reports
export const RATING_DIRECTIONS = {
  DONOR_TO_ORG: 'donor_to_org',
  NGO_TO_DONOR: 'ngo_to_donor',
};

export const RATING_DIRECTIONS_ARRAY = Object.values(RATING_DIRECTIONS);

export const RATING_POSITIVE_TAGS = [
  'on_time',
  'polite',
  'clear_communication',
  'well_organized',
  'medicines_as_described',
];

export const RATING_NEGATIVE_TAGS = [
  'late',
  'unprepared',
  'unclear_communication',
  'medicines_not_as_described',
  'no_show',
];

export const RATING_TAGS_ARRAY = [...RATING_POSITIVE_TAGS, ...RATING_NEGATIVE_TAGS];

export const ABUSE_REPORT_TARGET_TYPES = {
  USER: 'user',
  ORGANIZATION: 'organization',
  DONATION: 'donation',
  CLAIM: 'claim',
  TRANSFER: 'transfer',
  PICKUP: 'pickup',
  RATING: 'rating',
  DISPOSALPOINT: 'disposalpoint',
};

export const ABUSE_REPORT_TARGET_TYPES_ARRAY = Object.values(ABUSE_REPORT_TARGET_TYPES);

export const ABUSE_REPORT_CATEGORIES = {
  NO_SHOW: 'no_show',
  HARASSMENT: 'harassment',
  ASKED_FOR_PAYMENT: 'asked_for_payment',
  UNSAFE_OR_FAKE_MEDICINE: 'unsafe_or_fake_medicine',
  PRIVACY_VIOLATION: 'privacy_violation',
  MISLEADING_INFORMATION: 'misleading_information',
  OTHER: 'other',
};

export const ABUSE_REPORT_CATEGORIES_ARRAY = Object.values(ABUSE_REPORT_CATEGORIES);

export const ABUSE_REPORT_URGENT_CATEGORIES = [
  ABUSE_REPORT_CATEGORIES.UNSAFE_OR_FAKE_MEDICINE,
  ABUSE_REPORT_CATEGORIES.HARASSMENT,
];

export const ABUSE_REPORT_STATUSES = {
  OPEN: 'open',
  IN_REVIEW: 'in_review',
  RESOLVED: 'resolved',
  DISMISSED: 'dismissed',
};

export const ABUSE_REPORT_STATUSES_ARRAY = Object.values(ABUSE_REPORT_STATUSES);

// Part 7: Safe Disposal & Take-Back Flow
export const DISPOSAL_POINT_TYPES = {
  PHARMACY: 'pharmacy',
  HOSPITAL: 'hospital',
  CLINIC: 'clinic',
  MUNICIPAL: 'municipal',
  NGO: 'ngo',
  OTHER: 'other',
};

export const DISPOSAL_POINT_TYPES_ARRAY = Object.values(DISPOSAL_POINT_TYPES);

export const DISPOSAL_POINT_STATUSES = {
  ACTIVE: 'active',
  INACTIVE: 'inactive',
};

export const DISPOSAL_POINT_STATUSES_ARRAY = Object.values(DISPOSAL_POINT_STATUSES);

export const DISPOSAL_METHODS = {
  TAKE_BACK_POINT: 'take_back_point',
  PHARMACY: 'pharmacy',
  HOSPITAL: 'hospital',
  MUNICIPAL_COLLECTION: 'municipal_collection',
  OTHER: 'other',
};

export const DISPOSAL_METHODS_ARRAY = Object.values(DISPOSAL_METHODS);

export const DISPOSAL_ACTOR_TYPES = {
  DONOR: 'donor',
  ORGANIZATION: 'organization',
};

export const DISPOSAL_ACTOR_TYPES_ARRAY = Object.values(DISPOSAL_ACTOR_TYPES);

export const DISPOSAL_POINT_STALE_DAYS = 180;
export const DISPOSAL_REMINDER_AFTER_DAYS = 14;

// AI Assist Pack Part 7: Admin Anomaly Alert Detectors, Formulas & Thresholds
export const ANOMALY_TYPES = {
  SUBMISSION_SPIKE: 'submission_spike',
  REJECTION_RATE_JUMP: 'rejection_rate_jump',
  REQUIREMENT_SPIKE: 'requirement_spike',
  SLOW_ORGANIZATION: 'slow_organization',
  QUEUE_BACKLOG: 'queue_backlog',
  HANDOVER_OVERDUE_CONCENTRATION: 'handover_overdue_concentration',
  FAILED_LOGIN_SPIKE: 'failed_login_spike',
};

export const ANOMALY_TYPES_ARRAY = Object.values(ANOMALY_TYPES);

export const ANOMALY_SEVERITIES = {
  INFO: 'info',
  WARNING: 'warning',
  CRITICAL: 'critical',
};

export const ANOMALY_SEVERITIES_ARRAY = Object.values(ANOMALY_SEVERITIES);

export const ANOMALY_STATUSES = {
  OPEN: 'open',
  ACKNOWLEDGED: 'acknowledged',
  RESOLVED: 'resolved',
  AUTO_RESOLVED: 'auto_resolved',
};

export const ANOMALY_STATUSES_ARRAY = Object.values(ANOMALY_STATUSES);

/**
 * Documented anomaly detection thresholds & robust statistical formulas:
 * - Z-score spike detectors (a, b, c, g) evaluate today against trailing 28-day daily baseline
 *   after verifying >= 14 days of history. Standard z = (today - mean) / std; when std === 0
 *   (zero variance baseline), falls back to MAD scaled score 0.6745 * (today - median) / (1.4826 * MAD)
 *   and a zero-dispersion floor guard: today >= max(minToday, multiplier * max(1, median)).
 * - (a) submission_spike: z >= 3, today >= 5 donations, >= 14 baseline days.
 * - (b) rejection_rate_jump: today rejection rate (rejected / decided) vs 28d daily rates,
 *       z >= 3, today >= 5 decided & >= 3 rejected, delta >= 0.15, >= 14 baseline days.
 * - (c) requirement_spike: per normalized medicineKey open/submitted daily requests, z >= 3, today >= 5, >= 14d baseline.
 * - (d) slow_organization: 30d median response hours > max(48h, 3 * platformMedian) with >= 5 decided claims.
 * - (e) queue_backlog: pending/under_verification donations oldest > 48h OR high-risk flagged donations awaiting review >= 1.
 * - (f) handover_overdue_concentration: >= 3 SCHEDULED transfers older than HANDOVER_REMINDER_DAYS (3d) for one org.
 * - (g) failed_login_spike: LOGIN_FAILED AuditLog count vs 28d baseline, z >= 3, today >= 10, >= 14d baseline (counts only).
 */
export const ANOMALY_DETECTOR_THRESHOLDS = {
  BASELINE_DAYS: 28,
  MIN_BASELINE_DAYS: 14,
  Z_SCORE_THRESHOLD: 3,
  ZERO_VAR_MULTIPLIER: 3,
  SUBMISSION_SPIKE_MIN_TODAY: 5,
  REJECTION_MIN_DECIDED_TODAY: 5,
  REJECTION_MIN_REJECTED_TODAY: 3,
  REJECTION_MIN_RATE_DELTA: 0.15,
  REQUIREMENT_SPIKE_MIN_TODAY: 5,
  SLOW_ORG_WINDOW_DAYS: 30,
  SLOW_ORG_MIN_HOURS: 48,
  SLOW_ORG_PLATFORM_MULTIPLIER: 3,
  SLOW_ORG_MIN_DECIDED: 5,
  QUEUE_BACKLOG_HOURS: 48,
  QUEUE_FLAGGED_MIN_DONATIONS: 1,
  HANDOVER_OVERDUE_MIN_COUNT: 3,
  FAILED_LOGIN_MIN_TODAY: 10,
  RESOLVED_TTL_SECONDS: 180 * 86400,
};

// AI Assist Pack Part 9: Broad Therapeutic Categories (strictly advisory, zero indications/doses)
export const THERAPEUTIC_CATEGORIES = {
  ANALGESIC_ANTIPYRETIC: 'analgesic_antipyretic',
  ANTIBIOTIC: 'antibiotic',
  ANTACID_GASTRO: 'antacid_gastro',
  ANTIHISTAMINE_ALLERGY: 'antihistamine_allergy',
  ANTIDIABETIC: 'antidiabetic',
  ANTIHYPERTENSIVE: 'antihypertensive',
  VITAMIN_SUPPLEMENT: 'vitamin_supplement',
  OTHER: 'other',
};

export const THERAPEUTIC_CATEGORY_ARRAY = Object.values(THERAPEUTIC_CATEGORIES);

export const CATEGORY_SOURCES = {
  SUGGESTED: 'suggested',
  MANUAL: 'manual',
};

export const CATEGORY_SOURCE_ARRAY = Object.values(CATEGORY_SOURCES);

export const ANALYTICS_CATEGORY_MIN_CELL = 3;

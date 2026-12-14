import ApiError from './ApiError.js';
import { BASIC_PROFANITY_WORDS } from '../config/moderationWords.js';

const EMAIL_PATTERN = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i;
const URL_PATTERN = /\b(?:https?:\/\/|www\.)\S+/i;
// Converts Devanagari digits (०-९) cleanly to Latin 0-9 for uniform phone/ID checks
const DEVANAGARI_DIGIT_MAP = {
  '०': '0',
  '१': '1',
  '२': '2',
  '३': '3',
  '४': '4',
  '५': '5',
  '६': '6',
  '७': '7',
  '८': '8',
  '९': '9',
};

const MEDIBRIDGE_REF_CODE_PATTERN = /\b(?:DON|MED|CLM|TRF|PKP|ABR)-\d{4}-\d{5,8}\b/gi;
const AADHAAR_PATTERN = /\b[2-9]\d{3}[\s-]?\d{4}[\s-]?\d{4}\b|(?<!\d)\d{12}(?!\d)/;
const INDIAN_MOBILE_PATTERN = /(?:\+?\b91[\s.-]?)?[6-9]\d{9}\b/;
// Matches phone-like sequences of >= 9 total digits (ignores 8-digit YYYY-MM-DD dates and short counts)
const PHONE_DIGIT_SEQUENCE_PATTERN = /(?<!\d)(?:\+?\d[\s.-]?){8,13}\d(?!\d)/;
const FORMATTED_PHONE_PATTERN = /(?:\+?\d{1,3}[\s.-])?(?:\(?\d{3,5}\)?[\s.-]){2}\d{3,5}\b/;

export function normalizeIndicDigits(text = '') {
  return String(text).replace(/[०-९]/g, (ch) => DEVANAGARI_DIGIT_MAP[ch] ?? ch);
}

function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function detectProfanity(text, words = BASIC_PROFANITY_WORDS) {
  if (!text || typeof text !== 'string') return false;
  const lowered = text.toLowerCase();
  for (const rawWord of words || []) {
    const word = String(rawWord || '').trim().toLowerCase();
    if (!word) continue;
    const isAscii = /^[a-z0-9_]+$/.test(word);
    const pattern = isAscii
      ? new RegExp(`\\b${escapeRegex(word)}\\b`, 'i')
      : new RegExp(
          `(?:^|[\\s.,!?;:"'()\\-/])${escapeRegex(word)}(?=$|[\\s.,!?;:"'()\\-/])`,
          'u'
        );
    if (pattern.test(lowered)) {
      return true;
    }
  }
  return false;
}

/**
 * Checks whether free text appears to contain contact/identity PII such as
 * emails, phone numbers (Latin or Devanagari digits), URLs, Aadhaar-like numbers,
 * or (optionally) basic abusive words.
 *
 * @param {string} text
 * @param {{ allowCodes?: boolean, checkProfanity?: boolean }} [options]
 * @returns {string|null} Reason code if detected, otherwise null
 */
export function detectPiiReason(
  text,
  { allowCodes = false, checkProfanity = false } = {}
) {
  if (!text || typeof text !== 'string') return null;
  const trimmed = text.trim();
  if (!trimmed) return null;

  if (EMAIL_PATTERN.test(trimmed)) return 'EMAIL_DETECTED';
  if (URL_PATTERN.test(trimmed)) return 'URL_DETECTED';

  let digitScanText = normalizeIndicDigits(trimmed);
  if (allowCodes) {
    digitScanText = digitScanText.replace(MEDIBRIDGE_REF_CODE_PATTERN, ' REF_CODE ');
  }

  if (AADHAAR_PATTERN.test(digitScanText)) return 'AADHAAR_LIKE_NUMBER_DETECTED';
  if (
    INDIAN_MOBILE_PATTERN.test(digitScanText) ||
    FORMATTED_PHONE_PATTERN.test(digitScanText) ||
    PHONE_DIGIT_SEQUENCE_PATTERN.test(digitScanText)
  ) {
    return 'PHONE_NUMBER_DETECTED';
  }

  if (checkProfanity && detectProfanity(trimmed)) {
    return 'PROFANITY_DETECTED';
  }

  return null;
}

export function containsPii(text, options = {}) {
  return Boolean(detectPiiReason(text, options));
}

/**
 * Throws 422 ApiError if free text contains disallowed PII/contact patterns or profanity.
 * Shared across anonymized modules (Part 5 inventory notes, Part 6 ratings & abuse reports).
 */
export function assertNoPiiInText(text, fieldLabel = 'Note', options = {}) {
  const reason = detectPiiReason(text, options);
  if (!reason) return;
  if (reason === 'PROFANITY_DETECTED') {
    throw new ApiError(
      422,
      `${fieldLabel} contains inappropriate language. Please keep feedback factual and respectful.`
    );
  }
  throw new ApiError(
    422,
    `${fieldLabel} cannot contain emails, phone numbers, URLs, or ID numbers for privacy protection.`
  );
}

export default {
  normalizeIndicDigits,
  detectProfanity,
  detectPiiReason,
  containsPii,
  assertNoPiiInText,
};

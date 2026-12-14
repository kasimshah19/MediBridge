import ApiError from './ApiError.js';

const EMAIL_PATTERN = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i;
const URL_PATTERN = /\b(?:https?:\/\/|www\.)\S+/i;
// Aadhaar: 12 digits optionally grouped as 4-4-4 (never confuse short 4-digit codes or dates)
const AADHAAR_PATTERN = /\b[2-9]\d{3}[\s-]?\d{4}[\s-]?\d{4}\b/;
// Phone-like patterns: +91..., 10-digit Indian mobile starting 6-9, or separated digit strings >= 8 digits
const INDIAN_MOBILE_PATTERN = /(?:\+?\b91[\s.-]?)?[6-9]\d{9}\b/;
const FORMATTED_PHONE_PATTERN = /(?:\+?\d{1,3}[\s.-])?(?:\(?\d{3,5}\)?[\s.-]){2}\d{3,5}\b/;

/**
 * Checks whether free text appears to contain contact/identity PII such as
 * emails, phone numbers, URLs, or Aadhaar-like 12-digit numbers.
 *
 * @param {string} text
 * @returns {string|null} Reason code if detected, otherwise null
 */
export function detectPiiReason(text) {
  if (!text || typeof text !== 'string') return null;
  const trimmed = text.trim();
  if (!trimmed) return null;

  if (EMAIL_PATTERN.test(trimmed)) return 'EMAIL_DETECTED';
  if (URL_PATTERN.test(trimmed)) return 'URL_DETECTED';
  if (AADHAAR_PATTERN.test(trimmed)) return 'AADHAAR_LIKE_NUMBER_DETECTED';
  if (INDIAN_MOBILE_PATTERN.test(trimmed) || FORMATTED_PHONE_PATTERN.test(trimmed)) {
    return 'PHONE_NUMBER_DETECTED';
  }

  return null;
}

export function containsPii(text) {
  return Boolean(detectPiiReason(text));
}

/**
 * Throws 422 ApiError if free text contains disallowed PII/contact patterns.
 * Shared across anonymized modules (Part 5 inventory notes, Part 6 reports/reviews).
 */
export function assertNoPiiInText(text, fieldLabel = 'Note') {
  const reason = detectPiiReason(text);
  if (reason) {
    throw new ApiError(
      422,
      `${fieldLabel} cannot contain emails, phone numbers, URLs, or ID numbers for privacy protection.`
    );
  }
}

export default {
  detectPiiReason,
  containsPii,
  assertNoPiiInText,
};

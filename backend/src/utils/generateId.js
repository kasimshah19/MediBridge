import Counter from '../models/Counter.js';

/**
 * Generate atomic sequential IDs using Counter model with year partition.
 * Format: PREFIX-YYYY-000001 (6 digits zero-padded).
 *
 * Reliability guarantee:
 * Counters ALWAYS increment atomically outside multi-document rollback sessions
 * ($inc + upsert on single Counter doc). If an enclosing transaction aborts, a
 * harmless sequence gap occurs so codes are NEVER reused and concurrent writers
 * never serialize on hot Counter locks.
 *
 * @param {string} prefix - 'DON' | 'MED' | 'CLM' | 'TRF' | ...
 * @param {import('mongoose').ClientSession} [_session] - Accepted for signature compatibility; counter stays monotonic outside TX
 * @returns {Promise<string>} Generated sequential code
 */
export const generateSequentialId = async (prefix, _session = null) => {
  const year = new Date().getFullYear();
  const counterKey = `${prefix}-${year}`;

  const counter = await Counter.findOneAndUpdate(
    { key: counterKey },
    { $inc: { seq: 1 } },
    { returnDocument: 'after', upsert: true, setDefaultsOnInsert: true }
  );

  const paddedSeq = String(counter.seq).padStart(6, '0');
  return `${prefix}-${year}-${paddedSeq}`;
};

/**
 * Generate a unique donation code: DON-YYYY-000001
 */
export const generateDonationCode = async (session = null) => {
  return generateSequentialId('DON', session);
};

/**
 * Generate a unique medicine inventory ID: MED-YYYY-000001
 */
export const generateMedicineId = async (session = null) => {
  return generateSequentialId('MED', session);
};

/**
 * Generate a unique claim match code: CLM-YYYY-000001
 */
export const generateClaimCode = async (session = null) => {
  return generateSequentialId('CLM', session);
};

/**
 * Generate a unique transfer handover code: TRF-YYYY-000001
 */
export const generateTransferCode = async (session = null) => {
  return generateSequentialId('TRF', session);
};

/**
 * Generate a unique pickup code: PKP-YYYY-000001
 */
export const generatePickupCode = async (session = null) => {
  return generateSequentialId('PKP', session);
};

/**
 * Generate a unique safety/abuse report code: ABR-YYYY-000001
 */
export const generateAbuseReportCode = async (session = null) => {
  return generateSequentialId('ABR', session);
};

/**
 * Generate a unique disposal record code: DSP-YYYY-000001
 */
export const generateDisposalRecordCode = async (session = null) => {
  return generateSequentialId('DSP', session);
};

/**
 * Generate a unique anomaly alert code: ANM-YYYY-000001
 */
export const generateAnomalyAlertCode = async (session = null) => {
  return generateSequentialId('ANM', session);
};

export default {
  generateSequentialId,
  generateDonationCode,
  generateMedicineId,
  generateClaimCode,
  generateTransferCode,
  generatePickupCode,
  generateAbuseReportCode,
  generateDisposalRecordCode,
  generateAnomalyAlertCode,
};

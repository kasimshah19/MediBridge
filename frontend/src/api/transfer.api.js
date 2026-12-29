import api from './axios';
import { createIdempotencyKey } from '../utils/idempotency';

const LONG_HANDOVER_TIMEOUT_MS = 30000;

const isTransientNetworkOrGatewayError = (err) => {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;
  const status = err?.response?.status;
  return (
    status === 502 ||
    status === 503 ||
    status === 504 ||
    err?.code === 'ECONNABORTED' ||
    Boolean(err?.message && /Network Error|timeout/i.test(err.message))
  );
};

async function withColdStartRetry(requestFn) {
  try {
    return await requestFn();
  } catch (err) {
    if (!isTransientNetworkOrGatewayError(err)) {
      throw err;
    }
    await new Promise((resolve) => setTimeout(resolve, 800));
    return requestFn();
  }
}

/**
 * Transfers API Service
 */
export const getMyTransfers = async (params = {}) => {
  const response = await api.get('/transfers/my', { params });
  return response.data;
};

export const getTransferById = async (id) => {
  const response = await api.get(`/transfers/${id}`);
  return response.data;
};

export const generateHandoverToken = async (id, idempotencyKey = null) => {
  const key = idempotencyKey || createIdempotencyKey();
  const response = await api.post(`/transfers/${id}/handover-token`, undefined, {
    timeout: LONG_HANDOVER_TIMEOUT_MS,
    headers: { 'Idempotency-Key': key },
  });
  return response.data;
};

export const lookupHandoverTransfer = async ({ code, token, idempotencyKey = null }) => {
  const key = idempotencyKey || createIdempotencyKey();
  return withColdStartRetry(async () => {
    const response = await api.post(
      '/transfers/handover/lookup',
      { code, token },
      { timeout: LONG_HANDOVER_TIMEOUT_MS, headers: { 'Idempotency-Key': key } }
    );
    return response.data;
  });
};

export const releaseHandoverScan = async (code) => {
  const response = await api.post('/transfers/handover/release', { code });
  return response.data;
};

export const receiveTransferItems = async (id, { token, items, idempotencyKey = null }) => {
  const key = idempotencyKey || createIdempotencyKey();
  return withColdStartRetry(async () => {
    const response = await api.post(
      `/transfers/${id}/receive`,
      { token, items },
      { timeout: LONG_HANDOVER_TIMEOUT_MS, headers: { 'Idempotency-Key': key } }
    );
    return response.data;
  });
};

export const downloadReceiptPdf = async (id) => {
  const response = await api.get(`/transfers/${id}/receipt.pdf`, {
    responseType: 'blob',
  });
  return response.data;
};

export default {
  getMyTransfers,
  getTransferById,
  generateHandoverToken,
  lookupHandoverTransfer,
  releaseHandoverScan,
  receiveTransferItems,
  downloadReceiptPdf,
};

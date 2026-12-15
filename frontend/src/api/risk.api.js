import api from './axios.js';

export const getAdminRiskSummary = async () => {
  const response = await api.get('/admin/risk/summary');
  return response.data;
};

export const getAdminRiskDonations = async (params = {}) => {
  const query = new URLSearchParams();
  if (params.level) query.append('level', params.level);
  if (params.review) query.append('review', params.review);
  if (params.reviewState) query.append('reviewState', params.reviewState);
  if (params.signal) query.append('signal', params.signal);
  if (params.from) query.append('from', params.from);
  if (params.to) query.append('to', params.to);
  if (params.search) query.append('search', params.search);
  if (params.page) query.append('page', params.page);
  if (params.limit) query.append('limit', params.limit);

  const response = await api.get(`/admin/risk/donations?${query.toString()}`);
  return response.data;
};

export const getAdminRiskDonationDetail = async (id) => {
  const response = await api.get(`/admin/risk/donations/${id}`);
  return response.data;
};

export const reviewAdminRiskDonation = async (id, data) => {
  const response = await api.patch(`/admin/risk/donations/${id}/review`, data);
  return response.data;
};

export const recomputeAdminRiskDonation = async (id) => {
  const response = await api.post(`/admin/risk/donations/${id}/recompute`);
  return response.data;
};

export const getDonorRiskHistory = async (donorId) => {
  const response = await api.get(`/admin/risk/donors/${donorId}`);
  return response.data;
};

export const getAdminRiskSimilarPhotos = async (id) => {
  const response = await api.get(`/admin/risk/donations/${id}/similar-photos`);
  return response.data;
};

export const getAdminRiskPhotoBlob = async (donationId, itemId, photoId) => {
  const response = await api.get(
    `/admin/risk/donations/${donationId}/items/${itemId}/photos/${photoId}/file`,
    { responseType: 'blob' }
  );
  return URL.createObjectURL(response.data);
};

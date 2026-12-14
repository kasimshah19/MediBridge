import api from './axios.js';

export const submitRating = async (payload) => {
  const response = await api.post('/ratings', payload);
  return response.data;
};

export const updateRating = async (ratingId, payload) => {
  const response = await api.patch(`/ratings/${ratingId}`, payload);
  return response.data;
};

export const getPendingRatings = async () => {
  const response = await api.get('/ratings/pending');
  return response.data;
};

export const getTransferRatingContext = async (transferId) => {
  const response = await api.get(`/ratings/transfer/${transferId}`);
  return response.data;
};

export const getMyOrganizationFeedback = async () => {
  const response = await api.get('/ratings/my-organization');
  return response.data;
};

export const getAdminRatings = async (params = {}) => {
  const response = await api.get('/admin/ratings', { params });
  return response.data;
};

export const hideAdminRating = async (ratingId, payload) => {
  const response = await api.patch(`/admin/ratings/${ratingId}/hide`, payload);
  return response.data;
};

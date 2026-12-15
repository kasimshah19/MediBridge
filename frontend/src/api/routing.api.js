import apiClient from './axios';

export const getDonationRoutingSuggestions = async (donationId, params = {}) => {
  const response = await apiClient.get(`/routing/suggestions/${donationId}`, { params });
  return response.data;
};

export const getAdminRoutingWorklist = async (params = {}) => {
  const response = await apiClient.get('/admin/routing/worklist', { params });
  return response.data;
};

export default {
  getDonationRoutingSuggestions,
  getAdminRoutingWorklist,
};

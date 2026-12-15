import apiClient from './axios';

export const getAdminAnomalies = async (params = {}) => {
  const response = await apiClient.get('/admin/anomalies', { params });
  return response.data;
};

export const updateAdminAnomaly = async (id, payload) => {
  const response = await apiClient.patch(`/admin/anomalies/${id}`, payload);
  return response.data;
};

export default {
  getAdminAnomalies,
  updateAdminAnomaly,
};

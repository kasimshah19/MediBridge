import api from './axios.js';

export const submitAbuseReport = async (payload) => {
  const response = await api.post('/abuse-reports', payload);
  return response.data;
};

export const getMyAbuseReports = async (params = {}) => {
  const response = await api.get('/abuse-reports/my', { params });
  return response.data;
};

export const getAdminSafetyReports = async (params = {}) => {
  const response = await api.get('/admin/safety-reports', { params });
  return response.data;
};

export const getAdminSafetyReportDetail = async (reportId) => {
  const response = await api.get(`/admin/safety-reports/${reportId}`);
  return response.data;
};

export const updateAdminSafetyReport = async (reportId, payload) => {
  const response = await api.patch(`/admin/safety-reports/${reportId}`, payload);
  return response.data;
};

import api from './axios.js';

export const getPublicDisposalPoints = async (params = {}) => {
  const response = await api.get('/public/disposal-points', { params });
  return response.data;
};

export const getEligibleDisposalItems = async () => {
  const response = await api.get('/disposal/eligible');
  return response.data;
};

export const getMyDisposalRecords = async (params = {}) => {
  const response = await api.get('/disposal/records/my', { params });
  return response.data;
};

export const createDisposalRecord = async (payload) => {
  const response = await api.post('/disposal/records', payload);
  return response.data;
};

export const getAdminDisposalPoints = async (params = {}) => {
  const response = await api.get('/admin/disposal-points', { params });
  return response.data;
};

export const createAdminDisposalPoint = async (payload) => {
  const response = await api.post('/admin/disposal-points', payload);
  return response.data;
};

export const updateAdminDisposalPoint = async (id, payload) => {
  const response = await api.patch(`/admin/disposal-points/${id}`, payload);
  return response.data;
};

export const deleteAdminDisposalPoint = async (id) => {
  const response = await api.delete(`/admin/disposal-points/${id}`);
  return response.data;
};

export const getAdminDisposalSummary = async (params = {}) => {
  const response = await api.get('/admin/disposal/summary', { params });
  return response.data;
};

import apiClient from './axios';

export const getAdminNameAliases = async (params = {}) => {
  const response = await apiClient.get('/admin/name-aliases', { params });
  return response.data;
};

export const getAdminUnmappedNames = async (params = {}) => {
  const response = await apiClient.get('/admin/name-aliases/unmapped', { params });
  return response.data;
};

export const getAdminNameAliasAudit = async () => {
  const response = await apiClient.get('/admin/name-aliases/audit');
  return response.data;
};

export const createAdminNameAlias = async (payload) => {
  const response = await apiClient.post('/admin/name-aliases', payload);
  return response.data;
};

export const updateAdminNameAlias = async (id, payload) => {
  const response = await apiClient.patch(`/admin/name-aliases/${id}`, payload);
  return response.data;
};

export const toggleAdminNameAliasStatus = async (id, payload) => {
  const response = await apiClient.patch(`/admin/name-aliases/${id}/status`, payload);
  return response.data;
};

export const downloadAdminNameAliasesCsv = async () => {
  const response = await apiClient.get('/admin/name-aliases/export.csv', {
    responseType: 'blob',
  });
  return response.data;
};

export default {
  getAdminNameAliases,
  getAdminUnmappedNames,
  getAdminNameAliasAudit,
  createAdminNameAlias,
  updateAdminNameAlias,
  toggleAdminNameAliasStatus,
  downloadAdminNameAliasesCsv,
};

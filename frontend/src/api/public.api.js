import api from './axios.js';

/**
 * Get real public statistics for landing page impact strip.
 */
export const getPublicStats = async () => {
  const response = await api.get('/public/stats');
  return response.data;
};

/**
 * Get verified partner organizations list for landing page showcase.
 */
export const getPublicOrganizations = async (limit = 6) => {
  const response = await api.get(`/public/organizations?limit=${limit}`);
  return response.data;
};

/**
 * Get public platform policies and limits (e.g. min shelf life days).
 */
export const getPublicConfig = async () => {
  const response = await api.get('/public/config');
  return response.data;
};

export const getPublicImpact = async (months = 12) => {
  const response = await api.get('/public/impact', { params: { months } });
  return response.data;
};

export default {
  getPublicStats,
  getPublicOrganizations,
  getPublicConfig,
  getPublicImpact,
};

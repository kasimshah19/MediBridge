import apiClient from './axios';

export const askHelp = async ({ text, context = {} }) => {
  const response = await apiClient.post('/help/ask', { text, context });
  return response.data;
};

export const sendHelpFeedback = async ({ intentId, helpful }) => {
  const response = await apiClient.post('/help/feedback', { intentId, helpful });
  return response.data;
};

export const getAdminHelpStats = async (params = {}) => {
  const response = await apiClient.get('/admin/help/stats', { params });
  return response.data;
};

export default {
  askHelp,
  sendHelpFeedback,
  getAdminHelpStats,
};

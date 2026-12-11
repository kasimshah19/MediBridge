import apiClient from './axios';

/**
 * Autocomplete suggestions from previously approved medicines (donor only, never auto-applied).
 */
export const suggestMedicines = async (q) => {
  const response = await apiClient.get('/medicines/suggest', {
    params: { q },
  });
  return response.data;
};

export default {
  suggestMedicines,
};

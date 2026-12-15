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

/**
 * Advisory therapeutic category suggestion (never alters screening or approval).
 */
export const suggestMedicineCategory = async ({ name = '', genericName = '', genericKey = '' } = {}) => {
  const response = await apiClient.get('/medicines/category-suggest', {
    params: { name, genericName, genericKey },
  });
  return response.data;
};

export default {
  suggestMedicines,
  suggestMedicineCategory,
};

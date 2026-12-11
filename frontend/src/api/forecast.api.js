import api from './axios.js';

export const getNgoForecastSummary = async () => {
  const response = await api.get('/forecast/ngo/summary');
  return response.data;
};

export const getNgoForecastMedicines = async (params = {}) => {
  const query = new URLSearchParams();
  if (params.granularity) query.append('granularity', params.granularity);
  if (params.limit) query.append('limit', params.limit);
  const response = await api.get(`/forecast/ngo/medicines?${query.toString()}`);
  return response.data;
};

export const getNgoForecastMedicineDetail = async (nameKey, params = {}) => {
  const query = new URLSearchParams();
  if (params.granularity) query.append('granularity', params.granularity);
  const response = await api.get(
    `/forecast/ngo/medicines/${encodeURIComponent(nameKey)}?${query.toString()}`
  );
  return response.data;
};

export const getAdminForecastSummary = async () => {
  const response = await api.get('/admin/forecast/summary');
  return response.data;
};

export const getAdminForecastMedicines = async (params = {}) => {
  const query = new URLSearchParams();
  if (params.granularity) query.append('granularity', params.granularity);
  if (params.limit) query.append('limit', params.limit);
  if (params.search) query.append('search', params.search);
  const response = await api.get(`/admin/forecast/medicines?${query.toString()}`);
  return response.data;
};

export const getAdminForecastMedicineDetail = async (nameKey, params = {}) => {
  const query = new URLSearchParams();
  if (params.granularity) query.append('granularity', params.granularity);
  const response = await api.get(
    `/admin/forecast/medicines/${encodeURIComponent(nameKey)}?${query.toString()}`
  );
  return response.data;
};

export const getAdminForecastGeo = async () => {
  const response = await api.get('/admin/forecast/geo');
  return response.data;
};

export const downloadAdminForecastCsv = async (params = {}) => {
  const query = new URLSearchParams();
  if (params.granularity) query.append('granularity', params.granularity);
  const response = await api.get(`/admin/forecast/export.csv?${query.toString()}`, {
    responseType: 'blob',
  });
  return response.data;
};

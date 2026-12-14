import api from './axios.js';

export const getInventorySummary = async () => {
  const response = await api.get('/inventory/summary');
  return response.data;
};

export const getInventoryLots = async (params = {}) => {
  const response = await api.get('/inventory/lots', { params });
  return response.data;
};

export const getInventoryLotDetail = async (lotId) => {
  const response = await api.get(`/inventory/lots/${lotId}`);
  return response.data;
};

export const dispenseInventoryLot = async (lotId, payload) => {
  const response = await api.post(`/inventory/lots/${lotId}/dispense`, payload);
  return response.data;
};

export const writeOffInventoryLot = async (lotId, payload) => {
  const response = await api.post(`/inventory/lots/${lotId}/write-off`, payload);
  return response.data;
};

export const reverseInventoryMovement = async (movementId, payload = {}) => {
  const response = await api.post(`/inventory/movements/${movementId}/reverse`, payload);
  return response.data;
};

export const downloadInventoryReport = async ({ from, to, format = 'csv' } = {}) => {
  const response = await api.get('/inventory/report', {
    params: {
      ...(from ? { from } : {}),
      ...(to ? { to } : {}),
      format,
    },
    responseType: 'blob',
  });

  const mimeType =
    format === 'pdf' ? 'application/pdf' : 'text/csv;charset=utf-8';
  const ext = format === 'pdf' ? 'pdf' : 'csv';
  const blob = new Blob([response.data], { type: mimeType });
  const url = window.URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `medibridge-inventory-report.${ext}`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.URL.revokeObjectURL(url);
};

export const getAdminInventoryOverview = async (params = {}) => {
  const response = await api.get('/admin/inventory/overview', { params });
  return response.data;
};

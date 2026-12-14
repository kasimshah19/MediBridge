import api from './axios.js';

export const getPickupByTransfer = async (transferId) => {
  const response = await api.get(`/pickups/${transferId}`);
  return response.data;
};

export const proposePickupSlots = async (transferId, payload) => {
  const response = await api.post(`/pickups/${transferId}/propose`, payload);
  return response.data;
};

export const confirmPickupSlot = async (transferId, slotId) => {
  const response = await api.post(`/pickups/${transferId}/confirm`, { slotId });
  return response.data;
};

export const declinePickupProposals = async (transferId, payload = {}) => {
  const response = await api.post(`/pickups/${transferId}/decline`, payload);
  return response.data;
};

export const reschedulePickup = async (transferId, payload = {}) => {
  const response = await api.post(`/pickups/${transferId}/reschedule`, payload);
  return response.data;
};

export const reportPickupNoShow = async (transferId, payload) => {
  const response = await api.post(`/pickups/${transferId}/no-show`, payload);
  return response.data;
};

export const getMyPickups = async (params = {}) => {
  const response = await api.get('/pickups/my', { params });
  return response.data;
};

export const downloadPickupIcs = async (transferId, transferCode = 'handover') => {
  const response = await api.get(`/pickups/${transferId}/calendar.ics`, {
    responseType: 'blob',
  });
  const blob = new Blob([response.data], { type: 'text/calendar;charset=utf-8' });
  const url = window.URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `handover-${transferCode}.ics`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.URL.revokeObjectURL(url);
};

export const getAdminPickups = async (params = {}) => {
  const response = await api.get('/admin/pickups', { params });
  return response.data;
};

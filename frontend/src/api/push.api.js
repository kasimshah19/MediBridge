import api from './axios.js';

export const subscribePush = async ({ subscription, language }) => {
  const response = await api.post('/push/subscribe', { subscription, language });
  return response.data;
};

export const unsubscribePush = async ({ endpoint, endpointHash } = {}) => {
  const response = await api.delete('/push/subscribe', {
    data: { endpoint, endpointHash },
  });
  return response.data;
};

export const listPushDevices = async (endpointHash = '') => {
  const response = await api.get('/push/devices', {
    headers: endpointHash ? { 'x-push-endpoint-hash': endpointHash } : undefined,
  });
  return response.data;
};

export const deletePushDevice = async (id) => {
  const response = await api.delete(`/push/devices/${encodeURIComponent(id)}`);
  return response.data;
};

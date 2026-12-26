import api from './api';

export const networkService = {
  async listVouchers(params = {}) {
    const { data } = await api.get('/hotspot/vouchers', { params });
    return data;
  },
  async listBatches() {
    const { data } = await api.get('/hotspot/batches');
    return data;
  },
  async generateVouchers(payload) {
    const { data } = await api.post('/hotspot/vouchers/generate', payload);
    return data;
  },
  async updateVoucherStatus(id, status) {
    const { data } = await api.patch(`/hotspot/vouchers/${id}/status`, { status });
    return data;
  },
  async listPppoeSubscribers(params = {}) {
    const { data } = await api.get('/pppoe/subscribers', { params });
    return data;
  },
  async provisionPppoe(customerId) {
    const { data } = await api.post(`/pppoe/subscribers/${customerId}/provision`);
    return data;
  },
  async togglePppoe(customerId, enabled) {
    const { data } = await api.post(`/pppoe/subscribers/${customerId}/toggle`, { enabled });
    return data;
  },
  async listSessions(params = {}) {
    const { data } = await api.get('/sessions', { params });
    return data;
  },
  async syncSessions(routerId) {
    const { data } = await api.post(`/sessions/sync/${routerId}`);
    return data;
  },
  async disconnectSession(id) {
    const { data } = await api.post(`/sessions/${id}/disconnect`);
    return data;
  },
  async listNas() {
    const { data } = await api.get('/radius/nas');
    return data;
  },
};

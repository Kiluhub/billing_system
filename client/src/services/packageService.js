import api from './api';

export const packageService = {
  async list(params = {}) {
    const { data } = await api.get('/packages', { params });
    return data;
  },
  async listAvailable() {
    const { data } = await api.get('/packages/available');
    return data;
  },
  async create(payload) {
    const { data } = await api.post('/packages', payload);
    return data;
  },
  async update(id, payload) {
    const { data } = await api.patch(`/packages/${id}`, payload);
    return data;
  },
  async remove(id) {
    const { data } = await api.delete(`/packages/${id}`);
    return data;
  },
};

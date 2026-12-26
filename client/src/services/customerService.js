import api from './api';

export const customerService = {
  async list(params = {}) {
    const { data } = await api.get('/customers', { params });
    return data;
  },
  async get(id) {
    const { data } = await api.get(`/customers/${id}`);
    return data;
  },
  async create(payload) {
    const { data } = await api.post('/customers', payload);
    return data;
  },
  async update(id, payload) {
    const { data } = await api.patch(`/customers/${id}`, payload);
    return data;
  },
  async activate(id) {
    const { data } = await api.post(`/customers/${id}/activate`);
    return data;
  },
  async suspend(id) {
    const { data } = await api.post(`/customers/${id}/suspend`);
    return data;
  },
  async disconnect(id) {
    const { data } = await api.post(`/customers/${id}/disconnect`);
    return data;
  },
  async changePackage(id, packageId) {
    const { data } = await api.post(`/customers/${id}/change-package`, { packageId });
    return data;
  },
  async remove(id) {
    const { data } = await api.delete(`/customers/${id}`);
    return data;
  },
};

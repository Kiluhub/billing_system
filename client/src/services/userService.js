import api from './api';

export const userService = {
  async list(params = {}) {
    const { data } = await api.get('/users', { params });
    return data;
  },

  async listRoles() {
    const { data } = await api.get('/users/roles');
    return data;
  },

  async create(payload) {
    const { data } = await api.post('/users', payload);
    return data;
  },

  async update(id, payload) {
    const { data } = await api.patch(`/users/${id}`, payload);
    return data;
  },

  async deactivate(id) {
    const { data } = await api.delete(`/users/${id}`);
    return data;
  },
};

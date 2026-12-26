import api from './api';

export const tenantService = {
  async getMyTenant() {
    const { data } = await api.get('/tenants/me');
    return data;
  },

  async updateMyTenant(payload) {
    const { data } = await api.patch('/tenants/me', payload);
    return data;
  },

  async getSummary() {
    const { data } = await api.get('/tenants/me/summary');
    return data;
  },
};

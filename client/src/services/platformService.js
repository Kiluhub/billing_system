import api from './api';

export const superAdminService = {
  async getMetrics() {
    const { data } = await api.get('/super-admin/metrics');
    return data;
  },
  async listTenants(params = {}) {
    const { data } = await api.get('/super-admin/tenants', { params });
    return data;
  },
  async createTenant(payload) {
    const { data } = await api.post('/super-admin/tenants', payload);
    return data;
  },
  async updateTenantStatus(id, status, reason) {
    const { data } = await api.patch(`/super-admin/tenants/${id}/status`, { status, reason });
    return data;
  },
  async assignPlan(tenantId, planId) {
    const { data } = await api.post(`/super-admin/tenants/${tenantId}/assign-plan`, { planId });
    return data;
  },
  async listPlans() {
    const { data } = await api.get('/super-admin/plans');
    return data;
  },
  async createPlan(payload) {
    const { data } = await api.post('/super-admin/plans', payload);
    return data;
  },
  async updatePlan(id, payload) {
    const { data } = await api.patch(`/super-admin/plans/${id}`, payload);
    return data;
  },
};

export const reportsService = {
  async getOverview() {
    const { data } = await api.get('/reports/overview');
    return data;
  },
};

export const paymentsService = {
  async getConfiguration() {
    const { data } = await api.get('/payments/configuration');
    return data;
  },
  async configurePayHero(payload) {
    const { data } = await api.put('/payments/configuration', payload);
    return data;
  },
  async listTransactions(params = {}) {
    const { data } = await api.get('/payments/transactions', { params });
    return data;
  },
};

export const notificationService = {
  async list() {
    const { data } = await api.get('/notifications');
    return data;
  },
  async create(payload) {
    const { data } = await api.post('/notifications', payload);
    return data;
  },
  async markRead(id) {
    const { data } = await api.patch(`/notifications/${id}/read`);
    return data;
  },
  async markAllRead() {
    const { data } = await api.post('/notifications/mark-all-read');
    return data;
  },
};

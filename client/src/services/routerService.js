import api from './api';

export const routerService = {
  async list() {
    const { data } = await api.get('/routers');
    return data;
  },
  async create(payload) {
    const { data } = await api.post('/routers', payload);
    return data;
  },
  async update(id, payload) {
    const { data } = await api.patch(`/routers/${id}`, payload);
    return data;
  },
  async generatePortalToken(id) {
    const { data } = await api.post(`/routers/${id}/portal-token`);
    return data;
  },
  async generateAgentToken(id) {
    const { data } = await api.post(`/routers/${id}/agent-token`);
    return data;
  },
  async test(id) {
    const { data } = await api.post(`/routers/${id}/test`);
    return data;
  },
  async getOperations(id) {
    const { data } = await api.get(`/routers/${id}/operations`);
    return data;
  },
  async retryOperation(opId) {
    const { data } = await api.post(`/routers/operations/${opId}/retry`);
    return data;
  },
  async remove(id) {
    const { data } = await api.delete(`/routers/${id}`);
    return data;
  },
};

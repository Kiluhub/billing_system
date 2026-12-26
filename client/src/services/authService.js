import api from './api';

export const authService = {
  async login(payload) {
    const { data } = await api.post('/auth/login', payload);
    return data;
  },

  async registerIsp(payload) {
    const { data } = await api.post('/auth/register-isp', payload);
    return data;
  },

  async getMe() {
    const { data } = await api.get('/auth/me');
    return data;
  },

  async logout(refreshToken) {
    const { data } = await api.post('/auth/logout', refreshToken ? { refreshToken } : {});
    return data;
  },

  async changePassword(payload) {
    const { data } = await api.post('/auth/change-password', payload);
    return data;
  },
};

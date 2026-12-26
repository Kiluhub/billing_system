import { createContext, useCallback, useEffect, useState } from 'react';
import { tokenStorage } from '../services/api';
import { authService } from '../services/authService';

export const AuthContext = createContext(null);

export function getHomePathForRole(roleCode) {
  switch (roleCode) {
    case 'SUPER_ADMIN':
      return '/super-admin';
    case 'CUSTOMER':
      return '/portal';
    case 'ISP_ADMIN':
    case 'ISP_STAFF':
    default:
      return '/isp';
  }
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  const loadSession = useCallback(async () => {
    const token = tokenStorage.getAccess();
    if (!token) {
      setUser(null);
      setLoading(false);
      return;
    }

    try {
      const me = await authService.getMe();
      setUser(me);
    } catch {
      tokenStorage.clear();
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSession();

    const handleSessionExpired = () => {
      setUser(null);
    };
    window.addEventListener('auth:session-expired', handleSessionExpired);
    return () => window.removeEventListener('auth:session-expired', handleSessionExpired);
  }, [loadSession]);

  const login = async (credentials) => {
    const data = await authService.login(credentials);
    tokenStorage.setTokens(data.accessToken, data.refreshToken);
    setUser(data.user);
    return data.user;
  };

  const registerIsp = async (payload) => {
    const data = await authService.registerIsp(payload);
    tokenStorage.setTokens(data.accessToken, data.refreshToken);
    setUser(data.user);
    return data.user;
  };

  const logout = async () => {
    const refreshToken = tokenStorage.getRefresh();
    try {
      if (tokenStorage.getAccess()) {
        await authService.logout(refreshToken);
      }
    } catch {
      // Clear local session regardless of network outcome
    } finally {
      tokenStorage.clear();
      setUser(null);
    }
  };

  const hasPermission = (permission) => {
    if (!user) return false;
    if (user.role?.isPlatformRole && user.permissions?.includes('PLATFORM_ADMIN')) return true;
    return Boolean(user.permissions?.includes(permission));
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        isAuthenticated: Boolean(user),
        login,
        registerIsp,
        logout,
        refreshUser: loadSession,
        hasPermission,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

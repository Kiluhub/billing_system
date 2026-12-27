import { Navigate, Route, Routes } from 'react-router-dom';
import { getHomePathForRole } from '../context/AuthContext';
import { useAuth } from '../hooks/useAuth';
import CustomerLayout from '../layouts/CustomerLayout';
import ISPLayout from '../layouts/ISPLayout';
import SuperAdminLayout from '../layouts/SuperAdminLayout';
import LoginPage from '../pages/auth/LoginPage';
import RegisterIspPage from '../pages/auth/RegisterIspPage';
import CustomerHomePage from '../pages/customer/CustomerHomePage';
import CaptivePortalPage from '../pages/customer/CaptivePortalPage';
import AuditLogsPage from '../pages/isp/AuditLogsPage';
import CustomersPage from '../pages/isp/CustomersPage';
import HotspotPage from '../pages/isp/HotspotPage';
import IspOverviewPage from '../pages/isp/IspOverviewPage';
import NotificationsPage from '../pages/isp/NotificationsPage';
import PackagesPage from '../pages/isp/PackagesPage';
import PppoePage from '../pages/isp/PppoePage';
import ReportsPage from '../pages/isp/ReportsPage';
import FinancialDashboardPage from '../pages/isp/FinancialDashboardPage';
import TransactionsPage from '../pages/isp/TransactionsPage';
import PaymentSettingsPage from '../pages/isp/PaymentSettingsPage';
import RoutersPage from '../pages/isp/RoutersPage';
import SessionsPage from '../pages/isp/SessionsPage';
import StaffUsersPage from '../pages/isp/StaffUsersPage';
import TenantSettingsPage from '../pages/isp/TenantSettingsPage';
import SuperAdminHomePage from '../pages/super-admin/SuperAdminHomePage';
import SuperAdminPlansPage from '../pages/super-admin/SuperAdminPlansPage';
import SuperAdminTenantsPage from '../pages/super-admin/SuperAdminTenantsPage';
import { ProtectedRoute } from './ProtectedRoute';

function RootRedirect() {
  const { isAuthenticated, user, loading } = useAuth();
  if (loading) return null;
  if (!isAuthenticated) return <Navigate to="/login" replace />;
  return <Navigate to={getHomePathForRole(user?.role?.code)} replace />;
}

export default function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<RootRedirect />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterIspPage />} />
      <Route path="/connect/:token" element={<CaptivePortalPage />} />

      <Route
        path="/super-admin"
        element={
          <ProtectedRoute allowedRoles={['SUPER_ADMIN']}>
            <SuperAdminLayout />
          </ProtectedRoute>
        }
      >
        <Route index element={<SuperAdminHomePage />} />
        <Route path="tenants" element={<SuperAdminTenantsPage />} />
        <Route path="plans" element={<SuperAdminPlansPage />} />
        <Route path="audit" element={<AuditLogsPage />} />
      </Route>

      <Route
        path="/isp"
        element={
          <ProtectedRoute allowedRoles={['ISP_ADMIN', 'ISP_STAFF']}>
            <ISPLayout />
          </ProtectedRoute>
        }
      >
        <Route index element={<IspOverviewPage />} />
        <Route path="customers" element={<CustomersPage />} />
        <Route path="packages" element={<PackagesPage />} />
        <Route path="routers" element={<RoutersPage />} />
        <Route path="hotspot" element={<HotspotPage />} />
        <Route path="pppoe" element={<PppoePage />} />
        <Route path="sessions" element={<SessionsPage />} />
        <Route path="reports" element={<ReportsPage />} />
        <Route path="finance" element={<FinancialDashboardPage />} />
        <Route path="payments" element={<PaymentSettingsPage />} />
        <Route path="transactions" element={<TransactionsPage />} />
        <Route path="notifications" element={<NotificationsPage />} />
        <Route path="staff" element={<StaffUsersPage />} />
        <Route path="audit" element={<AuditLogsPage />} />
        <Route path="settings" element={<TenantSettingsPage />} />
      </Route>

      <Route
        path="/portal"
        element={
          <ProtectedRoute allowedRoles={['CUSTOMER']}>
            <CustomerLayout />
          </ProtectedRoute>
        }
      >
        <Route index element={<CustomerHomePage />} />
      </Route>

      <Route path="*" element={<RootRedirect />} />
    </Routes>
  );
}

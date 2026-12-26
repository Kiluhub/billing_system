import { Navigate } from 'react-router-dom';
import { Spinner } from '../components/common/Spinner';
import { getHomePathForRole } from '../context/AuthContext';
import { useAuth } from '../hooks/useAuth';

export function ProtectedRoute({ allowedRoles, children }) {
  const { isAuthenticated, loading, user } = useAuth();

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <Spinner label="Checking session..." />
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  if (allowedRoles && !allowedRoles.includes(user?.role?.code)) {
    return <Navigate to={getHomePathForRole(user?.role?.code)} replace />;
  }

  return children;
}

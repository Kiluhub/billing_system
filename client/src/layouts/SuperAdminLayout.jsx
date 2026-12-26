import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { ShieldCheck, Building2, Layers, ScrollText, LogOut } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { BrandLogo } from '../components/common/BrandLogo';
import { Badge } from '../components/common/Badge';

const nav = [
  { to: '/super-admin', label: 'Platform Overview', icon: ShieldCheck, end: true },
  { to: '/super-admin/tenants', label: 'ISP Tenants', icon: Building2 },
  { to: '/super-admin/plans', label: 'SaaS Plans & Quotas', icon: Layers },
  { to: '/super-admin/audit', label: 'System Audit Logs', icon: ScrollText },
];

export default function SuperAdminLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  return (
    <div className="flex min-h-screen bg-slate-50">
      <aside className="hidden w-64 shrink-0 flex-col bg-slate-950 text-slate-200 lg:flex">
        <div className="flex h-16 items-center border-b border-slate-800 px-5">
          <BrandLogo dark subtitle="Platform Owner" />
        </div>

        <nav className="mt-5 flex-1 space-y-1 px-3">
          {nav.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition ${
                  isActive ? 'bg-brand-600 text-white' : 'text-slate-300 hover:bg-slate-800'
                }`
              }
            >
              <Icon className="h-4 w-4" />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>

        <div className="border-t border-slate-800 p-4">
          <div className="mb-3">
            <div className="truncate text-sm font-medium text-white">{user?.fullName}</div>
            <div className="mt-1">
              <Badge tone="amber">SUPER_ADMIN</Badge>
            </div>
          </div>
          <button
            onClick={handleLogout}
            className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign out
          </button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-16 items-center justify-between border-b border-slate-200 bg-white px-6">
          <div className="text-sm font-semibold text-slate-800">Platform Administration</div>
          <button
            onClick={handleLogout}
            className="text-xs font-medium text-slate-600 hover:text-slate-900 lg:hidden"
          >
            Sign out
          </button>
        </header>
        <main className="mx-auto w-full max-w-6xl flex-1 p-4 lg:p-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

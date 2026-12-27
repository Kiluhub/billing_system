import { useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  Users,
  UserCheck,
  Package,
  Router,
  Ticket,
  Network,
  Activity,
  BarChart3,
  Wallet,
  Receipt,
  TrendingUp,
  Bell,
  Settings,
  ScrollText,
  LogOut,
  Menu,
  X,
  Building2,
} from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { BrandLogo } from '../components/common/BrandLogo';
import { Badge } from '../components/common/Badge';

const navItems = [
  { to: '/isp', label: 'Overview', icon: LayoutDashboard, end: true },
  { to: '/isp/customers', label: 'Customers', icon: UserCheck, permission: 'CUSTOMERS_READ' },
  { to: '/isp/packages', label: 'Packages', icon: Package, permission: 'PACKAGES_READ' },
  { to: '/isp/routers', label: 'Routers', icon: Router, permission: 'ROUTERS_READ' },
  { to: '/isp/hotspot', label: 'Hotspot Vouchers', icon: Ticket, permission: 'CUSTOMERS_READ' },
  { to: '/isp/pppoe', label: 'PPPoE', icon: Network, permission: 'CUSTOMERS_READ' },
  { to: '/isp/sessions', label: 'Active Sessions', icon: Activity, permission: 'ROUTERS_READ' },
  { to: '/isp/reports', label: 'Reports', icon: BarChart3, permission: 'REPORTS_READ' },
  { to: '/isp/finance', label: 'Financial Dashboard', icon: TrendingUp, permission: 'REPORTS_READ' },
  { to: '/isp/payments', label: 'Payment Methods', icon: Wallet, permission: 'PAYMENTS_WRITE' },
  { to: '/isp/transactions', label: 'Transactions', icon: Receipt, permission: 'PAYMENTS_READ' },
  { to: '/isp/notifications', label: 'Notifications', icon: Bell, permission: 'TENANT_READ' },
  { to: '/isp/staff', label: 'Staff & Roles', icon: Users, permission: 'USERS_READ' },
  { to: '/isp/audit', label: 'Audit Logs', icon: ScrollText, permission: 'AUDIT_READ' },
  { to: '/isp/settings', label: 'ISP Settings', icon: Settings, permission: 'TENANT_READ' },
];

export default function ISPLayout() {
  const { user, logout, hasPermission } = useAuth();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const visibleNav = navItems.filter((item) => !item.permission || hasPermission(item.permission));

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  const sidebarContent = (
    <div className="flex h-full flex-col bg-slate-950 text-slate-200">
      <div className="flex h-16 items-center justify-between border-b border-slate-800 px-5">
        <BrandLogo dark subtitle="ISP Console" />
        <button
          onClick={() => setSidebarOpen(false)}
          className="rounded-md p-1 text-slate-400 hover:text-white lg:hidden"
          aria-label="Close navigation"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {user?.tenant && (
        <div className="mx-3 mt-4 rounded-lg border border-slate-800 bg-slate-900/70 px-3 py-2.5">
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <Building2 className="h-3.5 w-3.5" />
            <span>Active Workspace</span>
          </div>
          <div className="mt-0.5 truncate text-sm font-semibold text-white">{user.tenant.name}</div>
          <div className="mt-1 flex items-center justify-between">
            <span className="text-[11px] text-slate-400">/{user.tenant.slug}</span>
            <Badge tone={user.tenant.status === 'ACTIVE' ? 'green' : 'amber'}>
              {user.tenant.status}
            </Badge>
          </div>
        </div>
      )}

      <nav className="mt-4 flex-1 space-y-0.5 overflow-y-auto px-3 pb-4">
        {visibleNav.map(({ to, label, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            onClick={() => setSidebarOpen(false)}
            className={({ isActive }) =>
              `flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition ${
                isActive
                  ? 'bg-brand-600 text-white shadow-sm'
                  : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
              }`
            }
          >
            <Icon className="h-4 w-4 shrink-0" />
            <span>{label}</span>
          </NavLink>
        ))}
      </nav>

      <div className="border-t border-slate-800 p-4">
        <div className="mb-3 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="truncate text-sm font-medium text-white">{user?.fullName}</div>
            <div className="truncate text-xs text-slate-400">{user?.email}</div>
          </div>
          <Badge tone="blue">{user?.role?.code}</Badge>
        </div>
        <button
          onClick={handleLogout}
          className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-medium text-slate-200 transition hover:bg-slate-800"
        >
          <LogOut className="h-3.5 w-3.5" />
          Sign out
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-slate-50">
      <aside className="hidden w-64 shrink-0 lg:block">{sidebarContent}</aside>

      {sidebarOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div className="fixed inset-0 bg-slate-900/60" onClick={() => setSidebarOpen(false)} />
          <aside className="relative z-50 w-64 max-w-[85vw]">{sidebarContent}</aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-slate-200 bg-white px-4 lg:px-8">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setSidebarOpen(true)}
              className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden"
              aria-label="Open navigation"
            >
              <Menu className="h-5 w-5" />
            </button>
            <span className="text-sm font-medium text-slate-600">
              {user?.tenant?.name || 'ISP Dashboard'}
            </span>
          </div>
          <div className="text-xs text-slate-500">Billing & Payments</div>
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 p-4 lg:p-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

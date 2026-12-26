import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Users, Router, Package, UserCheck, Activity, ArrowRight } from 'lucide-react';
import { Alert } from '../../components/common/Alert';
import { Badge } from '../../components/common/Badge';
import { Spinner } from '../../components/common/Spinner';
import { extractApiError } from '../../services/api';
import { reportsService } from '../../services/platformService';
import { tenantService } from '../../services/tenantService';

function StatCard({ label, value, icon: Icon, to }) {
  const inner = (
    <div className="card p-5 transition hover:border-brand-200 hover:shadow">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</span>
        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-50 text-brand-600">
          <Icon className="h-4 w-4" />
        </div>
      </div>
      <div className="mt-3 flex items-baseline justify-between">
        <span className="text-2xl font-bold text-slate-900">{value}</span>
        {to && <ArrowRight className="h-4 w-4 text-slate-400" />}
      </div>
    </div>
  );
  return to ? <Link to={to}>{inner}</Link> : inner;
}

export default function IspOverviewPage() {
  const [tenant, setTenant] = useState(null);
  const [summary, setSummary] = useState(null);
  const [ops, setOps] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    Promise.all([
      tenantService.getMyTenant(),
      tenantService.getSummary(),
      reportsService.getOverview().catch(() => null),
    ])
      .then(([t, s, r]) => {
        if (!active) return;
        setTenant(t);
        setSummary(s);
        setOps(r);
      })
      .catch((err) => active && setError(extractApiError(err, 'Failed to load dashboard')))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, []);

  if (loading) return <Spinner label="Loading ISP dashboard..." />;
  if (error) return <Alert variant="error">{error}</Alert>;

  const counts = summary?.counts || {};
  const plan = tenant?.activePlanSubscription;
  const activeSessions =
    (ops?.activeSessionsByType?.HOTSPOT || 0) + (ops?.activeSessionsByType?.PPPOE || 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">{tenant?.name}</h1>
          <p className="mt-1 text-sm text-slate-500">
            /{tenant?.slug} • {tenant?.timezone}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge tone={tenant?.status === 'ACTIVE' ? 'green' : 'amber'}>{tenant?.status}</Badge>
          {plan && <Badge tone="blue">{plan.planNameSnapshot}</Badge>}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <StatCard label="Customers" value={counts.customers ?? 0} icon={UserCheck} to="/isp/customers" />
        <StatCard label="Active Routers" value={counts.routers ?? 0} icon={Router} to="/isp/routers" />
        <StatCard label="Active Packages" value={counts.activePackages ?? 0} icon={Package} to="/isp/packages" />
        <StatCard label="Live Sessions" value={activeSessions} icon={Activity} to="/isp/sessions" />
        <StatCard label="Active Staff" value={counts.activeUsers ?? 0} icon={Users} to="/isp/staff" />
        <StatCard
          label="Pending Router Ops"
          value={(ops?.routerOperationsByStatus?.PENDING || 0) + (ops?.routerOperationsByStatus?.RETRYING || 0)}
          icon={Router}
          to="/isp/routers"
        />
      </div>

      {plan && (
        <div className="card p-5">
          <h2 className="text-sm font-semibold text-slate-900">Workspace Quotas ({plan.planNameSnapshot})</h2>
          <div className="mt-3 grid gap-4 text-sm sm:grid-cols-3">
            <div>
              <span className="text-slate-500">Routers</span>
              <div className="font-semibold text-slate-900">
                {counts.routers ?? 0} / {plan.maxRoutersSnap}
              </div>
            </div>
            <div>
              <span className="text-slate-500">Customers</span>
              <div className="font-semibold text-slate-900">
                {counts.customers ?? 0} / {plan.maxCustomersSnap}
              </div>
            </div>
            <div>
              <span className="text-slate-500">Staff Accounts</span>
              <div className="font-semibold text-slate-900">
                {counts.activeUsers ?? 0} / {plan.maxStaffSnap}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

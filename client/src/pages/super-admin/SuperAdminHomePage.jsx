import { useEffect, useState } from 'react';
import { Building2, Users, Router, Activity } from 'lucide-react';
import { Alert } from '../../components/common/Alert';
import { Badge } from '../../components/common/Badge';
import { Spinner } from '../../components/common/Spinner';
import { extractApiError } from '../../services/api';
import { superAdminService } from '../../services/platformService';

function MetricCard({ label, value, sub, icon: Icon }) {
  return (
    <div className="card p-5">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</span>
        <Icon className="h-4 w-4 text-brand-600" />
      </div>
      <div className="mt-3 text-2xl font-bold text-slate-900">{value}</div>
      {sub && <div className="mt-1 text-xs text-slate-500">{sub}</div>}
    </div>
  );
}

export default function SuperAdminHomePage() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    superAdminService
      .getMetrics()
      .then(setData)
      .catch((err) => setError(extractApiError(err, 'Failed to load platform metrics')))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <Spinner label="Loading platform overview..." />;
  if (error) return <Alert variant="error">{error}</Alert>;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Platform Overview</h1>
        <p className="mt-1 text-sm text-slate-500">
          Real-time multi-tenant operational metrics across all registered ISPs (billing excluded).
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <MetricCard
          label="Total ISPs"
          value={data.tenants.total}
          sub={`${data.tenants.active} active • ${data.tenants.suspended} suspended`}
          icon={Building2}
        />
        <MetricCard
          label="Total Customers"
          value={data.platform.totalCustomers}
          sub={`${data.platform.totalUsers} total platform/staff users`}
          icon={Users}
        />
        <MetricCard
          label="MikroTik Routers"
          value={data.platform.totalRouters}
          sub={`${data.platform.onlineRouters} online`}
          icon={Router}
        />
        <MetricCard
          label="Live Sessions"
          value={data.platform.activeSessions}
          sub={`${data.platform.pendingRouterOperations} queued/failed ops`}
          icon={Activity}
        />
      </div>

      <div className="card overflow-hidden">
        <div className="border-b border-slate-200 px-5 py-3">
          <h2 className="text-sm font-semibold text-slate-900">Recent Platform Activity</h2>
        </div>
        <div className="divide-y divide-slate-100">
          {(data.recentActivity || []).map((a) => (
            <div key={a.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-xs">
              <div className="flex items-center gap-2">
                <Badge tone="blue">{a.action}</Badge>
                <span className="font-medium text-slate-800">{a.entityType}</span>
                {a.tenant && <span className="text-slate-500">• {a.tenant.name}</span>}
              </div>
              <span className="text-slate-400">
                {a.actor?.email || 'System'} • {new Date(a.createdAt).toLocaleString()}
              </span>
            </div>
          ))}
          {(!data.recentActivity || data.recentActivity.length === 0) && (
            <div className="p-6 text-center text-xs text-slate-500">No recent activity logged.</div>
          )}
        </div>
      </div>
    </div>
  );
}

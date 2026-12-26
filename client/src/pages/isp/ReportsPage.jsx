import { useEffect, useState } from 'react';
import { Alert } from '../../components/common/Alert';
import { Spinner } from '../../components/common/Spinner';
import { extractApiError } from '../../services/api';
import { reportsService } from '../../services/platformService';

function BreakdownCard({ title, data }) {
  const entries = Object.entries(data || {});
  const total = entries.reduce((sum, [, count]) => sum + count, 0);

  return (
    <div className="card p-5 space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold text-slate-900">{title}</h2>
        <span className="text-xs font-medium text-slate-500">Total: {total}</span>
      </div>
      {entries.length === 0 ? (
        <p className="text-xs text-slate-400">No data recorded yet.</p>
      ) : (
        <div className="space-y-2">
          {entries.map(([key, count]) => {
            const pct = total > 0 ? Math.round((count / total) * 100) : 0;
            return (
              <div key={key} className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="font-medium text-slate-700">{key}</span>
                  <span className="text-slate-500">
                    {count} ({pct}%)
                  </span>
                </div>
                <div className="h-2 rounded-full bg-slate-100">
                  <div
                    className="h-2 rounded-full bg-brand-600 transition-all"
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function ReportsPage() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    reportsService
      .getOverview()
      .then(setData)
      .catch((err) => setError(extractApiError(err, 'Failed to load operational reports')))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <Spinner label="Loading reports..." />;
  if (error) return <Alert variant="error">{error}</Alert>;

  const signups = data?.customerSignupsLast30Days || [];
  const maxSignup = Math.max(...signups.map((s) => s.count), 1);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Operational Reports</h1>
        <p className="mt-1 text-sm text-slate-500">
          Real-time subscriber, router, voucher, and session analytics (billing reports excluded).
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        <BreakdownCard title="Customers by Status" data={data?.customersByStatus} />
        <BreakdownCard title="Customers by Connection" data={data?.customersByType} />
        <BreakdownCard title="Routers by Health" data={data?.routersByStatus} />
        <BreakdownCard title="Hotspot Vouchers" data={data?.vouchersByStatus} />
        <BreakdownCard title="Router Operation Queue" data={data?.routerOperationsByStatus} />
        <BreakdownCard title="Active Sessions by Type" data={data?.activeSessionsByType} />
      </div>

      <div className="card p-5">
        <h2 className="text-sm font-semibold text-slate-900">
          Customer Signups (Last 30 Days)
        </h2>
        {signups.length === 0 ? (
          <p className="mt-3 text-xs text-slate-400">No customer signups in the last 30 days.</p>
        ) : (
          <div className="mt-4 flex h-40 items-end gap-2">
            {signups.map((day) => (
              <div key={day.date} className="flex flex-1 flex-col items-center gap-1">
                <span className="text-[10px] font-medium text-slate-600">{day.count}</span>
                <div
                  className="w-full rounded-t bg-brand-600"
                  style={{ height: `${Math.max((day.count / maxSignup) * 110, 6)}px` }}
                  title={`${day.date}: ${day.count}`}
                />
                <span className="text-[9px] text-slate-400">{day.date.slice(5)}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

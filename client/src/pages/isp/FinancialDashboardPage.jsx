import { useEffect, useState } from 'react';
import { Activity, Banknote, CheckCircle2, Users } from 'lucide-react';
import { Alert } from '../../components/common/Alert';
import { Spinner } from '../../components/common/Spinner';
import { extractApiError } from '../../services/api';
import { reportsService } from '../../services/platformService';

const money = (value) => `KES ${Number(value || 0).toLocaleString('en-KE', { maximumFractionDigits: 2 })}`;

function Metric({ title, value, icon: Icon, detail }) {
  return (
    <div className="card p-5">
      <div className="flex items-center justify-between">
        <span className="text-sm text-slate-500">{title}</span>
        <span className="rounded-lg bg-brand-50 p-2 text-brand-600"><Icon className="h-5 w-5" /></span>
      </div>
      <div className="mt-3 text-2xl font-bold text-slate-900">{value}</div>
      <p className="mt-1 text-xs text-slate-500">{detail}</p>
    </div>
  );
}

function DailyBars({ data = [], valueKey, title, format = (v) => v }) {
  const max = Math.max(1, ...data.map((d) => Number(d[valueKey] || 0)));
  return (
    <section className="card p-5">
      <h2 className="font-semibold text-slate-900">{title}</h2>
      <p className="mt-1 text-xs text-slate-500">Daily totals for the last 30 days</p>
      <div className="mt-5 flex h-44 items-end gap-1 overflow-hidden">
        {data.map((item) => {
          const value = Number(item[valueKey] || 0);
          return (
            <div key={item.date} title={`${item.date}: ${format(value)}`}
              className="group flex h-full min-w-0 flex-1 items-end">
              <div className="w-full rounded-t-sm bg-brand-500 transition hover:bg-brand-700"
                style={{ height: `${Math.max(value > 0 ? 3 : 0, (value / max) * 100)}%` }} />
            </div>
          );
        })}
      </div>
      <div className="mt-2 flex justify-between text-[10px] text-slate-400">
        <span>{data[0]?.date || ''}</span><span>{data[data.length - 1]?.date || ''}</span>
      </div>
    </section>
  );
}

export default function FinancialDashboardPage() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    reportsService.getFinancial()
      .then(setData)
      .catch((err) => setError(extractApiError(err, 'Could not load financial reports')))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <Spinner label="Loading financial dashboard..." />;
  if (error) return <Alert variant="error">{error}</Alert>;

  const statuses = data?.paymentStatuses || {};
  const signups = data?.dailySignups || [];
  const signupTotal = signups.reduce((sum, day) => sum + Number(day.count || 0), 0);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Financial Dashboard</h1>
        <p className="mt-1 text-sm text-slate-500">Revenue and subscriber trends based on recorded transactions.</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Metric title="Revenue (30 days)" value={money(data?.revenueLast30Days)} icon={Banknote} detail="Verified completed payments" />
        <Metric title="Lifetime Revenue" value={money(data?.lifetimeRevenue)} icon={Activity} detail="All completed payments" />
        <Metric title="Completed Payments" value={data?.completedPayments || 0} icon={CheckCircle2} detail="Verified transactions" />
        <Metric title="New Customers (30 days)" value={signupTotal} icon={Users} detail="New customer records" />
      </div>

      <div className="grid gap-5 xl:grid-cols-2">
        <DailyBars data={data?.dailyRevenue} valueKey="amountKes" title="Daily Revenue" format={money} />
        <DailyBars data={signups} valueKey="count" title="New Customer Growth" />
      </div>

      <section className="card p-5">
        <h2 className="font-semibold text-slate-900">Transaction Status Summary</h2>
        <div className="mt-4 grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {['COMPLETED', 'PROCESSING', 'PENDING', 'FAILED', 'CANCELLED', 'REFUNDED'].map((status) => (
            <div key={status} className="rounded-lg bg-slate-50 p-3">
              <div className="text-xs text-slate-500">{status}</div>
              <div className="mt-1 text-xl font-bold text-slate-900">{statuses[status] || 0}</div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

import { useCallback, useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import { Alert } from '../../components/common/Alert';
import { Badge } from '../../components/common/Badge';
import { Button } from '../../components/common/Button';
import { Input } from '../../components/common/Input';
import { Spinner } from '../../components/common/Spinner';
import { extractApiError } from '../../services/api';
import { superAdminService } from '../../services/platformService';

const EMPTY = {
  code: '',
  name: '',
  description: '',
  priceMonthlyKes: '0',
  priceAnnualKes: '0',
  maxRouters: '5',
  maxCustomers: '500',
  maxStaff: '5',
};

export default function SuperAdminPlansPage() {
  const [plans, setPlans] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState(EMPTY);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await superAdminService.listPlans();
      setPlans(res.items || []);
    } catch (err) {
      setError(extractApiError(err, 'Failed to load plans'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleCreate = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    setSuccess('');
    try {
      await superAdminService.createPlan({
        code: form.code.trim().toUpperCase(),
        name: form.name.trim(),
        description: form.description.trim() || undefined,
        priceMonthlyKes: Number(form.priceMonthlyKes),
        priceAnnualKes: Number(form.priceAnnualKes),
        maxRouters: Number(form.maxRouters),
        maxCustomers: Number(form.maxCustomers),
        maxStaff: Number(form.maxStaff),
        modules: ['HOTSPOT', 'PPPOE', 'RADIUS', 'REPORTS'],
      });
      setSuccess('SaaS plan created.');
      setForm(EMPTY);
      setShowCreate(false);
      await load();
    } catch (err) {
      setError(extractApiError(err, 'Failed to create plan'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">SaaS Plans &amp; Quotas</h1>
          <p className="mt-1 text-sm text-slate-500">
            Configure resource limits for ISP tenants (payment collection excluded).
          </p>
        </div>
        <Button onClick={() => setShowCreate((v) => !v)}>
          <Plus className="h-4 w-4" />
          {showCreate ? 'Cancel' : 'New Plan'}
        </Button>
      </div>

      {error && <Alert variant="error">{error}</Alert>}
      {success && <Alert variant="success">{success}</Alert>}

      {showCreate && (
        <form onSubmit={handleCreate} className="card space-y-4 p-5">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Input
              id="pl-code"
              label="Code"
              required
              placeholder="GROWTH"
              value={form.code}
              onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })}
            />
            <Input
              id="pl-name"
              label="Name"
              required
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
            <Input
              id="pl-mr"
              label="Max Routers"
              type="number"
              min="1"
              required
              value={form.maxRouters}
              onChange={(e) => setForm({ ...form, maxRouters: e.target.value })}
            />
            <Input
              id="pl-mc"
              label="Max Customers"
              type="number"
              min="1"
              required
              value={form.maxCustomers}
              onChange={(e) => setForm({ ...form, maxCustomers: e.target.value })}
            />
            <Input
              id="pl-ms"
              label="Max Staff"
              type="number"
              min="1"
              required
              value={form.maxStaff}
              onChange={(e) => setForm({ ...form, maxStaff: e.target.value })}
            />
            <Input
              id="pl-pm"
              label="Monthly Ref (KES)"
              type="number"
              min="0"
              value={form.priceMonthlyKes}
              onChange={(e) => setForm({ ...form, priceMonthlyKes: e.target.value })}
            />
            <Input
              id="pl-pa"
              label="Annual Ref (KES)"
              type="number"
              min="0"
              value={form.priceAnnualKes}
              onChange={(e) => setForm({ ...form, priceAnnualKes: e.target.value })}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setShowCreate(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={saving}>
              Create plan
            </Button>
          </div>
        </form>
      )}

      {loading ? (
        <Spinner label="Loading SaaS plans..." />
      ) : (
        <div className="grid gap-4 md:grid-cols-3">
          {plans.map((p) => (
            <div key={p.id} className="card flex flex-col justify-between p-5">
              <div>
                <div className="flex items-center justify-between">
                  <h2 className="text-lg font-bold text-slate-900">{p.name}</h2>
                  <Badge tone={p.isActive ? 'green' : 'slate'}>{p.code}</Badge>
                </div>
                {p.description && <p className="mt-1 text-xs text-slate-500">{p.description}</p>}
                <dl className="mt-4 space-y-2 text-sm">
                  <div className="flex justify-between">
                    <dt className="text-slate-500">Max Routers</dt>
                    <dd className="font-semibold text-slate-900">{p.maxRouters}</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-slate-500">Max Customers</dt>
                    <dd className="font-semibold text-slate-900">{p.maxCustomers}</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-slate-500">Max Staff</dt>
                    <dd className="font-semibold text-slate-900">{p.maxStaff}</dd>
                  </div>
                </dl>
              </div>
              <div className="mt-4 border-t border-slate-100 pt-3 text-xs text-slate-500">
                {p._count?.tenantSubscriptions ?? 0} tenant assignment(s)
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

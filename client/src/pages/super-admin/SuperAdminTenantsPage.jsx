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
  businessName: '',
  slug: '',
  contactEmail: '',
  contactPhone: '',
  adminName: '',
  password: '',
  planId: '',
};

export default function SuperAdminTenantsPage() {
  const [tenants, setTenants] = useState([]);
  const [plans, setPlans] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState(EMPTY);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [tRes, pRes] = await Promise.all([
        superAdminService.listTenants({ limit: 50 }),
        superAdminService.listPlans(),
      ]);
      setTenants(tRes.items || []);
      setPlans(pRes.items || []);
    } catch (err) {
      setError(extractApiError(err, 'Failed to load tenants'));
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
      await superAdminService.createTenant({
        ...form,
        slug: form.slug.trim() || undefined,
        contactPhone: form.contactPhone.trim() || undefined,
        planId: form.planId || undefined,
      });
      setSuccess('ISP tenant created.');
      setForm(EMPTY);
      setShowCreate(false);
      await load();
    } catch (err) {
      setError(extractApiError(err, 'Failed to create tenant'));
    } finally {
      setSaving(false);
    }
  };

  const setStatus = async (t, status) => {
    setError('');
    setSuccess('');
    try {
      await superAdminService.updateTenantStatus(t.id, status);
      setSuccess(`${t.name} status set to ${status}.`);
      await load();
    } catch (err) {
      setError(extractApiError(err, 'Failed to update status'));
    }
  };

  const assignPlan = async (tenantId, planId) => {
    if (!planId) return;
    try {
      await superAdminService.assignPlan(tenantId, planId);
      setSuccess('Tenant plan quota updated.');
      await load();
    } catch (err) {
      setError(extractApiError(err, 'Failed to assign plan'));
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">ISP Tenants</h1>
          <p className="mt-1 text-sm text-slate-500">
            Register, activate, suspend, and assign resource plan quotas for all ISPs.
          </p>
        </div>
        <Button onClick={() => setShowCreate((v) => !v)}>
          <Plus className="h-4 w-4" />
          {showCreate ? 'Cancel' : 'Register ISP'}
        </Button>
      </div>

      {error && <Alert variant="error">{error}</Alert>}
      {success && <Alert variant="success">{success}</Alert>}

      {showCreate && (
        <form onSubmit={handleCreate} className="card space-y-4 p-5">
          <h2 className="text-base font-semibold text-slate-900">Register New ISP Tenant</h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Input
              id="t-name"
              label="Business Name"
              required
              value={form.businessName}
              onChange={(e) => setForm({ ...form, businessName: e.target.value })}
            />
            <Input
              id="t-slug"
              label="Slug (optional)"
              value={form.slug}
              onChange={(e) => setForm({ ...form, slug: e.target.value })}
            />
            <Input
              id="t-admin"
              label="Admin Name"
              required
              value={form.adminName}
              onChange={(e) => setForm({ ...form, adminName: e.target.value })}
            />
            <Input
              id="t-email"
              label="Admin Email"
              type="email"
              required
              value={form.contactEmail}
              onChange={(e) => setForm({ ...form, contactEmail: e.target.value })}
            />
            <Input
              id="t-pass"
              label="Initial Password"
              type="password"
              required
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
            />
            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">Initial Plan</label>
              <select
                value={form.planId}
                onChange={(e) => setForm({ ...form, planId: e.target.value })}
                className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="">Default (Starter)</option>
                {plans.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setShowCreate(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={saving}>
              Create tenant
            </Button>
          </div>
        </form>
      )}

      <div className="card overflow-hidden">
        {loading ? (
          <Spinner label="Loading tenants..." />
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3">ISP</th>
                  <th className="px-4 py-3">Counts (U/C/R)</th>
                  <th className="px-4 py-3">Plan Quota</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {tenants.map((t) => (
                  <tr key={t.id}>
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-900">{t.name}</div>
                      <div className="text-xs text-slate-500">
                        /{t.slug} • {t.contactEmail}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      {t._count?.users ?? 0} / {t._count?.customers ?? 0} /{' '}
                      {t._count?.routers ?? 0}
                    </td>
                    <td className="px-4 py-3">
                      <select
                        defaultValue=""
                        onChange={(e) => assignPlan(t.id, e.target.value)}
                        className="rounded border border-slate-200 bg-white px-2 py-1 text-xs"
                      >
                        <option value="">
                          {t.currentPlan?.planNameSnapshot || 'Assign plan...'}
                        </option>
                        {plans.map((p) => (
                          <option key={p.id} value={p.id}>
                            Switch to {p.name}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-4 py-3">
                      <Badge
                        tone={
                          t.status === 'ACTIVE'
                            ? 'green'
                            : t.status === 'SUSPENDED'
                              ? 'red'
                              : 'amber'
                        }
                      >
                        {t.status}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-right">
                      {t.status === 'ACTIVE' ? (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="text-red-600"
                          onClick={() => setStatus(t, 'SUSPENDED')}
                        >
                          Suspend
                        </Button>
                      ) : (
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => setStatus(t, 'ACTIVE')}
                        >
                          Activate
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
                {tenants.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                      No ISP tenants registered yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

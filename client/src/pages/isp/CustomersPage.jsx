import { useCallback, useEffect, useState } from 'react';
import { UserPlus, Play, Pause, WifiOff } from 'lucide-react';
import { Alert } from '../../components/common/Alert';
import { Badge } from '../../components/common/Badge';
import { Button } from '../../components/common/Button';
import { Input } from '../../components/common/Input';
import { Spinner } from '../../components/common/Spinner';
import { useAuth } from '../../hooks/useAuth';
import { extractApiError } from '../../services/api';
import { customerService } from '../../services/customerService';
import { packageService } from '../../services/packageService';
import { routerService } from '../../services/routerService';

const EMPTY = {
  fullName: '',
  phone: '',
  email: '',
  location: '',
  username: '',
  connectionPassword: '',
  connectionType: 'PPPOE',
  routerId: '',
  packageId: '',
};

const STATUS_TONE = {
  ACTIVE: 'green',
  PENDING: 'amber',
  SUSPENDED: 'red',
  DISCONNECTED: 'slate',
  CANCELLED: 'slate',
};

export default function CustomersPage() {
  const { hasPermission } = useAuth();
  const canWrite = hasPermission('CUSTOMERS_WRITE');

  const [customers, setCustomers] = useState([]);
  const [routers, setRouters] = useState([]);
  const [packages, setPackages] = useState([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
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
      const [custRes, routerRes, pkgRes] = await Promise.all([
        customerService.list({
          limit: 50,
          ...(search.trim() ? { search: search.trim() } : {}),
          ...(statusFilter ? { status: statusFilter } : {}),
        }),
        routerService.list().catch(() => ({ items: [] })),
        packageService.list({ isActive: true }).catch(() => ({ items: [] })),
      ]);
      setCustomers(custRes.items || []);
      setRouters(routerRes.items || []);
      setPackages(pkgRes.items || []);
    } catch (err) {
      setError(extractApiError(err, 'Failed to load customers'));
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter]);

  useEffect(() => {
    load();
  }, [load]);

  const handleCreate = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    setSuccess('');
    try {
      await customerService.create({
        fullName: form.fullName.trim(),
        phone: form.phone.trim(),
        email: form.email.trim() || undefined,
        location: form.location.trim() || undefined,
        username: form.username.trim(),
        connectionPassword: form.connectionPassword || undefined,
        connectionType: form.connectionType,
        routerId: form.routerId || undefined,
        packageId: form.packageId || undefined,
      });
      setSuccess('Customer created and provisioning queued if router assigned.');
      setForm(EMPTY);
      setShowCreate(false);
      await load();
    } catch (err) {
      setError(extractApiError(err, 'Failed to create customer'));
    } finally {
      setSaving(false);
    }
  };

  const runAction = async (fn, label) => {
    setError('');
    setSuccess('');
    try {
      await fn();
      setSuccess(label);
      await load();
    } catch (err) {
      setError(extractApiError(err, 'Action failed'));
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Customers</h1>
          <p className="mt-1 text-sm text-slate-500">
            Manage Hotspot and PPPoE subscribers, router assignments, and account status.
          </p>
        </div>
        {canWrite && (
          <Button onClick={() => setShowCreate((v) => !v)}>
            <UserPlus className="h-4 w-4" />
            {showCreate ? 'Cancel' : 'Add Customer'}
          </Button>
        )}
      </div>

      {error && <Alert variant="error">{error}</Alert>}
      {success && <Alert variant="success">{success}</Alert>}

      {showCreate && (
        <form onSubmit={handleCreate} className="card space-y-4 p-5">
          <h2 className="text-base font-semibold text-slate-900">Register Customer</h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Input
              id="c-name"
              label="Full Name"
              required
              value={form.fullName}
              onChange={(e) => setForm({ ...form, fullName: e.target.value })}
            />
            <Input
              id="c-phone"
              label="Phone Number"
              required
              placeholder="+254712345678"
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
            />
            <Input
              id="c-email"
              label="Email (optional)"
              type="email"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
            />
            <Input
              id="c-user"
              label="Router Username"
              required
              value={form.username}
              onChange={(e) => setForm({ ...form, username: e.target.value })}
            />
            <Input
              id="c-pass"
              label="Connection Password"
              type="password"
              hint="Stored encrypted (AES-256-GCM)"
              value={form.connectionPassword}
              onChange={(e) => setForm({ ...form, connectionPassword: e.target.value })}
            />
            <Input
              id="c-loc"
              label="Location (optional)"
              value={form.location}
              onChange={(e) => setForm({ ...form, location: e.target.value })}
            />
            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">Connection Type</label>
              <select
                value={form.connectionType}
                onChange={(e) => setForm({ ...form, connectionType: e.target.value })}
                className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="PPPOE">PPPoE</option>
                <option value="HOTSPOT">Hotspot</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">Assigned Router</label>
              <select
                value={form.routerId}
                onChange={(e) => setForm({ ...form, routerId: e.target.value })}
                className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="">None yet</option>
                {routers.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name} ({r.host})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">Assigned Package</label>
              <select
                value={form.packageId}
                onChange={(e) => setForm({ ...form, packageId: e.target.value })}
                className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="">None yet</option>
                {packages.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.connectionType})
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
              Save customer
            </Button>
          </div>
        </form>
      )}

      <div className="flex flex-wrap gap-3">
        <input
          placeholder="Search name, username, phone..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm sm:w-72"
        />
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
        >
          <option value="">All statuses</option>
          <option value="ACTIVE">Active</option>
          <option value="PENDING">Pending</option>
          <option value="SUSPENDED">Suspended</option>
          <option value="DISCONNECTED">Disconnected</option>
          <option value="CANCELLED">Cancelled</option>
        </select>
      </div>

      <div className="card overflow-hidden">
        {loading ? (
          <Spinner label="Loading customers..." />
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3">Customer</th>
                  <th className="px-4 py-3">Username</th>
                  <th className="px-4 py-3">Router / Package</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3">Status</th>
                  {canWrite && <th className="px-4 py-3 text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {customers.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-900">{c.fullName}</div>
                      <div className="text-xs text-slate-500">{c.phone}</div>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-700">{c.username}</td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      <div>{c.router?.name || 'No router'}</div>
                      <div className="text-slate-400">{c.package?.name || 'No package'}</div>
                    </td>
                    <td className="px-4 py-3">
                      <Badge tone={c.connectionType === 'PPPOE' ? 'blue' : 'amber'}>
                        {c.connectionType}
                      </Badge>
                    </td>
                    <td className="px-4 py-3">
                      <Badge tone={STATUS_TONE[c.status] || 'slate'}>{c.status}</Badge>
                    </td>
                    {canWrite && (
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          {c.status !== 'ACTIVE' && (
                            <Button
                              variant="ghost"
                              size="sm"
                              title="Activate"
                              onClick={() =>
                                runAction(
                                  () => customerService.activate(c.id),
                                  `${c.fullName} activated.`,
                                )
                              }
                            >
                              <Play className="h-3.5 w-3.5 text-emerald-600" />
                            </Button>
                          )}
                          {c.status === 'ACTIVE' && (
                            <Button
                              variant="ghost"
                              size="sm"
                              title="Suspend"
                              onClick={() =>
                                runAction(
                                  () => customerService.suspend(c.id),
                                  `${c.fullName} suspended.`,
                                )
                              }
                            >
                              <Pause className="h-3.5 w-3.5 text-amber-600" />
                            </Button>
                          )}
                          <Button
                            variant="ghost"
                            size="sm"
                            title="Disconnect session"
                            onClick={() =>
                              runAction(
                                () => customerService.disconnect(c.id),
                                `${c.fullName} disconnected.`,
                              )
                            }
                          >
                            <WifiOff className="h-3.5 w-3.5 text-slate-600" />
                          </Button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
                {customers.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                      No customers found.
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

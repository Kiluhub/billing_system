import { useCallback, useEffect, useState } from 'react';
import { Ticket } from 'lucide-react';
import { Alert } from '../../components/common/Alert';
import { Badge } from '../../components/common/Badge';
import { Button } from '../../components/common/Button';
import { Input } from '../../components/common/Input';
import { Spinner } from '../../components/common/Spinner';
import { useAuth } from '../../hooks/useAuth';
import { extractApiError } from '../../services/api';
import { networkService } from '../../services/networkService';
import { packageService } from '../../services/packageService';
import { routerService } from '../../services/routerService';

const STATUS_TONE = {
  UNUSED: 'green',
  ACTIVE: 'blue',
  USED: 'slate',
  EXPIRED: 'amber',
  DISABLED: 'red',
};

export default function HotspotPage() {
  const { hasPermission } = useAuth();
  const canWrite = hasPermission('CUSTOMERS_WRITE');

  const [vouchers, setVouchers] = useState([]);
  const [packages, setPackages] = useState([]);
  const [routers, setRouters] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [form, setForm] = useState({
    packageId: '',
    routerId: '',
    quantity: '10',
    prefix: 'WIFI',
    syncToRouter: false,
  });
  const [generating, setGenerating] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [vRes, pRes, rRes] = await Promise.all([
        networkService.listVouchers({ limit: 50 }),
        packageService.list({ connectionType: 'HOTSPOT', isActive: true }),
        routerService.list().catch(() => ({ items: [] })),
      ]);
      setVouchers(vRes.items || []);
      setPackages(pRes.items || []);
      setRouters(rRes.items || []);
      setForm((prev) => ({
        ...prev,
        packageId: prev.packageId || pRes.items?.[0]?.id || '',
      }));
    } catch (err) {
      setError(extractApiError(err, 'Failed to load hotspot vouchers'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleGenerate = async (e) => {
    e.preventDefault();
    setGenerating(true);
    setError('');
    setSuccess('');
    try {
      const res = await networkService.generateVouchers({
        packageId: form.packageId,
        routerId: form.routerId || undefined,
        quantity: Number(form.quantity),
        prefix: form.prefix.trim() || undefined,
        syncToRouter: form.syncToRouter && Boolean(form.routerId),
      });
      setSuccess(
        `Generated ${res.quantity} vouchers (Batch ${res.batchRef})${res.queuedRouterSync ? ' and queued router sync.' : '.'}`,
      );
      await load();
    } catch (err) {
      setError(extractApiError(err, 'Failed to generate vouchers'));
    } finally {
      setGenerating(false);
    }
  };

  const toggleStatus = async (v) => {
    try {
      const next = v.status === 'DISABLED' ? 'UNUSED' : 'DISABLED';
      await networkService.updateVoucherStatus(v.id, next);
      await load();
    } catch (err) {
      setError(extractApiError(err, 'Failed to update voucher'));
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Hotspot Vouchers</h1>
        <p className="mt-1 text-sm text-slate-500">
          Generate cryptographically random voucher batches linked to Hotspot packages.
        </p>
      </div>

      {error && <Alert variant="error">{error}</Alert>}
      {success && <Alert variant="success">{success}</Alert>}

      {canWrite && (
        <form onSubmit={handleGenerate} className="card space-y-4 p-5">
          <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
            <Ticket className="h-4 w-4 text-brand-600" />
            Generate Voucher Batch
          </h2>
          {packages.length === 0 ? (
            <Alert variant="info">
              Create at least one active <strong>HOTSPOT</strong> package first before generating
              vouchers.
            </Alert>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <label className="mb-1 block text-sm font-medium text-slate-700">
                  Hotspot Package
                </label>
                <select
                  required
                  value={form.packageId}
                  onChange={(e) => setForm({ ...form, packageId: e.target.value })}
                  className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  {packages.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} (KES {p.priceKes})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium text-slate-700">
                  Router (optional)
                </label>
                <select
                  value={form.routerId}
                  onChange={(e) => setForm({ ...form, routerId: e.target.value })}
                  className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  <option value="">Any / RADIUS</option>
                  {routers.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
                </select>
              </div>
              <Input
                id="v-qty"
                label="Quantity"
                type="number"
                min="1"
                max="500"
                required
                value={form.quantity}
                onChange={(e) => setForm({ ...form, quantity: e.target.value })}
              />
              <Input
                id="v-prefix"
                label="Prefix (optional)"
                maxLength={6}
                value={form.prefix}
                onChange={(e) => setForm({ ...form, prefix: e.target.value })}
              />
            </div>
          )}
          {packages.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <label className="flex items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  disabled={!form.routerId}
                  checked={form.syncToRouter && Boolean(form.routerId)}
                  onChange={(e) => setForm({ ...form, syncToRouter: e.target.checked })}
                  className="rounded border-slate-300"
                />
                Queue provisioning on selected MikroTik router
              </label>
              <Button type="submit" loading={generating}>
                Generate batch
              </Button>
            </div>
          )}
        </form>
      )}

      <div className="card overflow-hidden">
        {loading ? (
          <Spinner label="Loading vouchers..." />
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3">Code</th>
                  <th className="px-4 py-3">Package</th>
                  <th className="px-4 py-3">Batch</th>
                  <th className="px-4 py-3">Router</th>
                  <th className="px-4 py-3">Status</th>
                  {canWrite && <th className="px-4 py-3 text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {vouchers.map((v) => (
                  <tr key={v.id}>
                    <td className="px-4 py-3 font-mono font-semibold text-slate-900">{v.code}</td>
                    <td className="px-4 py-3 text-xs text-slate-700">{v.package?.name}</td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-500">
                      {v.batchRef || '—'}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      {v.router?.name || 'Any / RADIUS'}
                    </td>
                    <td className="px-4 py-3">
                      <Badge tone={STATUS_TONE[v.status] || 'slate'}>{v.status}</Badge>
                    </td>
                    {canWrite && (
                      <td className="px-4 py-3 text-right">
                        {(v.status === 'UNUSED' || v.status === 'DISABLED') && (
                          <Button variant="ghost" size="sm" onClick={() => toggleStatus(v)}>
                            {v.status === 'DISABLED' ? 'Enable' : 'Disable'}
                          </Button>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
                {vouchers.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                      No Hotspot vouchers generated yet.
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

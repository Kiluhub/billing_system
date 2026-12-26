import { useCallback, useEffect, useState } from 'react';
import { Plus, Pencil, Trash2 } from 'lucide-react';
import { Alert } from '../../components/common/Alert';
import { Badge } from '../../components/common/Badge';
import { Button } from '../../components/common/Button';
import { Input } from '../../components/common/Input';
import { Spinner } from '../../components/common/Spinner';
import { useAuth } from '../../hooks/useAuth';
import { extractApiError } from '../../services/api';
import { packageService } from '../../services/packageService';

const EMPTY = {
  name: '',
  description: '',
  priceKes: '',
  durationValue: '1',
  durationUnit: 'MONTHS',
  downloadSpeedKbps: '5120',
  uploadSpeedKbps: '2048',
  unlimitedData: true,
  dataAllowanceMb: '',
  connectionType: 'PPPOE',
  routerProfileName: '',
  isActive: true,
};

function formatSpeed(kbps) {
  return kbps >= 1024 ? `${(kbps / 1024).toFixed(kbps % 1024 === 0 ? 0 : 1)} Mbps` : `${kbps} Kbps`;
}

export default function PackagesPage() {
  const { hasPermission } = useAuth();
  const canWrite = hasPermission('PACKAGES_WRITE');

  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [filterType, setFilterType] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(EMPTY);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await packageService.list({
        ...(filterType ? { connectionType: filterType } : {}),
      });
      setItems(data.items || []);
    } catch (err) {
      setError(extractApiError(err, 'Failed to load packages'));
    } finally {
      setLoading(false);
    }
  }, [filterType]);

  useEffect(() => {
    load();
  }, [load]);

  const startEdit = (pkg) => {
    setEditingId(pkg.id);
    setForm({
      name: pkg.name,
      description: pkg.description || '',
      priceKes: String(pkg.priceKes),
      durationValue: String(pkg.durationValue),
      durationUnit: pkg.durationUnit,
      downloadSpeedKbps: String(pkg.downloadSpeedKbps),
      uploadSpeedKbps: String(pkg.uploadSpeedKbps),
      unlimitedData: pkg.dataAllowanceMb === null,
      dataAllowanceMb: pkg.dataAllowanceMb || '',
      connectionType: pkg.connectionType,
      routerProfileName: pkg.routerProfileName || '',
      isActive: pkg.isActive,
    });
    setShowForm(true);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    setSuccess('');
    try {
      const payload = {
        name: form.name.trim(),
        description: form.description.trim() || undefined,
        priceKes: Number(form.priceKes),
        durationValue: Number(form.durationValue),
        durationUnit: form.durationUnit,
        downloadSpeedKbps: Number(form.downloadSpeedKbps),
        uploadSpeedKbps: Number(form.uploadSpeedKbps),
        dataAllowanceMb: form.unlimitedData ? null : Number(form.dataAllowanceMb),
        connectionType: form.connectionType,
        routerProfileName: form.routerProfileName.trim() || undefined,
        isActive: form.isActive,
      };
      if (editingId) {
        await packageService.update(editingId, payload);
        setSuccess('Package updated.');
      } else {
        await packageService.create(payload);
        setSuccess('Package created.');
      }
      setShowForm(false);
      setEditingId(null);
      setForm(EMPTY);
      await load();
    } catch (err) {
      setError(extractApiError(err, 'Failed to save package'));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (pkg) => {
    setError('');
    setSuccess('');
    try {
      const res = await packageService.remove(pkg.id);
      setSuccess(res.message);
      await load();
    } catch (err) {
      setError(extractApiError(err, 'Failed to remove package'));
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Internet Packages</h1>
          <p className="mt-1 text-sm text-slate-500">
            Configure Hotspot and PPPoE speeds, durations, data caps, and MikroTik profiles.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <select
            value={filterType}
            onChange={(e) => setFilterType(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
          >
            <option value="">All types</option>
            <option value="HOTSPOT">Hotspot</option>
            <option value="PPPOE">PPPoE</option>
          </select>
          {canWrite && (
            <Button
              onClick={() => {
                setEditingId(null);
                setForm(EMPTY);
                setShowForm((v) => !v);
              }}
            >
              <Plus className="h-4 w-4" />
              {showForm && !editingId ? 'Close' : 'New Package'}
            </Button>
          )}
        </div>
      </div>

      {error && <Alert variant="error">{error}</Alert>}
      {success && <Alert variant="success">{success}</Alert>}

      {showForm && (
        <form onSubmit={handleSubmit} className="card space-y-4 p-5">
          <h2 className="text-base font-semibold text-slate-900">
            {editingId ? 'Edit Package' : 'Create Package'}
          </h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Input
              id="pkg-name"
              label="Package Name"
              required
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
            <Input
              id="pkg-price"
              label="Price (KES)"
              type="number"
              min="0"
              step="0.01"
              required
              value={form.priceKes}
              onChange={(e) => setForm({ ...form, priceKes: e.target.value })}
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
            <div className="flex gap-2">
              <div className="flex-1">
                <Input
                  id="pkg-dur"
                  label="Duration"
                  type="number"
                  min="1"
                  required
                  value={form.durationValue}
                  onChange={(e) => setForm({ ...form, durationValue: e.target.value })}
                />
              </div>
              <div className="w-32">
                <label className="mb-1 block text-sm font-medium text-slate-700">Unit</label>
                <select
                  value={form.durationUnit}
                  onChange={(e) => setForm({ ...form, durationUnit: e.target.value })}
                  className="block w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm"
                >
                  <option value="MINUTES">Minutes</option>
                  <option value="HOURS">Hours</option>
                  <option value="DAYS">Days</option>
                  <option value="WEEKS">Weeks</option>
                  <option value="MONTHS">Months</option>
                </select>
              </div>
            </div>
            <Input
              id="pkg-down"
              label="Download (Kbps)"
              type="number"
              min="64"
              required
              hint="e.g. 5120 = 5 Mbps"
              value={form.downloadSpeedKbps}
              onChange={(e) => setForm({ ...form, downloadSpeedKbps: e.target.value })}
            />
            <Input
              id="pkg-up"
              label="Upload (Kbps)"
              type="number"
              min="64"
              required
              hint="e.g. 2048 = 2 Mbps"
              value={form.uploadSpeedKbps}
              onChange={(e) => setForm({ ...form, uploadSpeedKbps: e.target.value })}
            />
            <Input
              id="pkg-profile"
              label="MikroTik Profile Name (optional)"
              placeholder="e.g. 5M-Home"
              value={form.routerProfileName}
              onChange={(e) => setForm({ ...form, routerProfileName: e.target.value })}
            />
            <div className="space-y-2">
              <label className="flex items-center gap-2 text-sm font-medium text-slate-700 pt-6">
                <input
                  type="checkbox"
                  checked={form.unlimitedData}
                  onChange={(e) => setForm({ ...form, unlimitedData: e.target.checked })}
                  className="rounded border-slate-300"
                />
                Unlimited data
              </label>
            </div>
            {!form.unlimitedData && (
              <Input
                id="pkg-data"
                label="Data Allowance (MB)"
                type="number"
                min="1"
                required
                value={form.dataAllowanceMb}
                onChange={(e) => setForm({ ...form, dataAllowanceMb: e.target.value })}
              />
            )}
          </div>
          <Input
            id="pkg-desc"
            label="Description (optional)"
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
          />
          <div className="flex justify-end gap-2">
            <Button
              variant="secondary"
              onClick={() => {
                setShowForm(false);
                setEditingId(null);
              }}
            >
              Cancel
            </Button>
            <Button type="submit" loading={saving}>
              {editingId ? 'Save changes' : 'Create package'}
            </Button>
          </div>
        </form>
      )}

      <div className="card overflow-hidden">
        {loading ? (
          <Spinner label="Loading packages..." />
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3">Package</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3">Speed (Down / Up)</th>
                  <th className="px-4 py-3">Duration</th>
                  <th className="px-4 py-3">Data</th>
                  <th className="px-4 py-3">Price</th>
                  <th className="px-4 py-3">Status</th>
                  {canWrite && <th className="px-4 py-3 text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {items.map((pkg) => (
                  <tr key={pkg.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-900">{pkg.name}</div>
                      {pkg.routerProfileName && (
                        <div className="text-xs text-slate-500">Profile: {pkg.routerProfileName}</div>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <Badge tone={pkg.connectionType === 'PPPOE' ? 'blue' : 'amber'}>
                        {pkg.connectionType}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-700">
                      {formatSpeed(pkg.downloadSpeedKbps)} / {formatSpeed(pkg.uploadSpeedKbps)}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-700">
                      {pkg.durationValue} {pkg.durationUnit.toLowerCase()}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-700">
                      {pkg.isUnlimitedData ? 'Unlimited' : `${pkg.dataAllowanceMb} MB`}
                    </td>
                    <td className="px-4 py-3 font-medium text-slate-900">
                      KES {pkg.priceKes.toLocaleString()}
                    </td>
                    <td className="px-4 py-3">
                      <Badge tone={pkg.isActive ? 'green' : 'slate'}>
                        {pkg.isActive ? 'ACTIVE' : 'INACTIVE'}
                      </Badge>
                    </td>
                    {canWrite && (
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          <Button variant="ghost" size="sm" onClick={() => startEdit(pkg)}>
                            <Pencil className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="text-red-600 hover:bg-red-50"
                            onClick={() => handleDelete(pkg)}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
                {items.length === 0 && (
                  <tr>
                    <td colSpan={8} className="px-4 py-8 text-center text-slate-500">
                      No internet packages yet. Create your first Hotspot or PPPoE package.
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
